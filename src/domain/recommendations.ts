import { formatMoney, percent } from "@/lib/money";
import type { Recommendation } from "./types";

export interface RecommendationInput {
  cashAvailable: number;
  remainingBills: number;
  overdueCount: number;
  overdueAmount: number;
  cards: Array<{ id: string; name: string; used: number; limit: number }>;
  income: number;
  expenses: number;
  fixedExpenses: number;
  averageIncome: number;
  previousExpenses: number;
  budgets: Array<{ category: string; spent: number; budget: number }>;
  essentialAverage: number;
  eligibleReserve: number;
  expectedIncome: number;
  subscriptionsTotal: number;
  subscriptions?: Array<{ description: string; monthlyCents: number }>;
  thresholds?: { cardWarning?: number; cardCritical?: number; savingsWarning?: number };
}

export function buildRecommendations(input: RecommendationInput): Recommendation[] {
  const out: Recommendation[] = [];
  const cardWarning = input.thresholds?.cardWarning ?? 0.5;
  const cardCritical = input.thresholds?.cardCritical ?? 0.8;
  const coverage = input.remainingBills > 0 ? input.cashAvailable / input.remainingBills : null;
  out.push({
    key: "coverage",
    title: coverage === null || coverage > 1.25 ? "Contas do mês cobertas" : "Cobertura das contas do mês",
    priority: coverage === null || coverage > 1.25 ? "positive" : coverage < 1 ? "high" : "attention",
    metric: "Saldo ÷ contas restantes",
    currentValue: coverage === null ? "Sem contas pendentes" : `${coverage.toFixed(2)}x`,
    rule: "Alto < 1, atenção entre 1 e 1,25, positivo > 1,25",
    explanation:
      coverage === null
        ? "Não há obrigações pendentes no mês."
        : coverage < 1
          ? "Seu saldo disponível não cobre as contas restantes."
          : "Seu saldo cobre as obrigações conhecidas deste mês.",
    action: coverage !== null && coverage < 1 ? "Priorize vencimentos e ajuste gastos variáveis." : "Mantenha a reserva disponível até os vencimentos.",
    href: "/contas-a-pagar"
  });
  if (input.overdueCount > 0) {
    out.push({
      key: "overdue",
      title: "Contas vencidas exigem atenção",
      priority: "high",
      metric: "Contas vencidas",
      currentValue: `${input.overdueCount} · ${formatMoney(input.overdueAmount)}`,
      rule: "Alto quando há ao menos uma conta vencida e não paga",
      explanation: "O vencimento é calculado pela data atual; nenhuma conta recebe estado permanente de vencida.",
      action: "Revise, pague ou atualize as contas vencidas.",
      href: "/contas-a-pagar?view=overdue"
    });
  }
  for (const card of input.cards) {
    if (card.limit <= 0) continue;
    const utilization = card.used / card.limit;
    out.push({
      key: `card-${card.id}`,
      title: utilization > cardCritical ? `Uso crítico em ${card.name}` : `Uso do cartão ${card.name}`,
      priority: utilization > cardCritical ? "high" : utilization > cardWarning ? "attention" : "positive",
      metric: "Utilizado ÷ limite",
      currentValue: percent(utilization),
      rule: `Atenção > ${percent(cardWarning)}; crítico > ${percent(cardCritical)}`,
      explanation: `O cartão utiliza ${formatMoney(card.used)} de ${formatMoney(card.limit)}.`,
      action: utilization > cardWarning ? "Reduza novas compras até o próximo fechamento." : "Utilização dentro do limite configurado.",
      href: `/contas/${card.id}`
    });
  }
  if (input.income > 0) {
    const savings = (input.income - input.expenses) / input.income;
    out.push({
      key: "savings-rate",
      title: savings >= 0.2 ? "Boa taxa de poupança" : "Taxa de poupança",
      priority: savings < 0 ? "high" : savings < 0.1 ? "attention" : savings >= 0.2 ? "positive" : "neutral",
      metric: "(Receitas − despesas) ÷ receitas",
      currentValue: percent(savings, 1),
      rule: "Crítico < 0; atenção < 10%; positivo ≥ 20%",
      explanation: `No período, receitas foram ${formatMoney(input.income)} e despesas ${formatMoney(input.expenses)}.`,
      action: savings < 0.1 ? "Revise categorias com maior crescimento." : "Considere direcionar a diferença para a reserva.",
      href: "/relatorios"
    });
  }
  if (input.averageIncome > 0) {
    const fixedRatio = input.fixedExpenses / input.averageIncome;
    if (fixedRatio > 0.5) {
      out.push({
        key: "fixed-ratio",
        title: "Comprometimento fixo elevado",
        priority: fixedRatio > 0.7 ? "high" : "attention",
        metric: "Contas fixas ÷ renda média",
        currentValue: percent(fixedRatio),
        rule: "Alerta acima de 50% da renda média",
        explanation: "Uma parcela alta da renda já está comprometida antes dos gastos variáveis.",
        action: "Revise contratos e assinaturas recorrentes.",
        href: "/contas-a-pagar"
      });
    }
  }
  if (input.previousExpenses > 0) {
    const growth = (input.expenses - input.previousExpenses) / input.previousExpenses;
    if (growth > 0.1 && input.expenses - input.previousExpenses > 10_000) {
      out.push({
        key: "growth",
        title: "Despesas cresceram no mês",
        priority: growth > 0.25 ? "high" : "attention",
        metric: "Variação mensal",
        currentValue: percent(growth, 1),
        rule: "Alerta quando crescimento > 10% e diferença > R$ 100",
        explanation: `A diferença para o mês anterior é ${formatMoney(input.expenses - input.previousExpenses)}.`,
        action: "Compare os maiores gastos dos dois meses.",
        href: "/relatorios"
      });
    }
  }
  for (const budget of input.budgets.filter((item) => item.budget > 0 && item.spent > item.budget)) {
    const usage = budget.spent / budget.budget;
    out.push({
      key: `budget-${budget.category}`,
      title: `Orçamento excedido em ${budget.category}`,
      priority: usage > 1.2 ? "high" : "attention",
      metric: "Realizado ÷ planejado",
      currentValue: percent(usage),
      rule: "Atenção > 100%; alto > 120%",
      explanation: `${formatMoney(budget.spent)} realizados para ${formatMoney(budget.budget)} planejados.`,
      action: "Revise os lançamentos da categoria e ajuste o restante do mês.",
      href: "/orcamentos"
    });
  }
  if (input.essentialAverage > 0) {
    const months = input.eligibleReserve / input.essentialAverage;
    out.push({
      key: "reserve",
      title: months >= 6 ? "Reserva financeira sólida" : "Cobertura da reserva financeira",
      priority: months < 1 ? "high" : months < 3 ? "attention" : months >= 6 ? "positive" : "neutral",
      metric: "Saldo elegível ÷ média essencial de 3 meses",
      currentValue: `${months.toFixed(1)} meses`,
      rule: "Crítico < 1; atenção < 3; positivo ≥ 6 meses",
      explanation: "O cálculo usa apenas saldo bancário, sem contar limites de cartão.",
      action: months < 3 ? "Defina um aporte mensal para a reserva." : "Mantenha a reserva separada dos gastos correntes.",
      href: "/recomendacoes"
    });
  }
  if (input.subscriptionsTotal > 0) {
    out.push({
      key: "subscriptions",
      title: "Assinaturas identificadas",
      priority: "neutral",
      metric: "Total mensal estimado",
      currentValue: formatMoney(input.subscriptionsTotal),
      rule: "Descrição semelhante, periodicidade mensal e valor estável",
      explanation: input.subscriptions?.length
        ? `Recorrências: ${input.subscriptions.slice(0, 3).map((item) => `${item.description} (${formatMoney(item.monthlyCents)})`).join(", ")}. A detecção é informativa.`
        : "A detecção é informativa e não cancela nenhum serviço.",
      action: "Revise se todas as assinaturas ainda são úteis.",
      href: "/transacoes?category=assinaturas"
    });
  }
  const projected = input.cashAvailable + input.expectedIncome - input.remainingBills;
  out.push({
    key: "month-close",
    title: projected < 0 ? "Risco de fechamento negativo" : "Fechamento do mês projetado positivo",
    priority: projected < 0 ? "high" : "positive",
    metric: "Saldo + receitas conhecidas − contas restantes",
    currentValue: formatMoney(projected),
    rule: "Alerta quando a projeção é negativa",
    explanation: "A projeção inclui apenas receitas esperadas registradas; não presume renda futura.",
    action: projected < 0 ? "Adie gastos não essenciais ou antecipe uma receita confirmada." : "Preserve a folga até quitar as contas.",
    href: "/dashboard"
  });
  return out;
}
