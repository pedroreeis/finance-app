export type AccountType = "BANK" | "CREDIT";
export type TransactionClassification =
  | "REGULAR"
  | "OWN_TRANSFER"
  | "CARD_PAYMENT"
  | "REFUND"
  | "REVERSAL"
  | "CASHBACK";

export interface DomainTransaction {
  id: string;
  externalId?: string;
  accountId: string;
  accountType: AccountType;
  date: string;
  description: string;
  descriptionRaw?: string;
  amountCents: number;
  rawAmountCents: number;
  type?: string;
  status: string;
  operationType?: string;
  paymentData?: Record<string, unknown>;
  creditCardMetadata?: Record<string, unknown>;
  classification: TransactionClassification;
}

export interface CategoryRuleMatcher {
  contains?: string;
  startsWith?: string;
  regex?: string;
  accountId?: string;
  institution?: string;
  operationType?: string;
  minAmount?: number;
  maxAmount?: number;
  transactionType?: string;
}

export interface Recommendation {
  key: string;
  title: string;
  priority: "high" | "attention" | "neutral" | "positive";
  metric: string;
  currentValue: string;
  rule: string;
  explanation: string;
  action: string;
  href: string;
}
