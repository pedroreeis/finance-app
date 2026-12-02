import { beforeEach, describe, expect, it, vi } from "vitest";
import { getAccounts, getAllBills, getAllTransactions } from "@/integrations/pluggy/client";

function jsonResponse(value: unknown) {
  return new Response(JSON.stringify(value), {
    status: 200,
    headers: { "Content-Type": "application/json" }
  });
}

describe("cliente Pluggy", () => {
  beforeEach(() => {
    global.__pluggyAuthCache = { key: "test-api-key", expiresAt: Date.now() + 60 * 60_000 };
    vi.restoreAllMocks();
  });

  it("lista contas sem parâmetros de paginação não suportados", async () => {
    const fetchMock = vi.spyOn(global, "fetch").mockResolvedValue(jsonResponse({ results: [{ id: "account-1" }] }));

    await expect(getAccounts("item com espaço")).resolves.toEqual([{ id: "account-1" }]);
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.pluggy.ai/accounts?itemId=item%20com%20espa%C3%A7o",
      expect.objectContaining({ headers: expect.objectContaining({ "X-API-KEY": "test-api-key" }) })
    );
  });

  it("segue o cursor next das transações sem enviar pageSize", async () => {
    const fetchMock = vi
      .spyOn(global, "fetch")
      .mockResolvedValueOnce(jsonResponse({ results: [{ id: "tx-1" }], next: "?accountId=account-1&after=cursor" }))
      .mockResolvedValueOnce(jsonResponse({ results: [{ id: "tx-2" }], next: null }));

    await expect(getAllTransactions("account-1")).resolves.toEqual([{ id: "tx-1" }, { id: "tx-2" }]);
    expect(fetchMock.mock.calls.map(([url]) => String(url))).toEqual([
      "https://api.pluggy.ai/v2/transactions?accountId=account-1",
      "https://api.pluggy.ai/v2/transactions?accountId=account-1&after=cursor"
    ]);
  });

  it("pagina todas as faturas com os parâmetros suportados", async () => {
    const fetchMock = vi
      .spyOn(global, "fetch")
      .mockResolvedValueOnce(jsonResponse({ results: [{ id: "bill-1" }], totalPages: 2 }))
      .mockResolvedValueOnce(jsonResponse({ results: [{ id: "bill-2" }], totalPages: 2 }));

    await expect(getAllBills("card-1")).resolves.toEqual([{ id: "bill-1" }, { id: "bill-2" }]);
    expect(fetchMock.mock.calls.map(([url]) => String(url))).toEqual([
      "https://api.pluggy.ai/bills?accountId=card-1&page=1&pageSize=500",
      "https://api.pluggy.ai/bills?accountId=card-1&page=2&pageSize=500"
    ]);
  });
});
