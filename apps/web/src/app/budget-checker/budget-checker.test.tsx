import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import BudgetChecker from "./budget-checker";

afterEach(cleanup);

function dayFields(day: number) {
  return within(screen.getByRole("group", { name: `第 ${day} 天` }));
}

function budgetSummary() {
  return within(screen.getByRole("region", { name: "预算结果" }));
}

describe("study budget checker", () => {
  it("updates the matching day and budget summary when a learner edits minutes", () => {
    render(<BudgetChecker />);
    const firstDay = dayFields(1);
    const planned = firstDay.getByRole("textbox", { name: "计划投入" });
    const summary = budgetSummary();

    expect(firstDay.getByText("超出 30 分钟")).toBeVisible();
    expect(summary.getByText("1 天超出预算")).toBeVisible();
    expect(summary.getByText("0 分钟")).toBeVisible();

    fireEvent.change(planned, { target: { value: "" } });
    expect(planned).toHaveAttribute("aria-invalid", "true");
    expect(summary.queryByText("总差额")).not.toBeInTheDocument();

    fireEvent.change(planned, { target: { value: "60" } });
    expect(planned).toHaveAttribute("aria-invalid", "false");
    expect(firstDay.getByText("刚好用完")).toBeVisible();
    expect(summary.getByText("每天都在预算内")).toBeVisible();
    expect(summary.getByText("剩余 30 分钟")).toBeVisible();
  });

  it("preserves existing inputs when adding or removing the last day", () => {
    render(<BudgetChecker />);
    const available = dayFields(1).getByRole("textbox", { name: "可用时间" });
    const add = screen.getByRole("button", { name: "新增一天" });
    const remove = screen.getByRole("button", { name: "移除最后一天" });

    fireEvent.change(available, { target: { value: "120" } });
    fireEvent.click(add);
    expect(screen.getByRole("group", { name: "第 3 天" })).toBeVisible();
    fireEvent.click(remove);
    expect(screen.queryByRole("group", { name: "第 3 天" })).not.toBeInTheDocument();
    expect(available).toHaveValue("120");

    fireEvent.click(remove);
    expect(remove).toBeDisabled();
    expect(available).toHaveValue("120");
  });

  it("recalculates both totals and the balance after removing a nonzero day", () => {
    render(<BudgetChecker />);
    const summary = budgetSummary();
    const firstPlan = dayFields(1).getByRole("textbox", { name: "计划投入" });
    fireEvent.change(firstPlan, { target: { value: "60" } });
    fireEvent.click(screen.getByRole("button", { name: "新增一天" }));
    const thirdDay = dayFields(3);
    fireEvent.change(thirdDay.getByRole("textbox", { name: "可用时间" }), { target: { value: "30" } });
    fireEvent.change(thirdDay.getByRole("textbox", { name: "计划投入" }), { target: { value: "15" } });
    expect(summary.getByText("180 分钟")).toBeVisible();
    expect(summary.getByText("135 分钟")).toBeVisible();
    expect(summary.getByText("剩余 45 分钟")).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "移除最后一天" }));
    expect(firstPlan).toHaveValue("60");
    expect(summary.getByText("150 分钟")).toBeVisible();
    expect(summary.getByText("120 分钟")).toBeVisible();
    expect(summary.getByText("剩余 30 分钟")).toBeVisible();
  });

  it("keeps totals hidden until the last invalid field is corrected", () => {
    render(<BudgetChecker />);
    const summary = budgetSummary();
    const firstPlan = dayFields(1).getByRole("textbox", { name: "计划投入" });
    const secondAvailable = dayFields(2).getByRole("textbox", { name: "可用时间" });
    fireEvent.change(firstPlan, { target: { value: "-1" } });
    fireEvent.change(secondAvailable, { target: { value: "0.5" } });
    expect(firstPlan).toHaveAttribute("aria-invalid", "true");
    expect(secondAvailable).toHaveAttribute("aria-invalid", "true");
    expect(summary.queryByText("总差额")).not.toBeInTheDocument();

    fireEvent.change(firstPlan, { target: { value: "60" } });
    expect(firstPlan).toHaveAttribute("aria-invalid", "false");
    expect(secondAvailable).toHaveAttribute("aria-invalid", "true");
    expect(summary.queryByText("总差额")).not.toBeInTheDocument();
    expect(summary.getByText("请修正每日输入，查看总预算。")).toBeVisible();

    fireEvent.change(secondAvailable, { target: { value: "90" } });
    expect(secondAvailable).toHaveAttribute("aria-invalid", "false");
    expect(summary.getByText("剩余 30 分钟")).toBeVisible();
  });

  it("restores the remaining day's overrun when the invalid last day is removed", () => {
    render(<BudgetChecker />);
    const summary = budgetSummary();
    const secondPlan = dayFields(2).getByRole("textbox", { name: "计划投入" });
    fireEvent.change(secondPlan, { target: { value: "" } });
    expect(summary.queryByText("总差额")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "移除最后一天" }));
    expect(summary.getByText("1 天超出预算")).toBeVisible();
    expect(summary.getByText("60 分钟")).toBeVisible();
    expect(summary.getByText("90 分钟")).toBeVisible();
    expect(summary.getByText("超出 30 分钟")).toBeVisible();
  });

  it("stops adding days at the upper limit and re-enables the button after removal", () => {
    render(<BudgetChecker />);
    const add = screen.getByRole("button", { name: "新增一天" });
    for (let day = 2; day < 14; day += 1) fireEvent.click(add);

    expect(screen.getAllByRole("group")).toHaveLength(14);
    expect(add).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "移除最后一天" }));
    expect(screen.getAllByRole("group")).toHaveLength(13);
    expect(add).toBeEnabled();
  });
});
