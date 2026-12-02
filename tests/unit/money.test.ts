import { describe, expect, it } from "vitest";
import { toCents } from "@/lib/money";

describe("normalização de dinheiro", () => {
  it("converte formatos brasileiros para centavos inteiros", () => {
    expect(toCents("R$ 1.234,56")).toBe(123456);
    expect(toCents("0,10")).toBe(10);
    expect(toCents(10.1)).toBe(1010);
  });
  it("rejeita valores inválidos", () => expect(() => toCents("abc")).toThrow());
});
