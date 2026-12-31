// SPDX-License-Identifier: AGPL-3.0-or-later
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";

interface Package {
  name: string;
  license: string;
  version: string;
  manifest_path: string;
  source: string | null;
  targets: { kind: string[] }[];
}
const metadata = JSON.parse(
  execFileSync(
    "cargo",
    [
      "metadata",
      "--locked",
      "--format-version=1",
      "--filter-platform=wasm32-unknown-unknown",
    ],
    { encoding: "utf8" },
  ),
) as { packages: Package[] };
// Keep the reviewed archive notices verbatim and fail closed on a license change.
export async function collect() {
  const texts: string[] = [];
  for (const pkg of metadata.packages) {
    if (
      !pkg.source ||
      pkg.targets.some((t) => t.kind.includes("proc-macro")) ||
      ["syn", "quote", "proc-macro2", "unicode-ident"].includes(pkg.name)
    )
      continue;
    if (!["MIT OR Apache-2.0", "Unlicense OR MIT", "MIT"].includes(pkg.license))
      throw Error("Review new license: " + pkg.name + " " + pkg.license);
    texts.push(
      pkg.name +
        " " +
        pkg.version +
        " (MIT)\n\n" +
        (await Bun.file(
          join(dirname(pkg.manifest_path), "LICENSE-MIT"),
        ).text()),
    );
  }
  return texts.join("\n--------\n\n");
}
if (import.meta.main)
  await Bun.write("web/assets/rust-notices.txt", await collect());
