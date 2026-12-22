import { useState } from "react";
import type { StudyDraft } from "@/lib/api/negotiated-plans";
import { remainingMinutes } from "../budget-checker/study-budget";
import { suggestTasks } from "./task-budget";
import styles from "./planning.module.css";

type Props = {
  draft: StudyDraft;
  busy: boolean;
  active?: boolean;
  onChange: (next: StudyDraft) => void;
};

export default function TaskBudgetPanel({ draft, active, busy, onChange }: Props) {
  const [kept, setKept] = useState<StudyDraft>();
  const [undo, setUndo] = useState<{ before: StudyDraft; applied: StudyDraft }>();
  // A corrected draft can exactly match v1. Keep its undo action available.
  if (active && undo?.applied !== draft) return null;
  const result = suggestTasks(draft.daily_hours, draft.tasks);
  const preview = result.canApply && kept !== draft;
  return (
    <section className={styles.task} aria-label="草稿时间预算">
      <h2>每日预算 · 分钟</h2>
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", textAlign: "right", lineHeight: 2, whiteSpace: "nowrap" }}>
          <thead><tr><th>日期</th><th>可用</th><th>计划</th><th>当前差额</th>{preview && <th>建议投入</th>}</tr></thead>
          <tbody>{result.before.map((n, i) => {
            const left = remainingMinutes(result.available[i], n);
            return <tr key={i}>
              <th scope="row">第 {i + 1} 天</th><td>{result.available[i]}</td><td>{n}</td>
              <td>{left < 0 ? <strong>超出 {-left}</strong> : left ? `剩余 ${left}` : "刚好用完"}</td>
              {preview && <td>{result.after[i]}</td>}
            </tr>;
          })}</tbody>
        </table>
      </div>
      {result.before.length > 0 && (
        <p className={styles.muted}>总差额（可用 − 计划） {result.available.reduce((total, n, i) => total + n - result.before[i], 0)} 分钟</p>
      )}
      {preview && result.moves.map(move => {
        const day = result.tasks.filter(t => t.day === move.to);
        const index = day.findIndex(t => t.id === move.id);
        return <p className={styles.info} key={move.id}>
          {day[index].title} · {move.minutes} 分钟<br />
          第 {move.from} 天 → 第 {move.to} 天
          {day[index + 1] ? `，排在「${day[index + 1].title}」之前` : "，排在当天最后"}
        </p>;
      })}
      <p className={styles.muted} role="status">
        {kept === draft ? "已保留原方案。" : result.reason}
      </p>
      <div className={styles.actions}>
        {undo?.applied === draft && <button disabled={busy} onClick={() => {
          onChange(undo.before);
          setUndo(undefined);
        }}>撤销本次调整</button>}
        {preview && <>
          <button className={styles.secondary} disabled={busy} onClick={() => setKept(draft)}>保留原方案</button>
          <button disabled={busy} onClick={() => {
            const applied = { ...draft, tasks: result.tasks };
            setUndo({ before: draft, applied });
            onChange(applied);
          }}>应用到草稿</button>
        </>}
        {kept === draft && <button disabled={busy} onClick={() => setKept(undefined)}>重新查看建议</button>}
      </div>
    </section>
  );
}
