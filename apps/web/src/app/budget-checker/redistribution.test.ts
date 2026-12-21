import { describe, expect, it } from "vitest";
import { previewRedistribution } from "./redistribution";
import { checkStudyBudget } from "./study-budget";

function preview(...pairs: [number, number][]) {
  return previewRedistribution(checkStudyBudget(
    pairs.map(([available, planned]) => ({ available: String(available), planned: String(planned) })),
  ));
}

describe("study minute redistribution", () => {
  it("甲 splits an overrun across equally distant days, later day first", () => {
    const result = preview([50, 30], [60, 85], [45, 30]);
    expect(result?.moves).toEqual([
      { from: 2, to: 3, minutes: 15 },
      { from: 2, to: 1, minutes: 10 },
    ]);
    expect(result).toMatchObject({
      plan: [40, 60, 45], shortfall: 0, overBudgetDays: 0, canApply: true,
    });
  });

  it("乙 spends shared capacity only once and blocks a partial plan", () => {
    const result = preview([40, 55], [50, 70], [60, 35]);
    expect(result?.moves).toEqual([
      { from: 1, to: 3, minutes: 15 },
      { from: 2, to: 3, minutes: 10 },
    ]);
    expect(result).toMatchObject({
      plan: [40, 60, 60], shortfall: 10, overBudgetDays: 1, canApply: false,
    });
  });

  it("丙 reaches an earlier day across a full day", () => {
    const result = preview([60, 30], [40, 40], [50, 70]);
    expect(result?.moves).toEqual([{ from: 3, to: 1, minutes: 20 }]);
    expect(result).toMatchObject({
      plan: [50, 40, 50], shortfall: 0, overBudgetDays: 0, canApply: true,
    });
  });

  it("BUD-06 and BUD-07 move 30 minutes in either direction without losing study time", () => {
    expect(preview([60, 90], [90, 60])).toMatchObject({
      moves: [{ from: 1, to: 2, minutes: 30 }], plan: [60, 90], canApply: true,
    });
    expect(preview([90, 60], [60, 90])).toMatchObject({
      moves: [{ from: 2, to: 1, minutes: 30 }], plan: [90, 60], canApply: true,
    });
  });

  it("BUD-08 uses nearer capacity first, even when it is on an earlier day", () => {
    expect(preview([60, 90], [50, 40], [60, 40])?.moves).toEqual([
      { from: 1, to: 2, minutes: 10 }, { from: 1, to: 3, minutes: 20 },
    ]);
    expect(preview([10, 0], [0, 10], [0, 0], [10, 0])?.moves).toEqual([
      { from: 2, to: 1, minutes: 10 },
    ]);
  });

  it("BUD-09 and BUD-10 report the residual gap even without a receiver", () => {
    expect(preview([60, 110], [90, 60])).toMatchObject({
      plan: [80, 90], shortfall: 20, canApply: false,
    });
    expect(preview([60, 75])).toMatchObject({
      plan: [75], moves: [], shortfall: 15, canApply: false,
    });
  });

  it("BUD-11 produces no action for an already feasible budget", () => {
    expect(preview([60, 60], [0, 0], [90, 60])).toMatchObject({
      moves: [], shortfall: 0, canApply: false,
    });
  });
});
