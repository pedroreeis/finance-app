import { Download, LogOut, Plus } from "lucide-react";
import {
  createCategory,
  createCategoryRule,
  createPaymentMethod,
  logout,
  resolveReviewItem,
  saveSettings,
  togglePaymentMethod,
  toggleRule,
  updateCategory,
  updateCategoryRule
} from "@/app/actions";
import { XlsxImporter } from "@/components/xlsx-importer";
import { ResponsiveSheet } from "@/components/responsive-sheet";
import { EmptyState, PageHeader, StatusBadge } from "@/components/ui";
import { all } from "@/lib/db";
import { dateTimeLabel } from "@/lib/dates";

export const dynamic = "force-dynamic";

export default function SettingsPage() {
  const categories = all<{
    id: string;
    name: string;
    color: string;
    icon: string;
    is_essential: number;
    archived_at: string | null;
  }>("SELECT * FROM categories ORDER BY archived_at IS NOT NULL,name");
  const methods = all<{ id: string; name: string; archived_at: string | null }>(
    "SELECT * FROM payment_methods ORDER BY archived_at IS NOT NULL,name"
  );
  const rules = all<{
    id: string;
    name: string;
    category_id: string;
    category: string;
    priority: number;
    enabled: number;
    matcher_json: string;
  }>(
    "SELECT r.*,c.name category FROM category_rules r JOIN categories c ON c.id=r.category_id ORDER BY r.priority DESC,r.name"
  ).map((rule) => ({ ...rule, matcher_json: rule.matcher_json }));
  const reviews = all<{
    id: string;
    type: string;
    title: string;
    details: string | null;
    created_at: string;
  }>("SELECT * FROM review_items WHERE status='OPEN' ORDER BY created_at DESC");
  const settingRows = all<{ key: string; value: string }>("SELECT key,value FROM settings");
  const settings = Object.fromEntries(settingRows.map((item) => [item.key, item.value]));
  return (
    <>
      <PageHeader
        eyebrow="Preferências e dados"
        title="Configurações"
        description="Personalize regras, categorias e limites. Importe a planilha atual ou faça backups portáveis."
        actions={
          <form action={logout}>
            <button className="button secondary">
              <LogOut size={16} /> Sair
            </button>
          </form>
        }
      />
      <nav className="section-tabs">
        <a href="#geral">Geral</a>
        <a href="#categorias">Categorias</a>
        <a href="#regras">Regras</a>
        <a href="#importacao">Importação</a>
        <a href="#revisao">Revisão ({reviews.length})</a>
      </nav>
      <section className="content-grid" id="geral">
        <article className="panel">
          <div className="panel-head">
            <div>
              <h2>Preferências</h2>
              <p>Os valores padrão podem ser adaptados à sua localidade.</p>
            </div>
          </div>
          <form action={saveSettings} className="form-grid">
            <label>
              Locale
              <input name="locale" defaultValue={settings.locale || "pt-BR"} />
            </label>
            <label>
              Moeda
              <input name="currency" maxLength={3} defaultValue={settings.currency || "BRL"} />
            </label>
            <label>
              Timezone
              <input name="timezone" defaultValue={settings.timezone || "America/Sao_Paulo"} />
            </label>
            <span />
            <label>
              Atenção no cartão
              <input
                name="cardWarning"
                type="number"
                min="0"
                max="1"
                step="0.05"
                defaultValue={settings.card_warning || "0.5"}
              />
            </label>
            <label>
              Crítico no cartão
              <input
                name="cardCritical"
                type="number"
                min="0"
                max="1"
                step="0.05"
                defaultValue={settings.card_critical || "0.8"}
              />
            </label>
            <button className="button primary full">Salvar preferências</button>
          </form>
        </article>
        <article className="panel">
          <div className="panel-head">
            <div>
              <h2>Formas de pagamento</h2>
              <p>Arquive sem perder o histórico.</p>
            </div>
          </div>
          <div className="chip-list">
            {methods.map((method) => (
              <form action={togglePaymentMethod} key={method.id}>
                <input type="hidden" name="id" value={method.id} />
                <button className={`chip ${method.archived_at ? "archived" : ""}`}>
                  {method.name}
                </button>
              </form>
            ))}
          </div>
          <form action={createPaymentMethod} className="inline-form" style={{ marginTop: 18 }}>
            <label>
              Nova forma
              <input name="name" required />
            </label>
            <button className="button secondary">
              <Plus size={15} /> Adicionar
            </button>
          </form>
        </article>
      </section>
      <section className="panel" id="categorias">
        <div className="panel-head">
          <div>
            <h2>Categorias</h2>
            <p>Categorias essenciais entram no cálculo da reserva de emergência.</p>
          </div>
          <ResponsiveSheet
            title="Nova categoria"
            description="Crie uma categoria para organizar gastos e orçamento."
            trigger={
              <>
                <Plus size={16} /> Categoria
              </>
            }
          >
            <form action={createCategory} className="form-grid">
              <label className="full">
                Nome
                <input name="name" required />
              </label>
              <label>
                Cor
                <input type="color" name="color" defaultValue="#16725f" />
              </label>
              <label className="checkbox">
                <input type="checkbox" name="essential" /> Essencial
              </label>
              <button className="button primary full">Criar</button>
            </form>
          </ResponsiveSheet>
        </div>
        <div className="category-settings">
          {categories.map((category) => (
            <form
              action={updateCategory}
              className={`category-edit ${category.archived_at ? "archived" : ""}`}
              key={category.id}
            >
              <input type="hidden" name="id" value={category.id} />
              <input aria-label="Cor" type="color" name="color" defaultValue={category.color} />
              <label>
                Nome
                <input name="name" defaultValue={category.name} />
              </label>
              <label className="checkbox">
                <input type="checkbox" name="essential" defaultChecked={!!category.is_essential} />{" "}
                Essencial
              </label>
              {category.id !== "cat-sem-categoria" ? (
                <label className="checkbox">
                  <input type="checkbox" name="archived" defaultChecked={!!category.archived_at} />{" "}
                  Arquivada
                </label>
              ) : (
                <span />
              )}
              <button className="button secondary small">Salvar</button>
            </form>
          ))}
        </div>
      </section>
      <section className="content-grid" id="regras">
        <article className="panel">
          <div className="panel-head">
            <div>
              <h2>Regras de categoria</h2>
              <p>Prioridade maior é avaliada primeiro.</p>
            </div>
          </div>
          {rules.length ? (
            <div className="list">
              {rules.map((rule) => {
                const matcher = JSON.parse(rule.matcher_json) as Record<string, string>;
                const field = Object.keys(matcher)[0] || "contains";
                return (
                  <details className="rule-item" key={rule.id}>
                    <summary>
                      <div>
                        <strong>{rule.name}</strong>
                        <small>
                          {field}: “{matcher[field]}” → {rule.category}
                        </small>
                      </div>
                      <StatusBadge status={rule.enabled ? "ACTIVE" : "PAUSED"} />
                    </summary>
                    <form action={updateCategoryRule} className="form-grid">
                      <input type="hidden" name="id" value={rule.id} />
                      <label>
                        Nome
                        <input name="name" defaultValue={rule.name} />
                      </label>
                      <label>
                        Categoria
                        <select name="categoryId" defaultValue={rule.category_id}>
                          {categories
                            .filter((c) => !c.archived_at)
                            .map((category) => (
                              <option value={category.id} key={category.id}>
                                {category.name}
                              </option>
                            ))}
                        </select>
                      </label>
                      <label>
                        Condição
                        <select name="field" defaultValue={field}>
                          <option value="contains">Contém</option>
                          <option value="startsWith">Começa com</option>
                          <option value="regex">Regex</option>
                        </select>
                      </label>
                      <label>
                        Valor
                        <input name="value" defaultValue={matcher[field]} />
                      </label>
                      <label>
                        Prioridade
                        <input name="priority" type="number" defaultValue={rule.priority} />
                      </label>
                      <div className="table-actions">
                        <button className="button secondary small">Salvar</button>
                        <button
                          className="link-button"
                          formAction={toggleRule}
                          name="ruleId"
                          value={rule.id}
                        >
                          {rule.enabled ? "Desativar" : "Ativar"}
                        </button>
                      </div>
                    </form>
                  </details>
                );
              })}
            </div>
          ) : (
            <EmptyState
              title="Nenhuma regra personalizada"
              text="As heurísticas internas continuam funcionando, mas regras do usuário têm prioridade."
            />
          )}
        </article>
        <article className="panel">
          <div className="panel-head">
            <div>
              <h2>Nova regra</h2>
              <p>Use regex somente quando uma busca simples não for suficiente.</p>
            </div>
          </div>
          <form action={createCategoryRule} className="form-grid">
            <label className="full">
              Nome
              <input name="name" required />
            </label>
            <label>
              Categoria
              <select name="categoryId">
                {categories
                  .filter((c) => !c.archived_at)
                  .map((category) => (
                    <option value={category.id} key={category.id}>
                      {category.name}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Prioridade
              <input type="number" name="priority" defaultValue="100" min="0" max="1000" />
            </label>
            <label>
              Condição
              <select name="field">
                <option value="contains">Descrição contém</option>
                <option value="startsWith">Descrição começa com</option>
                <option value="regex">Expressão regular</option>
              </select>
            </label>
            <label>
              Valor
              <input name="value" required />
            </label>
            <button className="button primary full">Criar regra</button>
          </form>
        </article>
      </section>
      <section className="panel" id="importacao">
        <div className="panel-head">
          <div>
            <h2>Migração da planilha</h2>
            <p>
              O preview valida tudo antes da transação. Duplicidades são ignoradas e o arquivo não é
              alterado.
            </p>
          </div>
        </div>
        <XlsxImporter />
      </section>
      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>Backup e exportação</h2>
            <p>Arquivos são gerados no servidor e nunca entram no cache offline.</p>
          </div>
        </div>
        <div className="export-actions">
          <a className="button secondary" href="/api/export?format=json">
            <Download size={16} /> Backup JSON completo
          </a>
          <a className="button secondary" href="/api/export?format=xlsx">
            <Download size={16} /> XLSX consolidado
          </a>
          <a className="button secondary" href="/api/export?format=csv&table=transactions">
            <Download size={16} /> CSV de transações
          </a>
          <a className="button secondary" href="/api/export?format=csv&table=payables">
            <Download size={16} /> CSV de contas
          </a>
        </div>
      </section>
      <section className="panel" id="revisao">
        <div className="panel-head">
          <div>
            <h2>Central de revisão</h2>
            <p>Possíveis duplicidades e conciliações incertas não bloqueiam o restante do app.</p>
          </div>
        </div>
        {reviews.length ? (
          <div className="review-list">
            {reviews.map((review) => (
              <article className="review-card" key={review.id}>
                <div>
                  <span className="eyebrow">{review.type.replaceAll("_", " ")}</span>
                  <h3>{review.title}</h3>
                  <p>{review.details || "Confira os registros relacionados antes de decidir."}</p>
                  <small className="subtle">Criado em {dateTimeLabel(review.created_at)}</small>
                </div>
                <div className="table-actions">
                  <form action={resolveReviewItem}>
                    <input type="hidden" name="id" value={review.id} />
                    <button className="button primary small" name="decision" value="CONFIRMED">
                      Confirmar
                    </button>
                    <button
                      className="button secondary small"
                      name="decision"
                      value="KEEP_SEPARATE"
                    >
                      Manter separados
                    </button>
                    <button className="link-button" name="decision" value="DISMISSED">
                      Dispensar
                    </button>
                  </form>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <EmptyState
            title="Tudo revisado"
            text="Não há pendências de categorização, conciliação ou sincronização."
          />
        )}
      </section>
    </>
  );
}
