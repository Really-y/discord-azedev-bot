import { existsSync } from "node:fs";

// Imported first by index.ts so that modules reading process.env at load time
// see the values from .env. Variables already set by the host win.
if (existsSync(".env") && typeof process.loadEnvFile === "function") {
  process.loadEnvFile(".env");
}
