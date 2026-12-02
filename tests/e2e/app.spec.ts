import { expect, test } from "@playwright/test";

async function login(page: import("@playwright/test").Page) {
  await page.goto("/login");
  await page.getByLabel("Senha").fill("test-password-123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL((url) => url.pathname === "/dashboard");
}

test("login e dashboard", async ({ page }) => {
  await login(page);
  await expect(page.getByText("Quanto preciso para fechar o mês?")).toBeVisible();
  await expect(page.getByText("Cartões — fatura em aberto estimada")).toBeVisible();
  await expect(page.locator("section.hero-card")).toContainText("R$ 850,00");
  await expect(page.getByText("Saldo disponível").first()).toBeVisible();
  await page.screenshot({ path: "test-results/dashboard-desktop.png", fullPage: true });
});

test("contas e detalhe de conta", async ({ page }) => {
  await login(page);
  await page.goto("/contas");
  await expect(page.getByRole("heading", { name: "Contas", exact: true })).toBeVisible();
  await page.getByRole("link", { name: /Banco Horizonte: Conta \+ cartão/ }).click();
  await expect(page).toHaveURL((url) => url.pathname === "/contas/instituicoes/inst-e2e");
  await page.getByRole("link", { name: /Conta Essencial/ }).click();
  await expect(page).toHaveURL((url) => url.pathname === "/contas/bank-e2e");
  await expect(page.getByRole("heading", { name: "Conta Essencial" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Transações", exact: true })).toBeVisible();
});

test("nova conta a pagar e marcar como paga", async ({ page }) => {
  await login(page);
  await page.goto("/contas-a-pagar");
  await page.getByText("Nova conta", { exact: true }).click();
  await page.getByLabel("Conta", { exact: true }).fill("Seguro residencial E2E");
  const due = new Date();
  await page.getByLabel("Vencimento", { exact: true }).fill(due.toISOString().slice(0, 10));
  await page.getByLabel("Valor", { exact: true }).fill("89,90");
  await page.getByRole("button", { name: "Salvar conta" }).click();
  await expect(page.getByText("Seguro residencial E2E")).toBeVisible();
  const row = page.getByRole("row").filter({ hasText: "Seguro residencial E2E" });
  await row.getByRole("button", { name: "Marcar paga" }).click();
  await expect(row.getByText("Pago", { exact: true })).toBeVisible();
});

test("recategorizar transação", async ({ page }) => {
  await login(page);
  await page.goto("/transacoes");
  const row = page.getByRole("row").filter({ hasText: "Mercado do Bairro" });
  await row.getByText("Editar", { exact: true }).click();
  await row.getByLabel("Categoria").selectOption({ label: "Casa" });
  await row.getByRole("button", { name: "Aplicar" }).click();
  await expect(row.getByRole("cell", { name: "Casa", exact: true })).toBeVisible();
});

test("recomendações são auditáveis", async ({ page }) => {
  await login(page);
  await page.goto("/recomendacoes");
  await expect(page.getByRole("heading", { name: "Recomendações" })).toBeVisible();
  await expect(page.getByText("Regra disparada:").first()).toBeVisible();
});

test("layout móvel principal", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  await expect(page.locator("nav.mobile-nav")).toBeVisible();
  await expect(page.locator("aside.sidebar")).toBeHidden();
  await expect(page.locator("body")).toHaveCSS("overflow-x", "hidden");
  await page.screenshot({ path: "test-results/dashboard-mobile.png", fullPage: true });
});

test("sheets móveis têm fechamento explícito", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  await page.goto("/transacoes");
  await page.getByRole("button", { name: "Novo lançamento" }).click();
  await expect(page.getByRole("dialog", { name: "Novo lançamento" })).toBeVisible();
  await page.getByRole("button", { name: "Fechar" }).click();
  await expect(page.getByRole("dialog", { name: "Novo lançamento" })).toBeHidden();
});
