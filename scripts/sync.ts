import { syncAllItems } from "../src/integrations/pluggy/sync";

async function main() {
  const results = await syncAllItems();
  console.log(JSON.stringify(results, null, 2));
  if (results.some((result) => result.status === "FAILED")) process.exitCode = 1;
}

void main().catch((error) => {
  console.error(`Sincronização falhou: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
