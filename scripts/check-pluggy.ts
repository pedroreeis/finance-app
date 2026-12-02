import { loadEnvConfig } from "@next/env";

async function main() {
  loadEnvConfig(process.cwd());
  const [{ createConnectToken, pluggyFetch }, { isPublicHttpsUrl }] = await Promise.all([
    import("../src/integrations/pluggy/client"),
    import("../src/integrations/pluggy/config")
  ]);

  const connector = await pluggyFetch<{ id: number; name: string; health?: { status?: string } }>("/connectors/200");
  const token = await createConnectToken();

  console.log(`Credenciais e Connect Token: ${token.accessToken ? "OK" : "FALHA"}`);
  console.log(`Conector ${connector.name} (${connector.id}): ${connector.health?.status || "status indisponível"}`);
  console.log(`Retorno OAuth HTTPS: ${isPublicHttpsUrl(process.env.PUBLIC_BASE_URL) ? "OK" : "PENDENTE"}`);
}

main().catch((error) => {
  console.error(`Diagnóstico Pluggy falhou: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
