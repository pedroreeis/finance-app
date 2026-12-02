import { Link2, RefreshCw } from "lucide-react";
import { addPluggyItem, removeLocalItem, syncPluggyItem } from "@/app/actions";
import { ConfirmSubmit } from "@/components/confirm-submit";
import { PluggyConnectButton } from "@/components/pluggy-connect-button";
import { EmptyState, PageHeader, StatusBadge } from "@/components/ui";
import { isPublicHttpsUrl } from "@/integrations/pluggy/config";
import { all } from "@/lib/db";
import { dateTimeLabel } from "@/lib/dates";

export const dynamic = "force-dynamic";

export default function ConnectionsPage() {
  const oauthReady = isPublicHttpsUrl(process.env.PUBLIC_BASE_URL);
  const items = all<{ id: string; external_id: string; display_name: string | null; status: string; error_message: string | null; last_synced_at: string | null; institution: string | null; accounts: number }>(
    `SELECT p.id,p.external_id,p.display_name,p.status,p.error_message,p.last_synced_at,i.name institution,COUNT(a.id) accounts
     FROM pluggy_items p LEFT JOIN institutions i ON i.id=p.institution_id LEFT JOIN financial_accounts a ON a.item_id=p.id AND a.archived_at IS NULL
     WHERE p.archived_at IS NULL AND p.external_id!='manual' GROUP BY p.id ORDER BY p.created_at DESC`
  );
  const syncs = all<{ id: string; started_at: string; status: string; accounts_processed: number; transactions_created: number; transactions_updated: number; errors_json: string; item: string }>(
    `SELECT s.*,COALESCE(p.display_name,p.external_id) item FROM sync_runs s LEFT JOIN pluggy_items p ON p.id=s.item_id ORDER BY s.started_at DESC LIMIT 10`
  );
  return (
    <>
      <PageHeader eyebrow="Open Finance" title="Conexões" description="O app mantém a lista de itemIds localmente. Sincronizar importa o que já está disponível no proxy Meu Pluggy; não força atualização no banco." actions={<PluggyConnectButton includeSandbox={process.env.NODE_ENV !== "production"} />} />
      <div className="info-box"><strong>Um banco por autorização</strong><p>Para trazer todos os bancos do Meu Pluggy, use “Conectar novo banco” uma vez para cada instituição e escolha sempre um banco que ainda não aparece na lista abaixo.</p></div>
      {!oauthReady ? <div className="info-box"><strong>MeuPluggy requer HTTPS público</strong><p>O endereço atual é local. Para concluir a autorização OAuth, publique o app na VPS com HTTPS e defina <code>PUBLIC_BASE_URL</code> com o domínio público, ou use um túnel HTTPS durante o desenvolvimento.</p></div> : null}
      <section className="content-grid"><article className="panel"><div className="panel-head"><div><h2>Instituições vinculadas</h2><p>Múltiplos Items são suportados.</p></div></div>{items.length ? <div className="connection-list">{items.map((item) => <article className="connection-card" key={item.id}><div className="connection-icon"><Link2 size={20} /></div><div className="connection-main"><div><h3>{item.institution || item.display_name || "Conexão Pluggy"}</h3><code>{item.external_id}</code></div><StatusBadge status={item.status} /><p>{item.accounts} {item.accounts === 1 ? "conta importada" : "contas importadas"} · {item.last_synced_at ? `última sincronização ${dateTimeLabel(item.last_synced_at)}` : "ainda não sincronizada"}</p>{item.error_message ? <div className="form-error">{item.error_message}</div> : null}<div className="table-actions"><form action={syncPluggyItem}><input type="hidden" name="itemId" value={item.external_id} /><button className="button secondary small"><RefreshCw size={14} /> Sincronizar</button></form><form action={removeLocalItem}><input type="hidden" name="itemId" value={item.external_id} /><ConfirmSubmit label="Remover vínculo local" message="Remover apenas o vínculo local? Nada será apagado na Pluggy ou no banco conectado." /></form></div></div></article>)}</div> : <EmptyState title="Nenhuma conexão vinculada" text="Use o Connect da Pluggy ou registre abaixo um itemId que já existe no Meu Pluggy." />}</article><article className="panel"><div className="panel-head"><div><h2>Registrar itemId existente</h2><p>Útil quando a listagem de Items está desabilitada.</p></div></div><form action={addPluggyItem} className="form-grid"><label className="full">Item ID<input name="itemId" placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" required /></label><button className="button secondary full">Salvar vínculo local</button></form><div className="info-box"><strong>Privacidade</strong><p>Client ID, segredo e API Key ficam somente no servidor. O navegador recebe apenas um Connect Token temporário.</p></div></article></section>
      <section className="panel"><div className="panel-head"><div><h2>Histórico de sincronização</h2><p>Uma falha em uma conta não interrompe necessariamente as demais.</p></div></div>{syncs.length ? <div className="data-table-wrap mobile-cards"><table className="data-table"><thead><tr><th>Início</th><th>Item</th><th>Status</th><th>Contas</th><th>Transações</th></tr></thead><tbody>{syncs.map((sync) => <tr key={sync.id}><td data-label="Início">{dateTimeLabel(sync.started_at)}</td><td data-label="Item">{sync.item}</td><td data-label="Status"><StatusBadge status={sync.status} /></td><td data-label="Contas">{sync.accounts_processed}</td><td data-label="Transações">{sync.transactions_created} novas · {sync.transactions_updated} atualizadas</td></tr>)}</tbody></table></div> : <EmptyState title="Nenhuma sincronização" text="Sincronize uma conexão para registrar a primeira execução." />}</section>
    </>
  );
}
