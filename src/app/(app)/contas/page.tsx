import Link from "next/link";
import { ArrowRight, CreditCard, Landmark } from "lucide-react";
import { EmptyState, MetricCard, PageHeader, StatusBadge } from "@/components/ui";
import { all } from "@/lib/db";
import { dateTimeLabel } from "@/lib/dates";
import { formatMoney } from "@/lib/money";

export const dynamic = "force-dynamic";

export interface AccountRow {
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
  institution: string;
  institution_id: string;
  image_url: string | null;
  item_status: string;
  last_synced_at: string | null;
}

export default function AccountsPage() {
  const accounts = all<AccountRow>(
    `SELECT a.*,COALESCE(i.name,'Instituição') institution,COALESCE(i.id,'unknown') institution_id,i.image_url,
     p.status item_status,p.last_synced_at FROM financial_accounts a JOIN pluggy_items p ON p.id=a.item_id
     LEFT JOIN institutions i ON i.id=a.institution_id WHERE a.archived_at IS NULL AND p.archived_at IS NULL AND p.external_id!='manual'
     ORDER BY institution,a.type,a.name`
  );
  const banks = accounts.filter((account) => account.type === "BANK");
  const cards = accounts.filter((account) => account.type === "CREDIT");
  const bankTotal = banks.reduce((sum, account) => sum + account.balance_cents, 0);
  const cardDebt = cards.reduce((sum, account) => sum + Math.max(0, account.balance_cents), 0);
  const limits = cards.reduce((sum, account) => sum + (account.credit_limit_cents || 0), 0);
  const available = cards.reduce(
    (sum, account) => sum + (account.available_credit_limit_cents || 0),
    0
  );
  const groups = Object.values(
    Object.groupBy(accounts, (account) => account.institution_id)
  ).filter(Boolean) as AccountRow[][];

  return (
    <>
      <PageHeader
        eyebrow="Patrimônio"
        title="Contas"
        description="Cada banco aparece como um único ambiente financeiro, reunindo conta e cartão sem duplicar informação."
        actions={
          <Link className="button primary" href="/conexoes">
            Gerenciar conexões
          </Link>
        }
      />
      <section className="metric-grid">
        <MetricCard
          label="Patrimônio disponível"
          value={formatMoney(bankTotal - cardDebt)}
          tone="accent"
        />
        <MetricCard label="Saldo em bancos" value={formatMoney(bankTotal)} tone="good" />
        <MetricCard
          label="Uso dos cartões"
          value={formatMoney(cardDebt)}
          tone={cardDebt > bankTotal ? "danger" : "default"}
        />
        <MetricCard
          label="Limite disponível"
          value={formatMoney(available)}
          note={`de ${formatMoney(limits)} totais · não é patrimônio`}
        />
      </section>

      {groups.length ? (
        <div className="institution-hubs">
          {groups.map((items) => {
            const first = items[0];
            const bankAccounts = items.filter((account) => account.type === "BANK");
            const cardAccounts = items.filter((account) => account.type === "CREDIT");
            const bankBalance = bankAccounts.reduce(
              (sum, account) => sum + account.balance_cents,
              0
            );
            const cardUsed = cardAccounts.reduce(
              (sum, account) => sum + Math.max(0, account.balance_cents),
              0
            );
            const cardAvailable = cardAccounts.reduce(
              (sum, account) => sum + (account.available_credit_limit_cents || 0),
              0
            );
            const productLabel =
              bankAccounts.length && cardAccounts.length
                ? "Conta + cartão"
                : bankAccounts.length
                  ? "Conta"
                  : "Cartão";
            return (
              <Link
                className="institution-hub-card"
                href={`/contas/instituicoes/${first.institution_id}`}
                key={first.institution_id}
              >
                <header className="institution-hub-head">
                  <div className="institution-identity">
                    {first.image_url ? (
                      <img className="institution-logo" src={first.image_url} alt="" />
                    ) : (
                      <span className="institution-fallback">{first.institution.slice(0, 1)}</span>
                    )}
                    <div>
                      <span className="eyebrow">{productLabel}</span>
                      <h2>
                        {first.institution}: {productLabel}
                      </h2>
                      <small>
                        {first.last_synced_at
                          ? `Atualizado em ${dateTimeLabel(first.last_synced_at)}`
                          : "Ainda não sincronizado"}
                      </small>
                    </div>
                  </div>
                  <StatusBadge status={first.item_status} />
                </header>
                <div className="institution-hub-summary">
                  <div>
                    <Landmark size={18} />
                    <span>Saldo em conta</span>
                    <strong>{formatMoney(bankBalance)}</strong>
                  </div>
                  {cardAccounts.length ? (
                    <div>
                      <CreditCard size={18} />
                      <span>Cartão utilizado</span>
                      <strong>{formatMoney(cardUsed)}</strong>
                    </div>
                  ) : null}
                  {cardAccounts.length ? (
                    <div>
                      <span>Limite disponível</span>
                      <strong>{formatMoney(cardAvailable)}</strong>
                    </div>
                  ) : null}
                </div>
                <footer>
                  <span>
                    {items.length}{" "}
                    {items.length === 1 ? "produto financeiro" : "produtos financeiros"}{" "}
                    consolidados
                  </span>
                  <span>
                    Ver detalhes <ArrowRight size={16} />
                  </span>
                </footer>
              </Link>
            );
          })}
        </div>
      ) : (
        <div className="panel">
          <EmptyState
            title="Conecte sua primeira instituição"
            text="Adicione um banco pelo Meu Pluggy para reunir conta, cartão e movimentações."
            href="/conexoes"
            action="Abrir conexões"
          />
        </div>
      )}
    </>
  );
}
