import { describe, expect, it } from "vitest";
import { isPublicHttpsUrl } from "@/integrations/pluggy/config";

describe("configuração OAuth da Pluggy", () => {
  it("aceita somente HTTPS público", () => {
    expect(isPublicHttpsUrl("https://financeiro.exemplo.com.br")).toBe(true);
    expect(isPublicHttpsUrl("http://financeiro.exemplo.com.br")).toBe(false);
    expect(isPublicHttpsUrl("https://localhost:3000")).toBe(false);
    expect(isPublicHttpsUrl("http://127.0.0.1:3000")).toBe(false);
    expect(isPublicHttpsUrl("valor-inválido")).toBe(false);
  });
});
