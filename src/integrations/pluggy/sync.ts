import { getDb } from "@/lib/db";
import { id } from "@/lib/id";
import { toCents } from "@/lib/money";
import { heuristicCategory, matchesRule } from "@/domain/categorization";
import {
  normalizePluggyTransaction,
  normalizeText,
  transactionFingerprint
} from "@/domain/normalize";
import { detectCardPayments, detectOwnTransfers, scorePayableBill } from "@/domain/reconciliation";
import { getAccounts, getAllBills, getAllTransactions, getItem } from "./client";

type RuleRow = { category_id: string; matcher_json: string };
type CategoryRow = { id: string; slug: string };

function json(value: unknown) {
  return value === undefined ? null : JSON.stringify(value);
}

function pickCategory(
  db: ReturnType<typeof getDb>,
  input: {
    description: string;
    accountId: string;
    institution?: string;
    operationType?: string;
    amountCents: number;
    transactionType?: string;
  }
) {
  const rules = db
    .prepare(
      "SELECT category_id,matcher_json FROM category_rules WHERE enabled=1 ORDER BY priority DESC,created_at"
    )
    .all() as RuleRow[];
  for (const rule of rules) {
    if (matchesRule(input, JSON.parse(rule.matcher_json))) return rule.category_id;
  }
  const slug = heuristicCategory(input.description) || "sem-categoria";
  return (
    db.prepare("SELECT id,slug FROM categories WHERE slug=?").get(slug) as CategoryRow | undefined
  )?.id;
}

export function refreshAutomaticCategories(db = getDb()) {
  const rows = db
    .prepare(
      `SELECT t.id,t.description,t.account_id accountId,t.amount_cents amountCents,t.operation_type operationType,
     t.type transactionType,COALESCE(i.name,'') institution,t.category_id categoryId
     FROM transactions t JOIN financial_accounts a ON a.id=t.account_id
     LEFT JOIN institutions i ON i.id=a.institution_id
     WHERE t.manual_category_id IS NULL AND t.deleted_at IS NULL`
    )
    .all() as Array<{
    id: string;
    description: string;
    accountId: string;
    amountCents: number;
    operationType?: string;
    transactionType?: string;
    institution: string;
    categoryId: string | null;
  }>;
  const update = db.prepare(
    "UPDATE transactions SET category_id=?,updated_at=CURRENT_TIMESTAMP WHERE id=?"
  );
  let updated = 0;
  db.transaction(() => {
    for (const row of rows) {
      const categoryId = pickCategory(db, row);
      if (!categoryId || categoryId === row.categoryId) continue;
      update.run(categoryId, row.id);
      updated++;
    }
  })();
  return { checked: rows.length, updated };
}

