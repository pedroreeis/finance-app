"use client";

import { useState } from "react";
import { CheckCircle2, FileSpreadsheet, LoaderCircle } from "lucide-react";

interface Preview {
  token: string;
  filename: string;
  counts: { entries: number; payables: number; categories: number; paymentMethods: number; budgets: number };
  issues: string[];
  sample: { entries: Array<{ date: string; description: string; category: string; amountCents: number }>; payables: Array<{ dueDate: string; name: string; amountCents: number }> };
}

const money = (cents: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);

export function XlsxImporter() {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function inspect(formData: FormData) {
    setBusy(true); setMessage(""); setPreview(null);
    const response = await fetch("/api/import/xlsx/preview", { method: "POST", body: formData });
    const data = await response.json();
    if (!response.ok) setMessage(data.error || "Falha ao analisar arquivo."); else setPreview(data);
    setBusy(false);
  }
  async function commit() {
    if (!preview) return;
    setBusy(true); setMessage("");
    const response = await fetch("/api/import/xlsx/commit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: preview.token }) });
    const data = await response.json();
    if (!response.ok) setMessage(data.error || "Falha na importação.");
    else { setMessage(`Importação concluída: ${data.entries} lançamentos e ${data.payables} contas. ${data.skipped} duplicidades ignoradas.`); setPreview(null); }
    setBusy(false);
  }
  return (
    <div className="importer">
      <form action={inspect} className="upload-box">
        <FileSpreadsheet size={28} />
        <div><strong>Selecionar planilha Excel</strong><small>Abas esperadas: Visão Geral, Lançamentos, Contas a Pagar e Configurações.</small></div>
        <input type="file" name="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" required />
        <button className="button secondary" disabled={busy}>{busy ? <LoaderCircle className="spin" size={16} /> : null} Gerar preview</button>
      </form>
      {message ? <p className={message.startsWith("Importação concluída") ? "success-message" : "form-error"}>{message}</p> : null}
      {preview ? <div className="import-preview"><div className="panel-head"><div><h3>Preview de {preview.filename}</h3><p>Nenhum dado foi gravado ainda.</p></div></div><div className="preview-counts"><span><strong>{preview.counts.entries}</strong>Lançamentos</span><span><strong>{preview.counts.payables}</strong>Contas</span><span><strong>{preview.counts.categories}</strong>Categorias</span><span><strong>{preview.counts.budgets}</strong>Orçamento</span></div>{preview.issues.length ? <div className="issue-list"><strong>Corrija antes de importar</strong>{preview.issues.map((issue) => <p key={issue}>{issue}</p>)}</div> : <div className="success-message"><CheckCircle2 size={17} /> Estrutura validada. A gravação será transacional.</div>}<div className="sample-grid"><div><h3>Amostra de lançamentos</h3>{preview.sample.entries.map((entry) => <div className="list-row" key={`${entry.date}-${entry.description}`}><div><strong>{entry.description}</strong><small>{entry.date} · {entry.category}</small></div><span>{money(entry.amountCents)}</span></div>)}</div><div><h3>Amostra de contas</h3>{preview.sample.payables.map((item) => <div className="list-row" key={`${item.dueDate}-${item.name}`}><div><strong>{item.name}</strong><small>{item.dueDate}</small></div><span>{money(item.amountCents)}</span></div>)}</div></div><button className="button primary" disabled={busy || preview.issues.length > 0} onClick={commit}>{busy ? "Importando…" : "Confirmar importação"}</button></div> : null}
    </div>
  );
}
