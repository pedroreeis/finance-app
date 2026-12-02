import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { isAuthenticated } from "@/lib/auth";
import { getDb } from "@/lib/db";

const tables = [
  "settings",
  "institutions",
  "pluggy_items",
  "financial_accounts",
  "categories",
  "payment_methods",
  "category_rules",
  "transactions",
  "credit_card_bills",
  "payables",
  "recurring_payables",
  "budgets",
  "manual_entries",
  "sync_runs",
  "reconciliation_links",
  "activity_log"
];

export async function GET(request: NextRequest) {
  if (!(await isAuthenticated())) return NextResponse.json({ error: "Não autorizado" }, { status: 401 });
  const format = request.nextUrl.searchParams.get("format") || "json";
  const db = getDb();
  const headers = { "Cache-Control": "private, no-store", "Content-Disposition": "attachment" };
  if (format === "json") {
    const data = Object.fromEntries(tables.map((table) => [table, db.prepare(`SELECT * FROM ${table}`).all()]));
    return new NextResponse(JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), data }, null, 2), {
      headers: { ...headers, "Content-Type": "application/json", "Content-Disposition": 'attachment; filename="financas-backup.json"' }
    });
  }
  if (format === "csv") {
    const table = request.nextUrl.searchParams.get("table") || "transactions";
    if (!tables.includes(table)) return NextResponse.json({ error: "Tabela inválida" }, { status: 400 });
    const rows = db.prepare(`SELECT * FROM ${table}`).all() as Array<Record<string, unknown>>;
    const columns = rows[0] ? Object.keys(rows[0]) : [];
    const escape = (value: unknown) => `"${String(value ?? "").replaceAll('"', '""')}"`;
    const csv = [columns.map(escape).join(","), ...rows.map((row) => columns.map((column) => escape(row[column])).join(","))].join("\r\n");
    return new NextResponse(csv, {
      headers: { ...headers, "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${table}.csv"` }
    });
  }
  if (format === "xlsx") {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = "Finança Clara";
    workbook.created = new Date();
    const exports: Array<[string, string, string]> = [
      ["Transações", "transactions", "SELECT date Data,description Descrição,amount_cents/100.0 Valor,status Status,source Origem FROM transactions WHERE deleted_at IS NULL ORDER BY date DESC"],
      ["Contas a Pagar", "payables", "SELECT due_date Vencimento,name Conta,amount_cents/100.0 Valor,paid_amount_cents/100.0 Pago,status Status,notes Observações FROM payables WHERE archived_at IS NULL ORDER BY due_date DESC"],
      ["Categorias", "categories", "SELECT name Categoria,color Cor,is_essential Essencial FROM categories WHERE archived_at IS NULL ORDER BY name"],
      ["Orçamentos", "budgets", "SELECT month Mês,amount_cents/100.0 Valor,category_id Categoria FROM budgets ORDER BY month DESC"]
    ];
    for (const [sheetName, , sql] of exports) {
      const rows = db.prepare(sql).all() as Array<Record<string, unknown>>;
      const sheet = workbook.addWorksheet(sheetName);
      const keys = rows[0] ? Object.keys(rows[0]) : [];
      sheet.columns = keys.map((column) => ({ header: column, key: column, width: Math.min(36, Math.max(14, column.length + 4)) }));
      sheet.addRows(rows);
      sheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
      sheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF163D35" } };
      sheet.views = [{ state: "frozen", ySplit: 1 }];
      sheet.autoFilter = keys.length ? { from: { row: 1, column: 1 }, to: { row: Math.max(1, rows.length + 1), column: keys.length } } : undefined;
    }
    const output = await workbook.xlsx.writeBuffer();
    return new NextResponse(Buffer.from(output), {
      headers: {
        ...headers,
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": 'attachment; filename="financas-consolidado.xlsx"'
      }
    });
  }
  return NextResponse.json({ error: "Formato inválido" }, { status: 400 });
}
