import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { StudyDraft } from "@/lib/api/negotiated-plans";
import TaskBudgetPanel from "./task-budget-panel";

afterEach(cleanup);
const draft: StudyDraft = {
  goal:"函数", background:"变量", success_metric:"编写函数", reason:"测试",
  daily_hours:[1,1], estimated_hours:2, evidence:[],
  tasks: ["A","B","C","D"].map((id,i) => ({
    id, title:id, day:i < 3 ? 1 : 2, hours:0.5, completed:false,
    depends_on:i ? ["A","B","C"].slice(i-1,i) : [], topic:"functions", criterion:id, resource_ids:[],
  })),
};
const click = (name: string) => fireEvent.click(screen.getByRole("button",{name}));

it("保留和预览不写草稿，采纳和撤销返回完整任务", () => {
  const onChange = vi.fn();
  const panel = (value: StudyDraft) => <TaskBudgetPanel draft={value} busy={false} onChange={onChange}/>;
  const {rerender} = render(panel(draft));
  expect(screen.getByText(/排在「D」之前/)).toBeTruthy();
  click("保留原方案");
  expect(screen.queryByText("应用到草稿")).toBeNull();
  click("重新查看建议");
  expect(onChange).not.toHaveBeenCalled();
  click("应用到草稿");
  const applied = onChange.mock.calls[0][0];
  expect(applied.tasks.map((t: {day:number}) => t.day)).toEqual([1,1,2,2]);
  rerender(<TaskBudgetPanel active draft={applied} busy={false} onChange={onChange}/>);
  click("撤销本次调整");
  expect(onChange).toHaveBeenLastCalledWith(draft);
  expect(draft.tasks[2].day).toBe(1);
});

it("编辑后清除旧撤销，时间不足不提供应用", () => {
  const onChange = vi.fn();
  const panel = (value: StudyDraft) => <TaskBudgetPanel draft={value} busy={false} onChange={onChange}/>;
  const {rerender} = render(panel(draft));
  click("应用到草稿");
  rerender(panel(onChange.mock.calls[0][0]));
  expect(screen.getByText("撤销本次调整")).toBeTruthy();
  rerender(panel({...draft,daily_hours:[0.5,1]}));
  expect(screen.getByText(/还缺 30 分钟/)).toBeTruthy();
  expect(screen.queryByText("撤销本次调整")).toBeNull();
  expect(screen.queryByText("应用到草稿")).toBeNull();
});
