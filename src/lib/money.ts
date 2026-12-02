export function toCents(value: number | string | null | undefined): number {
  if (value === null || value === undefined || value === "") return 0;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error("Valor monetário inválido");
    return Math.round((value + Number.EPSILON) * 100);
  }
  const input = value.trim().replace(/\s/g, "");
  const normalized = input.includes(",")
    ? input.replace(/\./g, "").replace(",", ".")
    : input;
  const numeric = normalized.replace(/[^0-9.-]/g, "");
  if (!/\d/.test(numeric)) throw new Error(`Valor monetário inválido: ${value}`);
  const parsed = Number(numeric);
  if (!Number.isFinite(parsed)) throw new Error(`Valor monetário inválido: ${value}`);
  return Math.round((parsed + Number.EPSILON) * 100);
}

export function formatMoney(cents: number, currency = "BRL", locale = "pt-BR") {
  return new Intl.NumberFormat(locale, { style: "currency", currency }).format(cents / 100);
}

export function percent(value: number | null, digits = 0) {
  if (value === null || !Number.isFinite(value)) return "Sem base";
  return new Intl.NumberFormat("pt-BR", {
    style: "percent",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits
  }).format(value);
}
