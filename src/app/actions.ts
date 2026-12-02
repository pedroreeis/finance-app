"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { id } from "@/lib/id";
import { toCents } from "@/lib/money";
import { ensureManualAccount } from "@/lib/manual-account";
import { normalizeText, transactionFingerprint } from "@/domain/normalize";
import { merchantRuleToken } from "@/domain/categorization";
import { syncItem } from "@/integrations/pluggy/sync";

const text = z.string().trim().min(1);

function audit(
  action: string,
  entityType: string,
  entityId: string,
  before?: unknown,
  after?: unknown
) {
  getDb()
    .prepare(
      "INSERT INTO activity_log (id,action,entity_type,entity_id,before_json,after_json) VALUES (?,?,?,?,?,?)"
    )
    .run(
      id(),
      action,
      entityType,
      entityId,
      before ? JSON.stringify(before) : null,
      after ? JSON.stringify(after) : null
    );
}

export async function createPayable(formData: FormData) {
  await requireAuth();
  const input = z
    .object({
      name: text,
      dueDate: z.string().date(),
      amount: text,
      categoryId: z.string().optional(),
      paymentMethodId: z.string().optional(),
      notes: z.string().optional(),
      fixed: z.string().optional()
    })
    .parse(Object.fromEntries(formData));
  const entityId = id();
  getDb()
    .prepare(
      `INSERT INTO payables (id,name,due_date,amount_cents,category_id,payment_method_id,notes,is_fixed,status)
       VALUES (?,?,?,?,?,?,?,?,'PENDING')`
    )
    .run(
      entityId,
      input.name,
      input.dueDate,
      toCents(input.amount),
      input.categoryId || null,
      input.paymentMethodId || null,
      input.notes || null,
      input.fixed ? 1 : 0
    );
  audit("PAYABLE_CREATED", "PAYABLE", entityId, undefined, input);
  revalidatePath("/contas-a-pagar");
  revalidatePath("/dashboard");
}

export async function updatePayableStatus(formData: FormData) {
  await requireAuth();
  const input = z
    .object({
      id: z.string().uuid(),
      status: z.enum(["PENDING", "PARTIAL", "PAID", "CANCELED"]),
      paidAmount: z.string().optional(),
      paymentDate: z.string().optional()
    })
    .parse(Object.fromEntries(formData));
  const db = getDb();
  const before = db.prepare("SELECT * FROM payables WHERE id=?").get(input.id) as
    | Record<string, any>
    | undefined;
  if (!before) throw new Error("Conta não encontrada");
  const paid =
    input.status === "PAID"
      ? before.amount_cents
      : input.status === "PARTIAL"
        ? toCents(input.paidAmount || "0")
        : 0;
  const date =
    input.status === "PAID" || input.status === "PARTIAL"
      ? input.paymentDate || new Date().toISOString().slice(0, 10)
      : null;
  db.prepare(
    "UPDATE payables SET status=?,paid_amount_cents=?,payment_date=?,updated_at=CURRENT_TIMESTAMP WHERE id=?"
  ).run(input.status, paid, date, input.id);
  audit("PAYABLE_STATUS_CHANGED", "PAYABLE", input.id, before, {
    status: input.status,
    paid,
    date
  });
  revalidatePath("/contas-a-pagar");
  revalidatePath("/dashboard");
}

