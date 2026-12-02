import { createHash, randomUUID } from "node:crypto";
import ExcelJS from "exceljs";
import { normalizeText, transactionFingerprint } from "@/domain/normalize";
import { getDb } from "@/lib/db";
import { id } from "@/lib/id";
import { ensureManualAccount } from "@/lib/manual-account";
import { toCents } from "@/lib/money";

interface ImportEntry {
  date: string;
  description: string;
  category: string;
  paymentMethod: string;
  fixed: boolean;
  notes: string;
  amountCents: number;
}

interface ImportPayable {
  dueDate: string;
  name: string;
  category: string;
  paymentMethod: string;
  fixed: boolean;
  amountCents: number;
  status: "PENDING" | "PAID";
  paymentDate: string | null;
  notes: string;
}

export interface ImportPreview {
  token: string;
  filename: string;
  checksum: string;
  counts: { entries: number; payables: number; categories: number; paymentMethods: number; budgets: number };
  issues: string[];
  sample: { entries: ImportEntry[]; payables: ImportPayable[] };
}

interface StagedImport extends ImportPreview {
  entries: ImportEntry[];
  payables: ImportPayable[];
  categories: string[];
  paymentMethods: string[];
  budget?: { month: string; amountCents: number };
  expiresAt: number;
}

declare global {
  var __xlsxImports: Map<string, StagedImport> | undefined;
}

const cache = () => (global.__xlsxImports ||= new Map());

function key(value: unknown) {
  return normalizeText(String(value || ""));
}

function isoDate(value: unknown): string | null {
  if (value && typeof value === "object" && "result" in value) return isoDate((value as { result: unknown }).result);
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString().slice(0, 10);
  if (typeof value === "number") {
    const parsed = new Date(Math.round((value - 25569) * 86400 * 1000));
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10);
  }
  if (typeof value === "string" && value.trim()) {
    const br = value.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (br) return `${br[3]}-${br[2].padStart(2, "0")}-${br[1].padStart(2, "0")}`;
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10);
  }
  return null;
}

function findSheet(workbook: ExcelJS.Workbook, kind: "overview" | "entries" | "payables" | "settings") {
  const patterns = {
    overview: (name: string) => name.includes("GERAL") || name.startsWith("VIS"),
    entries: (name: string) => name.startsWith("LAN"),
    payables: (name: string) => name.includes("CONTAS") && name.includes("PAGAR"),
    settings: (name: string) => name.startsWith("CONFIG")
  };
  return workbook.worksheets.find((sheet) => patterns[kind](key(sheet.name)));
}

function cellValue(value: ExcelJS.CellValue): unknown {
  if (value && typeof value === "object" && "result" in value) return (value as ExcelJS.CellFormulaValue).result ?? null;
  if (value && typeof value === "object" && "richText" in value) {
    return (value as ExcelJS.CellRichTextValue).richText.map((part) => part.text).join("");
  }
  if (value && typeof value === "object" && "text" in value) return String(value.text || "");
  return value ?? null;
}

function rows(sheet?: ExcelJS.Worksheet) {
  if (!sheet) return [];
  const output: unknown[][] = [];
  sheet.eachRow({ includeEmpty: true }, (row) => {
    const values: unknown[] = [];
    for (let index = 1; index <= sheet.columnCount; index++) values.push(cellValue(row.getCell(index).value));
    output.push(values);
  });
  return output;
}

