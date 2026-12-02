import { timingSafeEqual } from "node:crypto";
import { after, NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { id } from "@/lib/id";
import { syncItem } from "@/integrations/pluggy/sync";

function validSecret(received: string | null) {
  const configured = process.env.PLUGGY_WEBHOOK_SECRET;
  if (!configured || !received || configured.length !== received.length) return false;
  return timingSafeEqual(Buffer.from(configured), Buffer.from(received));
}

export async function POST(request: NextRequest) {
  if (!validSecret(request.headers.get("x-pluggy-webhook-secret"))) {
    return NextResponse.json({ error: "Não autorizado" }, { status: 401 });
  }
  const payload = await request.json();
  const eventId = String(payload.eventId || "");
  const event = String(payload.event || "");
  if (!eventId || !event) return NextResponse.json({ error: "Evento inválido" }, { status: 400 });
  const db = getDb();
  const inserted = db
    .prepare("INSERT OR IGNORE INTO webhook_events (event_id,event_type,item_external_id,payload) VALUES (?,?,?,?)")
    .run(eventId, event, payload.itemId || null, JSON.stringify(payload));
  if (!inserted.changes) return NextResponse.json({ ok: true, duplicate: true });
  if (event === "item/created" && payload.itemId) {
    db.prepare(
      "INSERT OR IGNORE INTO pluggy_items (id,external_id,display_name,status) VALUES (?,?,?,'PENDING')"
    ).run(id(), String(payload.itemId), `Conexão ${String(payload.itemId).slice(0, 8)}`);
  }
  if (event === "item/error" && payload.itemId) {
    const errorCode = payload.error?.code || payload.error?.codeDescription || "ITEM_ERROR";
    const errorMessage = payload.error?.message || payload.error?.description || "A instituição informou um erro de conexão.";
    db.prepare(
      "UPDATE pluggy_items SET status='ERROR',error_code=?,error_message=?,updated_at=CURRENT_TIMESTAMP WHERE external_id=?"
    ).run(String(errorCode), String(errorMessage).slice(0, 1000), String(payload.itemId));
    db.prepare("INSERT INTO review_items (id,type,entity_type,entity_id,title,details) VALUES (?,?,?,?,?,?)").run(
      id(),
      "SYNC_FAILURE",
      "PLUGGY_ITEM",
      String(payload.itemId),
      "Falha na conexão bancária",
      `${errorCode}: ${errorMessage}`
    );
  }
  if (event === "item/deleted" && payload.itemId) {
    db.transaction(() => {
      const item = db.prepare("SELECT id FROM pluggy_items WHERE external_id=?").get(String(payload.itemId)) as
        | { id: string }
        | undefined;
      if (!item) return;
      db.prepare(
        "UPDATE pluggy_items SET status='ARCHIVED',archived_at=COALESCE(archived_at,CURRENT_TIMESTAMP),updated_at=CURRENT_TIMESTAMP WHERE id=?"
      ).run(item.id);
      db.prepare(
        "UPDATE financial_accounts SET archived_at=COALESCE(archived_at,CURRENT_TIMESTAMP),updated_at=CURRENT_TIMESTAMP WHERE item_id=?"
      ).run(item.id);
    })();
  }
  if (event === "transactions/deleted" && Array.isArray(payload.transactionIds)) {
    const mark = db.prepare("UPDATE transactions SET deleted_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE external_id=?");
    db.transaction(() => payload.transactionIds.forEach((transactionId: string) => mark.run(transactionId)))();
  }
  if (payload.itemId && ["item/created", "item/updated", "transactions/created", "transactions/updated", "transactions/deleted"].includes(event)) {
    after(async () => {
      try {
        await syncItem(String(payload.itemId));
        getDb().prepare("UPDATE webhook_events SET processed_at=CURRENT_TIMESTAMP,status='PROCESSED' WHERE event_id=?").run(eventId);
      } catch (error) {
        getDb().prepare("UPDATE webhook_events SET processed_at=CURRENT_TIMESTAMP,status='FAILED',error_message=? WHERE event_id=?").run(
          error instanceof Error ? error.message.slice(0, 1000) : "Erro desconhecido",
          eventId
        );
      }
    });
  } else {
    db.prepare("UPDATE webhook_events SET processed_at=CURRENT_TIMESTAMP,status='PROCESSED' WHERE event_id=?").run(eventId);
  }
  return NextResponse.json({ ok: true }, { status: 202 });
}
