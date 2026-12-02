import { normalizeText } from "./normalize";

export interface ReconciliationTransaction {
  id: string;
  accountId: string;
  accountType: "BANK" | "CREDIT";
  date: string;
  amountCents: number;
  description: string;
  operationType?: string | null;
}

export interface TransferMatch {
  leftId: string;
  rightId: string;
  kind: "OWN_TRANSFER" | "CARD_PAYMENT";
  confidence: number;
  reason: string;
}

const day = 86_400_000;
const distance = (a: string, b: string) => Math.abs(new Date(a).getTime() - new Date(b).getTime()) / day;

export function detectOwnTransfers(transactions: ReconciliationTransaction[]) {
  const matches: TransferMatch[] = [];
  const used = new Set<string>();
  for (let i = 0; i < transactions.length; i++) {
    const left = transactions[i];
    if (used.has(left.id)) continue;
    for (let j = i + 1; j < transactions.length; j++) {
      const right = transactions[j];
      if (left.accountId === right.accountId || used.has(right.id)) continue;
      if (left.amountCents + right.amountCents !== 0 || distance(left.date, right.date) > 3) continue;
      const text = normalizeText(`${left.description} ${right.description} ${left.operationType || ""} ${right.operationType || ""}`);
      const explicit = /TRANSFER|PIX|TED|DOC/.test(text);
      matches.push({
        leftId: left.id,
        rightId: right.id,
        kind: "OWN_TRANSFER",
        confidence: explicit ? 0.98 : 0.82,
        reason: explicit ? "Mesmo valor, sinais opostos e indicação de transferência" : "Mesmo valor, sinais opostos e datas próximas"
      });
      used.add(left.id);
      used.add(right.id);
      break;
    }
  }
  return matches;
}

export function detectCardPayments(transactions: ReconciliationTransaction[], toleranceCents = 200) {
  const banks = transactions.filter((t) => t.accountType === "BANK" && t.amountCents < 0);
  const cards = transactions.filter((t) => t.accountType === "CREDIT" && t.amountCents > 0);
  const matches: TransferMatch[] = [];
  for (const bank of banks) {
    const text = normalizeText(`${bank.description} ${bank.operationType || ""}`);
    const explicit = /FATURA|CARTAO/.test(text);
    const candidate = cards.find(
      (card) => Math.abs(Math.abs(bank.amountCents) - card.amountCents) <= toleranceCents && distance(bank.date, card.date) <= 5
    );
    if (candidate || explicit) {
      matches.push({
        leftId: bank.id,
        rightId: candidate?.id || bank.id,
        kind: "CARD_PAYMENT",
        confidence: candidate ? (explicit ? 0.99 : 0.9) : 0.72,
        reason: candidate
          ? "Saída bancária conciliada com pagamento no cartão"
          : "Descrição indica pagamento de fatura; aguarda confirmação"
      });
    }
  }
  return matches;
}

export interface BillCandidate {
  id: string;
  institution: string;
  cardName: string;
  dueDate: string;
  amountCents: number;
}

export interface PayableCandidate {
  id: string;
  name: string;
  dueDate: string;
  amountCents: number;
}

export function scorePayableBill(payable: PayableCandidate, bill: BillCandidate) {
  let score = 0;
  const reasons: string[] = [];
  const text = normalizeText(payable.name);
  if (text.includes(normalizeText(bill.institution)) || text.includes(normalizeText(bill.cardName))) {
    score += 0.35;
    reasons.push("instituição/cartão na descrição");
  }
  if (payable.dueDate.slice(0, 7) === bill.dueDate.slice(0, 7)) {
    score += 0.25;
    reasons.push("mesmo mês de vencimento");
  }
  if (distance(payable.dueDate, bill.dueDate) <= 3) {
    score += 0.15;
    reasons.push("vencimentos próximos");
  }
  const tolerance = Math.max(200, Math.round(bill.amountCents * 0.01));
  if (Math.abs(payable.amountCents - bill.amountCents) <= tolerance) {
    score += 0.25;
    reasons.push("valor compatível");
  }
  return { score: Math.min(score, 1), reasons };
}
