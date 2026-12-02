import { describe, expect, it } from "vitest";
import { budgetState, isOverdue, monthOverMonth, remainingMonthObligations } from "@/domain/calculations";

describe("cálculos mensais", () => {
  it("não divide por zero no comparativo mensal", () => {
    expect(monthOverMonth(10000, 0)).toBeNull();
    expect(monthOverMonth(12000, 10000)).toBeCloseTo(0.2);
  });
  it("calcula obrigações restantes com parciais e canceladas", () => {
    expect(remainingMonthObligations([
      { amountCents: 10000, paidAmountCents: 0, status: "PENDING", dueDate: "2026-09-10" },
      { amountCents: 20000, paidAmountCents: 5000, status: "PARTIAL", dueDate: "2026-09-11" },
      { amountCents: 9000, paidAmountCents: 0, status: "CANCELED", dueDate: "2026-09-12" }
    ])).toBe(25000);
  });
  it("calcula vencido dinamicamente", () => {
    expect(isOverdue({ amountCents: 100, paidAmountCents: 0, status: "PENDING", dueDate: "2026-09-01" }, "2026-09-02")).toBe(true);
    expect(isOverdue({ amountCents: 100, paidAmountCents: 100, status: "PAID", dueDate: "2026-09-01" }, "2026-09-02")).toBe(false);
  });
  it("classifica orçamento", () => {
    expect(budgetState(8000, 10000).state).toBe("attention");
    expect(budgetState(12000, 10000)).toMatchObject({ state: "exceeded", remaining: -2000 });
  });
});
