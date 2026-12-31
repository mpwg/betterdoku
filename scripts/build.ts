// SPDX-License-Identifier: AGPL-3.0-or-later
import { execFileSync } from "node:child_process";
import { basename, join } from "node:path";

function sha256(data: string | Uint8Array) {
  return new Bun.CryptoHasher("sha256").update(data).digest("hex");
}

async function identity() {
  const { version } = await Bun.file("package.json").json();
  const revision = execFileSync("git", ["rev-parse", "HEAD"], {
    encoding: "utf8",
  }).trim();
  const { RELEASE_TAG, SOURCE_REVISION } = process.env;
  if (
    typeof version !== "string" ||
    !/^(?:0|[1-9]\d*)(?:\.(?:0|[1-9]\d*)){2}$/.test(version)
  )
    throw new Error("Expected a stable SemVer package version");
  if (RELEASE_TAG !== undefined && RELEASE_TAG !== "v" + version)
    throw new Error("RELEASE_TAG must match package.json");
  if (
    (RELEASE_TAG !== undefined || SOURCE_REVISION !== undefined) &&
    SOURCE_REVISION !== revision
  )
    throw new Error("SOURCE_REVISION must match the full Git SHA of HEAD");
  return {
    version: RELEASE_TAG ? version : version + "-dev+g" + revision.slice(0, 12),
    revision,
  };
}

export async function build(output = "dist/betterdoku") {
  const { version, revision } = await identity();
  const bundle = await Bun.build({
    target: "browser",
    entrypoints: ["web/main.ts", "web/worker.ts"],
    minify: true,
    define: {
      __BETTERDOKU_VERSION__: JSON.stringify(version),
      __BETTERDOKU_REVISION__: JSON.stringify(revision),
    },
  });
  const assets = new Map<string, Uint8Array>();
  for (const file of bundle.outputs)
    assets.set(basename(file.path), new Uint8Array(await file.arrayBuffer()));
  for (const name of ["style.css", "manifest.webmanifest", "puzzles.json"])
    assets.set(name, await Bun.file("web/" + name).bytes());
  for await (const name of new Bun.Glob("{icons,assets}/**/*").scan("web")) {
    if (name.endsWith(".license") || !/^[\w./-]+$/.test(name))
      throw new Error("Unsupported asset path " + name);
    assets.set(name, await Bun.file("web/" + name).bytes());
  }
  const manifest = JSON.parse(
    new TextDecoder().decode(assets.get("manifest.webmanifest")),
  );
  if (!Array.isArray(manifest.icons) || !manifest.icons.length)
    throw new Error("Missing installation icons");
  for (const { src } of manifest.icons) {
    if (!assets.has(src.replace(/^\.\//, "")))
      throw new Error("Missing installation icon " + src);
  }
  for (const name of [
    "LICENSE",
    "NOTICE.md",
    "crates/solver/LICENSE-Kermalis.md",
  ])
    assets.set(basename(name), await Bun.file(name).bytes());
  assets.set(
    "core.wasm",
    await Bun.file(
      "target/wasm32-unknown-unknown/release/betterdoku_wasm.wasm",
    ).bytes(),
  );

  // A change to any asset, including the offline policy, gets a separate cache.
  const source = await Bun.file("web/index.html").text();
  const policy = await Bun.file("web/sw.ts").text();
  const digests = [...assets.keys()]
    .sort()
    .map((key) => [key, sha256(assets.get(key)!)]);
  const id = sha256(JSON.stringify([Bun.version, source, policy, digests]));
  const prefix = "v/" + id + "/";
  const html = new HTMLRewriter()
    .on("link[href],script[src],img[src]", {
      element(element) {
        const attr = element.tagName === "link" ? "href" : "src";
        const value = element.getAttribute(attr);
        if (!value?.startsWith("./")) return;
        const path = value.slice(2);
        if (!assets.has(path)) throw new Error("Missing file " + value);
        element.setAttribute(attr, "./" + prefix + path);
      },
    })
    .transform(source);

  const files = Object.fromEntries(
    digests.map(([key, hash]) => [prefix + key, hash]),
  );
  files[""] = sha256(html);
  const worker = await Bun.build({
    target: "browser",
    format: "iife",
    entrypoints: ["web/sw.ts"],
    minify: true,
    define: {
      __BETTERDOKU_FILES__: JSON.stringify(files),
      __BETTERDOKU_ID__: JSON.stringify(id),
    },
  });
  // Keep old versioned assets intact until any existing tabs can move on.
  for (const [name, data] of assets)
    await Bun.write(join(output, prefix, name), data);
  await Bun.write(join(output, "sw.js"), await worker.outputs[0].text());
  await Bun.write(join(output, "index.html"), html);
  return { id, version, revision };
}

if (import.meta.main) {
  const { id, version } = await build();
  console.log(
    `Built BetterDoku ${version} (${id.slice(0, 12)}) in dist/betterdoku/`,
  );
}
