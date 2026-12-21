import type { checkStudyBudget } from "./study-budget";

type Move = {
  from: number;
  to: number;
  minutes: number;
  excess: number;
  capacity: number;
};

export function previewRedistribution({ days, totals }: ReturnType<typeof checkStudyBudget>) {
  if (!totals) return null;

  // Keep the original budget intact. Negative balances are minutes still to move.
  const plan: number[] = [];
  const balance: number[] = [];
  for (const day of days) {
    if (day.planned === null || day.remaining === null) return null;
    plan.push(day.planned);
    balance.push(day.remaining);
  }

  const moves: Move[] = [];
  for (let from = 0; from < days.length; from++) {
    for (let distance = 1; balance[from] < 0 && distance < days.length; distance++) {
      // Prefer the later day only when the two distances are equal.
      for (const to of [from + distance, from - distance]) {
        if (to < 0 || to >= days.length || balance[to] <= 0) continue;
        const minutes = Math.min(-balance[from], balance[to]);
        moves.push({
          from: from + 1, to: to + 1, minutes,
          excess: -balance[from], capacity: balance[to],
        });
        plan[from] -= minutes;
        plan[to] += minutes;
        balance[from] += minutes;
        balance[to] -= minutes;
        if (balance[from] === 0) break;
      }
    }
  }

  const overruns = balance.filter((minutes) => minutes < 0);
  return {
    moves,
    plan,
    balance,
    shortfall: overruns.reduce((sum, minutes) => sum - minutes, 0),
    overBudgetDays: overruns.length,
    canApply: moves.length > 0 && overruns.length === 0,
  };
}
