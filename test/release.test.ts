// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "bun:test";
import { releaseFiles, verifyPublic } from "../scripts/release.ts";

const prefix = "v/" + "a".repeat(64) + "/";
const digest = (x: string) =>
  new Bun.CryptoHasher("sha256").update(x).digest("hex");

function fixture(extra: Record<string, string> = {}) {
  const values: Record<string, string> = {
    "index.html": '<script src="./' + prefix + 'main.js"></script>',
  };
  for (const name of [
    "main.js",
    "core.wasm",
    "manifest.webmanifest",
    "LICENSE",
    "NOTICE.md",
    "LICENSE-Kermalis.md",
    "assets/INTER-OFL.txt",
    "assets/rust-notices.txt",
  ])
    values[prefix + name] = name;
  const manifest = Object.fromEntries(
    Object.entries(values).map(([name, value]) => [
      name === "index.html" ? "" : name,
      digest(value),
    ]),
  );
  values["sw.js"] =
    "const files=" + JSON.stringify({ ...manifest, ...extra }) + ";";
  values["v/" + "b".repeat(64) + "/main.js"] = "stale";
  return values;
}

function read(values: Record<string, string>) {
  return releaseFiles(async (path) => {
    if (!Object.hasOwn(values, path)) throw Error("missing " + path);
    return Buffer.from(values[path]);
  });
}

test("package only the current asset set and reject changed bytes or unscoped paths", async () => {
  const values = fixture();
  const files = await read(values);
  expect([...files.keys()].filter((k) => !k.startsWith(prefix)).sort()).toEqual(
    ["index.html", "sw.js"],
  );
  expect(files.size).toBe(10);
  values[prefix + "core.wasm"] = "changed";
  await expect(read(values)).rejects.toThrow("checksum");
  for (const key of [
    "../private",
    prefix + "../file",
    "v/" + "b".repeat(64) + "/old.js",
  ])
    await expect(read(fixture({ [key]: digest("") }))).rejects.toThrow("path");
});

test("verify the root rewrite, MIME, caching and bytes for every public file", async () => {
  const files = await read(fixture());
  const check = (bad: string) =>
    verifyPublic(files, async (path) => {
      const mime = path.endsWith(".wasm")
        ? "application/wasm"
        : path.endsWith(".webmanifest")
          ? "application/manifest+json"
          : "text/plain";
      const policy = path.startsWith("v/")
        ? "public, max-age=31536000, immutable"
        : "no-cache";
      return new Response(
        bad === "bytes" && !path
          ? "stale"
          : Uint8Array.from(files.get(path || "index.html")!),
        {
          headers: {
            "Content-Type": bad === "mime" ? "text/plain" : mime,
            "Cache-Control":
              bad === "cache" ? policy : policy + ", no-transform",
          },
        },
      );
    });
  expect(await check("")).toBe(11);
  for (const issue of ["mime", "cache", "bytes"])
    await expect(check(issue)).rejects.toThrow();
});
