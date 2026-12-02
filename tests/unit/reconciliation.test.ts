import { describe, expect, it } from "vitest";
import { detectCardPayments, detectOwnTransfers, scorePayableBill } from "@/domain/reconciliation";

describe("reconciliação financeira", () => {
  it("detecta transferência entre contas próprias sem gerar resultado", () => {
    const matches = detectOwnTransfers([
      { id: "a", accountId: "bank-a", accountType: "BANK", date: "2026-09-10", amountCents: -100000, description: "PIX enviado" },
      { id: "b", accountId: "bank-b", accountType: "BANK", date: "2026-09-10", amountCents: 100000, description: "PIX recebido" }
    ]);
    expect(matches).toHaveLength(1);
    expect(matches[0].kind).toBe("OWN_TRANSFER");
  });
  it("detecta pagamento de fatura", () => {
    const matches = detectCardPayments([
      { id: "bank", accountId: "bank-a", accountType: "BANK", date: "2026-09-10", amountCents: -50000, description: "Pagamento fatura cartão" },
      { id: "card", accountId: "card-a", accountType: "CREDIT", date: "2026-09-10", amountCents: 50000, description: "Pagamento recebido" }
    ]);
    expect(matches[0]).toMatchObject({ kind: "CARD_PAYMENT", confidence: 0.99 });
  });
  it("faz matching de conta manual com fatura Pluggy", () => {
    const result = scorePayableBill(
      { id: "p", name: "Fatura Nubank", dueDate: "2026-09-05", amountCents: 227101 },
      { id: "b", institution: "Nubank", cardName: "Ultravioleta", dueDate: "2026-09-05", amountCents: 227101 }
    );
    expect(result.score).toBeGreaterThanOrEqual(0.85);
  });
});
