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
      { from: 2, to: 3, minutes: 15, excess: 25, capacity: 15 },
      { from: 2, to: 1, minutes: 10, excess: 10, capacity: 20 },
    ]);
    expect(result).toMatchObject({
      plan: [40, 60, 45], shortfall: 0, overBudgetDays: 0, canApply: true,
    });
  });

  it("乙 spends shared capacity only once and blocks a partial plan", () => {
    const result = preview([40, 55], [50, 70], [60, 35]);
    expect(result?.moves).toEqual([
      { from: 1, to: 3, minutes: 15, excess: 15, capacity: 25 },
      { from: 2, to: 3, minutes: 10, excess: 20, capacity: 10 },
    ]);
    expect(result).toMatchObject({
      plan: [40, 60, 60], shortfall: 10, overBudgetDays: 1, canApply: false,
    });
  });

  it("丙 reaches an earlier day across a full day", () => {
    const result = preview([60, 30], [40, 40], [50, 70]);
    expect(result?.moves).toEqual([{ from: 3, to: 1, minutes: 20, excess: 20, capacity: 30 }]);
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
    expect(preview([60, 90], [50, 40], [60, 40])?.moves).toMatchObject([
      { from: 1, to: 2, minutes: 10 }, { from: 1, to: 3, minutes: 20 },
    ]);
    expect(preview([10, 0], [0, 10], [0, 0], [10, 0])?.moves).toMatchObject([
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

  it("BUD-12 uses the original field checks and accepts a full day at either end of 14 days", () => {
    for (const value of [" ", "-1", "1.5", "1441"]) {
      expect(previewRedistribution(checkStudyBudget([{ available: "60", planned: value }]))).toBeNull();
    }
    const full = Array.from({ length: 12 }, (): [number, number] => [0, 0]);
    expect(preview([0, 1440], ...full, [1440, 0])?.moves).toMatchObject([
      { from: 1, to: 14, minutes: 1440 },
    ]);
  });

  it("BUD-15 replays the same three transfers without mutating the initial budget", () => {
    const budget = checkStudyBudget([
      { available: "0", planned: "12" }, { available: "0", planned: "18" },
      { available: "20", planned: "0" }, { available: "10", planned: "0" },
    ]);
    const original = structuredClone(budget);
    const first = previewRedistribution(budget);
    expect(first).toMatchObject({
      moves: [
        { from: 1, to: 3, minutes: 12 }, { from: 2, to: 3, minutes: 8 },
        { from: 2, to: 4, minutes: 10 },
      ],
      plan: [0, 0, 20, 10], overBudgetDays: 0, shortfall: 0, canApply: true,
    });
    expect(previewRedistribution(budget)).toEqual(first);
    expect(budget).toEqual(original);
  });

  it("conserves minutes and reaches the total-capacity bound for 125 three-day budgets", () => {
    const options: [number, number][] = [[0, 0], [1, 3], [2, 3], [3, 2], [3, 0]];
    for (const a of options) for (const b of options) for (const c of options) {
      const pairs = [a, b, c];
      const available = pairs.map(([value]) => value);
      const replay = pairs.map(([, value]) => value);
      const total = replay.reduce((sum, minutes) => sum + minutes, 0);
      const gap = Math.max(0, total - available.reduce((sum, minutes) => sum + minutes, 0));
      const result = preview(a, b, c)!;
      for (const { from, to, minutes, excess, capacity } of result.moves) {
        expect(Number.isInteger(minutes) && minutes > 0).toBe(true);
        expect(excess).toBe(replay[from - 1] - available[from - 1]);
        expect(capacity).toBe(available[to - 1] - replay[to - 1]);
        expect(minutes).toBe(Math.min(excess, capacity));
        expect(replay[from - 1] - available[from - 1]).toBeGreaterThanOrEqual(minutes);
        expect(available[to - 1] - replay[to - 1]).toBeGreaterThanOrEqual(minutes);
        replay[from - 1] -= minutes;
        replay[to - 1] += minutes;
      }
      expect(result.plan).toEqual(replay);
      expect(result.plan.reduce((sum, minutes) => sum + minutes, 0)).toBe(total);
      expect(result.balance).toEqual(available.map((value, i) => value - replay[i]));
      expect(result.shortfall).toBe(gap);
      expect(result.overBudgetDays).toBe(replay.filter((value, i) => value > available[i]).length);
      expect(result.canApply).toBe(gap === 0 && pairs.some(([limit, plan]) => plan > limit));
    }
  });
});
