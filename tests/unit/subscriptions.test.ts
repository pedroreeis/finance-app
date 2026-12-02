import { describe, expect, it } from "vitest";
import { detectSubscriptions } from "@/domain/subscriptions";

describe("detecção de assinaturas", () => {
  it("exige recorrência mensal com valor semelhante", () => {
    const result = detectSubscriptions([
      { date: "2026-07-05", description: "Netflix.com", amountCents: -3990 },
      { date: "2026-08-05", description: "NETFLIX COM", amountCents: -3990 },
      { date: "2026-09-05", description: "Netflix.com", amountCents: -4190 }
    ]);
    expect(result).toHaveLength(1);
    expect(result[0].monthlyCents).toBeGreaterThan(3900);
  });
  it("não confunde uma compra isolada com assinatura", () => {
    expect(detectSubscriptions([{ date: "2026-09-05", description: "Compra única", amountCents: -3990 }])).toHaveLength(0);
  });
});
