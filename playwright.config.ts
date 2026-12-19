import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

// Tests that call server code directly need the same database as the server under test.
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const port = 3100;

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  // Live updates cross the internet through Ably, so allow more than the default 5s.
  expect: { timeout: 15_000 },
  timeout: 90_000,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: `http://localhost:${port}`,
    trace: "retain-on-failure",
  },
  webServer: {
    command: `npm run db:migrate && npm run build && npm run start -- --port ${port}`,
    url: `http://localhost:${port}`,
    // The tests drive the join QR code and Start button, which the production default hides.
    env: { NEXT_PUBLIC_JOINING_OPEN: "1" },
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
