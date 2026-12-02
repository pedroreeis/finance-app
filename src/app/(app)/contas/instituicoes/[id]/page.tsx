import Link from "next/link";
import { ArrowRight, CreditCard, Landmark } from "lucide-react";
import { notFound } from "next/navigation";
import { EmptyState, MetricCard, Money, PageHeader, StatusBadge } from "@/components/ui";
import { all, one } from "@/lib/db";
import { formatMoney, percent } from "@/lib/money";

export const dynamic = "force-dynamic";

interface InstitutionAccount {
  id: string;
  name: string;
  marketing_name: string | null;
  type: "BANK" | "CREDIT";
  subtype: string | null;
  balance_cents: number;
  credit_limit_cents: number | null;
  available_credit_limit_cents: number | null;
  masked_number: string | null;
  brand: string | null;
  status: string | null;
}

export default async function InstitutionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const institution = one<{ id: string; name: string; image_url: string | null }>(
    "SELECT id,name,image_url FROM institutions WHERE id=?",
    id
  );
  if (!institution) notFound();
  const accounts = all<InstitutionAccount>(
    `SELECT a.id,a.name,a.marketing_name,a.type,a.subtype,a.balance_cents,a.credit_limit_cents,
     a.available_credit_limit_cents,a.masked_number,a.brand,a.status
     FROM financial_accounts a JOIN pluggy_items p ON p.id=a.item_id
     WHERE a.institution_id=? AND a.archived_at IS NULL AND p.archived_at IS NULL ORDER BY a.type,a.name`,
    id
  );
  if (!accounts.length) notFound();
  const transactions = all<{
    id: string;
    date: string;
    description: string;
    amount_cents: number;
    category: string;
    account: string;
    status: string;
  }>(
    `SELECT t.id,t.date,t.description,t.amount_cents,COALESCE(c.name,'Sem categoria') category,a.name account,t.status
     FROM transactions t JOIN financial_accounts a ON a.id=t.account_id
     LEFT JOIN categories c ON c.id=COALESCE(t.manual_category_id,t.category_id)
     WHERE a.institution_id=? AND t.deleted_at IS NULL ORDER BY t.date DESC,t.created_at DESC LIMIT 30`,
    id
  );
  const banks = accounts.filter((account) => account.type === "BANK");
  const cards = accounts.filter((account) => account.type === "CREDIT");
  const bankBalance = banks.reduce((sum, account) => sum + account.balance_cents, 0);
  const cardUsed = cards.reduce((sum, account) => sum + Math.max(0, account.balance_cents), 0);
  const cardLimit = cards.reduce((sum, account) => sum + (account.credit_limit_cents || 0), 0);
  const cardAvailable = cards.reduce(
    (sum, account) => sum + (account.available_credit_limit_cents || 0),
    0
  );

  return (
    <>
      <PageHeader
        eyebrow="Conta + cartão"
        title={institution.name}
        description="Saldo, crédito e movimentações da instituição em uma única visão."
        actions={
          <Link className="button secondary" href="/contas">
            Todas as contas
          </Link>
        }
      />
      <section className="metric-grid">
        <MetricCard label="Saldo disponível" value={formatMoney(bankBalance)} tone="accent" />
        <MetricCard label="Cartão utilizado" value={formatMoney(cardUsed)} />
        <MetricCard label="Limite disponível" value={formatMoney(cardAvailable)} tone="good" />
        <MetricCard
          label="Patrimônio líquido"
          value={formatMoney(bankBalance - cardUsed)}
          note="saldo menos cartão utilizado"
          tone={bankBalance - cardUsed < 0 ? "danger" : "default"}
        />
      </section>

      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>Produtos financeiros</h2>
            <p>Detalhes continuam disponíveis sem poluir a visão principal.</p>
          </div>
        </div>
        <div className="institution-product-list">
          {accounts.map((account) => {
            const used = Math.max(0, account.balance_cents);
            const utilization = account.credit_limit_cents
              ? used / account.credit_limit_cents
              : null;
            return (
              <Link href={`/contas/${account.id}`} className="institution-product" key={account.id}>
                <span className="product-icon">
                  {account.type === "BANK" ? <Landmark size={19} /> : <CreditCard size={19} />}
                </span>
                <div>
                  <strong>{account.marketing_name || account.name}</strong>
                  <small>
                    {account.masked_number ||
                      account.subtype ||
                      (account.type === "BANK" ? "Conta bancária" : account.brand || "Cartão")}
                  </small>
                </div>
                <div className="product-value">
                  <strong>
                    {formatMoney(account.type === "BANK" ? account.balance_cents : used)}
                  </strong>
                  <small>
                    {account.type === "CREDIT" && utilization !== null
                      ? `${percent(utilization)} do limite`
                      : account.type === "CREDIT" && cardLimit
                        ? formatMoney(account.available_credit_limit_cents || 0) + " disponível"
                        : "Saldo atual"}
                  </small>
                </div>
                {account.status ? (
                  <StatusBadge status={account.status} />
                ) : (
                  <ArrowRight size={17} />
                )}
              </Link>
            );
          })}
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>Movimentações recentes</h2>
            <p>Conta e cartão ordenados em uma única linha do tempo.</p>
          </div>
          <Link className="link-button" href={`/transacoes?institution=${institution.id}`}>
            Ver transações
          </Link>
        </div>
        {transactions.length ? (
          <div className="list transaction-list">
            {transactions.map((transaction) => (
              <div className="list-row" key={transaction.id}>
                <div>
                  <strong>{transaction.description}</strong>
                  <small>
                    {transaction.category} · {transaction.account} ·{" "}
                    {new Date(`${transaction.date}T12:00:00Z`).toLocaleDateString("pt-BR")}
                  </small>
                </div>
                <Money
                  cents={transaction.amount_cents}
                  className={`amount ${transaction.amount_cents < 0 ? "expense" : "income"}`}
                />
              </div>
            ))}
          </div>
        ) : (
          <EmptyState
            title="Sem movimentações"
            text="A instituição ainda não forneceu transações."
          />
        )}
      </section>
    </>
  );
}
