// SPDX-License-Identifier: AGPL-3.0-or-later
import { serve } from "../scripts/serve.ts";
import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

let cwd: string;
let revision: string;
const put = (path: string, value: string | Uint8Array) =>
  Bun.write(join(cwd, path), value);
const read = (path: string) => Bun.file(join(cwd, "dist/betterdoku", path));
const wasm = Uint8Array.of(0, 97, 115, 109, 1, 0, 0, 0);
function run(env: Record<string, string> = {}) {
  const script = join(import.meta.dir, "../scripts/build.ts");
  return Bun.spawnSync([process.execPath, script], {
    cwd,
    env: {
      ...process.env,
      RELEASE_TAG: undefined,
      SOURCE_REVISION: undefined,
      ...env,
    },
  });
}

beforeEach(async () => {
  cwd = await mkdtemp(join(tmpdir(), "betterdoku-"));
  function git(...args: string[]) {
    const result = Bun.spawnSync(
      [
        "git",
        "-c",
        "user.name=Test",
        "-c",
        "commit.gpgSign=false",
        "-c",
        "user.email=test@example.com",
        ...args,
      ],
      { cwd },
    );
    if (result.exitCode) throw new Error(result.stderr.toString());
    return result.stdout.toString().trim();
  }
  git("init", "-q");
  git("commit", "-qm", "Fixture", "--allow-empty");
  revision = git("rev-parse", "HEAD");
  await put("package.json", JSON.stringify({ version: "2.3.4" }));
  await put(
    "web/index.html",
    '<link rel="manifest" href="./manifest.webmanifest"><link rel="stylesheet" href="./style.css"><script type="module" src="./main.js"></script>',
  );
  await put(
    "web/main.ts",
    "export const version=__BETTERDOKU_VERSION__,revision=__BETTERDOKU_REVISION__;",
  );
  await put("web/worker.ts", 'postMessage("ok")');
  await put("web/sw.ts", "self.postMessage(__BETTERDOKU_FILES__)");
  await put("web/style.css", "body{color:green}");
  await put(
    "web/manifest.webmanifest",
    JSON.stringify({ icons: [{ src: "./icons/icon.png" }] }),
  );
  await put("web/puzzles.json", "[]");
  await put("web/assets/fonts/text.woff2", "font");
  await put("web/icons/icon.png", "art");
  await put("target/wasm32-unknown-unknown/release/betterdoku_wasm.wasm", wasm);
  await put("LICENSE", "license");
  await put("NOTICE.md", "notice");
  await put("crates/solver/LICENSE-Kermalis.md", "Kermalis");
});
afterEach(() => rm(cwd, { force: true, recursive: true }));

async function built(env?: Record<string, string>) {
  const result = run(env);
  expect(result.exitCode, result.stderr.toString()).toBe(0);
  const html = await read("index.html").text();
  const base = /src="\.\/(v\/[a-f0-9]{64}\/)main\.js"/.exec(html)?.[1];
  if (!base) throw new Error("Missing versioned entry point");
  return { html, base, app: await import(read(base + "main.js").name!) };
}

test("all playable files, notices and manifest share the entry point's version", async () => {
  const { html, base, app } = await built();
  expect(app.revision).toBe(revision);
  expect(app.version).toBe("2.3.4-dev+g" + revision.slice(0, 12));
  expect(html).toContain(base + "style.css");
  expect(html).toContain(base + "manifest.webmanifest");
  expect(await read(base + "core.wasm").bytes()).toEqual(wasm);
  expect(await read(base + "assets/fonts/text.woff2").text()).toBe("font");
  for (const path of [
    "icons/icon.png",
    "worker.js",
    "puzzles.json",
    "LICENSE",
    "NOTICE.md",
    "LICENSE-Kermalis.md",
  ]) {
    expect(await read(base + path).exists(), path).toBeTrue();
  }
  expect(await read("sw.js").exists()).toBeTrue();
  expect((await built()).base).toBe(base);
  await put("web/puzzles.json", "[1]");
  expect((await built()).base).not.toBe(base);
});

test("stable release identity requires the exact package tag and checkout", async () => {
  const { app } = await built({
    RELEASE_TAG: "v2.3.4",
    SOURCE_REVISION: revision,
  });
  expect(app.version).toBe("2.3.4");
  expect(app.revision).toBe(revision);
  expect(
    run({ RELEASE_TAG: "v2.3.5", SOURCE_REVISION: revision }).exitCode,
  ).not.toBe(0);
  expect(
    run({ RELEASE_TAG: "v2.3.4", SOURCE_REVISION: revision.slice(0, 12) })
      .exitCode,
  ).not.toBe(0);
  expect(run({ RELEASE_TAG: "v2.3.4" }).exitCode).not.toBe(0);
  await put("package.json", JSON.stringify({ version: "02.3.4" }));
  expect(
    run({ RELEASE_TAG: "v02.3.4", SOURCE_REVISION: revision }).exitCode,
  ).not.toBe(0);
});

test("the local server scopes redirects, MIME types and caching to BetterDoku", async () => {
  const { base } = await built();
  const server = serve(0, join(cwd, "dist/betterdoku"));
  const request = (path: string) =>
    fetch(new URL(path, server.url), { redirect: "manual" });
  try {
    const moved = await request("/betterdoku?play=daily");
    expect(moved.status).toBe(308);
    expect(moved.headers.get("location")).toBe("/betterdoku/?play=daily");
    for (const path of [
      "/",
      "/betterdoku2/",
      "/another/",
      "/betterdoku/missing",
      "/betterdoku/.env",
      "/betterdoku/..%2fpackage.json",
    ])
      expect((await request(path)).status, path).toBe(404);
    for (const path of ["", "sw.js"]) {
      const file = await request("/betterdoku/" + path);
      expect(file.status).toBe(200);
      expect(file.headers.get("cache-control")).toBe("no-cache, no-transform");
    }
    const asset = (path: string) => request("/betterdoku/" + base + path);
    const binary = await asset("core.wasm");
    expect(binary.headers.get("content-type")).toContain("application/wasm");
    expect(binary.headers.get("cache-control")).toContain("immutable");
    expect(binary.headers.get("cache-control")).toContain("no-transform");
    expect(new Uint8Array(await binary.arrayBuffer())).toEqual(wasm);
    expect(
      (await asset("manifest.webmanifest")).headers.get("content-type"),
    ).toContain("application/manifest+json");
    expect((await asset("worker.js")).headers.get("content-type")).toContain(
      "javascript",
    );
  } finally {
    await server.stop(true);
  }
});

test("a missing icon cannot replace the last complete install", async () => {
  const { html } = await built();
  const priorWorker = await read("sw.js").text();
  await put(
    "web/manifest.webmanifest",
    JSON.stringify({ icons: [{ src: "./icons/missing.png" }] }),
  );
  expect(run().exitCode).not.toBe(0);
  expect(await read("index.html").text()).toBe(html);
  expect(await read("sw.js").text()).toBe(priorWorker);
});
