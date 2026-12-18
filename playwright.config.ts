import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests",
  testMatch: "**/*.spec.ts",
  workers: 1,
  timeout: 40000,
  use: {
    baseURL: "http://127.0.0.1:4497",
    screenshot: "only-on-failure",
    viewport: { width: 390, height: 844 },
  },
  webServer: {
    command: "npm start",
    env: {
      DATA_DIR: "memory://",
      PORT: "4497",
      HOST: "127.0.0.1",
      DATABASE_URL: "",
      PRINTER_IP: "",
    },
    url: "http://127.0.0.1:4497",
    reuseExistingServer: false,
  },
});
