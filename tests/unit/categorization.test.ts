import { describe, expect, it } from "vitest";
import { heuristicCategory, merchantRuleToken } from "@/domain/categorization";

describe("categorização automática", () => {
  it("trata Mercado Livre como gasto do carro antes da regra genérica de mercado", () => {
    expect(heuristicCategory("MERCPAGO * MERCADO LIVRE 03/10")).toBe("carro");
    expect(heuristicCategory("Mercado Livre")).toBe("carro");
  });

  it("reconhece casas de show informadas pelo usuário", () => {
    expect(heuristicCategory("Savage Club ingresso")).toBe("lazer");
    expect(heuristicCategory("Espaço Cultural pagamento")).toBe("lazer");
    expect(heuristicCategory("Savana Eventos")).toBe("lazer");
  });

  it("não deixa Mercado Livre cair em alimentação", () => {
    expect(heuristicCategory("Supermercado Central")).toBe("alimentacao");
    expect(heuristicCategory("Mercado Livre Brasil")).not.toBe("alimentacao");
  });

  it("remove ruído ao criar regra a partir de uma descrição", () => {
    expect(merchantRuleToken("PAGAMENTO CARTAO SAVAGE CLUB LTDA")).toBe("SAVAGE CLUB");
  });
});
