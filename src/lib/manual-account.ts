import { getDb } from "./db";

export function ensureManualAccount() {
  const db = getDb();
  db.prepare("INSERT OR IGNORE INTO institutions (id,external_id,name) VALUES ('inst-manual','manual','Lançamentos manuais')").run();
  db.prepare(
    "INSERT OR IGNORE INTO pluggy_items (id,external_id,institution_id,display_name,status) VALUES ('item-manual','manual','inst-manual','Lançamentos manuais','LOCAL')"
  ).run();
  db.prepare(
    `INSERT OR IGNORE INTO financial_accounts (id,external_id,item_id,institution_id,type,name,currency_code,balance_cents,status)
     VALUES ('account-manual','manual','item-manual','inst-manual','BANK','Lançamentos manuais','BRL',0,'ACTIVE')`
  ).run();
  return "account-manual";
}
