// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "bun:test";

async function checkIcon(path: string, size: number) {
  const png = Buffer.from(await Bun.file(`web/${path}`).bytes());
  expect(png.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  expect(png.readUInt32BE(16)).toBe(size);
  expect(png.readUInt32BE(20)).toBe(size);
}

test("installation keeps BetterDoku inside its game even with a versioned manifest", async () => {
  const file = Bun.file("web/manifest.webmanifest");
  expect(await file.exists()).toBeTrue();
  const manifest = await file.json();
  const root = "https://games.gehri.xyz/betterdoku/";
  for (const field of ["scope", "id", "start_url"]) {
    expect(
      new URL(manifest[field], root + "v/release/manifest.webmanifest").href,
    ).toBe(root);
  }
  expect(manifest.display).toBe("standalone");
  for (const locale of ["de", "en"])
    expect(manifest.games[locale]).toBeTruthy();
  for (const size of [192, 512]) {
    const icon = manifest.icons.find(
      (item: { sizes: string }) => item.sizes === `${size}x${size}`,
    );
    expect(icon.type).toBe("image/png");
    await checkIcon(icon.src, size);
  }
  await checkIcon("icons/apple-touch-icon.png", 180);
});
