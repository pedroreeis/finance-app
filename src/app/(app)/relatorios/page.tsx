import { CashflowChart, CategoryChart } from "@/components/charts";
import { MetricCard, PageHeader } from "@/components/ui";
import { currentMonth, monthBounds, monthLabel, previousMonth } from "@/lib/dates";
import { all, one } from "@/lib/db";
import { formatMoney, percent } from "@/lib/money";

export const dynamic = "force-dynamic";

function monthsUntil(end: string, count: number) {
  const output = [end];
  while (output.length < count) output.unshift(previousMonth(output[0]));
  return output;
}

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ range?: string; from?: string; to?: string }> }) {
  const query = await searchParams;
  const range = ["3", "6", "12"].includes(query.range || "") ? Number(query.range) : 6;
  let months = monthsUntil(currentMonth(), range);
  if (query.range === "custom" && /^\d{4}-\d{2}$/.test(query.from || "") && /^\d{4}-\d{2}$/.test(query.to || "")) {
    months = [];
    let cursor = query.from!;
    while (cursor <= query.to! && months.length < 36) { months.push(cursor); const [y, m] = cursor.split("-").map(Number); cursor = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`; }
  }
  const cashflow = months.map((month) => {
    const bounds = monthBounds(month);
    const row = one<{ income: number; expenses: number }>(
      `SELECT COALESCE(SUM(CASE WHEN amount_cents>0 THEN amount_cents ELSE 0 END),0) income,
       COALESCE(ABS(SUM(CASE WHEN amount_cents<0 THEN amount_cents ELSE 0 END)),0) expenses FROM transactions
       WHERE date>=? AND date<? AND deleted_at IS NULL AND status!='PENDING' AND classification IN ('REGULAR','REFUND','REVERSAL','CASHBACK')`, bounds.start, bounds.end
    ) || { income: 0, expenses: 0 };
    return { month: monthLabel(month).split(" de ")[0].slice(0, 3), ...row };
  });
  const start = monthBounds(months[0]).start; const end = monthBounds(months.at(-1)!).end;
  const categories = all<{ name: string; value: number; color: string }>(
    `SELECT c.name,c.color,ABS(SUM(t.amount_cents)) value FROM transactions t JOIN categories c ON c.id=COALESCE(t.manual_category_id,t.category_id)
     WHERE t.date>=? AND t.date<? AND t.amount_cents<0 AND t.deleted_at IS NULL AND t.classification='REGULAR' GROUP BY c.id ORDER BY value DESC LIMIT 10`, start, end
  );
  const accounts = all<{ name: string; value: number }>(
    `SELECT a.name,ABS(SUM(t.amount_cents)) value FROM transactions t JOIN financial_accounts a ON a.id=t.account_id
     WHERE t.date>=? AND t.date<? AND t.amount_cents<0 AND t.deleted_at IS NULL AND t.classification='REGULAR' GROUP BY a.id ORDER BY value DESC`, start, end
  );
  const fixed = one<{ total: number }>("SELECT COALESCE(SUM(amount_cents),0) total FROM payables WHERE due_date>=? AND due_date<? AND is_fixed=1 AND status!='CANCELED'", start, end)?.total || 0;
  const income = cashflow.reduce((sum, row) => sum + row.income, 0); const expenses = cashflow.reduce((sum, row) => sum + row.expenses, 0);
  const cards = all<{ name: string; used: number; limit_value: number }>("SELECT name,MAX(balance_cents,0) used,COALESCE(credit_limit_cents,0) limit_value FROM financial_accounts WHERE type='CREDIT' AND archived_at IS NULL");
  return (
    <>
      <PageHeader eyebrow="Análise histórica" title="Relatórios" description="Evolução financeira consolidada com transferências próprias e pagamentos de fatura excluídos das despesas." actions={<form className="range-form"><select name="range" defaultValue={query.range || "6"}><option value="3">3 meses</option><option value="6">6 meses</option><option value="12">12 meses</option><option value="custom">Personalizado</option></select><input type="month" name="from" defaultValue={query.from} aria-label="Mês inicial" /><input type="month" name="to" defaultValue={query.to} aria-label="Mês final" /><button className="button secondary">Aplicar</button></form>} />
      <section className="metric-grid"><MetricCard label="Receitas no período" value={formatMoney(income)} tone="good" /><MetricCard label="Despesas no período" value={formatMoney(expenses)} /><MetricCard label="Saldo líquido" value={formatMoney(income - expenses)} tone={income - expenses < 0 ? "danger" : "accent"} /><MetricCard label="Contas fixas" value={formatMoney(fixed)} /></section>
      <section className="panel"><div className="panel-head"><div><h2>Evolução mensal</h2><p>Receitas e despesas por competência.</p></div></div><CashflowChart data={cashflow} /></section>
      <section className="content-grid"><article className="panel"><div className="panel-head"><div><h2>Gastos por categoria</h2><p>Período selecionado.</p></div></div><CategoryChart data={categories} /></article><article className="panel"><div className="panel-head"><div><h2>Gastos por conta</h2></div></div><div className="list">{accounts.map((account) => <div className="list-row" key={account.name}><strong>{account.name}</strong><span className="amount">{formatMoney(account.value)}</span></div>)}</div></article></section>
      <section className="panel"><div className="panel-head"><div><h2>Uso dos cartões</h2><p>Limite não compõe patrimônio financeiro.</p></div></div><div className="account-cards">{cards.map((card) => { const usage = card.limit_value ? card.used / card.limit_value : null; return <div className="account-card" key={card.name}><h3>{card.name}</h3><strong className="account-balance">{formatMoney(card.used)}</strong><div className="account-meta"><span>{usage === null ? "Limite indisponível" : percent(usage)}</span><span>{formatMoney(card.limit_value)} de limite</span></div>{usage !== null ? <div className={`progress ${usage > .8 ? "danger" : usage > .5 ? "warning" : ""}`} style={{ marginTop: 12 }}><span style={{ width: `${Math.min(100, usage * 100)}%` }} /></div> : null}</div>; })}</div></section>
    </>
  );
}
