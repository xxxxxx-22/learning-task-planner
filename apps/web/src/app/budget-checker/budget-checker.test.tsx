import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import BudgetChecker from "./budget-checker";

afterEach(cleanup);

describe("study budget checker", () => {
  it("updates the matching day and budget summary when a learner edits minutes", () => {
    render(<BudgetChecker />);
    const firstDay = within(screen.getByRole("group", { name: "第 1 天" }));
    const planned = firstDay.getByRole("textbox", { name: "计划投入" });
    const summary = within(screen.getByRole("region", { name: "预算结果" }));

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
    const available = within(screen.getByRole("group", { name: "第 1 天" }))
      .getByRole("textbox", { name: "可用时间" });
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