export async function createManualTransaction(formData: FormData) {
  await requireAuth();
  const input = z
    .object({
      date: z.string().date(),
      description: text,
      amount: text,
      direction: z.enum(["expense", "income"]),
      categoryId: z.string().optional(),
      paymentMethodId: z.string().optional(),
      notes: z.string().optional(),
      fixed: z.string().optional()
    })
    .parse(Object.fromEntries(formData));
  const db = getDb();
  const accountId = ensureManualAccount();
  const transactionId = id();
  const absolute = Math.abs(toCents(input.amount));
  const amountCents = input.direction === "expense" ? -absolute : absolute;
  const fingerprint = transactionFingerprint({
    accountId,
    date: input.date,
    amountCents,
    description: input.description
  });
  const similar = (
    db
      .prepare(
        "SELECT id,description FROM transactions WHERE date=? AND amount_cents=? AND account_id!=? AND deleted_at IS NULL"
      )
      .all(input.date, amountCents, accountId) as Array<{ id: string; description: string }>
  ).find((candidate) => normalizeText(candidate.description) === normalizeText(input.description));
  db.transaction(() => {
    db.prepare(
      `INSERT INTO transactions (id,account_id,category_id,date,description,amount_cents,raw_amount_cents,currency_code,type,status,classification,fingerprint,source,notes)
       VALUES (?,?,?,?,?,?,?,?,?,'POSTED',?,?,'MANUAL',?)`
    ).run(
      transactionId,
      accountId,
      input.categoryId || null,
      input.date,
      input.description,
      amountCents,
      amountCents,
      "BRL",
      input.direction === "expense" ? "DEBIT" : "CREDIT",
      similar ? "POSSIBLE_DUPLICATE" : "REGULAR",
      fingerprint,
      input.notes || null
    );
    db.prepare(
      "INSERT INTO manual_entries (id,transaction_id,payment_method_id,is_fixed,notes) VALUES (?,?,?,?,?)"
    ).run(
      id(),
      transactionId,
      input.paymentMethodId || null,
      input.fixed ? 1 : 0,
      input.notes || null
    );
    if (similar) {
      db.prepare("UPDATE transactions SET reconciliation_status='REVIEW' WHERE id=?").run(
        transactionId
      );
      db.prepare(
        "INSERT INTO review_items (id,type,entity_type,entity_id,title,details) VALUES (?,?,?,?,?,?)"
      ).run(
        id(),
        "POSSIBLE_DUPLICATE",
        "TRANSACTION",
        transactionId,
        "Lançamento manual pode duplicar uma transação bancária",
        `Mesmo dia, valor e descrição da transação ${similar.id}`
      );
    }
  })();
  audit("MANUAL_TRANSACTION_CREATED", "TRANSACTION", transactionId, undefined, input);
  revalidatePath("/transacoes");
  revalidatePath("/dashboard");
}

export async function recategorizeTransaction(formData: FormData) {
  await requireAuth();
  const input = z
    .object({
      transactionId: z.string(),
      categoryId: z.string(),
      createRule: z.string().optional()
    })
    .parse(Object.fromEntries(formData));
  const db = getDb();
  const before = db
    .prepare("SELECT id,description,manual_category_id FROM transactions WHERE id=?")
    .get(input.transactionId) as
    | { id: string; description: string; manual_category_id: string | null }
    | undefined;
  if (!before) throw new Error("Transação não encontrada");
  db.transaction(() => {
    db.prepare(
      "UPDATE transactions SET manual_category_id=?,updated_at=CURRENT_TIMESTAMP WHERE id=?"
    ).run(input.categoryId, input.transactionId);
    if (input.createRule) {
      const merchant = merchantRuleToken(before.description);
      if (merchant) {
        db.prepare(
          "INSERT INTO category_rules (id,name,category_id,priority,enabled,matcher_json) VALUES (?,?,?,?,1,?)"
        ).run(
          id(),
          `Descrição contém ${merchant}`,
          input.categoryId,
          200,
          JSON.stringify({ contains: merchant })
        );
        const candidates = db
          .prepare(
            "SELECT id,description FROM transactions WHERE manual_category_id IS NULL AND deleted_at IS NULL"
          )
          .all() as Array<{ id: string; description: string }>;
        const updateSimilar = db.prepare(
          "UPDATE transactions SET category_id=?,updated_at=CURRENT_TIMESTAMP WHERE id=?"
        );
        for (const candidate of candidates) {
          if (normalizeText(candidate.description).includes(merchant))
            updateSimilar.run(input.categoryId, candidate.id);
        }
      }
    }
  })();
  audit("TRANSACTION_RECATEGORIZED", "TRANSACTION", input.transactionId, before, {
    categoryId: input.categoryId
  });
  revalidatePath("/transacoes");
  revalidatePath("/dashboard");
}

export async function classifyTransaction(formData: FormData) {
  await requireAuth();
  const input = z
    .object({
      transactionId: z.string(),
      classification: z.enum(["REGULAR", "OWN_TRANSFER", "CARD_PAYMENT"])
    })
    .parse(Object.fromEntries(formData));
  const db = getDb();
  const before = db
    .prepare("SELECT classification FROM transactions WHERE id=?")
    .get(input.transactionId);
  db.prepare(
    "UPDATE transactions SET classification=?,reconciliation_status='MANUAL',updated_at=CURRENT_TIMESTAMP WHERE id=?"
  ).run(input.classification, input.transactionId);
  audit("TRANSACTION_CLASSIFIED", "TRANSACTION", input.transactionId, before, input);
  revalidatePath("/transacoes");
  revalidatePath("/dashboard");
}

