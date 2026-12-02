import { notFound } from "next/navigation";
import { BalanceChart } from "@/components/charts";
import { EmptyState, MetricCard, Money, PageHeader, StatusBadge } from "@/components/ui";
import { all, one } from "@/lib/db";
import { currentMonth, monthBounds } from "@/lib/dates";
import { formatMoney, percent } from "@/lib/money";

export const dynamic = "force-dynamic";

interface Account {
  id: string; name: string; type: "BANK" | "CREDIT"; subtype: string | null; balance_cents: number;
  credit_limit_cents: number | null; available_credit_limit_cents: number | null; due_date: string | null;
  close_date: string | null; brand: string | null; masked_number: string | null; status: string | null; institution: string;
  automatically_invested_balance_cents: number | null;
}

export default async function AccountDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const account = one<Account>(
    "SELECT a.*,COALESCE(i.name,'Instituição') institution FROM financial_accounts a LEFT JOIN institutions i ON i.id=a.institution_id WHERE a.id=? AND a.archived_at IS NULL",
    id
  );
  if (!account) notFound();
  const { start, end } = monthBounds(currentMonth());
  const transactions = all<{ id: string; date: string; description: string; amount_cents: number; status: string; category: string; classification: string; credit_card_metadata: string | null }>(
    `SELECT t.id,t.date,t.description,t.amount_cents,t.status,t.classification,t.credit_card_metadata,COALESCE(c.name,'Sem categoria') category FROM transactions t
     LEFT JOIN categories c ON c.id=COALESCE(t.manual_category_id,t.category_id)
     WHERE t.account_id=? AND t.deleted_at IS NULL ORDER BY t.date DESC LIMIT 100`,
    id
  );
  const monthly = transactions.filter((tx) => tx.date >= start && tx.date < end && !["PENDING"].includes(tx.status));
  const income = monthly.filter((tx) => tx.amount_cents > 0).reduce((sum, tx) => sum + tx.amount_cents, 0);
  const expenses = Math.abs(monthly.filter((tx) => tx.amount_cents < 0).reduce((sum, tx) => sum + tx.amount_cents, 0));
  const chronological = [...transactions].reverse();
  const totalMovement = chronological.reduce((sum, tx) => sum + tx.amount_cents, 0);
  const history = chronological.reduce<{ running: number; points: Array<{ label: string; value: number }> }>(
    (state, tx) => {
      const running = state.running + tx.amount_cents;
      return {
        running,
        points: [...state.points, { label: new Date(`${tx.date}T12:00:00Z`).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" }), value: running }]
      };
    },
    { running: account.balance_cents - totalMovement, points: [] }
  ).points;
  const bills = account.type === "CREDIT" ? all<{ id: string; due_date: string; closing_date: string | null; total_amount_cents: number; minimum_payment_cents: number | null; status: string | null }>(
    "SELECT * FROM credit_card_bills WHERE account_id=? ORDER BY due_date DESC",
    id
  ) : [];
  const used = Math.max(0, account.balance_cents);
  const utilization = account.credit_limit_cents ? used / account.credit_limit_cents : null;
  const pendingPurchases = transactions.filter((transaction) => transaction.status === "PENDING").length;
  const cardPayments = transactions.filter((transaction) => transaction.classification === "CARD_PAYMENT").length;
  const reversals = transactions.filter((transaction) => ["REFUND", "REVERSAL", "CASHBACK"].includes(transaction.classification)).length;
  const installments = transactions.filter((transaction) => {
    if (!transaction.credit_card_metadata) return false;
    try {
      const metadata = JSON.parse(transaction.credit_card_metadata) as Record<string, unknown>;
      return Boolean(metadata.installmentNumber || metadata.totalInstallments || metadata.installmentCount);
    } catch {
      return false;
    }
  }).length;
  return (
    <>
      <PageHeader eyebrow={`${account.institution} · ${account.type === "BANK" ? "Conta bancária" : "Cartão de crédito"}`} title={account.name} description={account.masked_number || "Número indisponível"} actions={account.status ? <StatusBadge status={account.status} /> : undefined} />
      {account.type === "BANK" ? <section className="metric-grid"><MetricCard label="Saldo atual" value={formatMoney(account.balance_cents)} tone="accent" /><MetricCard label="Receitas do mês" value={formatMoney(income)} tone="good" /><MetricCard label="Despesas do mês" value={formatMoney(expenses)} /><MetricCard label="Fluxo líquido" value={formatMoney(income - expenses)} tone={income - expenses < 0 ? "danger" : "good"} />{account.automatically_invested_balance_cents ? <MetricCard label="Aplicação automática" value={formatMoney(account.automatically_invested_balance_cents)} /> : null}</section> : <section className="metric-grid"><MetricCard label="Utilizado" value={formatMoney(used)} tone="accent" /><MetricCard label="Limite total" value={account.credit_limit_cents == null ? "Indisponível" : formatMoney(account.credit_limit_cents)} /><MetricCard label="Disponível" value={account.available_credit_limit_cents == null ? "Indisponível" : formatMoney(account.available_credit_limit_cents)} tone="good" /><MetricCard label="Utilização" value={utilization === null ? "Indisponível" : percent(utilization)} note={`Fecha ${account.close_date || "—"} · vence ${account.due_date || "—"}`} tone={utilization !== null && utilization > .8 ? "danger" : "default"} /></section>}
      <section className="content-grid">
        <article className="panel"><div className="panel-head"><div><h2>{account.type === "BANK" ? "Evolução do saldo" : "Movimentação do cartão"}</h2><p>Reconstrução baseada nas transações disponíveis.</p></div></div>{history.length ? <BalanceChart data={history.slice(-40)} /> : <EmptyState title="Sem histórico" text="A Pluggy ainda não forneceu transações para esta conta." />}</article>
        <article className="panel"><div className="panel-head"><div><h2>Resumo</h2><p>Informações disponíveis na fonte.</p></div></div><div className="list"><div className="list-row"><div><strong>Tipo</strong><small>{account.subtype || account.type}</small></div></div><div className="list-row"><div><strong>Bandeira</strong><small>{account.brand || "Informação indisponível"}</small></div></div>{account.type === "BANK" ? <div className="list-row"><div><strong>Transferências detectadas</strong><small>{transactions.filter((tx) => tx.classification === "OWN_TRANSFER").length || "Nenhuma no recorte"}</small></div></div> : <><div className="list-row"><div><strong>Compras pendentes</strong><small>{pendingPurchases || "Nenhuma no recorte"}</small></div></div><div className="list-row"><div><strong>Pagamentos e estornos</strong><small>{cardPayments} pagamentos · {reversals} estornos/cashbacks</small></div></div><div className="list-row"><div><strong>Compras parceladas</strong><small>{installments || "Informação indisponível"}</small></div></div></>}</div></article>
      </section>
      {account.type === "CREDIT" ? <section className="panel"><div className="panel-head"><div><h2>Histórico de faturas</h2><p>Faturas fornecidas pela Pluggy. Parcelas futuras não são estimadas.</p></div></div>{bills.length ? <div className="data-table-wrap mobile-cards"><table className="data-table"><thead><tr><th>Vencimento</th><th>Fechamento</th><th>Total</th><th>Mínimo</th><th>Status</th></tr></thead><tbody>{bills.map((bill) => <tr key={bill.id}><td data-label="Vencimento">{new Date(`${bill.due_date}T12:00:00Z`).toLocaleDateString("pt-BR")}</td><td data-label="Fechamento">{bill.closing_date ? new Date(`${bill.closing_date}T12:00:00Z`).toLocaleDateString("pt-BR") : "Indisponível"}</td><td data-label="Total"><Money cents={bill.total_amount_cents} /></td><td data-label="Mínimo">{bill.minimum_payment_cents == null ? "Indisponível" : <Money cents={bill.minimum_payment_cents} />}</td><td data-label="Status"><StatusBadge status={bill.status || "Disponível"} /></td></tr>)}</tbody></table></div> : <EmptyState title="Sem faturas disponíveis" text="A instituição ainda não forneceu histórico de faturas para este cartão." />}</section> : null}
      <section className="panel"><div className="panel-head"><div><h2>Transações</h2><p>Últimos 100 lançamentos desta conta.</p></div></div>{transactions.length ? <div className="data-table-wrap mobile-cards"><table className="data-table"><thead><tr><th>Data</th><th>Descrição</th><th>Categoria</th><th>Status</th><th>Valor</th></tr></thead><tbody>{transactions.map((tx) => <tr key={tx.id}><td data-label="Data">{new Date(`${tx.date}T12:00:00Z`).toLocaleDateString("pt-BR")}</td><td data-label="Descrição"><strong>{tx.description}</strong></td><td data-label="Categoria">{tx.category}</td><td data-label="Status"><StatusBadge status={tx.status} /></td><td data-label="Valor"><Money cents={tx.amount_cents} className={`amount ${tx.amount_cents < 0 ? "expense" : "income"}`} /></td></tr>)}</tbody></table></div> : <EmptyState title="Sem transações" text="Sincronize a conexão para buscar os lançamentos disponíveis." />}</section>
    </>
  );
}
