import { normalizeText } from "./normalize";

export interface SubscriptionTransaction {
  date: string;
  description: string;
  amountCents: number;
}

export interface DetectedSubscription {
  description: string;
  monthlyCents: number;
  occurrences: number;
}

function merchantKey(description: string) {
  return normalizeText(description)
    .replace(/\b\d+\b/g, "")
    .replace(/\b(PAGAMENTO|COMPRA|DEBITO|CREDITO|ONLINE)\b/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function detectSubscriptions(transactions: SubscriptionTransaction[]) {
  const groups = Object.groupBy(
    transactions.filter((transaction) => transaction.amountCents < 0),
    (transaction) => merchantKey(transaction.description)
  );
  const detected: DetectedSubscription[] = [];
  for (const [key, items] of Object.entries(groups)) {
    if (!key || !items || items.length < 2) continue;
    const months = new Set(items.map((item) => item.date.slice(0, 7)));
    if (months.size < 2) continue;
    const values = items.map((item) => Math.abs(item.amountCents)).sort((a, b) => a - b);
    const median = values[Math.floor(values.length / 2)];
    if (!median || (values.at(-1)! - values[0]) / median > 0.15) continue;
    detected.push({
      description: items[0].description,
      monthlyCents: Math.round(values.reduce((sum, value) => sum + value, 0) / values.length),
      occurrences: items.length
    });
  }
  return detected.sort((a, b) => b.monthlyCents - a.monthlyCents);
}
