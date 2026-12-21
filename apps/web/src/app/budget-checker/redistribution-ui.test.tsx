import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import BudgetChecker from "./budget-checker";

afterEach(cleanup);

function field(day: number, name = "计划投入") {
  return within(screen.getByRole("group", { name: `第 ${day} 天` })).getByRole("textbox", { name });
}

function edit(day: number, value: string, name?: string) {
  fireEvent.change(field(day, name), { target: { value } });
}

function click(name: string) {
  fireEvent.click(screen.getByRole("button", { name }));
}

describe("same-page redistribution decisions", () => {
  it("BUD-13 keeps, reopens, applies only to trial values and undoes the exact inputs", () => {
    render(<BudgetChecker />);
    edit(1, "090");
    const table = screen.getByRole("table", { name: "逐日调配对比（分钟）" });
    expect(within(table).getAllByRole("cell").map((cell) => cell.textContent))
      .toEqual(["90", "60", "刚好用完", "60", "90", "刚好用完"]);
    expect(field(1)).toHaveValue("090");
    expect(field(2)).toHaveValue("60");
    click("保留原方案");
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(field(1)).toHaveValue("090");
    expect(field(2)).toHaveValue("60");
    click("重新查看建议");
    click("应用到试算");
    expect(field(1)).toHaveValue("60");
    expect(field(2)).toHaveValue("90");
    expect(field(1, "可用时间")).toHaveValue("60");
    expect(field(2, "可用时间")).toHaveValue("90");
    expect(screen.getByText("每天都在预算内")).toBeVisible();
    click("撤销本次调整");
    expect(field(1)).toHaveValue("090");
    expect(field(2)).toHaveValue("60");
    expect(screen.getByText("1 天超出预算")).toBeVisible();
    expect(screen.queryByRole("button", { name: "撤销本次调整" })).not.toBeInTheDocument();
  });

  it("BUD-09 and BUD-10 never offer partial or impossible transfers for application", () => {
    render(<BudgetChecker />);
    edit(1, "110");
    expect(screen.getByText("还缺 20 分钟")).toBeVisible();
    expect(screen.getByText(/可调 30 分钟/)).toBeVisible();
    expect(screen.getByRole("button", { name: "无法应用" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "应用到试算" })).not.toBeInTheDocument();
    click("无法应用");
    expect(field(1)).toHaveValue("110");
    expect(field(2)).toHaveValue("60");
    click("移除最后一天");
    edit(1, "75");
    expect(screen.getByText("还缺 15 分钟")).toBeVisible();
    expect(screen.getByText(/可调 0 分钟/)).toBeVisible();
    expect(screen.queryByRole("list", { name: "调配顺序" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "无法应用" })).toBeDisabled();
  });

  it("BUD-11 and BUD-12 remove stale advice until the last invalid field is fixed", () => {
    render(<BudgetChecker />);
    edit(1, "");
    edit(2, "-1", "可用时间");
    edit(1, "60");
    expect(screen.queryByRole("button", { name: "应用到试算" })).not.toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    edit(2, "90", "可用时间");
    expect(screen.getByText("无需调配")).toBeVisible();
    expect(screen.queryByRole("button", { name: "应用到试算" })).not.toBeInTheDocument();
  });

  it("BUD-14 replaces a dismissed preview with the current values after editing", () => {
    render(<BudgetChecker />);
    click("保留原方案");
    edit(1, "75");
    click("应用到试算");
    expect(field(1)).toHaveValue("60");
    expect(field(2)).toHaveValue("75");
  });

  it.each(["计划投入", "可用时间", "新增一天", "移除最后一天"])(
    "BUD-14 invalidates undo after %s changes", (action) => {
      render(<BudgetChecker />);
      click("应用到试算");
      if (action.endsWith("一天")) click(action);
      else edit(1, "45", action);
      expect(screen.queryByRole("button", { name: "撤销本次调整" })).not.toBeInTheDocument();
      if (action.endsWith("一天")) {
        expect(screen.getAllByRole("group")).toHaveLength(action === "新增一天" ? 3 : 1);
      } else {
        expect(field(1, action)).toHaveValue("45");
      }
    },
  );
});
