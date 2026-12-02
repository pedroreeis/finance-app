export interface Obligation {
  amountCents: number;
  paidAmountCents: number;
  status: "PENDING" | "PARTIAL" | "PAID" | "CANCELED";
  dueDate: string;
}

export function remainingMonthObligations(items: Obligation[]) {
  return items
    .filter((item) => item.status !== "CANCELED")
    .reduce((sum, item) => sum + Math.max(0, item.amountCents - item.paidAmountCents), 0);
}

export function monthOverMonth(current: number, previous: number) {
  return previous === 0 ? null : (current - previous) / previous;
}

export function isOverdue(item: Obligation, today: string) {
  return ["PENDING", "PARTIAL"].includes(item.status) && item.dueDate < today;
}

export function budgetState(spent: number, budget: number) {
  if (budget <= 0) return { ratio: null, state: "undefined" as const, remaining: null };
  const ratio = spent / budget;
  return {
    ratio,
    state: ratio > 1 ? ("exceeded" as const) : ratio >= 0.8 ? ("attention" as const) : ("normal" as const),
    remaining: budget - spent
  };
}
