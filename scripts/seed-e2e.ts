import fs from "node:fs";
import path from "node:path";
import { getDb } from "../src/lib/db";
import { id } from "../src/lib/id";
import { transactionFingerprint } from "../src/domain/normalize";

const configured = process.env.DATABASE_PATH || "./data/e2e.db";
const dbPath = path.resolve(process.cwd(), configured);
for (const suffix of ["", "-wal", "-shm"]) {
  const target = `${dbPath}${suffix}`;
  if (fs.existsSync(target)) fs.rmSync(target);
}
const db = getDb();
db.prepare("INSERT INTO institutions (id,external_id,name) VALUES ('inst-e2e','e2e-bank','Banco Horizonte')").run();
db.prepare("INSERT INTO pluggy_items (id,external_id,institution_id,display_name,status,last_synced_at) VALUES ('item-e2e','item-e2e','inst-e2e','Banco Horizonte','ACTIVE',CURRENT_TIMESTAMP)").run();
db.prepare("INSERT INTO financial_accounts (id,external_id,item_id,institution_id,type,name,balance_cents,masked_number,status) VALUES ('bank-e2e','bank-e2e','item-e2e','inst-e2e','BANK','Conta Essencial',450000,'•••• 1234','ACTIVE')").run();
db.prepare("INSERT INTO financial_accounts (id,external_id,item_id,institution_id,type,name,balance_cents,credit_limit_cents,available_credit_limit_cents,masked_number,status) VALUES ('card-e2e','card-e2e','item-e2e','inst-e2e','CREDIT','Cartão Horizonte',85000,500000,415000,'•••• 4321','ACTIVE')").run();
const date = new Date().toISOString().slice(0, 10);
const txId = id();
db.prepare("INSERT INTO transactions (id,external_id,account_id,category_id,date,description,amount_cents,raw_amount_cents,type,status,classification,fingerprint,source) VALUES (?,?,?,?,?,?,?,?,?,'POSTED','REGULAR',?,'PLUGGY')").run(
  txId, "tx-e2e", "bank-e2e", "cat-alimentacao", date, "Mercado do Bairro", -12550, -12550, "DEBIT", transactionFingerprint({ accountId: "bank-e2e", date, amountCents: -12550, description: "Mercado do Bairro" })
);
db.prepare("INSERT INTO transactions (id,external_id,account_id,category_id,date,description,amount_cents,raw_amount_cents,type,status,classification,fingerprint,source) VALUES (?,?,?,?,?,?,?,?,?,'POSTED','REGULAR',?,'PLUGGY')").run(
  id(), "tx-income-e2e", "bank-e2e", null, date, "Salário", 500000, 500000, "CREDIT", transactionFingerprint({ accountId: "bank-e2e", date, amountCents: 500000, description: "Salário" })
);
const due = new Date(); due.setDate(due.getDate() + 3);
db.prepare("INSERT INTO payables (id,name,category_id,payment_method_id,due_date,amount_cents,status) VALUES (?,?,?,?,?,?,'PENDING')").run(id(), "Internet residencial", "cat-casa", "pay-boleto", due.toISOString().slice(0, 10), 10990);
db.prepare("INSERT INTO budgets (id,month,category_id,amount_cents) VALUES (?,?,NULL,?)").run(id(), date.slice(0, 7), 300000);
console.log("Base E2E preparada.");
