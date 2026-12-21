import type { checkStudyBudget } from "./study-budget";
import type { previewRedistribution } from "./redistribution";
import styles from "./budget-checker.module.css";

type PreviewProps = {
  budget: ReturnType<typeof checkStudyBudget>;
  preview: ReturnType<typeof previewRedistribution>;
  kept: boolean;
  canUndo: boolean;
  onKeep: (kept: boolean) => void;
  onApply: () => void;
  onUndo: () => void;
};

function remainingLabel(minutes: number) {
  if (minutes < 0) return `超出 ${-minutes} 分钟`;
  if (minutes > 0) return `剩余 ${minutes} 分钟`;
  return "刚好用完";
}

export { remainingLabel };

export default function RedistributionPreview({
  budget: { days, totals }, preview, kept, canUndo, onKeep, onApply, onUndo,
}: PreviewProps) {
  if (!preview || !totals) return null;

  if (canUndo) {
    return (
      <>
        <h2>已应用到本页试算</h2>
        <p>总投入仍为 {totals.planned} 分钟。手动修改时间或增减天数后，将无法撤销本次调整。</p>
        <button type="button" onClick={onUndo}>撤销本次调整</button>
      </>
    );
  }
  if (!totals.overBudgetDays) return <h2>无需调配</h2>;
  if (kept) {
    return (
      <>
        <h2>已保留原方案</h2>
        <button type="button" onClick={() => onKeep(false)}>重新查看建议</button>
      </>
    );
  }

  const { moves, plan, balance, shortfall, canApply, overBudgetDays } = preview;
  const moved = moves.reduce((sum, move) => sum + move.minutes, 0);
  const first = moves[0];
  return (
    <>
      <div className={styles.row}>
        <h2>{canApply ? "调配建议" : moved ? "部分方案" : "没有空余时间"}</h2>
        <strong className={canApply ? styles.success : styles.warning}>
          {canApply ? "可解决全部超时" : `还缺 ${shortfall} 分钟`}
        </strong>
      </div>
      {first && canApply && moves.length === 1 ? (
        <p>第 {first.from} 天超出 {moved} 分钟，第 {first.to} 天有 {days[first.to - 1].remaining} 分钟空余。</p>
      ) : (
        <p>各天合计超出 {moved + shortfall} 分钟，其他天的空余时间可调 {moved} 分钟。</p>
      )}
      {moves.length > 0 && (
        <>
          <ol aria-label="调配顺序" className={styles.moves}>
            {moves.map(({ from, to, minutes }) => (
              <li key={`${from}-${to}`}>
                第 {from} 天
                <span className={styles.arrow}>{minutes} 分钟</span>
                <span className="sr-only">调至</span>
                第 {to} 天
              </li>
            ))}
          </ol>
          <p className={styles.hint}>从最早的超时日开始，优先调到最近的空余日。距离相同时先往后调。</p>
        </>
      )}
      <table className={styles.comparison} aria-label="逐日调配对比（分钟）">
        <thead><tr><th>日期</th><th>原计划</th><th>建议</th><th>调配后</th></tr></thead>
        <tbody>
          {plan.map((minutes, index) => (
            <tr key={index}>
              <th scope="row">第 {index + 1} 天</th>
              <td>{days[index].planned}</td>
              <td className={minutes !== days[index].planned ? styles.success : undefined}>{minutes}</td>
              <td className={balance[index] < 0 ? styles.warning : undefined}>
                {remainingLabel(balance[index])}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className={styles.row}>
        <strong>总投入仍为 {totals.planned} 分钟</strong>
        <strong>超时天数 {totals.overBudgetDays} → {overBudgetDays}</strong>
      </div>
      {!canApply && (
        <p className={styles.warning}>
          总可用时间不足，缺少的 {shortfall} 分钟无法安排。仅供预览，原输入不变。
        </p>
      )}
      <div className={styles.actions}>
        <button type="button" onClick={() => onKeep(true)}>保留原方案</button>
        <button type="button" className={styles.primary} disabled={!canApply} onClick={onApply}>
          {canApply ? "应用到试算" : "无法应用"}
        </button>
      </div>
      {canApply && <p className={styles.hint}>应用后可撤销。只调配分钟数，不移动具体任务。</p>}
    </>
  );
}
