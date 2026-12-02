import { describe, expect, it } from "vitest";
import { buildRecommendations } from "@/domain/recommendations";

const base = {
  cashAvailable: 100000,
  remainingBills: 50000,
  overdueCount: 0,
  overdueAmount: 0,
  cards: [],
  income: 300000,
  expenses: 200000,
  fixedExpenses: 100000,
  averageIncome: 300000,
  previousExpenses: 190000,
  budgets: [],
  essentialAverage: 100000,
  eligibleReserve: 600000,
  expectedIncome: 0,
  subscriptionsTotal: 0
};

describe("RecommendationEngine", () => {
  it("gera recomendações positivas auditáveis", () => {
    const items = buildRecommendations(base);
    expect(items.find((item) => item.key === "coverage")?.priority).toBe("positive");
    expect(items.find((item) => item.key === "reserve")?.rule).toContain("Crítico");
  });
  it("prioriza déficit e vencidos", () => {
    const items = buildRecommendations({ ...base, cashAvailable: 10000, remainingBills: 50000, overdueCount: 2, overdueAmount: 20000 });
    expect(items.find((item) => item.key === "coverage")?.priority).toBe("high");
    expect(items.find((item) => item.key === "overdue")?.priority).toBe("high");
  });
});
