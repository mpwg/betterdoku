// SPDX-License-Identifier: AGPL-3.0-or-later
import { readFile } from "node:fs/promises";
import { join } from "node:path";

const root = "https://games.gehri.xyz/betterdoku/";

// A preview directory may contain multiple builds. Only use the version
// referenced by the entry point, with the digests embedded by the PWA build.
export async function releaseFiles(read: (path: string) => Promise<Buffer>) {
  const html = await read("index.html");
  const sw = await read("sw.js");
  const prefix = html
    .toString()
    .match(/src="\.\/(v\/[a-f0-9]{64}\/)main\.js"/)?.[1];
  const literal = sw.toString().match(/\{"(?:v\/|":)[^{}]+\}/)?.[0];
  if (!prefix || !literal) throw Error("Missing asset manifest");
  const manifest: Record<string, string> = JSON.parse(literal);
  const files = new Map([["sw.js", sw]]);
  for (const [key, expected] of Object.entries(manifest)) {
    if (
      key &&
      (!key.startsWith(prefix) ||
        !/^([\w-]+\/)*[\w-]+(\.[\w-]+)*$/.test(key.slice(prefix.length)))
    )
      throw Error("Unexpected asset path " + key);
    const bytes = key ? await read(key) : html;
    if (new Bun.CryptoHasher("sha256").update(bytes).digest("hex") !== expected)
      throw Error("Release checksum mismatch for " + key);
    files.set(key || "index.html", bytes);
  }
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
    if (!files.has(prefix + name)) throw Error("Missing release file " + name);
  if (!files.has("index.html")) throw Error("Missing root checksum");
  return files;
}

export async function verifyPublic(
  files: Map<string, Buffer>,
  get: (path: string) => Promise<Response>,
) {
  const paths = ["", ...files.keys()];
  await Promise.all(
    paths.map(async (path) => {
      const response = await get(path);
      if (response.status !== 200 || response.redirected)
        throw Error(path + " HTTP " + response.status);
      const cache = response.headers
        .get("cache-control")
        ?.toLowerCase()
        .split(/,\s*/);
      const expected = path.startsWith("v/")
        ? ["immutable", "max-age=31536000"]
        : ["no-cache"];
      if (![...expected, "no-transform"].every((rule) => cache?.includes(rule)))
        throw Error("Unexpected caching for " + path + " " + cache);
      const type = response.headers.get("content-type")?.split(";")[0];
      if (
        (path.endsWith(".wasm") && type !== "application/wasm") ||
        (path.endsWith(".webmanifest") && type !== "application/manifest+json")
      )
        throw Error("Unexpected MIME for " + path + " " + type);
      if (
        !files
          .get(path || "index.html")!
          .equals(Buffer.from(await response.arrayBuffer()))
      )
        throw Error("Public bytes differ for " + path);
    }),
  );
  return paths.length;
}

if (import.meta.main) {
  const files = await releaseFiles((path) =>
    readFile(join("dist/betterdoku", path)),
  );
  if (Bun.argv[2] === "--verify") {
    const count = await verifyPublic(files, (path) =>
      fetch(root + path, {
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(20000),
      }),
    );
    console.log("Verified", count, "URLs at", root);
  } else if (!Bun.argv[2]) console.log("Verified", files.size, "release files");
  else throw Error("Usage: bun scripts/release.ts [--verify]");
}
