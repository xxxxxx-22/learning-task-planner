import type { LearningEvidence } from "@/lib/api/negotiated-plans";

export const levels = { unfamiliar: "不熟悉", basic: "有基础", proficient: "熟练" };
export type Level = keyof typeof levels;
export type Ratings = Partial<Record<string, Level>>;
const names: Record<string, string> = { variables: "变量", conditions: "条件", loops: "循环", functions: "函数" };
const key = (course: string) => "planning:self-assessment:" + course;

export function loadRatings(course: string, titles = names): Ratings {
  try {
    if (!course || typeof window === "undefined") return {};
    const data = JSON.parse(window.localStorage.getItem(key(course)) ?? "{}");
    const ratings: Ratings = {};
    for (const topic of Object.keys(titles)) {
      const value = data?.[topic];
      if (typeof value === "string" && Object.hasOwn(levels, value)) ratings[topic] = value as Level;
    }
    return ratings;
  } catch {
    return {};
  }
}

export function saveRatings(course: string, ratings: Ratings) {
  try {
    if (!course || typeof window === "undefined") return false;
    window.localStorage.setItem(key(course), JSON.stringify(ratings));
    return true;
  } catch {
    return false;
  }
}

type Answer = { topic?: string; question_id?: string; correct: boolean };

// GET diagnostics returns at most 50 attempts, newest first.
export function compare(topic: string, level: Level | undefined, attempts: readonly Answer[]) {
  const seen = new Set<string>();
  let correct = 0;
  for (const a of attempts) {
    if (a.topic !== topic || !a.question_id || seen.has(a.question_id)) continue;
    seen.add(a.question_id);
    if (a.correct) correct++;
  }
  const attempted = seen.size;
  let message = "自评与实测基本一致";
  if (!level || !attempted) message = "尚待补充自评/实测证据";
  else if (level === "basic" && correct === 0) message = "自评有基础但当前未答对，建议先核对错题并巩固基础";
  else if (level === "proficient" && correct < attempted) message = "可能高估，建议先核对错题并补充基础练习";
  else if (level === "unfamiliar" && correct === attempted) message = "可能低估，可结合更多题目确认后考虑减少重复任务";
  return { topic, level, correct, attempted, message };
}

export function exportResults(rows: ReturnType<typeof compare>[], titles = names) {
  const evidence: LearningEvidence[] = [];
  const lines: string[] = [];
  for (const { topic, level, correct, attempted, message } of rows) {
    if (!attempted || !Object.hasOwn(titles, topic)) continue;
    const source = "诊断对照：" + titles[topic].slice(0, 100) + "自评" + (level ? levels[level] : "未选") +
      "，最近作答 " + correct + "/" + attempted + "，" + message;
    lines.push(source);
    evidence.push({ topic, correct, attempted, source });
  }
  return { evidence, summary: lines.join("；") };
}

export type Results = ReturnType<typeof exportResults>;
