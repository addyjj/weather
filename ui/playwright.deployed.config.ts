import { defineConfig, devices } from "playwright/test";

if (
  !process.env.WEATHER_UI_URL ||
  !process.env.WEATHER_API_URL ||
  !process.env.WEATHER_MCP_URL
) {
  throw new Error(
    "Set WEATHER_UI_URL, WEATHER_API_URL, and WEATHER_MCP_URL for deployment verification",
  );
}

export default defineConfig({
  testDir: "./smoke",
  testMatch: "**/*.pw.ts",
  workers: 1,
  retries: 2,
  timeout: 120000,
  expect: { timeout: 30000 },
  use: {
    ...devices["Desktop Chrome"],
    baseURL: process.env.WEATHER_UI_URL,
    trace: "retain-on-failure",
  },
  outputDir: "test-results/deployed",
});
