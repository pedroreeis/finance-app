import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { PageHeader } from "@/components/ui";
import { currentMonth, monthLabel } from "@/lib/dates";
import { getRecommendations } from "@/domain/metrics";

export const dynamic = "force-dynamic";

export default async function RecommendationsPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const query = await searchParams;
  const month = /^\d{4}-\d{2}$/.test(query.month || "") ? query.month! : currentMonth();
  const recommendations = getRecommendations(month);
  return (
    <>
      <PageHeader eyebrow="Leitura determinística" title="Recomendações" description={`Regras transparentes aplicadas a ${monthLabel(month)}. Nenhum texto ou cálculo usa IA.`} actions={<form className="month-form"><input type="month" name="month" defaultValue={month} /><button className="button secondary">Analisar</button></form>} />
      <div className="recommendation-list">{recommendations.map((item) => <article className={`recommendation ${item.priority}`} key={item.key}><span className="recommendation-bar" /><div><h2>{item.title}</h2><p>{item.explanation}</p><p><strong>Ação prática:</strong> {item.action}</p><div className="rule-box"><strong>Regra disparada:</strong> {item.rule}</div></div><div className="recommendation-value"><strong>{item.currentValue}</strong><small>{item.metric}</small><Link className="button secondary small" href={item.href}>Abrir <ArrowUpRight size={14} /></Link></div></article>)}</div>
    </>
  );
}