export async function updateTransactionNote(formData: FormData) {
  await requireAuth();
  const input = z
    .object({ transactionId: z.string(), notes: z.string().max(1000) })
    .parse(Object.fromEntries(formData));
  const db = getDb();
  const before = db.prepare("SELECT notes FROM transactions WHERE id=?").get(input.transactionId);
  db.prepare("UPDATE transactions SET notes=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").run(
    input.notes || null,
    input.transactionId
  );
  audit("TRANSACTION_NOTE_CHANGED", "TRANSACTION", input.transactionId, before, {
    notes: input.notes
  });
  revalidatePath("/transacoes");
}

export async function deleteManualTransaction(formData: FormData) {
  await requireAuth();
  const transactionId = z.string().parse(formData.get("transactionId"));
  const db = getDb();
  const row = db.prepare("SELECT source FROM transactions WHERE id=?").get(transactionId) as
    | { source: string }
    | undefined;
  if (row?.source !== "MANUAL") throw new Error("Somente lançamentos manuais podem ser excluídos");
  db.prepare("UPDATE transactions SET deleted_at=CURRENT_TIMESTAMP WHERE id=?").run(transactionId);
  audit("MANUAL_TRANSACTION_DELETED", "TRANSACTION", transactionId);
  revalidatePath("/transacoes");
  revalidatePath("/dashboard");
}

export async function saveBudget(formData: FormData) {
  await requireAuth();
  const input = z
    .object({
      month: z.string().regex(/^\d{4}-\d{2}$/),
      amount: text,
      categoryId: z.string().optional()
    })
    .parse(Object.fromEntries(formData));
  const db = getDb();
  const existing = db
    .prepare("SELECT id FROM budgets WHERE month=? AND category_id IS ?")
    .get(input.month, input.categoryId || null) as { id: string } | undefined;
  if (existing) {
    db.prepare("UPDATE budgets SET amount_cents=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").run(
      toCents(input.amount),
      existing.id
    );
  } else {
    db.prepare("INSERT INTO budgets (id,month,category_id,amount_cents) VALUES (?,?,?,?)").run(
      id(),
      input.month,
      input.categoryId || null,
      toCents(input.amount)
    );
  }
  revalidatePath("/orcamentos");
  revalidatePath("/dashboard");
}

export async function createRecurringPayable(formData: FormData) {
  await requireAuth();
  const input = z
    .object({
      name: text,
      expectedAmount: text,
      dueDay: z.coerce.number().int().min(1).max(31),
      categoryId: z.string().optional(),
      paymentMethodId: z.string().optional(),
      notes: z.string().optional()
    })
    .parse(Object.fromEntries(formData));
  getDb()
    .prepare(
      `INSERT INTO recurring_payables (id,name,category_id,payment_method_id,expected_amount_cents,due_day,notes,active)
       VALUES (?,?,?,?,?,?,?,1)`
    )
    .run(
      id(),
      input.name,
      input.categoryId || null,
      input.paymentMethodId || null,
      toCents(input.expectedAmount),
      input.dueDay,
      input.notes || null
    );
  revalidatePath("/contas-a-pagar");
}

export async function toggleRecurringPayable(formData: FormData) {
  await requireAuth();
  const recurringId = text.parse(formData.get("id"));
  getDb()
    .prepare(
      "UPDATE recurring_payables SET active=CASE active WHEN 1 THEN 0 ELSE 1 END,updated_at=CURRENT_TIMESTAMP WHERE id=?"
    )
    .run(recurringId);
  revalidatePath("/contas-a-pagar");
}

export async function addPluggyItem(formData: FormData) {
  await requireAuth();
  const externalId = text.parse(formData.get("itemId"));
  getDb()
    .prepare(
      "INSERT INTO pluggy_items (id,external_id,display_name,status) VALUES (?,?,?,'PENDING') ON CONFLICT(external_id) DO UPDATE SET archived_at=NULL,status='PENDING',updated_at=CURRENT_TIMESTAMP"
    )
    .run(id(), externalId, `Conexão ${externalId.slice(0, 8)}`);
  revalidatePath("/conexoes");
}