export async function previewWorkbook(buffer: Buffer, filename: string): Promise<ImportPreview> {
  if (buffer.length > 10 * 1024 * 1024) throw new Error("Arquivo excede o limite de 10 MB");
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as unknown as ExcelJS.Buffer);
  const issues: string[] = [];
  const entryRows = rows(findSheet(workbook, "entries"));
  const payableRows = rows(findSheet(workbook, "payables"));
  const settingRows = rows(findSheet(workbook, "settings"));
  const overviewRows = rows(findSheet(workbook, "overview"));
  if (!entryRows.length) issues.push("Aba Lançamentos não encontrada.");
  if (!payableRows.length) issues.push("Aba Contas a Pagar não encontrada.");
  if (!settingRows.length) issues.push("Aba Configurações não encontrada.");

  const entries: ImportEntry[] = [];
  for (const [index, row] of entryRows.slice(5).entries()) {
    if (![row[0], row[1], row[6]].some((value) => value !== null && value !== "")) continue;
    const date = isoDate(row[0]);
    const description = String(row[1] || "").trim();
    if (!date || !description || row[6] === null) {
      issues.push(`Lançamentos, linha ${index + 6}: data, descrição ou valor inválido.`);
      continue;
    }
    try {
      entries.push({
        date,
        description,
        category: String(row[2] || "Sem categoria").trim(),
        paymentMethod: String(row[3] || "").trim(),
        fixed: key(row[4]) === "SIM",
        notes: String(row[5] || "").trim(),
        amountCents: Math.abs(toCents(row[6] as number | string))
      });
    } catch {
      issues.push(`Lançamentos, linha ${index + 6}: valor inválido.`);
    }
  }

  const payables: ImportPayable[] = [];
  for (const [index, row] of payableRows.slice(5).entries()) {
    if (![row[0], row[1], row[5]].some((value) => value !== null && value !== "")) continue;
    const dueDate = isoDate(row[0]);
    const name = String(row[1] || "").trim();
    if (!dueDate || !name || row[5] === null) {
      issues.push(`Contas a Pagar, linha ${index + 6}: vencimento, conta ou valor inválido.`);
      continue;
    }
    try {
      payables.push({
        dueDate,
        name,
        category: String(row[2] || "Sem categoria").trim(),
        paymentMethod: String(row[3] || "").trim(),
        fixed: key(row[4]) === "SIM",
        amountCents: Math.abs(toCents(row[5] as number | string)),
        status: key(row[6]) === "PAGO" ? "PAID" : "PENDING",
        paymentDate: isoDate(row[7]),
        notes: String(row[8] || "").trim()
      });
    } catch {
      issues.push(`Contas a Pagar, linha ${index + 6}: valor inválido.`);
    }
  }

  const categories = settingRows
    .slice(1)
    .map((row) => String(row[0] || "").trim())
    .filter(Boolean);
  const paymentMethods = settingRows
    .slice(1)
    .map((row) => String(row[1] || "").trim())
    .filter(Boolean);
  let budget: StagedImport["budget"];
  const month = isoDate(overviewRows[2]?.[1]);
  if (month && overviewRows[2]?.[4] != null) {
    try {
      budget = { month: month.slice(0, 7), amountCents: Math.abs(toCents(overviewRows[2][4] as number | string)) };
    } catch {
      issues.push("O orçamento mensal da Visão Geral não pôde ser lido.");
    }
  }
  const token = randomUUID();
  const checksum = createHash("sha256").update(buffer).digest("hex");
  const preview: StagedImport = {
    token,
    filename,
    checksum,
    entries,
    payables,
    categories: [...new Set(categories)],
    paymentMethods: [...new Set(paymentMethods)],
    budget,
    counts: {
      entries: entries.length,
      payables: payables.length,
      categories: new Set(categories).size,
      paymentMethods: new Set(paymentMethods).size,
      budgets: budget ? 1 : 0
    },
    issues,
    sample: { entries: entries.slice(0, 3), payables: payables.slice(0, 3) },
    expiresAt: Date.now() + 15 * 60_000
  };
  for (const [stagedToken, staged] of cache()) if (staged.expiresAt < Date.now()) cache().delete(stagedToken);
  cache().set(token, preview);
  const { expiresAt: _expiresAt, entries: _entries, payables: _payables, categories: _categories, paymentMethods: _methods, budget: _budget, ...publicPreview } = preview;
  void _expiresAt;
  void _entries;
  void _payables;
  void _categories;
  void _methods;
  void _budget;
  return publicPreview;
}

function slug(name: string) {
  return normalizeText(name).toLowerCase().replace(/\s+/g, "-");
}

