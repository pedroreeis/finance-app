import { Plus, Search } from "lucide-react";
import {
  classifyTransaction,
  createManualTransaction,
  deleteManualTransaction,
  recategorizeTransaction,
  updateTransactionNote
} from "@/app/actions";
import { ResponsiveSheet } from "@/components/responsive-sheet";
import { EmptyState, Money, PageHeader, StatusBadge } from "@/components/ui";
import { all, one } from "@/lib/db";

export const dynamic = "force-dynamic";

interface TxRow {
  id: string;
  date: string;
  description: string;
  amount_cents: number;
  status: string;
  source: string;
  notes: string | null;
  classification: string;
  account: string;
  institution: string;
  category_id: string | null;
  category: string;
}

function transactionType(classification: string) {
  if (classification === "OWN_TRANSFER") return "Transferência";
  if (classification === "CARD_PAYMENT") return "Pagamento de cartão";
  return classification;
}

export default async function TransactionsPage({
  searchParams
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const query = await searchParams;
  const conditions = ["t.deleted_at IS NULL"];
  const params: unknown[] = [];
  if (query.search) {
    conditions.push("(t.description LIKE ? OR t.description_raw LIKE ?)");
    params.push(`%${query.search}%`, `%${query.search}%`);
  }
  if (query.account) {
    conditions.push("t.account_id=?");
    params.push(query.account);
  }
  if (query.institution) {
    conditions.push("a.institution_id=?");
    params.push(query.institution);
  }
  if (query.category === "uncategorized")
    conditions.push(
      "(COALESCE(t.manual_category_id,t.category_id) IS NULL OR c.slug='sem-categoria')"
    );
  else if (query.category) {
    conditions.push("COALESCE(t.manual_category_id,t.category_id)=?");
    params.push(query.category);
  }
  if (query.type === "income") conditions.push("t.amount_cents>0");
  if (query.type === "expense") conditions.push("t.amount_cents<0 AND t.classification='REGULAR'");
  if (query.type === "transfer")
    conditions.push("t.classification IN ('OWN_TRANSFER','CARD_PAYMENT')");
  if (query.from) {
    conditions.push("t.date>=?");
    params.push(query.from);
  }
  if (query.to) {
    conditions.push("t.date<=?");
    params.push(query.to);
  }

  const page = Math.max(1, Number(query.page) || 1);
  const pageSize = 50;
  const total =
    one<{ count: number }>(
      `SELECT COUNT(*) count FROM transactions t JOIN financial_accounts a ON a.id=t.account_id
     LEFT JOIN categories c ON c.id=COALESCE(t.manual_category_id,t.category_id) WHERE ${conditions.join(" AND ")}`,
      ...params
    )?.count || 0;
  const transactions = all<TxRow>(
    `SELECT t.id,t.date,t.description,t.amount_cents,t.status,t.source,t.notes,t.classification,a.name account,
     COALESCE(i.name,'Manual') institution,COALESCE(t.manual_category_id,t.category_id) category_id,COALESCE(c.name,'Sem categoria') category
     FROM transactions t JOIN financial_accounts a ON a.id=t.account_id LEFT JOIN institutions i ON i.id=a.institution_id
     LEFT JOIN categories c ON c.id=COALESCE(t.manual_category_id,t.category_id)
     WHERE ${conditions.join(" AND ")} ORDER BY t.date DESC,t.created_at DESC LIMIT ? OFFSET ?`,
    ...params,
    pageSize,
    (page - 1) * pageSize
  );
  const categories = all<{ id: string; name: string }>(
    "SELECT id,name FROM categories WHERE archived_at IS NULL ORDER BY name"
  );
  const accounts = all<{ id: string; name: string; institution: string }>(
    "SELECT a.id,a.name,COALESCE(i.name,'Manual') institution FROM financial_accounts a LEFT JOIN institutions i ON i.id=a.institution_id WHERE a.archived_at IS NULL ORDER BY institution,a.name"
  );
  const methods = all<{ id: string; name: string }>(
    "SELECT id,name FROM payment_methods WHERE archived_at IS NULL ORDER BY name"
  );

  return (
    <>
      <PageHeader
        eyebrow="Movimentação"
        title="Transações"
        description={`${total} lançamentos encontrados. Transferências próprias e pagamentos de fatura ficam fora das despesas.`}
        actions={
          <ResponsiveSheet
            title="Novo lançamento"
            description="Registre uma movimentação que não veio do banco."
            size="wide"
            triggerClassName="button primary"
            trigger={
              <>
                <Plus size={17} /> Novo lançamento
              </>
            }
          >
            <form action={createManualTransaction} className="form-grid">
              <label>
                Data
                <input type="date" name="date" required />
              </label>
              <label>
                Descrição
                <input name="description" required />
              </label>
              <label>
                Valor
                <input name="amount" inputMode="decimal" placeholder="0,00" required />
              </label>
              <label>
                Tipo
                <select name="direction">
                  <option value="expense">Despesa</option>
                  <option value="income">Receita</option>
                </select>
              </label>
              <label>
                Categoria
                <select name="categoryId">
                  <option value="">Sem categoria</option>
                  {categories.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Forma de pagamento
                <select name="paymentMethodId">
                  <option value="">Não informada</option>
                  {methods.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="full">
                Observação
                <textarea name="notes" />
              </label>
              <label className="checkbox full">
                <input type="checkbox" name="fixed" /> Lançamento fixo
              </label>
              <button className="button primary full">Salvar lançamento</button>
            </form>
          </ResponsiveSheet>
        }
      />

      <form className="filter-bar">
        {query.institution ? (
          <input type="hidden" name="institution" value={query.institution} />
        ) : null}
        <div className="input-with-icon">
          <Search size={17} />
          <input name="search" defaultValue={query.search} placeholder="Buscar descrição" />
        </div>
        <select aria-label="Conta" name="account" defaultValue={query.account}>
          <option value="">Todas as contas</option>
          {accounts.map((account) => (
            <option key={account.id} value={account.id}>
              {account.institution} · {account.name}
            </option>
          ))}
        </select>
        <select aria-label="Categoria" name="category" defaultValue={query.category}>
          <option value="">Todas as categorias</option>
          <option value="uncategorized">Sem categoria</option>
          {categories.map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}
            </option>
          ))}
        </select>
        <select aria-label="Tipo" name="type" defaultValue={query.type}>
          <option value="">Todos os tipos</option>
          <option value="expense">Despesas</option>
          <option value="income">Receitas</option>
          <option value="transfer">Transferências/liquidações</option>
        </select>
        <button className="button secondary">Filtrar</button>
      </form>

      {transactions.length ? (
        <div className="data-table-wrap mobile-cards">
          <table className="data-table">
            <thead>
              <tr>
                <th>Data</th>
                <th>Descrição</th>
                <th>Conta</th>
                <th>Categoria</th>
                <th>Status</th>
                <th>Valor</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {transactions.map((tx) => (
                <tr key={tx.id}>
                  <td data-label="Data">
                    {new Date(`${tx.date}T12:00:00Z`).toLocaleDateString("pt-BR")}
                  </td>
                  <td data-label="Descrição">
                    <strong>{tx.description}</strong>
                    {tx.notes ? <small className="subtle">{tx.notes}</small> : null}
                  </td>
                  <td data-label="Conta">
                    {tx.account}
                    <small className="subtle">{tx.institution}</small>
                  </td>
                  <td data-label="Categoria">
                    {tx.category}
                    {tx.classification !== "REGULAR" ? (
                      <small className="subtle">{transactionType(tx.classification)}</small>
                    ) : null}
                  </td>
                  <td data-label="Status">
                    <StatusBadge status={tx.status} />
                  </td>
                  <td data-label="Valor">
                    <Money
                      cents={tx.amount_cents}
                      className={`amount ${tx.amount_cents < 0 ? "expense" : "income"}`}
                    />
                  </td>
                  <td data-label="Ações">
                    <ResponsiveSheet
                      title="Editar transação"
                      description={tx.description}
                      triggerClassName="button secondary small"
                      trigger="Editar"
                    >
                      <form action={recategorizeTransaction} className="sheet-form-section">
                        <input type="hidden" name="transactionId" value={tx.id} />
                        <label>
                          Categoria
                          <select
                            name="categoryId"
                            defaultValue={tx.category_id || "cat-sem-categoria"}
                          >
                            {categories.map((category) => (
                              <option key={category.id} value={category.id}>
                                {category.name}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="checkbox">
                          <input type="checkbox" name="createRule" /> Aplicar também a transações
                          semelhantes
                        </label>
                        <button className="button primary">Aplicar categoria</button>
                      </form>
                      <form action={updateTransactionNote} className="sheet-form-section">
                        <input type="hidden" name="transactionId" value={tx.id} />
                        <label>
                          Observação
                          <input name="notes" defaultValue={tx.notes || ""} />
                        </label>
                        <button className="button secondary">Salvar nota</button>
                      </form>
                      <div className="sheet-form-section sheet-actions">
                        <form action={classifyTransaction}>
                          <input type="hidden" name="transactionId" value={tx.id} />
                          <input type="hidden" name="classification" value="OWN_TRANSFER" />
                          <button className="link-button">Marcar como transferência</button>
                        </form>
                        <form action={classifyTransaction}>
                          <input type="hidden" name="transactionId" value={tx.id} />
                          <input type="hidden" name="classification" value="CARD_PAYMENT" />
                          <button className="link-button">Marcar pagamento de cartão</button>
                        </form>
                        {tx.source === "MANUAL" ? (
                          <form action={deleteManualTransaction}>
                            <input type="hidden" name="transactionId" value={tx.id} />
                            <button className="link-button" style={{ color: "var(--danger)" }}>
                              Excluir lançamento
                            </button>
                          </form>
                        ) : null}
                      </div>
                    </ResponsiveSheet>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="panel">
          <EmptyState
            title="Nenhuma transação"
            text="Ajuste os filtros, crie um lançamento manual ou sincronize uma conexão."
            href="/conexoes"
            action="Ver conexões"
          />
        </div>
      )}

      {total > pageSize ? (
        <nav className="pagination" aria-label="Paginação">
          <a
            className={`button secondary ${page === 1 ? "disabled" : ""}`}
            href={`?${new URLSearchParams({ ...Object.fromEntries(Object.entries(query).filter(([, value]) => value)), page: String(page - 1) } as Record<string, string>)}`}
          >
            Anterior
          </a>
          <span>
            Página {page} de {Math.ceil(total / pageSize)}
          </span>
          <a
            className={`button secondary ${page * pageSize >= total ? "disabled" : ""}`}
            href={`?${new URLSearchParams({ ...Object.fromEntries(Object.entries(query).filter(([, value]) => value)), page: String(page + 1) } as Record<string, string>)}`}
          >
            Próxima
          </a>
        </nav>
      ) : null}
    </>
  );
}