export async function syncPluggyItem(formData: FormData) {
  await requireAuth();
  const externalId = text.parse(formData.get("itemId"));
  await syncItem(externalId);
  revalidatePath("/conexoes");
  revalidatePath("/contas");
  revalidatePath("/dashboard");
}

export async function removeLocalItem(formData: FormData) {
  await requireAuth();
  const externalId = text.parse(formData.get("itemId"));
  getDb()
    .prepare(
      "UPDATE pluggy_items SET archived_at=CURRENT_TIMESTAMP,status='ARCHIVED' WHERE external_id=?"
    )
    .run(externalId);
  audit("LOCAL_ITEM_REMOVED", "PLUGGY_ITEM", externalId);
  revalidatePath("/conexoes");
  revalidatePath("/contas");
}

export async function createCategory(formData: FormData) {
  await requireAuth();
  const input = z
    .object({
      name: text,
      color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
      essential: z.string().optional()
    })
    .parse(Object.fromEntries(formData));
  const slug = normalizeText(input.name).toLowerCase().replace(/\s+/g, "-");
  getDb()
    .prepare("INSERT INTO categories (id,name,slug,color,icon,is_essential) VALUES (?,?,?,?,?,?)")
    .run(id(), input.name, slug, input.color, "circle", input.essential ? 1 : 0);
  revalidatePath("/configuracoes");
}

export async function updateCategory(formData: FormData) {
  await requireAuth();
  const input = z
    .object({
      id: text,
      name: text,
      color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
      essential: z.string().optional(),
      archived: z.string().optional()
    })
    .parse(Object.fromEntries(formData));
  if (input.id === "cat-sem-categoria" && input.archived)
    throw new Error("Sem categoria não pode ser arquivada");
  getDb()
    .prepare(
      "UPDATE categories SET name=?,color=?,is_essential=?,archived_at=?,updated_at=CURRENT_TIMESTAMP WHERE id=?"
    )
    .run(
      input.name,
      input.color,
      input.essential ? 1 : 0,
      input.archived ? new Date().toISOString() : null,
      input.id
    );
  revalidatePath("/configuracoes");
}

export async function createCategoryRule(formData: FormData) {
  await requireAuth();
  const input = z
    .object({
      name: text,
      categoryId: text,
      field: z.enum(["contains", "startsWith", "regex"]),
      value: text,
      priority: z.coerce.number().int().min(0).max(1000)
    })
    .parse(Object.fromEntries(formData));
  getDb()
    .prepare(
      "INSERT INTO category_rules (id,name,category_id,priority,matcher_json) VALUES (?,?,?,?,?)"
    )
    .run(
      id(),
      input.name,
      input.categoryId,
      input.priority,
      JSON.stringify({ [input.field]: input.value })
    );
  revalidatePath("/configuracoes");
}

export async function toggleRule(formData: FormData) {
  await requireAuth();
  const ruleId = text.parse(formData.get("ruleId"));
  getDb()
    .prepare(
      "UPDATE category_rules SET enabled=CASE enabled WHEN 1 THEN 0 ELSE 1 END,updated_at=CURRENT_TIMESTAMP WHERE id=?"
    )
    .run(ruleId);
  revalidatePath("/configuracoes");
}

export async function updateCategoryRule(formData: FormData) {
  await requireAuth();
  const input = z
    .object({
      id: text,
      name: text,
      categoryId: text,
      field: z.enum(["contains", "startsWith", "regex"]),
      value: text,
      priority: z.coerce.number().int().min(0).max(1000)
    })
    .parse(Object.fromEntries(formData));
  getDb()
    .prepare(
      "UPDATE category_rules SET name=?,category_id=?,priority=?,matcher_json=?,updated_at=CURRENT_TIMESTAMP WHERE id=?"
    )
    .run(
      input.name,
      input.categoryId,
      input.priority,
      JSON.stringify({ [input.field]: input.value }),
      input.id
    );
  revalidatePath("/configuracoes");
}

export async function createPaymentMethod(formData: FormData) {
  await requireAuth();
  const name = text.parse(formData.get("name"));
  getDb().prepare("INSERT INTO payment_methods (id,name) VALUES (?,?)").run(id(), name);
  revalidatePath("/configuracoes");
}

