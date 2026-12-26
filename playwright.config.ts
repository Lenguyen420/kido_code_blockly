import { defineConfig, devices } from "@playwright/test";

const baseURL = "http://127.0.0.1:3100";

export default defineConfig({
  testDir: "./tests/e2e",
  use: {
    ...devices["Desktop Chrome"],
    baseURL,
    channel: process.env.KIDO_PLAYWRIGHT_CHANNEL,
  },
  webServer: {
    command: "npm run dev -- --hostname 127.0.0.1 --port 3100",
    url: baseURL,
    env: {
      KIDO_PLAYWRIGHT_ISOLATED: "1",
      ICHI_IOT_BACKEND_URL: process.env.KIDO_E2E_ICHI_URL ?? "",
      NEXT_PUBLIC_KIDO_API_URL: process.env.KIDO_E2E_API_URL ?? "",
      NEXT_PUBLIC_KIDO_FIRMWARE_API_URL: process.env.KIDO_E2E_API_URL ?? "http://127.0.0.1:4001/api/v1",
    },
    reuseExistingServer: !process.env.CI && !process.env.KIDO_E2E_API_URL && !process.env.KIDO_E2E_ICHI_URL,
    timeout: 60_000,
  },
});
