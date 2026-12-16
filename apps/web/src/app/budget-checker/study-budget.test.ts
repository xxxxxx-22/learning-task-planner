import { describe, expect, it } from "vitest";
import { checkStudyBudget } from "./study-budget";

describe("study budget calculations", () => {
  it.each([0, 15])("rejects a budget of %i days before calculating totals", (length) => {
    const inputs = Array.from({ length }, () => ({ available: "60", planned: "45" }));
    expect(() => checkStudyBudget(inputs)).toThrow(RangeError);
  });

  it.each([1, 14])("includes every day in a valid %i-day budget", (length) => {
    const inputs = Array.from({ length }, () => ({ available: "60", planned: "45" }));
    const result = checkStudyBudget(inputs);

    expect(result.days).toHaveLength(length);
    expect(result.totals).toEqual({
      available: 60 * length,
      planned: 45 * length,
      remaining: 15 * length,
      overBudgetDays: 0,
    });
  });

  it("reports a daily overrun even when the total budget balances", () => {
    const result = checkStudyBudget([
      { available: "60", planned: "90" },
      { available: "90", planned: "60" },
    ]);

    expect(result.days.map((day) => day.remaining)).toEqual([-30, 30]);
    expect(result.totals).toEqual({
      available: 150,
      planned: 150,
      remaining: 0,
      overBudgetDays: 1,
    });
  });

  it("counts each overrun even when the overall budget has time left", () => {
    const result = checkStudyBudget([
      { available: "60", planned: "90" },
      { available: "30", planned: "45" },
      { available: "90", planned: "30" },
    ]);

    expect(result.days.map((day) => day.remaining)).toEqual([-30, -15, 60]);
    expect(result.totals).toEqual({
      available: 180,
      planned: 165,
      remaining: 15,
      overBudgetDays: 2,
    });
  });

  it("accepts exact, zero, and full-day budgets without reporting an overrun", () => {
    const result = checkStudyBudget([
      { available: " 60 ", planned: "60" },
      { available: "0", planned: "0" },
      { available: "1440", planned: "1440" },
    ]);

    expect(result.days.map((day) => day.remaining)).toEqual([0, 0, 0]);
    expect(result.totals?.overBudgetDays).toBe(0);
  });

  it("reports a negative total when the planned time exceeds the total budget", () => {
    const result = checkStudyBudget([
      { available: "20", planned: "45" },
      { available: "40", planned: "30" },
    ]);

    expect(result.totals?.remaining).toBe(-15);
    expect(result.totals?.overBudgetDays).toBe(1);
  });

  it.each(["", " ", "-1", "0.5", "1441", "1e2", "1,000", "NaN"])(
    "rejects %j in either field and suppresses the overall total",
    (invalid) => {
      const result = checkStudyBudget([
        { available: invalid, planned: "30" },
        { available: "60", planned: invalid },
        { available: "60", planned: "45" },
      ]);

      expect(result.days).toEqual([
        { available: null, planned: 30, remaining: null },
        { available: 60, planned: null, remaining: null },
        { available: 60, planned: 45, remaining: 15 },
      ]);
      expect(result.totals).toBeNull();
    },
  );
});