export function commitWorkbook(token: string) {
  const staged = cache().get(token);
  if (!staged || staged.expiresAt < Date.now()) throw new Error("Preview expirado. Selecione o arquivo novamente.");
  if (staged.issues.length) throw new Error("Corrija os problemas do preview antes de importar.");
  const db = getDb();
  const duplicateRun = db.prepare("SELECT id FROM import_runs WHERE checksum=?").get(staged.checksum);
  if (duplicateRun) throw new Error("Este arquivo já foi importado.");
  const accountId = ensureManualAccount();
  const inserted = { entries: 0, payables: 0, categories: 0, paymentMethods: 0, budgets: 0, skipped: 0 };
  db.transaction(() => {
    for (const name of staged.categories) {
      const result = db
        .prepare("INSERT OR IGNORE INTO categories (id,name,slug,color,icon) VALUES (?,?,?,?,?)")
        .run(id(), name, slug(name), "#64748b", "circle");
      inserted.categories += result.changes;
    }
    for (const name of staged.paymentMethods) {
      const result = db.prepare("INSERT OR IGNORE INTO payment_methods (id,name) VALUES (?,?)").run(id(), name);
      inserted.paymentMethods += result.changes;
    }
    const category = db.prepare("SELECT id FROM categories WHERE slug=?");
    const method = db.prepare("SELECT id FROM payment_methods WHERE name=?");
    for (const entry of staged.entries) {
      const amountCents = -Math.abs(entry.amountCents);
      const fingerprint = transactionFingerprint({ accountId, date: entry.date, amountCents, description: entry.description });
      if (db.prepare("SELECT 1 FROM transactions WHERE account_id=? AND fingerprint=? AND deleted_at IS NULL").get(accountId, fingerprint)) {
        inserted.skipped++;
        continue;
      }
      const transactionId = id();
      const categoryId = (category.get(slug(entry.category)) as { id: string } | undefined)?.id || "cat-sem-categoria";
      const similar = (db
        .prepare("SELECT id,description FROM transactions WHERE date=? AND amount_cents=? AND account_id!=? AND deleted_at IS NULL")
        .all(entry.date, amountCents, accountId) as Array<{ id: string; description: string }>).find(
        (candidate) => normalizeText(candidate.description) === normalizeText(entry.description)
      );
      db.prepare(
        `INSERT INTO transactions (id,account_id,category_id,date,description,amount_cents,raw_amount_cents,currency_code,type,status,notes,classification,reconciliation_status,fingerprint,source)
         VALUES (?,?,?,?,?,?,?,'BRL','DEBIT','POSTED',?,?,?,?, 'XLSX')`
      ).run(
        transactionId,
        accountId,
        categoryId,
        entry.date,
        entry.description,
        amountCents,
        amountCents,
        entry.notes || null,
        similar ? "POSSIBLE_DUPLICATE" : "REGULAR",
        similar ? "REVIEW" : "NONE",
        fingerprint
      );
      const paymentMethodId = (method.get(entry.paymentMethod) as { id: string } | undefined)?.id || null;
      db.prepare("INSERT INTO manual_entries (id,transaction_id,payment_method_id,is_fixed,notes) VALUES (?,?,?,?,?)").run(
        id(),
        transactionId,
        paymentMethodId,
        entry.fixed ? 1 : 0,
        entry.notes || null
      );
      if (similar) {
        db.prepare("INSERT INTO review_items (id,type,entity_type,entity_id,title,details) VALUES (?,?,?,?,?,?)").run(
          id(),
          "POSSIBLE_DUPLICATE",
          "TRANSACTION",
          transactionId,
          "Lançamento da planilha pode duplicar uma transação bancária",
          `Mesmo dia, valor e descrição da transação ${similar.id}`
        );
      }
      inserted.entries++;
    }
    for (const [index, payable] of staged.payables.entries()) {
      const existing = db
        .prepare("SELECT 1 FROM payables WHERE due_date=? AND amount_cents=? AND upper(name)=upper(?) AND archived_at IS NULL")
        .get(payable.dueDate, payable.amountCents, payable.name);
      if (existing) {
        inserted.skipped++;
        continue;
      }
      const categoryId = (category.get(slug(payable.category)) as { id: string } | undefined)?.id || "cat-sem-categoria";
      const paymentMethodId = (method.get(payable.paymentMethod) as { id: string } | undefined)?.id || null;
      db.prepare(
        `INSERT INTO payables (id,name,category_id,payment_method_id,due_date,amount_cents,paid_amount_cents,status,payment_date,notes,is_fixed,source,source_ref)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`
      ).run(
        id(),
        payable.name,
        categoryId,
        paymentMethodId,
        payable.dueDate,
        payable.amountCents,
        payable.status === "PAID" ? payable.amountCents : 0,
        payable.status,
        payable.status === "PAID" ? payable.paymentDate || payable.dueDate : null,
        payable.notes || null,
        payable.fixed ? 1 : 0,
        "XLSX",
        `xlsx:${staged.checksum}:${index}`
      );
      inserted.payables++;
    }
    if (staged.budget) {
      const existingBudget = db.prepare("SELECT id FROM budgets WHERE month=? AND category_id IS NULL").get(staged.budget.month) as
        | { id: string }
        | undefined;
      if (existingBudget) {
        db.prepare("UPDATE budgets SET amount_cents=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").run(
          staged.budget.amountCents,
          existingBudget.id
        );
      } else {
        db.prepare("INSERT INTO budgets (id,month,category_id,amount_cents) VALUES (?,?,NULL,?)").run(
          id(),
          staged.budget.month,
          staged.budget.amountCents
        );
      }
      inserted.budgets++;
    }
    db.prepare("INSERT INTO import_runs (id,filename,checksum,counts_json) VALUES (?,?,?,?)").run(
      id(),
      staged.filename,
      staged.checksum,
      JSON.stringify(inserted)
    );
  })();
  cache().delete(token);
  return inserted;
}