export async function togglePaymentMethod(formData: FormData) {
  await requireAuth();
  const methodId = text.parse(formData.get("id"));
  getDb()
    .prepare(
      "UPDATE payment_methods SET archived_at=CASE WHEN archived_at IS NULL THEN CURRENT_TIMESTAMP ELSE NULL END WHERE id=?"
    )
    .run(methodId);
  revalidatePath("/configuracoes");
}

export async function saveSettings(formData: FormData) {
  await requireAuth();
  const input = z
    .object({
      locale: text,
      currency: z.string().length(3),
      timezone: text,
      cardWarning: z.coerce.number().min(0).max(1),
      cardCritical: z.coerce.number().min(0).max(1)
    })
    .parse(Object.fromEntries(formData));
  if (input.cardWarning >= input.cardCritical)
    throw new Error("O nível de atenção deve ser menor que o crítico");
  const db = getDb();
  const save = db.prepare(
    "INSERT INTO settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=CURRENT_TIMESTAMP"
  );
  db.transaction(() => {
    save.run("locale", input.locale);
    save.run("currency", input.currency.toUpperCase());
    save.run("timezone", input.timezone);
    save.run("card_warning", String(input.cardWarning));
    save.run("card_critical", String(input.cardCritical));
  })();
  revalidatePath("/configuracoes");
  revalidatePath("/recomendacoes");
}

export async function resolveReviewItem(formData: FormData) {
  await requireAuth();
  const input = z
    .object({ id: text, decision: z.enum(["CONFIRMED", "KEEP_SEPARATE", "DISMISSED"]) })
    .parse(Object.fromEntries(formData));
  const db = getDb();
  const review = db
    .prepare("SELECT type,entity_type,entity_id FROM review_items WHERE id=?")
    .get(input.id) as { type: string; entity_type: string; entity_id: string } | undefined;
  db.transaction(() => {
    if (review?.type === "POSSIBLE_DUPLICATE" && review.entity_type === "TRANSACTION") {
      if (input.decision === "CONFIRMED") {
        db.prepare(
          "UPDATE transactions SET deleted_at=CURRENT_TIMESTAMP,reconciliation_status='CONFIRMED' WHERE id=?"
        ).run(review.entity_id);
      } else if (input.decision === "KEEP_SEPARATE") {
        db.prepare(
          "UPDATE transactions SET classification='REGULAR',reconciliation_status='MANUAL' WHERE id=?"
        ).run(review.entity_id);
      }
    }
    if (review?.type === "POSSIBLE_PAYABLE_PAYMENT" && review.entity_type === "PAYABLE") {
      const link = db
        .prepare(
          "SELECT id,right_id FROM reconciliation_links WHERE left_type='PAYABLE' AND left_id=? AND kind='PAYMENT' AND status='REVIEW' ORDER BY created_at DESC LIMIT 1"
        )
        .get(review.entity_id) as { id: string; right_id: string } | undefined;
      if (link && input.decision === "CONFIRMED") {
        const transaction = db
          .prepare("SELECT date FROM transactions WHERE id=?")
          .get(link.right_id) as { date: string } | undefined;
        db.prepare(
          "UPDATE payables SET status='PAID',paid_amount_cents=amount_cents,payment_date=?,transaction_id=?,updated_at=CURRENT_TIMESTAMP WHERE id=?"
        ).run(
          transaction?.date || new Date().toISOString().slice(0, 10),
          link.right_id,
          review.entity_id
        );
        db.prepare("UPDATE reconciliation_links SET status='CONFIRMED' WHERE id=?").run(link.id);
      } else if (link && input.decision === "KEEP_SEPARATE") {
        db.prepare("UPDATE reconciliation_links SET status='REJECTED' WHERE id=?").run(link.id);
      }
    }
    db.prepare("UPDATE review_items SET status=?,resolved_at=CURRENT_TIMESTAMP WHERE id=?").run(
      input.decision,
      input.id
    );
  })();
  audit("REVIEW_RESOLVED", "REVIEW_ITEM", input.id, undefined, input);
  revalidatePath("/configuracoes");
  revalidatePath("/dashboard");
}

export async function logout() {
  const { cookies } = await import("next/headers");
  (await cookies()).delete("finance_session");
  redirect("/login");
}
