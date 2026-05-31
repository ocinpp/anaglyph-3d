import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  timeout: 30_000,
  expect: { timeout: 8_000 },
  fullyParallel: false,
  retries: 1,
  reporter: "list",

  use: {
    baseURL: "http://localhost:5173",
    // Software WebGL — ensures Three.js initialises in headless Chromium
    launchOptions: {
      args: [
        "--use-gl=swiftshader",
        "--ignore-gpu-blocklist",
        "--enable-webgl",
      ],
    },
  },

  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],

  webServer: {
    command: "npm run dev",
    url: "http://localhost:5173",
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
});
