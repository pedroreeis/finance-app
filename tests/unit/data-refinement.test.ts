import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/lib/db";
import { reconcileFinancialData, refreshAutomaticCategories } from "@/integrations/pluggy/sync";
import { getDashboardMetrics } from "@/domain/metrics";

describe("refinamento dos dados importados", () => {
  beforeAll(() => {
    process.env.DATABASE_PATH = ":memory:";
  });

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-09-15T12:00:00.000Z"));
    const db = getDb();
    db.exec(`
      DELETE FROM reconciliation_links;
      DELETE FROM review_items;
      DELETE FROM transactions;
      DELETE FROM payables;
      DELETE FROM credit_card_bills;
      DELETE FROM financial_accounts;
      DELETE FROM pluggy_items;
      DELETE FROM institutions;
    `);
    db.prepare(
      "INSERT INTO institutions (id,external_id,name) VALUES ('inst-bank','bank','Banco A'),('inst-card','card','Nubank')"
    ).run();
    db.prepare(
      "INSERT INTO pluggy_items (id,external_id,institution_id,status) VALUES ('item-bank','item-bank','inst-bank','ACTIVE'),('item-card','item-card','inst-card','ACTIVE')"
    ).run();
    db.prepare(
      "INSERT INTO financial_accounts (id,external_id,item_id,institution_id,type,name) VALUES ('bank','bank','item-bank','inst-bank','BANK','Conta'),('card','card','item-card','inst-card','CREDIT','Cartão')"
    ).run();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("reconcilia pagamento de fatura entre Items Pluggy diferentes", () => {
    const db = getDb();
    db.prepare(
      `INSERT INTO transactions
      (id,external_id,account_id,date,description,amount_cents,raw_amount_cents,status,classification,fingerprint,source)
      VALUES ('tx-payment','tx-payment','bank','2026-09-05','Pagamento fatura Nubank',-10000,-10000,'POSTED','REGULAR','fp-payment','PLUGGY')`
    ).run();
    db.prepare(
      `INSERT INTO credit_card_bills
      (id,external_id,account_id,due_date,total_amount_cents,status)
      VALUES ('bill','bill','card','2026-09-05',10000,'PENDING')`
    ).run();

    db.transaction(() => reconcileFinancialData(db))();

    expect(db.prepare("SELECT status FROM credit_card_bills WHERE id='bill'").get()).toEqual({
      status: "PAID"
    });
    expect(
      db.prepare("SELECT classification FROM transactions WHERE id='tx-payment'").get()
    ).toEqual({ classification: "CARD_PAYMENT" });
  });

  it("reaplica heurísticas sem sobrescrever categoria manual", () => {
    const db = getDb();
    db.prepare(
      `INSERT INTO transactions
      (id,external_id,account_id,category_id,date,description,amount_cents,raw_amount_cents,status,classification,fingerprint,source)
      VALUES ('tx-auto','tx-auto','card','cat-sem-categoria','2026-09-08','Mercado Livre',-20000,-20000,'POSTED','REGULAR','fp-auto','PLUGGY')`
    ).run();
    db.prepare(
      `INSERT INTO transactions
      (id,external_id,account_id,category_id,manual_category_id,date,description,amount_cents,raw_amount_cents,status,classification,fingerprint,source)
      VALUES ('tx-manual','tx-manual','card','cat-sem-categoria','cat-compras','2026-09-09','Mercado Livre presente',-5000,-5000,'POSTED','REGULAR','fp-manual','PLUGGY')`
    ).run();

    const result = refreshAutomaticCategories(db);

    expect(result.updated).toBe(1);
    expect(db.prepare("SELECT category_id FROM transactions WHERE id='tx-auto'").get()).toEqual({
      category_id: "cat-carro"
    });
    expect(
      db.prepare("SELECT manual_category_id FROM transactions WHERE id='tx-manual'").get()
    ).toEqual({ manual_category_id: "cat-compras" });
  });

  it("separa cartões de boletos no valor necessário para fechar o mês", () => {
    const db = getDb();
    db.prepare(
      "INSERT INTO credit_card_bills (id,external_id,account_id,due_date,total_amount_cents,status) VALUES ('bill','bill','card','2026-09-05',20000,'PENDING')"
    ).run();
    db.prepare(
      "INSERT INTO payables (id,name,due_date,amount_cents,status,source) VALUES ('boleto','Faculdade','2026-09-10',10000,'PENDING','XLSX'),('old','Conta antiga','2026-08-10',5000,'PENDING','XLSX')"
    ).run();

    const metrics = getDashboardMetrics("2026-09");

    expect(metrics.remainingCardBills).toBe(20000);
    expect(metrics.remainingBoletos).toBe(10000);
    expect(metrics.remainingObligations).toBe(30000);
    expect(metrics.overduePreviousMonths).toBe(5000);
    expect(metrics.fullyCurrentAmount).toBe(35000);
  });

  it("projeta o saldo devedor do cartão no mês atual antes do fechamento", () => {
    const db = getDb();
    db.prepare("UPDATE financial_accounts SET balance_cents=89220 WHERE id='card'").run();

    const metrics = getDashboardMetrics("2026-09");

    expect(metrics.remainingCardBills).toBe(89220);
    expect(metrics.estimatedOpenCardBills).toBe(89220);
    expect(metrics.remainingBoletos).toBe(0);
    expect(metrics.remainingObligations).toBe(89220);
  });

  it("não duplica fatura importada com o saldo atual do mesmo cartão", () => {
    const db = getDb();
    db.prepare("UPDATE financial_accounts SET balance_cents=25000 WHERE id='card'").run();
    db.prepare(
      "INSERT INTO credit_card_bills (id,external_id,account_id,due_date,total_amount_cents,status) VALUES ('bill','bill','card','2026-09-05',20000,'PENDING')"
    ).run();

    const metrics = getDashboardMetrics("2026-09");

    expect(metrics.remainingCardBills).toBe(25000);
    expect(metrics.estimatedOpenCardBills).toBe(5000);
    expect(metrics.remainingObligations).toBe(25000);
  });

  it("não usa saldo atual do cartão em meses passados ou futuros", () => {
    const db = getDb();
    db.prepare("UPDATE financial_accounts SET balance_cents=89220 WHERE id='card'").run();

    expect(getDashboardMetrics("2026-08").remainingObligations).toBe(0);
    expect(getDashboardMetrics("2026-10").remainingObligations).toBe(0);
  });

  it("mantém boletos pendentes e parciais, sem contar pagos ou cancelados", () => {
    const db = getDb();
    db.prepare(
      `INSERT INTO payables (id,name,due_date,amount_cents,paid_amount_cents,status,source) VALUES
       ('pending','Pendente','2026-09-05',10000,0,'PENDING','MANUAL'),
       ('partial','Parcial','2026-09-10',15000,6000,'PARTIAL','MANUAL'),
       ('paid','Pago','2026-09-15',8000,8000,'PAID','MANUAL'),
       ('canceled','Cancelado','2026-09-20',9000,0,'CANCELED','MANUAL')`
    ).run();

    const metrics = getDashboardMetrics("2026-09");

    expect(metrics.remainingBoletos).toBe(19000);
    expect(metrics.remainingObligations).toBe(19000);
    expect(metrics.totalObligations).toBe(33000);
    expect(metrics.paidObligations).toBe(14000);
  });
});
