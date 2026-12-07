import { API_BASE, buildSecureRequestInit } from "./client";

// IDs are supplied by /topics; the server rejects unknown/disabled values.
export type Topic = string;
export interface StudyTask {
  id: string; title: string; topic: Topic; day: number; hours: number;
  resource_ids: string[]; criterion: string; depends_on: string[]; completed: boolean;
}
export interface LearningEvidence { topic: Topic; source: string; attempted: number; correct: number }
export interface StudyDraft {
  clarifications?: { question: string; answer: string }[];
  goal: string; success_metric: string; background: string; daily_hours: number[];
  estimated_hours: number; tasks: StudyTask[]; evidence: LearningEvidence[]; reason: string;
}
export interface Assessment {
  status: "conflict" | "needs_info" | "conditional_trial";
  capacity_hours: number; estimated_hours: number; conflicts: string[]; questions: string[];
  assumptions: string[]; options: string[]; eligible_for_confirmation: boolean;
}
export interface Proposal {
  id: string; status: "proposed" | "accepted" | "rejected";
  base_version: number; accepted_version: number | null;
  created_at: string; decided_at: string | null; plan: StudyDraft; assessment: Assessment;
}
export interface PlanState { version: number; active: StudyDraft | null; proposals: Proposal[] }
export interface Resource { reason?: string; source_url?: string; title: string; url: string; topics: Topic[]; scope: string; reviewed_at: string }
export class PlanningError extends Error {
  constructor(message: string, public status: number) { super(message); }
}
const messages: Record<string, string> = {
  estimated_work_exceeds_capacity: "预计总耗时超过可用时间，请协商任务范围或时间预算。",
  task_work_exceeds_capacity: "任务总耗时超过可用时间。",
  task_work_exceeds_estimate: "任务明细超过预计总耗时，请核对估时。",
  duplicate_task_ids: "任务编号重复。", dependency_cycle: "任务依赖形成循环。",
  daily_capacity_exceeded: "某天的任务超过当天预算", task_outside_horizon: "任务超出计划周期",
  resource_mismatch: "学习资源与知识点不匹配", completed_task_changed: "已完成任务不能改写或删除",
  missing_dependency: "依赖任务不存在", invalid_dependency: "依赖顺序不合理",
};
export function explainConflict(code: string): string {
  const [kind, ...rest] = code.split(":");
  return (messages[kind] || kind) + (rest.length ? `（${rest.join("，")}）` : "");
}

// No automatic retries: generating suggestions may consume a model quota.
export async function planningRequest<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, buildSecureRequestInit({
    method, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(75000),
  }));
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    let message = "操作未完成，请检查服务连接后重试。";
    if (response.status === 409) {
      const legacyReset = "旧版暂缓记录缺少原周期起点，请重新设置周期；学习反馈保留";
      // Only this known, actionable cycle error may replace the generic conflict message.
      if (/^\/negotiated-plans\/[^/]+\/check-in\/decision$/.test(path) && data?.detail === legacyReset) {
        message = "旧版暂缓记录缺少原周期起点，请点击“启用或重设周期”；已有学习反馈保留。";
      } else if (/^\/negotiated-plans\/[^/]+\/check-in(?:\/decision)?$/.test(path)) {
        message = "周期检查状态已变化或已处理，请刷新后重试。";
      } else {
        message = "计划或建议状态已变化，请重新读取记录、核对差异并重新评估。";
      }
    }
    else if (typeof data?.detail === "string") message = data.detail;
    else if (data?.detail?.conflicts) message = data.detail.conflicts.map(explainConflict).join("；");
    else if (response.status === 422) message = "请检查必填项、有效数值及任务完成标准。";
    else if (response.status === 404) message = "课程或建议不存在，或你无权访问。";
    throw new PlanningError(message, response.status);
  }
  return data as T;
}

export function taskChanges(before: StudyDraft | null, after: StudyDraft): { label: string; before: string; after: string }[] {
  const rows: { label: string; before: string; after: string }[] = [];
  const scalar: [keyof StudyDraft, string][] = [["goal", "目标"], ["success_metric", "完成标准"], ["background", "当前基础"], ["daily_hours", "每日预算"], ["estimated_hours", "预计总耗时"], ["evidence", "学习反馈"], ["reason", "调整原因"]];
  for (const [key, label] of scalar) {
    if (JSON.stringify(before?.[key]) !== JSON.stringify(after[key])) rows.push({ label, before: before ? format(before[key]) : "尚无生效计划", after: format(after[key]) });
  }
  const old = new Map(before?.tasks.map(t => [t.id, t]) || []);
  const next = new Map(after.tasks.map(t => [t.id, t]));
  for (const id of new Set([...old.keys(), ...next.keys()])) {
    const a = old.get(id), b = next.get(id);
    if (JSON.stringify(a) !== JSON.stringify(b)) rows.push({ label: `任务 ${id}`, before: a ? taskSummary(a) : "新增", after: b ? taskSummary(b) : "删除" });
  }
  return rows;
}
function format(v: unknown): string { return typeof v === "string" ? v : JSON.stringify(v); }
function taskSummary(t: StudyTask): string {
  return `${t.title}，第${t.day}天，${t.hours}小时，${t.completed ? "已完成" : "待完成"}，资源：${t.resource_ids.join("、")}，依赖：${t.depends_on.join("、") || "无"}，完成标准：${t.criterion}`;
}
