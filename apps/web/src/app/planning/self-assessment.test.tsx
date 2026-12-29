import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { compare, loadRatings, saveRatings, exportResults } from "./self-assessment";
import PlanningPage from "./page";

const request = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api/negotiated-plans", async original => ({
  ...await original<typeof import("@/lib/api/negotiated-plans")>(), planningRequest: request,
}));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  request.mockReset();
  localStorage.clear();
});

const attempt = { question_id: "loops-1", topic: "loops", correct: false };
it("每题只计最近一次，区分偏差与缺失，不修改输入", () => {
  const answers = Object.freeze([attempt, { ...attempt, correct: true }]);
  const row = compare("loops", "proficient", answers);
  expect(row).toMatchObject({ attempted: 1, correct: 0, message: expect.stringContaining("可能高估") });
  expect(compare("loops", "basic", answers).message).toContain("核对错题");
  expect(compare("loops", "basic", [attempt, { ...attempt, question_id: "loops-2", correct: true }]).message)
    .toBe("自评与实测基本一致");
  expect(compare("loops", "unfamiliar", [{ ...attempt, correct: true }]).message).toContain("可能低估");
  expect(compare("variables", "basic", answers).message).toContain("尚待补充");
  expect(compare("loops", undefined, answers).message).toContain("尚待补充");
  expect(answers[0].correct).toBe(false);
  const result = exportResults([row, compare("variables", undefined, [])]);
  expect(result.evidence).toEqual([{ topic: "loops", attempted: 1, correct: 0, source: expect.any(String) }]);
  expect(result.evidence[0].source.length).toBeGreaterThan(0);
  expect(result.evidence[0].source.length).toBeLessThanOrEqual(500);
  expect(result.summary).toContain("可能高估");
  expect(result.summary.length).toBeLessThanOrEqual(1000);
});

it("课程隔离，损坏 JSON 与拒绝访问时安全降级", () => {
  saveRatings("a", { loops: "basic" });
  expect(loadRatings("a")).toEqual({ loops: "basic" });
  expect(loadRatings("b")).toEqual({});
  localStorage.setItem(localStorage.key(0)!, "{");
  expect(loadRatings("a")).toEqual({});
  vi.stubGlobal("localStorage", { setItem() { throw Error(); }, getItem() { throw Error(); } });
  expect(loadRatings("a")).toEqual({});
  expect(saveRatings("a", {})).toBe(false);
});

it("无首版时可自评作答并带回引导，主动请求前无模型调用或版本变更", async () => {
  let answered = false;
  request.mockImplementation(async (path: string, method: string) => {
    if (path === "/courses/") return [{ id: "c", name: "Python" }];
    if (path.endsWith("/topics")) return { loops: { title: "循环" } };
    if (path.endsWith("/c")) return { active: null, proposals: [], version: 0 };
    if (path.endsWith("/diagnostics")) {
      if (method === "POST") { answered = true; return {}; }
      return { questions: [{ id: "loops-1", topic: "loops", prompt: "次数" }],
        attempts: answered ? [{ ...attempt, id: "a", question: "次数", expected_answer: "3", scoring_basis: "三次" }] : [] };
    }
    return [];
  });
  render(<PlanningPage />);
  const open = await screen.findByText(/先做课前自评/);
  const fill = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
  fill("学习目标", "学循环");
  fireEvent.click(open);
  fill("循环自评", "proficient");
  fill("学习记录知识点", "loops");
  await screen.findByLabelText("作答 loops-1");
  fill("作答 loops-1", "1");
  fireEvent.click(screen.getByText("返回规划问答"));
  fireEvent.click(open);
  expect(screen.getByLabelText("作答 loops-1")).toHaveValue("1");
  fireEvent.click(screen.getByLabelText("提交 loops-1"));
  expect(await screen.findByText(/可能高估/)).toBeVisible();
  expect(screen.queryByText("根据反馈调整计划")).toBeNull();
  fireEvent.click(screen.getByText("带入诊断结果去生成计划"));
  expect(screen.getByLabelText("学习目标")).toHaveValue("学循环");
  fireEvent.click(screen.getByText("下一步"));
  expect(screen.getByText(/将带入当前基础：.*可能高估/)).toBeVisible();
  fireEvent.click(screen.getByText("下一步"));
  fill("完成标准", "独立完成求和");
  fireEvent.click(screen.getByText("下一步"));
  expect(request.mock.calls.filter(c => c[1] === "POST").map(c => c[0])).toEqual(["/negotiated-plans/c/diagnostics"]);
  fireEvent.click(screen.getByText(/请求AI草稿/));
  await waitFor(() => expect(request).toHaveBeenCalledWith("/negotiated-plans/c/suggest", "POST",
    expect.objectContaining({ background: expect.stringContaining("可能高估"), evidence: [expect.objectContaining({ topic: "loops", correct: 0, attempted: 1 })] })));
  expect(screen.getByText("尚无计划")).toBeVisible();
});

