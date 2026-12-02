import { getDb } from "../src/lib/db";
import {
  reconcileFinancialData,
  refreshAutomaticCategories
} from "../src/integrations/pluggy/sync";

const db = getDb();
const categories = refreshAutomaticCategories(db);
db.transaction(() => reconcileFinancialData(db))();
const uncategorized = db
  .prepare(
    `SELECT COUNT(*) count FROM transactions t
   LEFT JOIN categories c ON c.id=COALESCE(t.manual_category_id,t.category_id)
   WHERE t.deleted_at IS NULL AND t.amount_cents<0 AND (c.slug IS NULL OR c.slug='sem-categoria')`
  )
  .get() as { count: number };
const overdue = db
  .prepare(
    `SELECT COUNT(*) count FROM credit_card_bills
   WHERE due_date<date('now') AND COALESCE(status,'PENDING')!='PAID'`
  )
  .get() as { count: number };

console.log(
  JSON.stringify({
    categories,
    uncategorized: uncategorized.count,
    openPastCardBills: overdue.count
  })
);
