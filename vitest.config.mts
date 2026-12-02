import { defineConfig } from "vitest/config";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  test: {
    environment: "node",
    exclude: ["**/tests/e2e/**", "**/node_modules/**", "**/.next/**"],
    coverage: { reporter: ["text", "html"] }
  },
  resolve: { alias: { "@": path.resolve(dirname, "src") } }
});
