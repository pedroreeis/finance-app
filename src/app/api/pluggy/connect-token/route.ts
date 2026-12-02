import { NextRequest, NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/auth";
import { createConnectToken } from "@/integrations/pluggy/client";

export async function POST(request: NextRequest) {
  if (!(await isAuthenticated())) return NextResponse.json({ error: "Não autorizado" }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  try {
    const updatingExistingItem = Boolean(body.itemId);
    return NextResponse.json(await createConnectToken(body.itemId, updatingExistingItem));
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Falha ao criar token" }, { status: 502 });
  }
}