function upsertTransaction(
  db: ReturnType<typeof getDb>,
  raw: Record<string, any>,
  account: { id: string; type: "BANK" | "CREDIT"; institution?: string }
) {
  const tx = normalizePluggyTransaction(raw, account.id, account.type);
  const fingerprint = transactionFingerprint({
    accountId: tx.accountId,
    date: tx.date,
    amountCents: tx.amountCents,
    description: tx.description
  });
  const existing = db
    .prepare(
      "SELECT id FROM transactions WHERE external_id=? OR (account_id=? AND provider_id IS NOT NULL AND provider_id=?) LIMIT 1"
    )
    .get(tx.externalId || "", account.id, raw.providerId || null) as { id: string } | undefined;
  const categoryId = pickCategory(db, {
    description: tx.description,
    accountId: account.id,
    institution: account.institution,
    operationType: tx.operationType,
    amountCents: tx.amountCents,
    transactionType: tx.type
  });
  if (existing) {
    db.prepare(
      `UPDATE transactions SET date=?,description=?,description_raw=?,amount_cents=?,raw_amount_cents=?,currency_code=?,type=?,status=?,operation_type=?,operation_info=?,payment_data=?,credit_card_metadata=?,bill_external_id=?,classification=?,category_id=?,fingerprint=?,external_updated_at=?,updated_at=CURRENT_TIMESTAMP,deleted_at=NULL
       WHERE id=?`
    ).run(
      tx.date,
      tx.description,
      tx.descriptionRaw || null,
      tx.amountCents,
      tx.rawAmountCents,
      raw.currencyCode || "BRL",
      tx.type || null,
      tx.status,
      tx.operationType || null,
      raw.operationTypeAdditionalInfo || null,
      json(tx.paymentData),
      json(tx.creditCardMetadata),
      raw.creditCardMetadata?.billId || null,
      tx.classification,
      categoryId || null,
      fingerprint,
      raw.updatedAt || null,
      existing.id
    );
    return "updated" as const;
  }
  const ambiguous = db
    .prepare(
      "SELECT id FROM transactions WHERE account_id=? AND fingerprint=? AND deleted_at IS NULL LIMIT 1"
    )
    .get(account.id, fingerprint) as { id: string } | undefined;
  const internalId = id();
  db.prepare(
    `INSERT INTO transactions (id,external_id,account_id,category_id,provider_id,provider_code,date,description,description_raw,amount_cents,raw_amount_cents,currency_code,type,status,operation_type,operation_info,payment_data,credit_card_metadata,bill_external_id,classification,reconciliation_status,fingerprint,source,external_created_at,external_updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
  ).run(
    internalId,
    tx.externalId || null,
    account.id,
    categoryId || null,
    raw.providerId || null,
    raw.providerCode || null,
    tx.date,
    tx.description,
    tx.descriptionRaw || null,
    tx.amountCents,
    tx.rawAmountCents,
    raw.currencyCode || "BRL",
    tx.type || null,
    tx.status,
    tx.operationType || null,
    raw.operationTypeAdditionalInfo || null,
    json(tx.paymentData),
    json(tx.creditCardMetadata),
    raw.creditCardMetadata?.billId || null,
    tx.classification,
    ambiguous ? "REVIEW" : "NONE",
    fingerprint,
    "PLUGGY",
    raw.createdAt || null,
    raw.updatedAt || null
  );
  if (ambiguous) {
    db.prepare(
      "INSERT INTO review_items (id,type,entity_type,entity_id,title,details) VALUES (?,?,?,?,?,?)"
    ).run(
      id(),
      "POSSIBLE_DUPLICATE",
      "TRANSACTION",
      internalId,
      "Possível transação duplicada",
      `Lançamento semelhante a ${ambiguous.id}`
    );
  }
  return "created" as const;
}

export function reconcileFinancialData(db = getDb()) {
  const transactions = db
    .prepare(
      `SELECT t.id,t.account_id accountId,a.type accountType,t.date,t.amount_cents amountCents,t.description,t.operation_type operationType
       FROM transactions t JOIN financial_accounts a ON a.id=t.account_id WHERE t.deleted_at IS NULL`
    )
    .all() as Array<any>;
  const matches = [...detectOwnTransfers(transactions), ...detectCardPayments(transactions)];
  const insertLink = db.prepare(
    `INSERT OR IGNORE INTO reconciliation_links (id,left_type,left_id,right_type,right_id,kind,confidence,status,reason)
     VALUES (?,'TRANSACTION',?,'TRANSACTION',?,?,?,?,?)`
  );
  for (const match of matches) {
    const status = match.confidence >= 0.9 ? "CONFIRMED" : "REVIEW";
    insertLink.run(
      id(),
      match.leftId,
      match.rightId,
      match.kind,
      match.confidence,
      status,
      match.reason
    );
    if (status === "CONFIRMED") {
      db.prepare(
        "UPDATE transactions SET classification=?,reconciliation_status='CONFIRMED' WHERE id IN (?,?)"
      ).run(match.kind, match.leftId, match.rightId);
    } else {
      db.prepare(
        "INSERT INTO review_items (id,type,entity_type,entity_id,title,details) VALUES (?,?,?,?,?,?)"
      ).run(
        id(),
        match.kind === "OWN_TRANSFER" ? "UNCERTAIN_TRANSFER" : "UNCERTAIN_CARD_PAYMENT",
        "TRANSACTION",
        match.leftId,
        match.kind === "OWN_TRANSFER"
          ? "Transferência precisa de revisão"
          : "Pagamento de cartão precisa de revisão",
        match.reason
      );
    }
  }
  const importedBills = db
    .prepare(
      `SELECT b.id,b.account_id accountId,b.due_date dueDate,b.total_amount_cents totalAmount,b.status,
       COALESCE(a.marketing_name,a.name) cardName,COALESCE(i.name,'') institution
       FROM credit_card_bills b JOIN financial_accounts a ON a.id=b.account_id
       LEFT JOIN institutions i ON i.id=a.institution_id
       WHERE a.archived_at IS NULL`
    )
    .all() as Array<{
    id: string;
    accountId: string;
    dueDate: string;
    totalAmount: number;
    status: string | null;
    cardName: string;
    institution: string;
  }>;
  const findBillPayment = db.prepare(
    `SELECT date FROM transactions
     WHERE account_id=? AND classification='CARD_PAYMENT' AND amount_cents>0
       AND ABS(amount_cents-?)<=200
       AND date>=date(?,'-15 days') AND date<=date(?,'+10 days')
       AND deleted_at IS NULL
     ORDER BY ABS(amount_cents-?),ABS(julianday(date)-julianday(?)) LIMIT 1`
  );
  const findBankBillPayments = db.prepare(
    `SELECT t.id,t.date,t.description,ABS(t.amount_cents) amount
     FROM transactions t JOIN financial_accounts a ON a.id=t.account_id
     WHERE a.type='BANK' AND t.amount_cents<0 AND t.deleted_at IS NULL
       AND ABS(ABS(t.amount_cents)-?)<=200
       AND t.date>=date(?,'-15 days') AND t.date<=date(?,'+10 days')
     ORDER BY ABS(ABS(t.amount_cents)-?),ABS(julianday(t.date)-julianday(?))`
  );
  const updateBillStatus = db.prepare(
    "UPDATE credit_card_bills SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id=?"
  );
  for (const bill of importedBills) {
    const cardPayment = findBillPayment.get(
      bill.accountId,
      bill.totalAmount,
      bill.dueDate,
      bill.dueDate,
      bill.totalAmount,
      bill.dueDate
    ) as { date: string } | undefined;
    const bankCandidates = findBankBillPayments.all(
      bill.totalAmount,
      bill.dueDate,
      bill.dueDate,
      bill.totalAmount,
      bill.dueDate
    ) as Array<{ id: string; date: string; description: string; amount: number }>;
    const nameTokens = normalizeText(`${bill.institution} ${bill.cardName}`)
      .split(" ")
      .filter((token) => token.length >= 4);
    const bankPayment = bankCandidates.find((candidate) => {
      const description = normalizeText(candidate.description);
      const isPayment = /FATURA|CARTAO|PAGAMENTO|PAGTO|PGTO/.test(description);
      return (
        isPayment &&
        (nameTokens.some((token) => description.includes(token)) || bankCandidates.length === 1)
      );
    });
    if (bankPayment) {
      db.prepare(
        "UPDATE transactions SET classification='CARD_PAYMENT',reconciliation_status='CONFIRMED',updated_at=CURRENT_TIMESTAMP WHERE id=?"
      ).run(bankPayment.id);
    }
    updateBillStatus.run(cardPayment || bankPayment ? "PAID" : bill.status || "PENDING", bill.id);
  }
  const payables = db
    .prepare(
      "SELECT id,name,due_date dueDate,amount_cents amountCents FROM payables WHERE bill_id IS NULL AND status!='CANCELED'"
    )
    .all() as Array<any>;
  const bills = db
    .prepare(
      `SELECT b.id,b.due_date dueDate,b.total_amount_cents amountCents,a.name cardName,COALESCE(i.name,'') institution
       FROM credit_card_bills b JOIN financial_accounts a ON a.id=b.account_id LEFT JOIN institutions i ON i.id=a.institution_id WHERE a.archived_at IS NULL`
    )
    .all() as Array<any>;
  for (const payable of payables) {
    const ranked = bills
      .map((bill) => ({ bill, ...scorePayableBill(payable, bill) }))
      .sort((a, b) => b.score - a.score);
    if (!ranked[0] || ranked[0].score < 0.6) continue;
    if (ranked[0].score >= 0.85 && (!ranked[1] || ranked[0].score - ranked[1].score >= 0.15)) {
      db.prepare("UPDATE payables SET bill_id=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").run(
        ranked[0].bill.id,
        payable.id
      );
      db.prepare(
        "INSERT OR IGNORE INTO reconciliation_links (id,left_type,left_id,right_type,right_id,kind,confidence,status,reason) VALUES (?,'PAYABLE',?,'BILL',?,'SAME_OBLIGATION',?,'CONFIRMED',?)"
      ).run(id(), payable.id, ranked[0].bill.id, ranked[0].score, ranked[0].reasons.join(", "));
    } else {
      db.prepare(
        "INSERT INTO review_items (id,type,entity_type,entity_id,title,details) VALUES (?,?,?,?,?,?)"
      ).run(
        id(),
        "POSSIBLE_BILL_DUPLICATE",
        "PAYABLE",
        payable.id,
        "Conta manual pode duplicar uma fatura",
        ranked[0].reasons.join(", ")
      );
    }
  }
  const openPayables = db
    .prepare(
      "SELECT id,name,due_date dueDate,amount_cents-paid_amount_cents remaining FROM payables WHERE status IN ('PENDING','PARTIAL') AND transaction_id IS NULL AND archived_at IS NULL"
    )
    .all() as Array<{ id: string; name: string; dueDate: string; remaining: number }>;
  const bankPayments = db
    .prepare(
      `SELECT t.id,t.date,t.description,ABS(t.amount_cents) amount FROM transactions t
       JOIN financial_accounts a ON a.id=t.account_id WHERE a.type='BANK' AND t.amount_cents<0
       AND t.classification='REGULAR' AND t.deleted_at IS NULL`
    )
    .all() as Array<{ id: string; date: string; description: string; amount: number }>;
  const usedPayments = new Set<string>();
  for (const payable of openPayables) {
    const tokens = normalizeText(payable.name)
      .split(" ")
      .filter((token) => token.length >= 4);
    const candidates = bankPayments.filter((transaction) => {
      const days =
        Math.abs(new Date(transaction.date).getTime() - new Date(payable.dueDate).getTime()) /
        86_400_000;
      return (
        !usedPayments.has(transaction.id) &&
        days <= 7 &&
        Math.abs(transaction.amount - payable.remaining) <= 200
      );
    });
    if (!candidates.length) continue;
    const described = candidates.find((transaction) => {
      const description = normalizeText(transaction.description);
      return tokens.some((token) => description.includes(token));
    });
    const candidate = described || (candidates.length === 1 ? candidates[0] : undefined);
    if (!candidate) continue;
    const confidence = described ? 0.97 : 0.78;
    if (confidence >= 0.9) {
      db.prepare(
        "UPDATE payables SET status='PAID',paid_amount_cents=amount_cents,payment_date=?,transaction_id=?,updated_at=CURRENT_TIMESTAMP WHERE id=?"
      ).run(candidate.date, candidate.id, payable.id);
      db.prepare(
        "INSERT OR IGNORE INTO reconciliation_links (id,left_type,left_id,right_type,right_id,kind,confidence,status,reason) VALUES (?,'PAYABLE',?,'TRANSACTION',?,'PAYMENT',?,'CONFIRMED','Valor, data e descrição compatíveis')"
      ).run(id(), payable.id, candidate.id, confidence);
      usedPayments.add(candidate.id);
    } else {
      db.prepare(
        "INSERT OR IGNORE INTO reconciliation_links (id,left_type,left_id,right_type,right_id,kind,confidence,status,reason) VALUES (?,'PAYABLE',?,'TRANSACTION',?,'PAYMENT',?,'REVIEW','Valor e data compatíveis')"
      ).run(id(), payable.id, candidate.id, confidence);
      db.prepare(
        "INSERT INTO review_items (id,type,entity_type,entity_id,title,details) VALUES (?,?,?,?,?,?)"
      ).run(
        id(),
        "POSSIBLE_PAYABLE_PAYMENT",
        "PAYABLE",
        payable.id,
        "Possível pagamento de conta encontrado",
        `Transação ${candidate.id} tem valor e data compatíveis, mas a descrição não confirmou o vínculo.`
      );
    }
  }
}

export async function syncItem(externalItemId: string) {
  const db = getDb();
  const localItem = db
    .prepare("SELECT id FROM pluggy_items WHERE external_id=? AND archived_at IS NULL")
    .get(externalItemId) as { id: string } | undefined;
  if (!localItem) throw new Error("Item não cadastrado localmente");
  const runId = id();
  db.prepare(
    "INSERT INTO sync_runs (id,item_id,started_at,status) VALUES (?,?,CURRENT_TIMESTAMP,'RUNNING')"
  ).run(runId, localItem.id);
  const stats = {
    accountsProcessed: 0,
    transactionsCreated: 0,
    transactionsUpdated: 0,
    billsProcessed: 0
  };
  const errors: Array<{ account?: string; message: string }> = [];
  try {
    let item: Record<string, any> = {};
    try {
      item = await getItem(externalItemId);
    } catch (error) {
      errors.push({
        message: `Detalhes do item: ${error instanceof Error ? error.message : "erro desconhecido"}`
      });
    }
    const connector = item.connector || {};
    let institutionId: string | null = null;
    if (connector.name || connector.id) {
      const externalInstitutionId = String(connector.id || `item-${externalItemId}`);
      const current = db
        .prepare("SELECT id FROM institutions WHERE external_id=?")
        .get(externalInstitutionId) as { id: string } | undefined;
      institutionId = current?.id || id();
      db.prepare(
        `INSERT INTO institutions (id,external_id,name,primary_color,image_url) VALUES (?,?,?,?,?)
         ON CONFLICT(external_id) DO UPDATE SET name=excluded.name,primary_color=excluded.primary_color,image_url=excluded.image_url,updated_at=CURRENT_TIMESTAMP`
      ).run(
        institutionId,
        externalInstitutionId,
        connector.name || item.name || "Instituição",
        connector.primaryColor || null,
        connector.imageUrl || connector.imageUrlSquare || null
      );
    }
    db.prepare(
      `UPDATE pluggy_items SET institution_id=COALESCE(?,institution_id),connector_id=?,display_name=COALESCE(?,display_name),status=?,error_code=NULL,error_message=NULL,last_seen_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=?`
    ).run(
      institutionId,
      connector.id || null,
      connector.name || item.name || null,
      item.status || "ACTIVE",
      localItem.id
    );
    const accounts = await getAccounts(externalItemId);
    for (const rawAccount of accounts.filter((account) =>
      ["BANK", "CREDIT"].includes(String(account.type).toUpperCase())
    )) {
      try {
        const accountType = String(rawAccount.type).toUpperCase() as "BANK" | "CREDIT";
        const existing = db
          .prepare("SELECT id FROM financial_accounts WHERE external_id=?")
          .get(String(rawAccount.id)) as { id: string } | undefined;
        const accountId = existing?.id || id();
        const credit = rawAccount.creditData || {};
        const bank = rawAccount.bankData || {};
        const number = String(rawAccount.number || bank.accountNumber || credit.cardNumber || "");
        const masked = number ? `•••• ${number.replace(/\D/g, "").slice(-4)}` : null;
        db.prepare(
          `INSERT INTO financial_accounts (id,external_id,item_id,institution_id,type,subtype,name,marketing_name,currency_code,balance_cents,closing_balance_cents,automatically_invested_balance_cents,credit_limit_cents,available_credit_limit_cents,due_date,close_date,brand,status,masked_number,raw_metadata)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
           ON CONFLICT(external_id) DO UPDATE SET institution_id=excluded.institution_id,type=excluded.type,subtype=excluded.subtype,name=excluded.name,marketing_name=excluded.marketing_name,currency_code=excluded.currency_code,balance_cents=excluded.balance_cents,closing_balance_cents=excluded.closing_balance_cents,automatically_invested_balance_cents=excluded.automatically_invested_balance_cents,credit_limit_cents=excluded.credit_limit_cents,available_credit_limit_cents=excluded.available_credit_limit_cents,due_date=excluded.due_date,close_date=excluded.close_date,brand=excluded.brand,status=excluded.status,masked_number=excluded.masked_number,raw_metadata=excluded.raw_metadata,updated_at=CURRENT_TIMESTAMP,archived_at=NULL`
        ).run(
          accountId,
          String(rawAccount.id),
          localItem.id,
          institutionId,
          accountType,
          rawAccount.subtype || null,
          rawAccount.name || rawAccount.marketingName || "Conta",
          rawAccount.marketingName || null,
          rawAccount.currencyCode || "BRL",
          toCents(rawAccount.balance),
          bank.closingBalance == null ? null : toCents(bank.closingBalance),
          bank.automaticallyInvestedBalance == null
            ? null
            : toCents(bank.automaticallyInvestedBalance),
          credit.creditLimit == null ? null : toCents(credit.creditLimit),
          credit.availableCreditLimit == null ? null : toCents(credit.availableCreditLimit),
          credit.balanceDueDate || null,
          credit.balanceCloseDate || null,
          credit.brand || null,
          credit.status || rawAccount.status || null,
          masked,
          json({ bankData: bank, creditData: credit, owner: rawAccount.owner })
        );
        const rawTransactions = await getAllTransactions(String(rawAccount.id));
        db.transaction(() => {
          for (const raw of rawTransactions) {
            const result = upsertTransaction(db, raw, {
              id: accountId,
              type: accountType,
              institution: connector.name
            });
            if (result === "created") stats.transactionsCreated++;
            else stats.transactionsUpdated++;
          }
        })();
        if (accountType === "CREDIT") {
          const bills = await getAllBills(String(rawAccount.id));
          db.transaction(() => {
            for (const bill of bills) {
              db.prepare(
                `INSERT INTO credit_card_bills (id,external_id,account_id,due_date,closing_date,total_amount_cents,minimum_payment_cents,allows_installments,status,raw_metadata)
                 VALUES (?,?,?,?,?,?,?,?,?,?) ON CONFLICT(external_id) DO UPDATE SET due_date=excluded.due_date,closing_date=excluded.closing_date,total_amount_cents=excluded.total_amount_cents,minimum_payment_cents=excluded.minimum_payment_cents,allows_installments=excluded.allows_installments,status=excluded.status,raw_metadata=excluded.raw_metadata,updated_at=CURRENT_TIMESTAMP`
              ).run(
                id(),
                String(bill.id),
                accountId,
                String(bill.dueDate).slice(0, 10),
                bill.billClosingDate ? String(bill.billClosingDate).slice(0, 10) : null,
                toCents(bill.totalAmount),
                bill.minimumPaymentAmount == null ? null : toCents(bill.minimumPaymentAmount),
                bill.allowsInstallments ? 1 : 0,
                bill.status || null,
                json(bill)
              );
              stats.billsProcessed++;
            }
          })();
        }
        stats.accountsProcessed++;
      } catch (error) {
        errors.push({
          account: String(rawAccount.id),
          message: error instanceof Error ? error.message : "Erro desconhecido"
        });
      }
    }
    refreshAutomaticCategories(db);
    db.transaction(() => reconcileFinancialData(db))();
    const status = errors.length ? (stats.accountsProcessed ? "PARTIAL" : "FAILED") : "SUCCESS";
    db.prepare(
      `UPDATE sync_runs SET finished_at=CURRENT_TIMESTAMP,status=?,accounts_processed=?,transactions_created=?,transactions_updated=?,bills_processed=?,errors_json=? WHERE id=?`
    ).run(
      status,
      stats.accountsProcessed,
      stats.transactionsCreated,
      stats.transactionsUpdated,
      stats.billsProcessed,
      JSON.stringify(errors),
      runId
    );
    db.prepare(
      "UPDATE pluggy_items SET status=?,last_synced_at=CURRENT_TIMESTAMP,error_message=?,updated_at=CURRENT_TIMESTAMP WHERE id=?"
    ).run(
      status === "FAILED" ? "ERROR" : "ACTIVE",
      errors.length
        ? errors
            .map((item) => item.message)
            .join("; ")
            .slice(0, 1000)
        : null,
      localItem.id
    );
    return { runId, status, ...stats, errors };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Erro desconhecido";
    db.prepare(
      "UPDATE sync_runs SET finished_at=CURRENT_TIMESTAMP,status='FAILED',errors_json=? WHERE id=?"
    ).run(JSON.stringify([{ message }]), runId);
    db.prepare(
      "UPDATE pluggy_items SET status='ERROR',error_message=?,updated_at=CURRENT_TIMESTAMP WHERE id=?"
    ).run(message.slice(0, 1000), localItem.id);
    throw error;
  }
}

export async function syncAllItems() {
  const rows = getDb()
    .prepare("SELECT external_id FROM pluggy_items WHERE archived_at IS NULL")
    .all() as Array<{ external_id: string }>;
  const results = [];
  for (const row of rows) {
    try {
      results.push(await syncItem(row.external_id));
    } catch (error) {
      results.push({
        status: "FAILED",
        itemId: row.external_id,
        error: error instanceof Error ? error.message : "Erro desconhecido"
      });
    }
  }
  return results;
}
