import type { CategoryRuleMatcher } from "./types";
import { normalizeText } from "./normalize";

export interface CategorizationInput {
  description: string;
  accountId: string;
  institution?: string;
  operationType?: string;
  amountCents: number;
  transactionType?: string;
}

export function matchesRule(input: CategorizationInput, matcher: CategoryRuleMatcher) {
  const description = normalizeText(input.description);
  if (matcher.contains && !description.includes(normalizeText(matcher.contains))) return false;
  if (matcher.startsWith && !description.startsWith(normalizeText(matcher.startsWith)))
    return false;
  if (matcher.regex) {
    try {
      if (!new RegExp(matcher.regex, "i").test(input.description)) return false;
    } catch {
      return false;
    }
  }
  if (matcher.accountId && matcher.accountId !== input.accountId) return false;
  if (
    matcher.institution &&
    normalizeText(matcher.institution) !== normalizeText(input.institution || "")
  )
    return false;
  if (
    matcher.operationType &&
    normalizeText(matcher.operationType) !== normalizeText(input.operationType || "")
  )
    return false;
  if (matcher.minAmount !== undefined && Math.abs(input.amountCents) < matcher.minAmount)
    return false;
  if (matcher.maxAmount !== undefined && Math.abs(input.amountCents) > matcher.maxAmount)
    return false;
  if (matcher.transactionType && matcher.transactionType !== input.transactionType) return false;
  return true;
}

// A ordem é parte da regra: exceções pessoais vêm antes de termos genéricos.
export const INTERNAL_HEURISTICS: Array<[RegExp, string]> = [
  [/(?:\bMERCADO\s*LIVRE\b|\bMERCADOLIVRE\b|\bMELI\b)/, "carro"],
  [/\b(SAVAGE|SAVANA|CULTURAL)\b/, "lazer"],
  [/\b(SYMP(LA|A)|INGRESSO|CINEMA|CINEMARK|TEATRO|SHOW|EVENTO|PUB)\b/, "lazer"],
  [
    /\b(IFOOD|RAPPI|ZE DELIVERY|RESTAURANTE|LANCHONETE|PADARIA|SUPERMERCADO|ATACADAO|ASSAI|CARREFOUR|PAO DE ACUCAR)\b/,
    "alimentacao"
  ],
  [/\bMERCADO\b(?!\s+LIVRE)/, "alimentacao"],
  [/\b(UBER|99APP|99 POP|METRO|ONIBUS|PASSAGEM|BUSER|BLABLACAR)\b/, "transporte"],
  [
    /\b(SHELL|IPIRANGA|PETROBRAS|POSTO|COMBUSTIVEL|GASOLINA|ETANOL|AUTO PECAS|AUTOPARTS|OFICINA|MECANICA|PNEU|ESTACIONAMENTO|PEDAGIO|SEM PARAR|VELOE|DETRAN)\b/,
    "carro"
  ],
  [/\b(UNIA|UNIVERSIDADE|FACULDADE|ESCOLA|CURSO|ALURA|UDEMY|COURSERA)\b/, "educacao"],
  [
    /\b(NETFLIX|SPOTIFY|PRIME VIDEO|AMAZON PRIME|DISNEY|GLOBOPLAY|YOUTUBE PREMIUM|GOOGLE ONE|MICROSOFT 365|ADOBE|CANVA|DEEZER|MAX COM)\b/,
    "assinaturas"
  ],
  [/\b(FARMACIA|DROGARIA|HOSPITAL|CLINICA|LABORATORIO|ODONTO|DENTISTA|PLANO DE SAUDE)\b/, "saude"],
  [/\b(ALUGUEL|CONDOMINIO|ENERGIA|ENEL|SABESP|INTERNET|VIVO|CLARO|TELEFONICA)\b/, "casa"],
  [/\b(SHOPEE|AMAZON|MAGAZINE LUIZA|MAGALU|RENNER|RIACHUELO|C A MODAS|SHEIN)\b/, "compras"]
];

export function heuristicCategory(description: string) {
  const normalized = normalizeText(description);
  return INTERNAL_HEURISTICS.find(([pattern]) => pattern.test(normalized))?.[1] || null;
}

const RULE_NOISE = new Set([
  "PAG",
  "PAGAMENTO",
  "COMPRA",
  "DEBITO",
  "CREDITO",
  "CARTAO",
  "PIX",
  "TED",
  "DOC",
  "TRANSACAO",
  "LTDA",
  "SA",
  "BRASIL"
]);

export function merchantRuleToken(description: string) {
  return normalizeText(description)
    .split(" ")
    .filter((part) => part.length >= 3 && !/^\d+$/.test(part) && !RULE_NOISE.has(part))
    .slice(0, 3)
    .join(" ");
}
