import { defineConfig, devices } from "playwright/test";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 30000,
  use: { baseURL: "http://127.0.0.1:5178", trace: "retain-on-failure" },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    {
      name: "cross-origin",
      use: { ...devices["Desktop Chrome"], baseURL: "http://127.0.0.1:5179" },
    },
  ],
  webServer: [
    {
      command: "node e2e/start-api.mjs",
      url: "http://127.0.0.1:5128/Devices",
      timeout: 120000,
      reuseExistingServer: false,
    },
    {
      // Proxy and cross-origin coverage intentionally run two Vite instances.
      command:
        "npm run dev -- --host 127.0.0.1 --port 5178 --strictPort --bypass-lock",
      url: "http://127.0.0.1:5178",
      env: {
        WEATHER_API_URL: "http://127.0.0.1:5128",
        VITE_API_BASE_URL: "/api",
      },
      reuseExistingServer: false,
    },
    {
      command:
        "npm run dev -- --host 127.0.0.1 --port 5179 --strictPort --bypass-lock",
      url: "http://127.0.0.1:5179",
      env: { VITE_API_BASE_URL: "http://127.0.0.1:5128" },
      reuseExistingServer: false,
    },
  ],
});
