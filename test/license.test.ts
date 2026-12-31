// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "bun:test";
import { execFileSync } from "node:child_process";

test("credit the modified port and keep the exact upstream Zlib notice outside the project license", async () => {
  const raw = await Bun.file("crates/solver/LICENSE-Kermalis.md").bytes();
  // Compared byte for byte with the upstream LICENSE.md at the revision in NOTICE.md.
  expect(new Bun.CryptoHasher("sha256").update(raw).digest("hex")).toBe(
    "8d4031fec7b270e2f6b1f6f351f47d18ad93c73199ec848b3ccbf32e8a5dab62",
  );
  const notice = await Bun.file("NOTICE.md").text();
  expect(notice).toContain("5f30aaa6da883b6a2aad02a754736a19df057f9d");
  expect(notice).toContain("Copyright (c) 2020 Kermalis");
  expect(notice).toContain("Zlib");
  expect(
    execFileSync("git", ["ls-files", "*.app/*"], { encoding: "utf8" }),
  ).toBe("");
});

test("all runtime Rust dependencies have matching offline notices for the locked versions", async () => {
  const text = await Bun.file("web/assets/rust-notices.txt").text();
  for (const name of [
    "serde",
    "serde_json",
    "serde_core",
    "memchr",
    "itoa",
    "zmij",
  ]) {
    const lock = await Bun.file("Cargo.lock").text();
    const version = lock
      .split('name = "' + name + '"\nversion = "')[1]
      .split('"')[0];
    expect(text).toContain(name + " " + version);
  }
  expect(text).toContain("Copyright (c) 2015 Andrew Gallant");
});
