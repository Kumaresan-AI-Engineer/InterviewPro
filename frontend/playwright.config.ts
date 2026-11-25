import { defineConfig } from "@playwright/test";

// Expects the API (:8000, freshly seeded) and the web app (:3000) to be running. See README.
export default defineConfig({
  testDir: "./e2e",
  timeout: 90_000,
  workers: 1,
  fullyParallel: false,
  use: { baseURL: process.env.BASE_URL ?? "http://localhost:3000", trace: "retain-on-failure", screenshot: "only-on-failure" },
  reporter: [["list"]],
});
