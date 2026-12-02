import { getDb } from "@/lib/db";
import { clampDay } from "@/lib/dates";
import { id } from "@/lib/id";

export function generateRecurringPayables(month: string) {
  const db = getDb();
  const [year, monthNumber] = month.split("-").map(Number);
  const templates = db.prepare("SELECT * FROM recurring_payables WHERE active=1").all() as Array<Record<string, any>>;
  const insert = db.prepare(
    `INSERT INTO payables (id,name,category_id,payment_method_id,due_date,amount_cents,status,notes,is_fixed,recurring_payable_id,source,source_ref)
     VALUES (?,?,?,?,?,?,'PENDING',?,1,?,'RECURRING',?)`
  );
  let created = 0;
  db.transaction(() => {
    for (const template of templates) {
      const sourceRef = `${template.id}:${month}`;
      const exists = db.prepare("SELECT 1 FROM payables WHERE source_ref=?").get(sourceRef);
      if (exists) continue;
      insert.run(
        id(),
        template.name,
        template.category_id,
        template.payment_method_id,
        clampDay(year, monthNumber, template.due_day),
        template.expected_amount_cents,
        template.notes,
        template.id,
        sourceRef
      );
      created++;
    }
  })();
  return created;
}
