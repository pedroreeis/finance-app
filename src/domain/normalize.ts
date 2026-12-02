import { createHash } from "node:crypto";
import { toCents } from "@/lib/money";
import type { AccountType, DomainTransaction, TransactionClassification } from "./types";

export function normalizeText(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, " ")
    .trim()
    .toUpperCase();
}

function classify(description: string, operationType?: string): TransactionClassification {
  const text = `${normalizeText(description)} ${normalizeText(operationType || "")}`;
  if (/CASHBACK|DINHEIRO DE VOLTA/.test(text)) return "CASHBACK";
  if (/ESTORNO|CHARGEBACK|REVERSAO|REFUND|REEMBOLSO/.test(text)) return "REFUND";
  if (/PAGAMENTO.*FATURA|PGTO.*CARTAO|PAGTO.*CARTAO/.test(text)) return "CARD_PAYMENT";
  return "REGULAR";
}

export function normalizeSign(
  rawAmountCents: number,
  accountType: AccountType,
  type?: string,
  classification: TransactionClassification = "REGULAR"
) {
  const txType = (type || "").toUpperCase();
  if (["REFUND", "REVERSAL", "CASHBACK"].includes(classification)) return Math.abs(rawAmountCents);
  if (accountType === "CREDIT") {
    if (classification === "CARD_PAYMENT" || txType === "CREDIT") return Math.abs(rawAmountCents);
    return -Math.abs(rawAmountCents);
  }
  if (txType === "DEBIT") return -Math.abs(rawAmountCents);
  if (txType === "CREDIT") return Math.abs(rawAmountCents);
  return rawAmountCents;
}

export function transactionFingerprint(input: {
  accountId: string;
  date: string;
  amountCents: number;
  description: string;
}) {
  return createHash("sha256")
    .update(`${input.accountId}|${input.date.slice(0, 10)}|${input.amountCents}|${normalizeText(input.description)}`)
    .digest("hex");
}

export function normalizePluggyTransaction(
  raw: Record<string, any>,
  accountId: string,
  accountType: AccountType
): DomainTransaction {
  const description = String(raw.description || raw.descriptionRaw || "Lançamento sem descrição");
  const rawAmountCents = toCents(raw.amount);
  const classification = classify(description, raw.operationType);
  return {
    id: String(raw.id || ""),
    externalId: raw.id ? String(raw.id) : undefined,
    accountId,
    accountType,
    date: String(raw.date || raw.createdAt || new Date().toISOString()).slice(0, 10),
    description,
    descriptionRaw: raw.descriptionRaw,
    rawAmountCents,
    amountCents: normalizeSign(rawAmountCents, accountType, raw.type, classification),
    type: raw.type,
    status: String(raw.status || "POSTED").toUpperCase(),
    operationType: raw.operationType,
    paymentData: raw.paymentData,
    creditCardMetadata: raw.creditCardMetadata,
    classification
  };
}
