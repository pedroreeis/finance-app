import { saveBudget } from "@/app/actions";
import { EmptyState, MetricCard, PageHeader } from "@/components/ui";
import { currentMonth, monthBounds } from "@/lib/dates";
import { all } from "@/lib/db";
import { formatMoney, percent } from "@/lib/money";

export const dynamic = "force-dynamic";

export default async function BudgetsPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const query = await searchParams;
  const month = /^\d{4}-\d{2}$/.test(query.month || "") ? query.month! : currentMonth();
  const { start, end } = monthBounds(month);
  const categories = all<{ id: string; name: string; color: string }>("SELECT id,name,color FROM categories WHERE archived_at IS NULL AND slug!='sem-categoria' ORDER BY name");
  const budgets = all<{ id: string; category_id: string | null; amount_cents: number }>("SELECT * FROM budgets WHERE month=?", month);
  const spent = all<{ category_id: string; amount: number }>(
    `SELECT COALESCE(t.manual_category_id,t.category_id) category_id,ABS(SUM(t.amount_cents)) amount FROM transactions t
     WHERE t.date>=? AND t.date<? AND t.amount_cents<0 AND t.deleted_at IS NULL AND t.classification='REGULAR' GROUP BY category_id`, start, end
  );
  const spentMap = new Map(spent.map((item) => [item.category_id, item.amount]));
  const rows = categories.map((category) => ({ ...category, budget: budgets.find((item) => item.category_id === category.id)?.amount_cents || 0, spent: spentMap.get(category.id) || 0 }));
  const general = budgets.find((item) => item.category_id === null)?.amount_cents || 0;
  const totalSpent = spent.reduce((sum, item) => sum + item.amount, 0);
  const elapsed = new Date().getMonth() + 1 === Number(month.slice(5, 7)) ? new Date().getDate() / new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate() : 1;
  const projection = elapsed > 0 ? Math.round(totalSpent / elapsed) : totalSpent;
  return (
    <>
      <PageHeader eyebrow="Planejamento" title="Orçamentos" description="Compare planejado e realizado. A projeção usa o ritmo do mês, sem prever transações específicas." actions={<form className="month-form"><input type="month" name="month" defaultValue={month} /><button className="button secondary">Ver mês</button></form>} />
      <section className="metric-grid"><MetricCard label="Orçamento geral" value={general ? formatMoney(general) : "Não definido"} tone="accent" /><MetricCard label="Realizado" value={formatMoney(totalSpent)} /><MetricCard label="Restante" value={general ? formatMoney(general - totalSpent) : "—"} tone={general && totalSpent > general ? "danger" : "good"} /><MetricCard label="Projeção no fechamento" value={formatMoney(projection)} note="Com base no ritmo atual" /></section>
      <section className="content-grid"><article className="panel"><div className="panel-head"><div><h2>Orçamento mensal geral</h2><p>Limite de referência para todas as despesas.</p></div></div><form action={saveBudget} className="inline-form"><input type="hidden" name="month" value={month} /><label>Valor<input name="amount" defaultValue={general ? (general / 100).toFixed(2).replace(".", ",") : ""} inputMode="decimal" placeholder="0,00" required /></label><button className="button primary">Salvar</button></form></article><article className="panel"><div className="panel-head"><div><h2>Leitura do mês</h2></div></div><div className="progress-row"><div className="progress-label"><span>Uso do orçamento</span><strong>{general ? percent(totalSpent / general) : "—"}</strong></div><div className={`progress ${general && totalSpent / general > 1 ? "danger" : totalSpent / general > .8 ? "warning" : ""}`}><span style={{ width: `${general ? Math.min(100, totalSpent / general * 100) : 0}%` }} /></div></div></article></section>
      <section className="panel"><div className="panel-head"><div><h2>Por categoria</h2><p>Defina apenas onde um teto específico fizer sentido.</p></div></div>{rows.length ? <div className="budget-list">{rows.map((row) => { const usage = row.budget ? row.spent / row.budget : 0; const remaining = row.budget - row.spent; return <div className="budget-row" key={row.id}><div className="budget-title"><i style={{ background: row.color }} /><div><strong>{row.name}</strong><small>{row.budget ? `${formatMoney(row.spent)} de ${formatMoney(row.budget)}` : `${formatMoney(row.spent)} realizados · sem orçamento`}</small></div></div><div className="budget-status"><strong>{row.budget ? percent(usage) : "—"}</strong><small>{row.budget ? `${remaining >= 0 ? "Restam" : "Excedeu"} ${formatMoney(Math.abs(remaining))}` : "Defina um limite"}</small></div><div className={`progress ${usage > 1 ? "danger" : usage > .8 ? "warning" : ""}`}><span style={{ width: `${Math.min(100, usage * 100)}%` }} /></div><form action={saveBudget} className="inline-form"><input type="hidden" name="month" value={month} /><input type="hidden" name="categoryId" value={row.id} /><label>Planejado<input name="amount" defaultValue={row.budget ? (row.budget / 100).toFixed(2).replace(".", ",") : ""} inputMode="decimal" placeholder="0,00" required /></label><button className="button secondary small">Salvar</button></form></div>;})}</div> : <EmptyState title="Sem categorias" text="Crie categorias nas configurações antes de definir limites." />}</section>
    </>
  );
}
