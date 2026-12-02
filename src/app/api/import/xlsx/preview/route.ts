import { NextRequest, NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/auth";
import { previewWorkbook } from "@/integrations/xlsx/importer";

export async function POST(request: NextRequest) {
  if (!(await isAuthenticated())) return NextResponse.json({ error: "Não autorizado" }, { status: 401 });
  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File) || !file.name.toLowerCase().endsWith(".xlsx")) {
    return NextResponse.json({ error: "Selecione um arquivo XLSX." }, { status: 400 });
  }
  try {
    return NextResponse.json(await previewWorkbook(Buffer.from(await file.arrayBuffer()), file.name));
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Falha ao ler a planilha" }, { status: 400 });
  }
}
