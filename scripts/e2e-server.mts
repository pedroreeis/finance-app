import { createServer } from "node:http";
import next from "next";

const hasValidE2eHash = () =>
  /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(process.env.APP_PASSWORD_HASH || "");

await import("./seed-e2e.ts");

if (!hasValidE2eHash()) {
  throw new Error("APP_PASSWORD_HASH de E2E não chegou válido ao servidor");
}

const isolatedEnv = {
  DATABASE_PATH: process.env.DATABASE_PATH,
  APP_PASSWORD_HASH: process.env.APP_PASSWORD_HASH,
  SESSION_SECRET: process.env.SESSION_SECRET,
  TZ: process.env.TZ
};

const hostname = "127.0.0.1";
const port = 3000;
const app = next({ dev: true, hostname, port });
const handle = app.getRequestHandler();
await app.prepare();
Object.assign(process.env, isolatedEnv);

if (!hasValidE2eHash()) {
  throw new Error("Não foi possível restaurar o APP_PASSWORD_HASH isolado do E2E");
}

const server = createServer((request, response) => handle(request, response));
server.listen(port, hostname, () =>
  console.log(`Servidor E2E pronto em http://${hostname}:${port}`)
);

function shutdown() {
  server.close();
  void app.close();
  setTimeout(() => process.exit(0), 250);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
