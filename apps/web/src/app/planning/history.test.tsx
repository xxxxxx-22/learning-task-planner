import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import PlanningPage from "./page";

vi.mock("./diagnostics", () => ({ default: () => null }));
const request = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api/negotiated-plans", async importOriginal => ({
  ...await importOriginal<typeof import("@/lib/api/negotiated-plans")>(),
  planningRequest: request,
}));

function plan(goal: string, first: number) {
  return {
    goal, reason: "首次问答", daily_hours: [2, 2], estimated_hours: 2, evidence: [],
    tasks: [first, 2 - first].map((hours, i) => ({
      id: String(i), title: "练习", day: i + 1, hours, resource_ids: [], depends_on: [],
      topic: "loops", completed: false, criterion: "运行",
    })),
  };
}

async function openHistory(oldPlan = plan("旧版", 1), version: number | null = 1) {
  const active = plan("新版", 0.5);
  const assessment = { eligible_for_confirmation: true, questions: [], conflicts: [] };
  const proposals = [
    { status: "accepted", accepted_version: version, base_version: 0, plan: oldPlan },
    { status: "accepted", accepted_version: 2, base_version: 1, plan: active },
    { status: "rejected", accepted_version: null, base_version: 1, plan: plan("拒绝项", 1) },
    { status: "proposed", accepted_version: null, base_version: 2, plan: plan("候选", 1) },
  ].map((p, i) => ({ ...p, id: String(i), assessment }));
  request.mockImplementation(async (path: string) => {
    if (path === "/courses/") return [{ id: "c", name: "Python" }];
    if (path.endsWith("/rounds")) return [];
    if (path === "/negotiated-plans/c") return { active, proposals, version: 2 };
    return { loops: {} };
  });
  const page = render(<PlanningPage />);
  fireEvent.click(await screen.findByText("历史"));
  return page;
}

afterEach(() => {
  cleanup();
  request.mockReset();
});

it.each([
  ["空预算", [], 1, 1],
  ["超出天数", [2, 2], 3, 1],
  ["第零天", [2, 2], 0, 1],
  ["小数日期", [2, 2], 1.5, 1],
  ["无效时长", [2, 2], 2, NaN],
  ["无限时长", [2, 2], 2, Infinity],
  ["负时长", [2, 2], 2, -1],
] satisfies [string, number[], number, number][])("%s 时历史摘要提示核对", async (_, daily, day, hours) => {
  const old = plan("旧版", 1);
  old.daily_hours = daily;
  old.tasks[1] = { ...old.tasks[1], day, hours };
  await openHistory(old);
  expect(screen.queryByText(/NaN|Infinity/)).toBeNull();
  expect(screen.getByText(/已接受 v1 · 分钟分配待核对 · 首次问答/)).toBeVisible();
  expect(screen.getByText(/已接受 v2 · 30\/90 分钟/)).toBeVisible();
});

it("已接受但版本缺失时列表和详情均显示基准版本", async () => {
  await openHistory(plan("旧版", 1), null);
  expect(screen.getByText(/已接受（基于 v0） · 60\/60 分钟/)).toBeVisible();
  fireEvent.click(screen.getAllByText("查看这份建议")[0]);
  expect(screen.getByRole("heading", { name: "历史已接受建议（基于 v0）" })).toBeVisible();
});

it("同理由建议按版本与逐日任务分钟区分", async () => {
  await openHistory();
  expect(screen.getByText(/已接受 v1 · 60\/60 分钟/)).toBeVisible();
  expect(screen.getByText(/已接受 v2 · 30\/90 分钟/)).toBeVisible();
  expect(screen.getByText(/已拒绝（基于 v1）/)).toBeVisible();
});

it.each([
  [0, "历史已接受版本 v1", "旧版"],
  [1, "历史已接受版本 v2", "新版"],
  [2, "历史已拒绝建议（基于 v1）", "拒绝项"],
] as const)("已决定建议 %i 只读，切回计划与重新加载均保持 v2", async (index, title, goal) => {
  const page = await openHistory();
  request.mockClear();
  fireEvent.click(screen.getAllByText("查看这份建议")[index]);
  expect(screen.getByRole("heading", { name: title })).toBeVisible();
  expect(screen.getByText(goal)).toBeVisible();
  expect(screen.queryByText(/审阅你的计划草稿|草稿尚未生效/)).toBeNull();
  expect(screen.queryByRole("button", { name: /准备确认|确认并开始学习|我想调整|保存草稿/ })).toBeNull();
  expect(screen.getByText("v2")).toBeVisible();
  fireEvent.click(screen.getByText("计划"));
  expect(screen.getByText("当前学习计划")).toBeVisible();
  expect(screen.getByText("新版")).toBeVisible();
  expect(request).not.toHaveBeenCalled();
  page.unmount();
  render(<PlanningPage />);
  expect(await screen.findByText("当前学习计划")).toBeVisible();
  expect(screen.getByText("新版")).toBeVisible();
  expect(screen.getByText("v2")).toBeVisible();
});

it("待确认建议仍进入原确认流程，查看历史后保留待确认内容", async () => {
  await openHistory();
  fireEvent.click(screen.getAllByText("查看这份建议")[3]);
  expect(screen.getByText("审阅你的计划草稿")).toBeVisible();
  expect(screen.getByText("确认并开始学习")).toBeEnabled();
  fireEvent.click(screen.getByText("历史"));
  fireEvent.click(screen.getAllByText("查看这份建议")[0]);
  fireEvent.click(screen.getByText("计划"));
  expect(screen.getByText("候选")).toBeVisible();
  expect(screen.getByText("确认并开始学习")).toBeEnabled();
});
