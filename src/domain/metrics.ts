import { all, one } from "@/lib/db";
import { currentMonth, monthBounds, previousMonth } from "@/lib/dates";
import { buildRecommendations } from "./recommendations";
import { detectSubscriptions } from "./subscriptions";
import { obligationsBefore, obligationsBetween } from "./obligations";

type SumRow = { total: number | null; count?: number };

type CreditAccountRow = { id: string; balance_cents: number };

function isCardObligation(row: { account_id: string | null; bill_id: string | null; source: string }) {
  return Boolean(row.account_id) && (row.source === "PLUGGY_BILL" || Boolean(row.bill_id));
}

function transactionTotals(month: string) {
  const { start, end } = monthBounds(month);
  const rows = all<{ amount_cents: number; classification: string }>(
    `SELECT amount_cents,classification FROM transactions
     WHERE date>=? AND date<? AND deleted_at IS NULL AND status!='PENDING'`,
    start,
    end
  ).filter((row) => ["REGULAR", "REFUND", "REVERSAL", "CASHBACK"].includes(row.classification));
  return {
    income: rows
      .filter((row) => row.amount_cents > 0)
      .reduce((sum, row) => sum + row.amount_cents, 0),
    expenses: Math.abs(
      rows.filter((row) => row.amount_cents < 0).reduce((sum, row) => sum + row.amount_cents, 0)
    )
  };
}

export function getDashboardMetrics(month: string) {
  const { start, end } = monthBounds(month);
  const previous = previousMonth(month);
  const totals = transactionTotals(month);
  const previousTotals = transactionTotals(previous);
  const bank =
    one<SumRow>(
      "SELECT COALESCE(SUM(balance_cents),0) total FROM financial_accounts WHERE type='BANK' AND archived_at IS NULL"
    )?.total || 0;
  const cards =
    one<SumRow>(
      "SELECT COALESCE(SUM(MAX(balance_cents,0)),0) total FROM financial_accounts WHERE type='CREDIT' AND archived_at IS NULL"
    )?.total || 0;
  const bills = obligationsBetween(start, end).filter((row) => row.status !== "CANCELED");
  const scheduledObligations = bills.reduce((sum, row) => sum + row.amount_cents, 0);
  const paidObligations = bills.reduce(
    (sum, row) => sum + Math.min(row.amount_cents, row.paid_amount_cents),
    0
  );
  const scheduledRemaining = Math.max(0, scheduledObligations - paidObligations);
  const scheduledCardRemainingByAccount = new Map<string, number>();
  let scheduledCardRemaining = 0;
  let scheduledBoletosCount = 0;

  for (const row of bills) {
    const remainingForRow = Math.max(0, row.amount_cents - row.paid_amount_cents);
    if (isCardObligation(row) && row.account_id) {
      scheduledCardRemaining += remainingForRow;
      scheduledCardRemainingByAccount.set(
        row.account_id,
        (scheduledCardRemainingByAccount.get(row.account_id) || 0) + remainingForRow
      );
    } else {
      scheduledBoletosCount += 1;
    }
  }

  let estimatedOpenCardBills = 0;
  let remainingCardBills = scheduledCardRemaining;
  if (month === currentMonth()) {
    remainingCardBills = 0;
    const creditAccounts = all<CreditAccountRow>(
      "SELECT id,balance_cents FROM financial_accounts WHERE type='CREDIT' AND archived_at IS NULL"
    );
    for (const account of creditAccounts) {
      const scheduledForAccount = scheduledCardRemainingByAccount.get(account.id) || 0;
      const projectedBill = Math.max(scheduledForAccount, Math.max(0, account.balance_cents));
      remainingCardBills += projectedBill;
      estimatedOpenCardBills += Math.max(0, projectedBill - scheduledForAccount);
    }
  }

  const remainingBoletos = Math.max(0, scheduledRemaining - scheduledCardRemaining);
  const remaining = remainingCardBills + remainingBoletos;
  const totalObligations = scheduledObligations + estimatedOpenCardBills;
  const overdueRows = obligationsBefore(start).filter((row) =>
    ["PENDING", "PARTIAL"].includes(row.status)
  );
  const overdue = {
    total: overdueRows.reduce((sum, row) => sum + row.amount_cents - row.paid_amount_cents, 0),
    count: overdueRows.length
  };
  const previousBounds = monthBounds(previous);
  const previousBills = obligationsBetween(previousBounds.start, previousBounds.end)
    .filter((row) => row.status !== "CANCELED")
    .reduce((sum, row) => sum + row.amount_cents, 0);
  const budget =
    one<SumRow>("SELECT COALESCE(SUM(amount_cents),0) total FROM budgets WHERE month=?", month)
      ?.total || 0;
  const generalBudget =
    one<{ amount_cents: number }>(
      "SELECT amount_cents FROM budgets WHERE month=? AND category_id IS NULL",
      month
    )?.amount_cents || budget;
  const cashAfterBills = bank - remaining;
  return {
    month,
    cashAvailable: bank,
    cardDebt: cards,
    income: totals.income,
    expenses: totals.expenses,
    totalObligations,
    paidObligations,
    remainingObligations: remaining,
    remainingCardBills,
    remainingBoletos,
    estimatedOpenCardBills,
    scheduledBoletosCount,
    overduePreviousMonths: overdue.total || 0,
    overdueCount: overdue.count || 0,
    fullyCurrentAmount: remaining + (overdue.total || 0),
    cashAfterBills,
    previousObligations: previousBills,
    monthOverMonth: previousBills > 0 ? (totalObligations - previousBills) / previousBills : null,
    generalBudget,
    budgetUsage: generalBudget > 0 ? totals.expenses / generalBudget : null,
    previousExpenses: previousTotals.expenses
  };
}

