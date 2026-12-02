import { loadEnvConfig } from "@next/env";

type PluggyWebhook = {
  id: string;
  url: string;
  event: string;
  disabledAt?: string | null;
};

const events = [
  "item/created",
  "item/updated",
  "item/error",
  "item/deleted",
  "transactions/created",
  "transactions/updated",
  "transactions/deleted"
] as const;

async function main() {
  loadEnvConfig(process.cwd());
  const [{ pluggyFetch }, { isPublicHttpsUrl }] = await Promise.all([
    import("../src/integrations/pluggy/client"),
    import("../src/integrations/pluggy/config")
  ]);

  const baseUrl = process.env.PUBLIC_BASE_URL?.replace(/\/$/, "");
  const secret = process.env.PLUGGY_WEBHOOK_SECRET;
  if (!baseUrl || !isPublicHttpsUrl(baseUrl)) {
    throw new Error("PUBLIC_BASE_URL precisa ser uma URL HTTPS pública");
  }
  if (!secret) throw new Error("PLUGGY_WEBHOOK_SECRET não configurado");

  const url = `${baseUrl}/api/webhooks/pluggy`;
  const page = await pluggyFetch<{ results?: PluggyWebhook[] }>("/webhooks");
  const existing = page.results || [];

  for (const event of events) {
    const current = existing.find((webhook) => webhook.url === url && webhook.event === event);
    const body = JSON.stringify({
      url,
      event,
      headers: { "X-Pluggy-Webhook-Secret": secret },
      ...(current ? { enabled: true } : {})
    });

    if (current) {
      await pluggyFetch(`/webhooks/${encodeURIComponent(current.id)}`, { method: "PATCH", body });
      console.log(`${event}: atualizado`);
    } else {
      await pluggyFetch("/webhooks", { method: "POST", body });
      console.log(`${event}: criado`);
    }
  }
}

main().catch((error) => {
  console.error(`Configuração dos webhooks falhou: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
