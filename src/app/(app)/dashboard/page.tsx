import Link from "next/link";
import { AlertTriangle, ArrowRight, Clock3 } from "lucide-react";
import { CategoryChart, CashflowChart } from "@/components/charts";
import { EmptyState, MetricCard, Money, PageHeader } from "@/components/ui";
import {
  currentMonth,
  dateTimeLabel,
  monthBounds,
  monthLabel,
  previousMonth,
  todayIso
} from "@/lib/dates";
import { all, one } from "@/lib/db";
import { formatMoney, percent } from "@/lib/money";
import { getDashboardMetrics } from "@/domain/metrics";
import { generateRecurringPayables } from "@/domain/recurring";
import { obligationsBefore, obligationsBetween } from "@/domain/obligations";

export const dynamic = "force-dynamic";

function recentMonths(month: string, count = 6) {
  const values = [month];
  while (values.length < count) values.unshift(previousMonth(values[0]));
  return values;
}

export default async function DashboardPage({
  searchParams
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  const query = await searchParams;
  const month = /^\d{4}-\d{2}$/.test(query.month || "") ? query.month! : currentMonth();
  if (month === currentMonth()) generateRecurringPayables(month);
  const metrics = getDashboardMetrics(month);
  const { start, end } = monthBounds(month);
  const hour = Number(
    new Intl.DateTimeFormat("pt-BR", {
      timeZone: process.env.TZ || "America/Sao_Paulo",
      hour: "2-digit",
      hour12: false
    }).format(new Date())
  );
  const greeting = hour < 12 ? "Bom dia" : hour < 18 ? "Boa tarde" : "Boa noite";
  const lastSync = one<{ last_synced_at: string }>(
    "SELECT MAX(last_synced_at) last_synced_at FROM pluggy_items WHERE archived_at IS NULL AND external_id!='manual'"
  )?.last_synced_at;
  const categoryData = all<{ name: string; color: string; value: number }>(
    `SELECT c.name,c.color,ABS(SUM(t.amount_cents)) value FROM transactions t
     JOIN categories c ON c.id=COALESCE(t.manual_category_id,t.category_id)
     WHERE t.date>=? AND t.date<? AND t.amount_cents<0 AND t.deleted_at IS NULL
       AND t.status!='PENDING' AND t.classification IN ('REGULAR','REFUND','REVERSAL','CASHBACK')
     GROUP BY c.id ORDER BY value DESC LIMIT 8`,
    start,
    end
  );
  const cashflow = recentMonths(month).map((value) => {
    const bounds = monthBounds(value);
    const sums = one<{ income: number; expenses: number }>(
      `SELECT COALESCE(SUM(CASE WHEN amount_cents>0 THEN amount_cents ELSE 0 END),0) income,
       COALESCE(ABS(SUM(CASE WHEN amount_cents<0 THEN amount_cents ELSE 0 END)),0) expenses
       FROM transactions WHERE date>=? AND date<? AND deleted_at IS NULL AND status!='PENDING'
       AND classification IN ('REGULAR','REFUND','REVERSAL','CASHBACK')`,
      bounds.start,
      bounds.end
    ) || { income: 0, expenses: 0 };
    return { month: monthLabel(value).split(" de ")[0].slice(0, 3), ...sums };
  });
  const upcoming = obligationsBetween(todayIso(), end)
    .filter((item) => ["PENDING", "PARTIAL"].includes(item.status))
    .slice(0, 6);
  const overdue = obligationsBefore(todayIso())
    .filter((item) => ["PENDING", "PARTIAL"].includes(item.status))
    .slice(0, 5);
  const review = all<{ id: string; title: string; type: string }>(
    "SELECT id,title,type FROM review_items WHERE status='OPEN' ORDER BY created_at DESC LIMIT 5"
  );
  const topExpenses = all<{
    id: string;
    description: string;
    date: string;
    amount_cents: number;
    category: string;
  }>(
    `SELECT t.id,t.description,t.date,t.amount_cents,COALESCE(c.name,'Sem categoria') category FROM transactions t
     LEFT JOIN categories c ON c.id=COALESCE(t.manual_category_id,t.category_id)
     WHERE t.date>=? AND t.date<? AND t.amount_cents<0 AND t.deleted_at IS NULL AND t.classification='REGULAR'
     ORDER BY t.amount_cents ASC LIMIT 5`,
    start,
    end
  );
  const comparison =
    metrics.monthOverMonth === null
      ? "Sem base de comparação com o mês anterior."
      : `Suas obrigações ficaram ${percent(Math.abs(metrics.monthOverMonth), 1)} ${metrics.monthOverMonth >= 0 ? "maiores" : "menores"} que no mês anterior.`;
  return (
    <>
      <PageHeader
        eyebrow="Visão financeira"
        title={`${greeting}.`}
        description={`Mês: ${monthLabel(month)} · ${lastSync ? `bancos atualizados em ${dateTimeLabel(lastSync)}` : "nenhuma sincronização bancária concluída"}`}
        actions={
          <form className="month-form">
            <input aria-label="Mês analisado" type="month" name="month" defaultValue={month} />
            <button className="button secondary">Analisar</button>
          </form>
        }
      />

      <section className="hero-card">
        <div>
          <span className="eyebrow">Quanto preciso para fechar o mês?</span>
          <h2>{formatMoney(metrics.remainingObligations)}</h2>
          <p>
            Este é o valor necessário para pagar cartões, boletos e demais contas restantes de{" "}
            {monthLabel(month)}.{" "}
            {metrics.estimatedOpenCardBills > 0
              ? `Inclui ${formatMoney(metrics.estimatedOpenCardBills)} como estimativa da fatura ainda aberta, calculada pelo saldo atual dos cartões.`
              : metrics.totalObligations > 0
                ? `Das obrigações de ${formatMoney(metrics.totalObligations)}, ${formatMoney(metrics.paidObligations)} já foram pagos.`
                : "Ainda não há obrigações registradas neste mês."}{" "}
            {comparison}
          </p>
          <div className="hero-breakdown" aria-label="Composição do valor restante">
            <span>
              <small>
                Cartões{metrics.estimatedOpenCardBills > 0 ? " — fatura em aberto estimada" : ""}
              </small>
              <strong>{formatMoney(metrics.remainingCardBills)}</strong>
            </span>
            <span>
              <small>Boletos e contas agendadas</small>
              <strong>{formatMoney(metrics.remainingBoletos)}</strong>
            </span>
          </div>
          {metrics.scheduledBoletosCount === 0 ? (
            <p className="hero-note">
              Nenhum boleto ou conta foi cadastrado. Registre os vencimentos em{" "}
              <Link href={`/contas-a-pagar?month=${month}`}>Contas a pagar</Link>.
            </p>
          ) : null}
          <Link className="button" href={`/contas-a-pagar?month=${month}`}>
            Ver contas <ArrowRight size={17} />
          </Link>
        </div>
        <div className="hero-side">
          <span>Para ficar totalmente em dia</span>
          <strong>{formatMoney(metrics.fullyCurrentAmount)}</strong>
          <small>Inclui {formatMoney(metrics.overduePreviousMonths)} de meses anteriores.</small>
        </div>
      </section>

      <section className="metric-grid" aria-label="Indicadores do mês">
        <MetricCard
          label="Saldo disponível"
          value={formatMoney(metrics.cashAvailable)}
          note="Somente contas bancárias"
          tone="accent"
        />
        <MetricCard label="Receitas do mês" value={formatMoney(metrics.income)} tone="good" />
        <MetricCard
          label="Gastos do mês"
          value={formatMoney(metrics.expenses)}
          note="Sem transferências e faturas pagas"
          tone={metrics.expenses > metrics.income && metrics.income > 0 ? "danger" : "default"}
        />
        <MetricCard
          label="Contas do mês"
          value={formatMoney(metrics.totalObligations)}
          note={`${formatMoney(metrics.paidObligations)} já pagos`}
        />
        <MetricCard label="Ainda falta pagar" value={formatMoney(metrics.remainingObligations)} />
        <MetricCard
          label="Saldo após contas"
          value={formatMoney(metrics.cashAfterBills)}
          tone={metrics.cashAfterBills < 0 ? "danger" : "good"}
        />
        <MetricCard
          label="Uso total dos cartões"
          value={formatMoney(metrics.cardDebt)}
          note="Não compõe patrimônio"
        />
        <MetricCard
          label="Orçamento utilizado"
          value={metrics.budgetUsage === null ? "Não definido" : percent(metrics.budgetUsage)}
          note={
            metrics.generalBudget
              ? `de ${formatMoney(metrics.generalBudget)}`
              : "Defina em Orçamentos"
          }
          tone={metrics.budgetUsage !== null && metrics.budgetUsage > 1 ? "danger" : "default"}
        />
      </section>

      <section className="content-grid">
        <article className="panel">
          <div className="panel-head">
            <div>
              <h2>Receitas e despesas</h2>
              <p>Fluxo consolidado, sem movimentações internas.</p>
            </div>
            <Link className="link-button" href="/relatorios">
              Relatórios
            </Link>
          </div>
          <CashflowChart data={cashflow} />
        </article>
        <article className="panel">
          <div className="panel-head">
            <div>
              <h2>Progresso do mês</h2>
              <p>Orçamento e compromissos.</p>
            </div>
          </div>
          <div className="progress-row">
            <div className="progress-label">
              <span>Orçamento</span>
              <strong>{metrics.budgetUsage === null ? "—" : percent(metrics.budgetUsage)}</strong>
            </div>
            <div
              className={`progress ${metrics.budgetUsage && metrics.budgetUsage > 1 ? "danger" : ""}`}
            >
              <span style={{ width: `${Math.min(100, (metrics.budgetUsage || 0) * 100)}%` }} />
            </div>
          </div>
          <div className="progress-row">
            <div className="progress-label">
              <span>Contas pagas</span>
              <strong>
                {metrics.totalObligations
                  ? percent(metrics.paidObligations / metrics.totalObligations)
                  : "—"}
              </strong>
            </div>
            <div className="progress">
              <span
                style={{
                  width: `${metrics.totalObligations ? Math.min(100, (metrics.paidObligations / metrics.totalObligations) * 100) : 0}%`
                }}
              />
            </div>
          </div>
          <div className="progress-row">
            <div className="progress-label">
              <span>Comprometido</span>
              <strong>{formatMoney(metrics.expenses + metrics.remainingObligations)}</strong>
            </div>
          </div>
        </article>
      </section>

      <section className="content-grid">
        <article className="panel">
          <div className="panel-head">
            <div>
              <h2>Gastos por categoria</h2>
              <p>Onde o dinheiro foi usado neste mês.</p>
            </div>
          </div>
          <CategoryChart data={categoryData} />
        </article>
        <article className="panel">
          <div className="panel-head">
            <div>
              <h2>Próximos vencimentos</h2>
              <p>Contas abertas até o fim do mês.</p>
            </div>
            <Clock3 size={18} className="subtle" />
          </div>
          {upcoming.length ? (
            <div className="list">
              {upcoming.map((item) => (
                <Link
                  href={
                    item.source === "PLUGGY_BILL" && item.account_id
                      ? `/contas/${item.account_id}`
                      : "/contas-a-pagar"
                  }
                  className="list-row"
                  key={item.id}
                >
                  <div>
                    <strong>{item.name}</strong>
                    <small>
                      {new Date(`${item.due_date}T12:00:00Z`).toLocaleDateString("pt-BR")}
                    </small>
                  </div>
                  <Money cents={item.amount_cents - item.paid_amount_cents} className="amount" />
                </Link>
              ))}
            </div>
          ) : (
            <EmptyState
              title="Nenhuma conta próxima"
              text="Não há contas abertas até o fim do período selecionado."
            />
          )}
        </article>
      </section>

      <section className="content-grid">
        <article className="panel">
          <div className="panel-head">
            <div>
              <h2>Maiores gastos</h2>
              <p>Despesas individuais do mês.</p>
            </div>
            <Link className="link-button" href="/transacoes">
              Todas
            </Link>
          </div>
          {topExpenses.length ? (
            <div className="list">
              {topExpenses.map((item) => (
                <div className="list-row" key={item.id}>
                  <div>
                    <strong>{item.description}</strong>
                    <small>
                      {item.category} ·{" "}
                      {new Date(`${item.date}T12:00:00Z`).toLocaleDateString("pt-BR")}
                    </small>
                  </div>
                  <Money cents={item.amount_cents} className="amount expense" />
                </div>
              ))}
            </div>
          ) : (
            <EmptyState
              title="Sem gastos no mês"
              text="Importe a planilha ou sincronize uma conexão para ver os maiores gastos."
              href="/conexoes"
              action="Adicionar dados"
            />
          )}
        </article>
        <div>
          {overdue.length ? (
            <article className="panel">
              <div className="panel-head">
                <div>
                  <h2>Vencidas</h2>
                  <p>Contas que precisam de ação.</p>
                </div>
                <AlertTriangle size={18} color="var(--danger)" />
              </div>
              <div className="list">
                {overdue.map((item) => (
                  <Link
                    href={
                      item.source === "PLUGGY_BILL" && item.account_id
                        ? `/contas/${item.account_id}`
                        : "/contas-a-pagar?view=overdue"
                    }
                    className="list-row"
                    key={item.id}
                  >
                    <div>
                      <strong>{item.name}</strong>
                      <small>
                        Venceu em{" "}
                        {new Date(`${item.due_date}T12:00:00Z`).toLocaleDateString("pt-BR")}
                      </small>
                    </div>
                    <Money
                      cents={item.amount_cents - item.paid_amount_cents}
                      className="amount expense"
                    />
                  </Link>
                ))}
              </div>
            </article>
          ) : null}
          {review.length ? (
            <article className="panel">
              <div className="panel-head">
                <div>
                  <h2>Central de revisão</h2>
                  <p>{review.length} itens pedem confirmação.</p>
                </div>
              </div>
              <div className="list">
                {review.map((item) => (
                  <Link className="list-row" href="/configuracoes#revisao" key={item.id}>
                    <div>
                      <strong>{item.title}</strong>
                      <small>{item.type.replaceAll("_", " ")}</small>
                    </div>
                    <ArrowRight size={16} />
                  </Link>
                ))}
              </div>
            </article>
          ) : null}
        </div>
      </section>
    </>
  );
}
