import Link from "next/link";
import { CalendarClock, Plus } from "lucide-react";
import {
  createPayable,
  createRecurringPayable,
  toggleRecurringPayable,
  updatePayableStatus
} from "@/app/actions";
import { ResponsiveSheet } from "@/components/responsive-sheet";
import { EmptyState, MetricCard, Money, PageHeader, StatusBadge } from "@/components/ui";
import { currentMonth, monthBounds, todayIso } from "@/lib/dates";
import { all } from "@/lib/db";
import { formatMoney } from "@/lib/money";
import { obligationsBefore, obligationsBetween, type Obligation } from "@/domain/obligations";

export const dynamic = "force-dynamic";

export default async function PayablesPage({
  searchParams
}: {
  searchParams: Promise<{ month?: string; view?: string }>;
}) {
  const query = await searchParams;
  const month = /^\d{4}-\d{2}$/.test(query.month || "") ? query.month! : currentMonth();
  const { start, end } = monthBounds(month);
  const today = todayIso();
  const seven = new Date(`${today}T12:00:00Z`);
  seven.setUTCDate(seven.getUTCDate() + 7);
  const sevenIso = seven.toISOString().slice(0, 10);
  const payables = obligationsBetween(start, end);
  const olderOverdue =
    query.view === "overdue"
      ? obligationsBefore(start).filter((item) => ["PENDING", "PARTIAL"].includes(item.status))
      : [];
  const categories = all<{ id: string; name: string }>(
    "SELECT id,name FROM categories WHERE archived_at IS NULL ORDER BY name"
  );
  const methods = all<{ id: string; name: string }>(
    "SELECT id,name FROM payment_methods WHERE archived_at IS NULL ORDER BY name"
  );
  const recurring = all<{
    id: string;
    name: string;
    expected_amount_cents: number;
    due_day: number;
    active: number;
  }>("SELECT * FROM recurring_payables ORDER BY active DESC,due_day,name");
  const active = payables.filter((item) => item.status !== "CANCELED");
  const total = active.reduce((sum, item) => sum + item.amount_cents, 0);
  const paid = active.reduce(
    (sum, item) => sum + Math.min(item.amount_cents, item.paid_amount_cents),
    0
  );
  const overdue = active.filter(
    (item) => item.due_date < today && ["PENDING", "PARTIAL"].includes(item.status)
  );
  const dueSoon = active.filter(
    (item) =>
      item.due_date >= today &&
      item.due_date <= sevenIso &&
      ["PENDING", "PARTIAL"].includes(item.status)
  );
  const groups: Array<[string, Obligation[]]> = [
    ["Vencidas", [...olderOverdue, ...overdue]],
    [
      "Hoje",
      active.filter(
        (item) => item.due_date === today && ["PENDING", "PARTIAL"].includes(item.status)
      )
    ],
    [
      "Próximos 7 dias",
      active.filter(
        (item) =>
          item.due_date > today &&
          item.due_date <= sevenIso &&
          ["PENDING", "PARTIAL"].includes(item.status)
      )
    ],
    [
      "Depois",
      active.filter(
        (item) => item.due_date > sevenIso && ["PENDING", "PARTIAL"].includes(item.status)
      )
    ],
    ["Pagas", active.filter((item) => item.status === "PAID")]
  ];

  return (
    <>
      <PageHeader
        eyebrow="Obrigações"
        title="Contas a pagar"
        description="Boletos, contas e faturas no mesmo calendário. Itens pagos continuam no mês correto sem aparecer como vencidos."
        actions={
          <>
            <form className="month-form">
              <input aria-label="Mês" type="month" name="month" defaultValue={month} />
              <button className="button secondary">Ver mês</button>
            </form>
            <ResponsiveSheet
              title="Nova conta"
              description="Inclua um boleto, mensalidade ou compromisso que ainda precisa ser pago."
              size="wide"
              triggerClassName="button primary"
              trigger={
                <>
                  <Plus size={17} /> Nova conta
                </>
              }
            >
              <form action={createPayable} className="form-grid">
                <label>
                  Conta
                  <input name="name" required />
                </label>
                <label>
                  Vencimento
                  <input type="date" name="dueDate" required />
                </label>
                <label>
                  Valor
                  <input name="amount" inputMode="decimal" required />
                </label>
                <label>
                  Categoria
                  <select name="categoryId">
                    <option value="">Sem categoria</option>
                    {categories.map((item) => (
                      <option value={item.id} key={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Pagamento
                  <select name="paymentMethodId">
                    <option value="">Não informado</option>
                    {methods.map((item) => (
                      <option value={item.id} key={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="checkbox">
                  <input type="checkbox" name="fixed" /> Conta fixa
                </label>
                <label className="full">
                  Observação
                  <textarea name="notes" />
                </label>
                <button className="button primary full">Salvar conta</button>
              </form>
            </ResponsiveSheet>
          </>
        }
      />

      <section className="metric-grid">
        <MetricCard label="Total do mês" value={formatMoney(total)} tone="accent" />
        <MetricCard label="Pago" value={formatMoney(paid)} tone="good" />
        <MetricCard label="Pendente" value={formatMoney(Math.max(0, total - paid))} />
        <MetricCard
          label="Vencido"
          value={formatMoney(
            overdue.reduce((sum, item) => sum + item.amount_cents - item.paid_amount_cents, 0)
          )}
          note={`${overdue.length} contas`}
          tone={overdue.length ? "danger" : "default"}
        />
        <MetricCard
          label="Vence em 7 dias"
          value={formatMoney(
            dueSoon.reduce((sum, item) => sum + item.amount_cents - item.paid_amount_cents, 0)
          )}
        />
      </section>

      {groups.map(([label, items]) =>
        items.length ? (
          <section className="panel payable-section" key={label}>
            <div className="panel-head">
              <div>
                <h2>{label}</h2>
                <p>
                  {items.length} {items.length === 1 ? "conta" : "contas"}
                </p>
              </div>
              {label === "Próximos 7 dias" ? <CalendarClock size={19} className="subtle" /> : null}
            </div>
            <div className="data-table-wrap mobile-cards">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Vencimento</th>
                    <th>Conta</th>
                    <th>Categoria</th>
                    <th>Valor</th>
                    <th>Status</th>
                    <th>Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => (
                    <tr key={item.id}>
                      <td data-label="Vencimento">
                        {new Date(`${item.due_date}T12:00:00Z`).toLocaleDateString("pt-BR")}
                        {item.due_date < today && item.status !== "PAID" ? (
                          <small className="status overdue">Vencida</small>
                        ) : null}
                      </td>
                      <td data-label="Conta">
                        <strong>{item.name}</strong>
                        <small className="subtle">
                          {item.source === "PLUGGY_BILL"
                            ? "Fatura importada pela Pluggy"
                            : item.method || "Forma não informada"}
                          {item.bill_id && item.source !== "PLUGGY_BILL"
                            ? " · conciliada com fatura"
                            : ""}
                        </small>
                      </td>
                      <td data-label="Categoria">
                        {item.category}
                        {item.is_fixed ? <small className="subtle">Fixa</small> : null}
                      </td>
                      <td data-label="Valor">
                        <Money
                          cents={item.amount_cents - item.paid_amount_cents}
                          className="amount"
                        />
                        {item.paid_amount_cents > 0 && item.status !== "PAID" ? (
                          <small className="subtle">
                            {formatMoney(item.paid_amount_cents)} pagos
                          </small>
                        ) : null}
                      </td>
                      <td data-label="Status">
                        <StatusBadge status={item.status} />
                      </td>
                      <td data-label="Ações">
                        {item.source === "PLUGGY_BILL" && item.account_id ? (
                          <Link
                            className="button secondary small"
                            href={`/contas/${item.account_id}`}
                          >
                            Ver fatura
                          </Link>
                        ) : (
                          <div className="table-actions">
                            {item.status !== "PAID" && item.status !== "CANCELED" ? (
                              <form action={updatePayableStatus}>
                                <input type="hidden" name="id" value={item.id} />
                                <input type="hidden" name="status" value="PAID" />
                                <input type="hidden" name="paymentDate" value={today} />
                                <button className="button secondary small">Marcar paga</button>
                              </form>
                            ) : null}
                            <ResponsiveSheet
                              title="Opções da conta"
                              description={item.name}
                              triggerClassName="button secondary small"
                              trigger="Mais"
                            >
                              <form action={updatePayableStatus} className="sheet-form-section">
                                <input type="hidden" name="id" value={item.id} />
                                <input type="hidden" name="status" value="PARTIAL" />
                                <label>
                                  Valor pago
                                  <input name="paidAmount" inputMode="decimal" required />
                                </label>
                                <label>
                                  Data
                                  <input
                                    type="date"
                                    name="paymentDate"
                                    defaultValue={today}
                                    required
                                  />
                                </label>
                                <button className="button primary">Registrar parcial</button>
                              </form>
                              <form action={updatePayableStatus} className="sheet-form-section">
                                <input type="hidden" name="id" value={item.id} />
                                <input type="hidden" name="status" value="CANCELED" />
                                <button className="link-button" style={{ color: "var(--danger)" }}>
                                  Cancelar conta
                                </button>
                              </form>
                            </ResponsiveSheet>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ) : null
      )}

      {!payables.length && !olderOverdue.length ? (
        <div className="panel">
          <EmptyState
            title="Nenhuma conta neste mês"
            text="Cadastre uma obrigação ou crie um modelo recorrente para planejar o período."
          />
        </div>
      ) : null}

      <section className="content-grid">
        <article className="panel">
          <div className="panel-head">
            <div>
              <h2>Contas recorrentes</h2>
              <p>Modelos mensais geram uma obrigação sem duplicar a mesma competência.</p>
            </div>
          </div>
          {recurring.length ? (
            <div className="list">
              {recurring.map((item) => (
                <div className="list-row" key={item.id}>
                  <div>
                    <strong>{item.name}</strong>
                    <small>
                      Dia {item.due_day} · {formatMoney(item.expected_amount_cents)}
                    </small>
                  </div>
                  <form action={toggleRecurringPayable}>
                    <input type="hidden" name="id" value={item.id} />
                    <button className="button secondary small">
                      {item.active ? "Pausar" : "Ativar"}
                    </button>
                  </form>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState
              title="Sem recorrências"
              text="Crie modelos para aluguel, mensalidades e outras contas fixas."
            />
          )}
        </article>
        <article className="panel">
          <div className="panel-head">
            <div>
              <h2>Novo modelo mensal</h2>
              <p>Faturas Pluggy não devem ser cadastradas aqui.</p>
            </div>
          </div>
          <form action={createRecurringPayable} className="form-grid">
            <label className="full">
              Nome
              <input name="name" required />
            </label>
            <label>
              Valor esperado
              <input name="expectedAmount" inputMode="decimal" required />
            </label>
            <label>
              Dia do vencimento
              <input name="dueDay" type="number" min="1" max="31" required />
            </label>
            <label>
              Categoria
              <select name="categoryId">
                <option value="">Sem categoria</option>
                {categories.map((item) => (
                  <option value={item.id} key={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Pagamento
              <select name="paymentMethodId">
                <option value="">Não informado</option>
                {methods.map((item) => (
                  <option value={item.id} key={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="full">
              Notas
              <textarea name="notes" />
            </label>
            <button className="button primary full">Criar recorrência</button>
          </form>
        </article>
      </section>
    </>
  );
}
