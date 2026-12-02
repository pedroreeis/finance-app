import { describe, expect, it } from "vitest";
import { normalizePluggyTransaction, normalizeSign, transactionFingerprint } from "@/domain/normalize";
import { bankExpense, cardPurchase, refund } from "../fixtures/pluggy";

describe("normalização de transações", () => {
  it("normaliza sinais BANK e CREDIT", () => {
    expect(normalizeSign(10000, "BANK", "DEBIT")).toBe(-10000);
    expect(normalizeSign(10000, "BANK", "CREDIT")).toBe(10000);
    expect(normalizePluggyTransaction(cardPurchase, "card", "CREDIT").amountCents).toBe(-20000);
    expect(normalizePluggyTransaction(bankExpense, "bank", "BANK").amountCents).toBe(-12050);
  });
  it("trata estorno como entrada", () => {
    const result = normalizePluggyTransaction(refund, "card", "CREDIT");
    expect(result.classification).toBe("REFUND");
    expect(result.amountCents).toBe(5000);
  });
  it("gera fingerprint estável para deduplicação fallback", () => {
    const a = transactionFingerprint({ accountId: "a", date: "2026-01-01", amountCents: -100, description: "Café São Paulo" });
    const b = transactionFingerprint({ accountId: "a", date: "2026-01-01", amountCents: -100, description: "CAFE SAO PAULO" });
    expect(a).toBe(b);
  });
});
