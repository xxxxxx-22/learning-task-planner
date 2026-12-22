import type { StudyTask } from "@/lib/api/negotiated-plans";
import { remainingMinutes } from "../budget-checker/study-budget";

type Move = { id: string; from: number; to: number; minutes: number };
const minutes = (hours: number) => Math.round(hours * 60);
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

export function ordered(tasks: StudyTask[]) {
  const seen = new Set<string>();
  for (const task of [...tasks].sort((a, b) => a.day - b.day)) {
    if (seen.has(task.id) || task.depends_on.some(id => !seen.has(id))) return false;
    seen.add(task.id);
  }
  return true;
}

// Insert immediately before the first same-day successor, preserving all other ties.
function relocate(tasks: StudyTask[], task: StudyTask, day: number) {
  const next = tasks.filter(t => t !== task);
  const index = next.findIndex(t => t.day > day || (t.day === day && t.depends_on.includes(task.id)));
  next.splice(index < 0 ? next.length : index, 0, { ...task, day });
  return next;
}

export function suggestTasks(hours: number[], original: StudyTask[]) {
  const available = hours.map(minutes);
  const durations = new Map(original.map(t => [t.id, minutes(t.hours)]));
  const before = available.map(() => 0);
  const moves: Move[] = [];
  function unchanged(reason: string) {
    return { available, before, after: before, tasks: original, moves: [] as Move[], canApply: false, reason };
  }
  if (!hours.length || hours.some(h => !Number.isFinite(h) || h < 0 || h > 24) ||
      original.some(t => !Number.isInteger(t.day) || t.day < 1 || t.day > hours.length ||
        !Number.isFinite(t.hours) || minutes(t.hours) <= 0)) {
    return { ...unchanged("请核对任务日期和时长"), available: [], before: [], after: [] };
  }
  for (const t of original) before[t.day - 1] += durations.get(t.id)!;
  if (!ordered(original)) return unchanged("请先核对任务编号和前置依赖顺序");
  const gap = sum(before) - sum(available);
  if (gap > 0) return unchanged(`总时间不足，还缺 ${gap} 分钟。请手动调整草稿。`);

  let tasks = [...original].sort((a, b) => a.day - b.day);
  const after = [...before];
  const room = (day: number) => remainingMinutes(available[day - 1], after[day - 1]);
  for (let from = 1; from <= hours.length; from++) {
    const targets = available.map((_, i) => i + 1).filter(day => day !== from)
      .sort((a, b) => Math.abs(a - from) - Math.abs(b - from) || b - a);
    while (room(from) < 0) {
      const blocked = new Set<string>();
      const excess = -room(from);
      // Lowest sufficient duration first, otherwise largest partial relief.
      const rank = (t: StudyTask) => {
        const n = durations.get(t.id)!;
        return n >= excess ? n : Infinity;
      };
      const candidates = tasks.filter(t => t.day === from).reverse()
        .sort((a, b) => rank(a) - rank(b) || durations.get(b.id)! - durations.get(a.id)!);
      let moved = false;
      search: for (const to of targets) {
        for (const task of candidates) {
          const n = durations.get(task.id)!;
          if (task.completed) { blocked.add("已完成任务固定"); continue; }
          if (room(to) < n) { blocked.add("单日剩余容量不足，任务不可拆分"); continue; }
          const next = relocate(tasks, task, to);
          if (!ordered(next)) { blocked.add("前置依赖顺序限制"); continue; }
          tasks = next;
          after[from - 1] -= n;
          after[to - 1] += n;
          moves.push({ id: task.id, from, to, minutes: n });
          moved = true;
          break search;
        }
      }
      if (!moved) return unchanged(`当前调配规则下未找到完整可行方案。${[...blocked].join("、")}。草稿保持不变。`);
    }
  }
  if (!moves.length) return unchanged("每天都在预算内");
  if (sum(after) !== sum(before) || after.some((n,i) => n > available[i]) || !ordered(tasks)) {
    return unchanged("调配复核未通过，草稿保持不变。");
  }
  return { available, before, after, tasks, moves, canApply: true,
    reason: `调整后每天都在预算内，依赖顺序保持不变，总投入仍为 ${sum(after)} 分钟。` };
}
