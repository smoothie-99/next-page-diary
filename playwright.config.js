import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests",
  testMatch: "**/*.spec.js",
  timeout: 60000,
  use: {
    baseURL: "http://127.0.0.1:5190",
    launchOptions: { executablePath: process.env.CHROME_BIN || undefined },
  },
  webServer: {
    command: process.env.PDS_TEST_PG
      ? "node tests/preview.js"
      : "npm run dev -- --host 127.0.0.1 --port 5190 --strictPort",
    url: "http://127.0.0.1:5190/api/diary",
    env: { PDS_TEST: "1" },
  },
});