it("可按传入的主题目录恢复并导出新增主题", () => {
  const titles = { lists: "列表" };
  saveRatings("c", { lists: "basic" });
  expect(loadRatings("c", titles)).toEqual({ lists: "basic" });
  const row = compare("lists", "basic", [{ ...attempt, topic: "lists" }]);
  expect(exportResults([row], titles).summary).toContain("列表");
});

vi.mock("./draft-review", async original => {
  const real = await original<typeof import("./draft-review")>();
  return { ...real, default: (props: React.ComponentProps<typeof real.default>) =>
    <><real.default {...props}/><output data-testid="snapshot">{JSON.stringify([props.plan, props.isActive])}</output></> };
});

it.each(["替换", "基础超长", "证据超限"])("非引导带入：%s，保留生效版本", async mode => {
  const old = "诊断对照：循环旧记录";
  const evidence = Array.from({ length: mode === "证据超限" ? 20 : 1 }, (_, i) =>
    ({ topic: "loops", correct: 1, attempted: 1, source: "练习" + i }));
  const plan = {
    goal: "学循环", reason: "原计划", daily_hours: [1], estimated_hours: 1,
    background: mode === "基础超长" ? "字".repeat(1000) : "手写基础\n" + old,
    evidence: [...evidence, { ...evidence[0], source: old }],
    tasks: [{ id: "a", title: "练习", day: 1, hours: 1, resource_ids: [], depends_on: [],
      topic: "loops", completed: false, criterion: "运行" }],
  };
  if (mode === "证据超限") { plan.evidence.pop(); plan.background = "手写基础"; }
  const original = structuredClone(plan);
  request.mockImplementation(async (path: string) => {
    if (path === "/courses/") return [{ id: "c", name: "Python" }];
    if (path.endsWith("/topics")) return { loops: { title: "循环" } };
    if (path.endsWith("/c")) return { active: plan, proposals: [], version: 2 };
    if (path.endsWith("/diagnostics")) return { questions: [], attempts: [{ ...attempt, id: "a" }] };
    return [];
  });
  render(<PlanningPage />);
  const tab = await screen.findByRole("button", { name: /学习记录$/ });
  fireEvent.click(tab);
  const transfer = screen.getByText("带入诊断结果到草稿");
  await waitFor(() => expect(transfer).toBeEnabled());
  fireEvent.click(transfer);
  if (mode !== "替换") {
    expect(screen.getByText(/已满，请先整理草稿/)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "计划" }));
  }
  const [draft, active] = JSON.parse(screen.getByTestId("snapshot").textContent!);
  if (mode === "替换") {
    expect(draft.evidence).toEqual([...evidence, expect.objectContaining({ source: expect.stringContaining("诊断对照：循环"), correct: 0 })]);
    expect(draft.background).toBe("手写基础\n" + draft.evidence[1].source);
    expect(active).toBe(false);
  } else {
    expect(draft).toEqual(original);
    expect(active).toBe(true);
  }
  expect(plan).toEqual(original);
  expect(screen.getByText("v2")).toBeVisible();
  expect(request.mock.calls.every(([, method]) => !method || method === "GET")).toBe(true);
  expect(tab).toHaveTextContent("诊断与学习记录");
});
