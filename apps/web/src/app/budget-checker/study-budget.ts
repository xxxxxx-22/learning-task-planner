export const MAX_STUDY_DAYS = 14;
export const MAX_DAILY_MINUTES = 24 * 60;

export type BudgetInput = { available: string; planned: string };

function readMinutes(input: string): number | null {
  const value = input.trim();
  if (!/^\d+$/.test(value)) return null;
  const minutes = Number(value);
  return minutes <= MAX_DAILY_MINUTES ? minutes : null;
}

export function remainingMinutes(available: number, planned: number) {
  return available - planned;
}

export function checkStudyBudget(inputs: BudgetInput[]) {
  if (inputs.length < 1 || inputs.length > MAX_STUDY_DAYS) {
    throw new RangeError(`Study budget must contain 1 to ${MAX_STUDY_DAYS} days.`);
  }

  let availableTotal = 0;
  let plannedTotal = 0;
  let overBudgetDays = 0;
  let hasInvalidInput = false;

  const days = inputs.map((input) => {
    const available = readMinutes(input.available);
    const planned = readMinutes(input.planned);
    if (available === null || planned === null) {
      hasInvalidInput = true;
      return { available, planned, remaining: null };
    }

    const remaining = remainingMinutes(available, planned);
    availableTotal += available;
    plannedTotal += planned;
    if (remaining < 0) overBudgetDays += 1;
    return { available, planned, remaining };
  });

  return {
    days,
    totals: hasInvalidInput
      ? null
      : {
          available: availableTotal,
          planned: plannedTotal,
          remaining: availableTotal - plannedTotal,
          overBudgetDays,
        },
  };
}
