import { NextRequest, NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { id } from "@/lib/id";
import { syncItem } from "@/integrations/pluggy/sync";

export async function POST(request: NextRequest) {
  if (!(await isAuthenticated())) return NextResponse.json({ error: "Não autorizado" }, { status: 401 });
  const body = await request.json();
  const item = body.item || body;
  const externalId = String(item.itemId || item.id || "");
  if (!externalId) return NextResponse.json({ error: "itemId obrigatório" }, { status: 400 });
  getDb()
    .prepare(
      "INSERT INTO pluggy_items (id,external_id,display_name,status) VALUES (?,?,?,'PENDING') ON CONFLICT(external_id) DO UPDATE SET archived_at=NULL,status='PENDING',updated_at=CURRENT_TIMESTAMP"
    )
    .run(id(), externalId, item.connector?.name || `Conexão ${externalId.slice(0, 8)}`);
  try {
    const result = await syncItem(externalId);
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return NextResponse.json({ saved: true, error: error instanceof Error ? error.message : "Falha na sincronização" }, { status: 202 });
  }
}
