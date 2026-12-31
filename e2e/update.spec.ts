// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test as base, type Page } from "@playwright/test";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer, get } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

// A tiny host lets a tab deliberately refuse a save without corrupting real data.
// Exercise the same bundled registration, service worker, Wasm and puzzle package.
const host = `
import { registerPwa, version, revision } from "./pwa.ts";
document.body.innerHTML = '<output></output><input>';
const message = document.querySelector("output")!;
const note = document.querySelector("input")!;
note.value = sessionStorage.note ?? "";
document.title = version;
document.body.dataset.revision = revision;
sessionStorage.loads = String(Number(sessionStorage.loads ?? 0) + 1);
registerPwa(async ():Promise<boolean> => {
  if (sessionStorage.blocked) return false;
  sessionStorage.note = note.value;
  return true;
}, state=>message.value=state);
`;

async function project(cwd: string) {
  const wasm = "target/wasm32-unknown-unknown/release/betterdoku_wasm.wasm";
  for (const path of [
    "web",
    "LICENSE",
    "NOTICE.md",
    "crates/solver/LICENSE-Kermalis.md",
    wasm,
  ])
    await cp(path, join(cwd, path), { recursive: true });
  const git = (...args: string[]) =>
    execFileSync(
      "git",
      [
        "-c",
        "user.name=Test",
        "-c",
        "user.email=test@example.com",
        "-c",
        "commit.gpgSign=false",
        ...args,
      ],
      { cwd, encoding: "utf8" },
    ).trim();
  git("init", "-q");
  return async (version: string) => {
    await writeFile(join(cwd, "package.json"), JSON.stringify({ version }));
    git("add", "package.json");
    git("commit", "-qm", version);
    const revision = git("rev-parse", "HEAD");
    execFileSync("bun", [resolve("scripts/build.ts")], {
      cwd,
      env: {
        ...process.env,
        RELEASE_TAG: "v" + version,
        SOURCE_REVISION: revision,
      },
    });
    const root = join(cwd, "dist/betterdoku");
    const html = await readFile(join(root, "index.html"), "utf8");
    const main = /src="([^"]+)"/.exec(html)![1];
    return { revision, wasm: join(root, main, "../core.wasm") };
  };
}

async function wake(page: Page) {
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
}

type Preview = {
  cwd: string;
  url: string;
  build: Awaited<ReturnType<typeof project>>;
};
const test = base.extend<{ preview: Preview }>({
  preview: async ({}, use) => {
    const cwd = await mkdtemp(join(tmpdir(), "betterdoku-pwa-"));
    const server = spawn("bun", [resolve("scripts/serve.ts")], {
      cwd,
      env: { ...process.env, PORT: "0" },
    });
    try {
      const [output] = await once(server.stdout, "data");
      const url = /http:\/\/[^\s]+/.exec(output.toString())![0];
      await use({ cwd, url, build: await project(cwd) });
    } finally {
      server.kill();
      await rm(cwd, { force: true, recursive: true });
    }
  },
});

async function smallHost(cwd: string) {
  await writeFile(
    join(cwd, "web/index.html"),
    '<!doctype html><script type="module" src="./main.js"></script><body></body>',
  );
  await writeFile(join(cwd, "web/main.ts"), host);
  await writeFile(join(cwd, "web/style.css"), "html { color: green }");
}

test("a failed first install is retried at the next connection", async ({
  page,
  preview: { cwd, url, build },
}) => {
  await smallHost(cwd);
  const first = await build("1.0.0");
  const binary = await readFile(first.wasm);
  await writeFile(first.wasm, "partial");
  await page.goto(url);
  await expect(page.locator("output")).toHaveText("error");
  await writeFile(first.wasm, binary);
  await wake(page);
  await expect(page.locator("output")).toHaveText("ready");
  expect(await page.evaluate(() => sessionStorage.loads)).toBe("1");
});

