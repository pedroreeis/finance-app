import { loadEnvConfig } from "@next/env";

async function main() {
  loadEnvConfig(process.cwd());
  const { getDb } = await import("../src/lib/db");
  const result = getDb().prepare("DELETE FROM login_attempts WHERE success=0").run();

  console.log(`Acesso liberado: ${result.changes} tentativa(s) malsucedida(s) removida(s).`);
}

void main();
