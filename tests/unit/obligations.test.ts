import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import { obligationsBetween } from "@/domain/obligations";

describe("obrigações consolidadas", () => {
  beforeAll(() => {
    process.env.DATABASE_PATH = ":memory:";
  });

  beforeEach(() => {
    const db = getDb();
    db.exec("DELETE FROM payables; DELETE FROM credit_card_bills; DELETE FROM financial_accounts; DELETE FROM pluggy_items;");
    db.prepare("INSERT INTO pluggy_items (id,external_id,display_name,status) VALUES ('item-test','external-test','Teste','ACTIVE')").run();
    db.prepare(
      "INSERT INTO financial_accounts (id,external_id,item_id,type,name) VALUES ('card-test','card-external','item-test','CREDIT','Cartão Teste')"
    ).run();
    db.prepare(
      "INSERT INTO credit_card_bills (id,external_id,account_id,due_date,total_amount_cents,status) VALUES ('bill-test','bill-external','card-test','2026-09-10',10000,'PENDING')"
    ).run();
  });

  it("inclui uma fatura Pluggy ainda não representada por conta manual", () => {
    expect(obligationsBetween("2026-09-01", "2026-10-01")).toEqual([
      expect.objectContaining({
        id: "bill:bill-test",
        name: "Fatura Cartão Teste",
        amount_cents: 10000,
        paid_amount_cents: 0,
        source: "PLUGGY_BILL"
      })
    ]);
  });

  it("não duplica a fatura quando uma conta manual já está vinculada", () => {
    getDb()
      .prepare(
        "INSERT INTO payables (id,name,due_date,amount_cents,status,bill_id,source) VALUES ('payable-test','Fatura manual','2026-09-10',10000,'PENDING','bill-test','MANUAL')"
      )
      .run();

    const obligations = obligationsBetween("2026-09-01", "2026-10-01");
    expect(obligations).toHaveLength(1);
    expect(obligations[0]).toMatchObject({ id: "payable-test", source: "MANUAL" });
  });
});
