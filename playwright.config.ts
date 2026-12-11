import { existsSync } from "node:fs";
import { defineConfig } from "@playwright/test";

const port = 4317;
const edge = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
export default defineConfig({
  testDir: "./tests",
  testMatch: "**/*.spec.ts",
  workers: 1,
  use: {
    baseURL: "http://127.0.0.1:" + port,
    launchOptions: existsSync(edge) ? { executablePath: edge } : {},
  },
  webServer: {
    command: "npm run start",
    url: "http://127.0.0.1:" + port + "/api/health",
    env: { HOST: "127.0.0.1", PORT: String(port), DATA_DIR: "memory://", DATABASE_URL: "", AI_MODE: "local", COOKIE_SECURE: "false" },
    timeout: 60_000,
  },
});