test("A to B retries a bad download and a blocked save, then reloads each window once", async ({
  page,
  context,
  preview: { cwd, url, build },
}) => {
  await smallHost(cwd);
  const a = await build("1.0.0");
  const other = await context.newPage();
  for (const tab of [page, other]) {
    await tab.goto(url);
    await expect(tab).toHaveTitle("1.0.0");
    await expect(tab.locator("output")).toHaveText("ready");
    await expect(tab.locator("body")).toHaveAttribute(
      "data-revision",
      a.revision,
    );
  }
  await context.setOffline(true);
  await page.locator("input").fill("7");
  await other.locator("input").fill("3");
  await other.evaluate(() => {
    sessionStorage.blocked = "yes";
  });
  const b = await build("1.1.0");
  const binary = await readFile(b.wasm);
  await writeFile(b.wasm, "partial");
  await context.setOffline(false);
  await expect(page.locator("output")).toHaveText("error");
  await expect(page).toHaveTitle("1.0.0");
  await writeFile(b.wasm, binary);
  await wake(page);
  await expect
    .poll(() =>
      page.evaluate(async () =>
        Boolean((await navigator.serviceWorker.getRegistration())?.waiting),
      ),
    )
    .toBe(true);
  await expect(page.locator("output")).toHaveText("error");
  await expect(other).toHaveTitle("1.0.0");
  await other.evaluate(() => sessionStorage.removeItem("blocked"));
  await wake(other);
  for (const [tab, note] of [
    [page, "7"],
    [other, "3"],
  ] as const) {
    await expect(tab).toHaveTitle("1.1.0");
    await expect(tab.locator("output")).toHaveText("ready");
    await expect(tab.locator("body")).toHaveAttribute(
      "data-revision",
      b.revision,
    );
    await expect(tab.locator("input")).toHaveValue(note);
    expect(await tab.evaluate(() => sessionStorage.loads)).toBe("2");
  }
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator("output")).toHaveText("ready");
  await expect(page.locator("input")).toHaveValue("7");
});

// Host a second offline game at a deliberately similar path on the same origin.
async function sharedOrigin({ cwd, url }: Preview) {
  const entry = join(cwd, "neighbor.ts");
  await writeFile(
    entry,
    `
const worker = self as unknown as ServiceWorkerGlobalScope;
const cacheName = "betterdoku2:assets";
worker.addEventListener("install", event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.add("./")));
});
worker.addEventListener("fetch", event => {
  event.respondWith(caches.match(event.request,{cacheName}).then(hit => hit ?? Response.error()));
});
`,
  );
  const script = execFileSync("bun", ["build", entry, "--target=browser"]);
  const server = createServer((request, response) => {
    if (request.url === "/betterdoku2/sw.js") {
      response.writeHead(200, { "Content-Type": "text/javascript" });
      response.end(script);
    } else if (request.url === "/betterdoku2/") {
      response.writeHead(200, {
        "Content-Type": "text/html",
        "Cache-Control": "no-store",
      });
      response.end("<title>Neighbor</title><button>Play</button>");
    } else if (request.url?.startsWith("/betterdoku/")) {
      get(new URL(request.url, url), (upstream) => {
        response.writeHead(upstream.statusCode!, upstream.headers);
        upstream.pipe(response);
      }).on("error", () => response.destroy());
    } else {
      response.writeHead(404);
      response.end();
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string")
    throw new Error("Missing test port");
  return { server, origin: "http://127.0.0.1:" + address.port };
}

test("an adjacent game retains its own offline shell and progress when BetterDoku updates", async ({
  preview,
  context,
  page,
}) => {
  const neighbor = await context.newPage();
  const { server, origin } = await sharedOrigin(preview);
  try {
    await smallHost(preview.cwd);
    await preview.build("1.0.0");
    await neighbor.goto(origin + "/betterdoku2/");
    await neighbor.evaluate(async () => {
      await navigator.serviceWorker.register("./sw.js");
      await navigator.serviceWorker.ready;
      localStorage.setItem("betterdoku2:score", "27");
    });
    await page.goto(origin + "/betterdoku/?from=shelf");
    await expect(page.locator("output")).toHaveText("ready");
    await preview.build("1.1.0");
    await wake(page);
    await expect(page).toHaveTitle("1.1.0");
    await expect(page.locator("output")).toHaveText("ready");
    await context.setOffline(true);
  } finally {
    server.close();
    server.closeAllConnections();
  }
  await neighbor.reload();
  await expect(neighbor).toHaveTitle("Neighbor");
  expect(
    await neighbor.evaluate(() => localStorage.getItem("betterdoku2:score")),
  ).toBe("27");
});
