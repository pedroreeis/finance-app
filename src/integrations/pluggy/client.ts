import { isPublicHttpsUrl } from "@/integrations/pluggy/config";

const BASE_URL = "https://api.pluggy.ai";

declare global {
  var __pluggyAuthCache: { key: string; expiresAt: number } | undefined;
}

export class PluggyError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: string
  ) {
    super(message);
  }
}

async function responseJson(response: Response) {
  const text = await response.text();
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    return { message: text };
  }
}

export async function getPluggyApiKey() {
  if (global.__pluggyAuthCache && global.__pluggyAuthCache.expiresAt > Date.now() + 5 * 60_000) {
    return global.__pluggyAuthCache.key;
  }
  const clientId = process.env.PLUGGY_CLIENT_ID;
  const clientSecret = process.env.PLUGGY_CLIENT_SECRET;
  if (!clientId || !clientSecret) throw new Error("Credenciais Pluggy não configuradas");
  const response = await fetch(`${BASE_URL}/auth`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ clientId, clientSecret }),
    cache: "no-store"
  });
  const data = await responseJson(response);
  if (!response.ok || !data.apiKey) {
    throw new PluggyError(data.message || "Falha ao autenticar na Pluggy", response.status, data.codeDescription || data.code);
  }
  global.__pluggyAuthCache = { key: data.apiKey, expiresAt: Date.now() + 110 * 60_000 };
  return data.apiKey as string;
}

export async function pluggyFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const key = await getPluggyApiKey();
  const response = await fetch(`${BASE_URL}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      "X-API-KEY": key,
      ...init?.headers
    },
    cache: "no-store"
  });
  const data = await responseJson(response);
  if (!response.ok) {
    throw new PluggyError(data.message || `Erro Pluggy ${response.status}`, response.status, data.codeDescription || data.code);
  }
  return data as T;
}

export async function createConnectToken(itemId?: string, avoidDuplicates = true) {
  const baseUrl = process.env.PUBLIC_BASE_URL;
  const options: Record<string, unknown> = {
    clientUserId: "single-user",
    avoidDuplicates
  };
  if (baseUrl && isPublicHttpsUrl(baseUrl)) {
    options.oauthRedirectUri = `${baseUrl.replace(/\/$/, "")}/conexoes`;
  }
  return pluggyFetch<{ accessToken: string }>("/connect_token", {
    method: "POST",
    body: JSON.stringify({ ...(itemId ? { itemId } : {}), options })
  });
}

export const getItem = (itemId: string) => pluggyFetch<Record<string, any>>(`/items/${encodeURIComponent(itemId)}`);

export async function getAccounts(itemId: string) {
  const data = await pluggyFetch<{ results?: Record<string, any>[] } | Record<string, any>[]>(
    `/accounts?itemId=${encodeURIComponent(itemId)}`
  );
  return Array.isArray(data) ? data : data.results || [];
}

export async function getAllTransactions(accountId: string) {
  const results: Record<string, any>[] = [];
  let path: string | null = `/v2/transactions?accountId=${encodeURIComponent(accountId)}`;
  const seen = new Set<string>();
  while (path) {
    if (seen.has(path)) throw new Error("Cursor repetido na paginação da Pluggy");
    seen.add(path);
    const page: { results?: Record<string, any>[]; next?: string | null } = await pluggyFetch(path);
    results.push(...(page.results || []));
    if (!page.next) break;
    path = page.next.startsWith("http") ? page.next.replace(BASE_URL, "") : page.next.startsWith("?") ? `/v2/transactions${page.next}` : page.next;
  }
  return results;
}

export async function getAllBills(accountId: string) {
  const results: Record<string, any>[] = [];
  let page = 1;
  while (true) {
    const data = await pluggyFetch<{ results?: Record<string, any>[]; totalPages?: number }>(
      `/bills?accountId=${encodeURIComponent(accountId)}&page=${page}&pageSize=500`
    );
    results.push(...(data.results || []));
    if (!data.totalPages || page >= data.totalPages) break;
    page++;
  }
  return results;
}
