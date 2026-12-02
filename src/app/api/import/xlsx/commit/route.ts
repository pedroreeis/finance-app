import { NextRequest, NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/auth";
import { commitWorkbook } from "@/integrations/xlsx/importer";

export async function POST(request: NextRequest) {
  if (!(await isAuthenticated())) return NextResponse.json({ error: "Não autorizado" }, { status: 401 });
  const body = await request.json();
  try {
    return NextResponse.json(commitWorkbook(String(body.token || "")));
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Falha na importação" }, { status: 400 });
  }
}
