import Link from "next/link";
import { ArrowUpRight, Inbox } from "lucide-react";
import { formatMoney } from "@/lib/money";

export function PageHeader({
  eyebrow,
  title,
  description,
  actions
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <header className="page-header">
      <div>
        {eyebrow ? <span className="eyebrow">{eyebrow}</span> : null}
        <h1>{title}</h1>
        {description ? <p>{description}</p> : null}
      </div>
      {actions ? <div className="header-actions">{actions}</div> : null}
    </header>
  );
}

export function MetricCard({
  label,
  value,
  note,
  tone = "default"
}: {
  label: string;
  value: string;
  note?: string;
  tone?: "default" | "good" | "danger" | "accent";
}) {
  return (
    <article className={`metric-card ${tone}`}>
      <span>{label}</span>
      <strong>{value}</strong>
      {note ? <small>{note}</small> : null}
    </article>
  );
}

export function Money({ cents, className }: { cents: number; className?: string }) {
  return <span className={className}>{formatMoney(cents)}</span>;
}

export function EmptyState({ title, text, href, action }: { title: string; text: string; href?: string; action?: string }) {
  return (
    <div className="empty-state">
      <span className="empty-icon"><Inbox size={24} /></span>
      <h3>{title}</h3>
      <p>{text}</p>
      {href && action ? (
        <Link className="button secondary" href={href}>
          {action} <ArrowUpRight size={16} />
        </Link>
      ) : null}
    </div>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const normalized = status.toLowerCase();
  const labels: Record<string, string> = {
    paid: "Pago",
    pending: "Pendente",
    partial: "Parcial",
    canceled: "Cancelado",
    active: "Ativa",
    success: "Concluída",
    partial_sync: "Parcial",
    error: "Erro",
    posted: "Confirmada"
  };
  return <span className={`status ${normalized}`}>{labels[normalized] || status}</span>;
}
