import { spawn, spawnSync } from "node:child_process";
import path from "node:path";
import bcrypt from "bcryptjs";

const root = process.cwd();
const env = {
  ...process.env,
  DATABASE_PATH: path.resolve(root, "data/e2e.db"),
  NEXT_DIST_DIR: ".next-e2e",
  APP_PASSWORD_HASH: bcrypt.hashSync("test-password-123", 10),
  SESSION_SECRET: "e2e-session-secret-at-least-thirty-two-characters",
  TZ: "America/Sao_Paulo"
};

const server = spawn(process.execPath, ["--import", "tsx", "scripts/e2e-server.mts"], {
  cwd: root,
  env,
  stdio: "inherit"
});

async function waitForServer() {
  for (let attempt = 0; attempt < 120; attempt++) {
    try {
      const response = await fetch("http://127.0.0.1:3000/login");
      if (response.ok) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error("Servidor E2E não iniciou em 60 segundos");
}

function stopServer() {
  if (!server.pid) return;
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/pid", String(server.pid), "/t", "/f"], { stdio: "ignore" });
  } else {
    server.kill("SIGTERM");
  }
}

let code = 1;
try {
  await waitForServer();
  code = await new Promise((resolve) => {
    const runner = spawn(
      process.execPath,
      [
        "node_modules/@playwright/test/cli.js",
        "test",
        "--config=playwright.config.ts",
        ...process.argv.slice(2)
      ],
      { cwd: root, env, stdio: "inherit" }
    );
    runner.on("exit", (value) => resolve(value ?? 1));
  });
} finally {
  stopServer();
}
process.exit(code);
