// SPDX-License-Identifier: AGPL-3.0-or-later
import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./e2e",
  timeout: 45000,
  expect: { timeout: 6000 },
  workers: 3,
  use: {
    baseURL: "http://127.0.0.1:4197/betterdoku/",
    locale: "de-AT",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { browserName: "chromium", viewport: { width: 1366, height: 840 } },
    },
    {
      name: "webkit",
      use: {
        browserName: "webkit",
        viewport: { width: 375, height: 740 },
        hasTouch: true,
        isMobile: true,
      },
    },
  ],
  webServer: {
    command: "bun scripts/serve.ts",
    env: { PORT: "4197" },
    url: "http://127.0.0.1:4197/betterdoku/",
    reuseExistingServer: false,
  },
});
