import { all } from "@/lib/db";

export interface Obligation {
  id: string;
  name: string;
  due_date: string;
  amount_cents: number;
  paid_amount_cents: number;
  status: string;
  payment_date: string | null;
  notes: string | null;
  is_fixed: number;
  category: string;
  method: string | null;
  bill_id: string | null;
  source: string;
  account_id: string | null;
}

function queryObligations(condition: string, params: unknown[]) {
  return all<Obligation>(
    `SELECT p.id,p.name,p.due_date,p.amount_cents,p.paid_amount_cents,p.status,p.payment_date,p.notes,p.is_fixed,
       COALESCE(c.name,'Sem categoria') category,pm.name method,p.bill_id,p.source,linked_bill.account_id
     FROM payables p
     LEFT JOIN categories c ON c.id=p.category_id
     LEFT JOIN payment_methods pm ON pm.id=p.payment_method_id
     LEFT JOIN credit_card_bills linked_bill ON linked_bill.id=p.bill_id
     WHERE p.archived_at IS NULL AND ${condition.replaceAll("due_date", "p.due_date")}
     UNION ALL
     SELECT 'bill:' || b.id,'Fatura ' || COALESCE(a.marketing_name,a.name),b.due_date,b.total_amount_cents,
       CASE WHEN b.status='PAID' THEN b.total_amount_cents ELSE 0 END,
       CASE WHEN b.status='PAID' THEN 'PAID' ELSE 'PENDING' END,NULL,
       'Fatura importada automaticamente pela Pluggy',0,'Cartão de crédito','Crédito',b.id,'PLUGGY_BILL',a.id
     FROM credit_card_bills b
     JOIN financial_accounts a ON a.id=b.account_id AND a.archived_at IS NULL
     WHERE ${condition.replaceAll("due_date", "b.due_date")}
       AND NOT EXISTS (
         SELECT 1 FROM payables linked
         WHERE linked.bill_id=b.id AND linked.archived_at IS NULL AND linked.status!='CANCELED'
       )
     ORDER BY 3,2`,
    ...params,
    ...params
  );
}

export function obligationsBetween(start: string, end: string) {
  return queryObligations("due_date>=? AND due_date<?", [start, end]);
}

export function obligationsBefore(end: string) {
  return queryObligations("due_date<?", [end]);
}