export function getRecommendations(month: string) {
  const metrics = getDashboardMetrics(month);
  const { start, end } = monthBounds(month);
  const cards = all<{
    id: string;
    name: string;
    balance_cents: number;
    credit_limit_cents: number;
  }>(
    "SELECT id,name,balance_cents,COALESCE(credit_limit_cents,0) credit_limit_cents FROM financial_accounts WHERE type='CREDIT' AND archived_at IS NULL"
  ).map((row) => ({
    id: row.id,
    name: row.name,
    used: Math.max(0, row.balance_cents),
    limit: row.credit_limit_cents
  }));
  const budgets = all<{ name: string; amount_cents: number; spent: number }>(
    `SELECT c.name,b.amount_cents,COALESCE(ABS(SUM(CASE WHEN t.amount_cents<0 THEN t.amount_cents ELSE 0 END)),0) spent
     FROM budgets b JOIN categories c ON c.id=b.category_id
     LEFT JOIN transactions t ON COALESCE(t.manual_category_id,t.category_id)=c.id AND t.date>=? AND t.date<? AND t.deleted_at IS NULL
     WHERE b.month=? GROUP BY b.id`,
    start,
    end,
    month
  ).map((row) => ({ category: row.name, spent: row.spent, budget: row.amount_cents }));
  const fixed =
    one<SumRow>(
      "SELECT COALESCE(SUM(amount_cents),0) total FROM payables WHERE due_date>=? AND due_date<? AND is_fixed=1 AND status!='CANCELED'",
      start,
      end
    )?.total || 0;
  const essential =
    one<SumRow>(
      `SELECT COALESCE(ABS(SUM(t.amount_cents)),0)/3 total FROM transactions t JOIN categories c ON c.id=COALESCE(t.manual_category_id,t.category_id)
     WHERE c.is_essential=1 AND t.amount_cents<0 AND t.date>=date(?,'-2 months') AND t.date<? AND t.classification='REGULAR'`,
      start,
      end
    )?.total || 0;
  const subscriptionTransactions = all<{ date: string; description: string; amountCents: number }>(
    `SELECT date,description,amount_cents amountCents FROM transactions
     WHERE date>=date(?,'-3 months') AND date<? AND amount_cents<0 AND deleted_at IS NULL AND classification='REGULAR'`,
    start,
    end
  );
  const subscriptions = detectSubscriptions(subscriptionTransactions);
  const averageIncome =
    one<SumRow>(
      `SELECT COALESCE(SUM(CASE WHEN amount_cents>0 THEN amount_cents ELSE 0 END)/3,0) total FROM transactions
     WHERE date>=date(?,'-2 months') AND date<? AND deleted_at IS NULL AND status!='PENDING'
       AND classification IN ('REGULAR','REFUND','REVERSAL','CASHBACK')`,
      start,
      end
    )?.total || 0;
  const settingRows = all<{ key: string; value: string }>(
    "SELECT key,value FROM settings WHERE key IN ('card_warning','card_critical')"
  );
  const thresholds = Object.fromEntries(settingRows.map((row) => [row.key, Number(row.value)]));
  return buildRecommendations({
    cashAvailable: metrics.cashAvailable,
    remainingBills: metrics.remainingObligations,
    overdueCount: metrics.overdueCount,
    overdueAmount: metrics.overduePreviousMonths,
    cards,
    income: metrics.income,
    expenses: metrics.expenses,
    fixedExpenses: fixed,
    averageIncome,
    previousExpenses: metrics.previousExpenses,
    budgets,
    essentialAverage: essential,
    eligibleReserve: metrics.cashAvailable,
    expectedIncome: 0,
    subscriptionsTotal: subscriptions.reduce((sum, item) => sum + item.monthlyCents, 0),
    subscriptions,
    thresholds: { cardWarning: thresholds.card_warning, cardCritical: thresholds.card_critical }
  });
}
