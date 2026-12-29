import { useState } from "react";
import { compare, exportResults, levels, loadRatings, saveRatings, type Level, type Results } from "./self-assessment";
import { useTopics } from "./topic-context";
import styles from "./planning.module.css";

interface Props {
  course: string;
  attempts: Parameters<typeof compare>[2];
  guided: boolean;
  busy: boolean;
  onTransfer: (result: Results) => void;
}

export default function Calibration({ course, attempts, guided, busy, onTransfer }: Props) {
  const topics = useTopics();
  const titles = Object.fromEntries(Object.entries(topics).map(([id, topic]) => [id, topic.title]));
  if (!Object.keys(titles).length) return null;
  return <RatingTable {...{ course, attempts, guided, busy, onTransfer, titles }} />;
}

function RatingTable({ course, attempts, guided, busy, onTransfer, titles }: Props & { titles: Record<string, string> }) {
  const [ratings, setRatings] = useState(() => loadRatings(course, titles));
  const [volatile, setVolatile] = useState(false);
  const rows = Object.keys(titles).map(id => compare(id, ratings[id], attempts));
  const result = exportResults(rows, titles);

  function rate(id: string, value: string) {
    const next = { ...ratings };
    if (value) next[id] = value as Level;
    else delete next[id];
    setRatings(next);
    setVolatile(!saveRatings(course, next));
  }

  return <section className={styles.learningPanel}>
    <h2>知识点自评与实测对照表</h2>
    <strong>少量题目仅作学习线索，不等同于真实掌握度结论</strong>
    <p>先选自评，再到下方选择知识点做题。最近 50 条作答中，每题只取最新一次规则评分，复核意见保留原评分。</p>
    <p className={styles.muted}>自评按课程保存在本浏览器。带入后，只有主动请求生成才会随规划输入发给模型。</p>
    {volatile && <p role="status">浏览器无法保存自评，离开后可能丢失。</p>}
    <div style={{ overflowX: "auto" }}>
      <table style={{ width: "100%", textAlign: "left", minWidth: 450 }}>
        <thead><tr><th>知识点</th><th>自评</th><th>正确 / 已答</th><th>学习线索</th></tr></thead>
        <tbody>{rows.map(row => {
          const title = titles[row.topic];
          return <tr key={row.topic}>
            <th scope="row">{title}</th>
            <td><select aria-label={title + "自评"} value={row.level ?? ""} disabled={busy}
              onChange={event => rate(row.topic, event.target.value)}>
              <option value="">未选择</option>
              {Object.entries(levels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select></td>
            <td>{row.attempted ? row.correct + " / " + row.attempted : "未作答"}</td>
            <td>{row.message}</td>
          </tr>;
        })}</tbody>
      </table>
    </div>
    <button disabled={busy || !result.evidence.length} onClick={() => onTransfer(result)}>
      {guided ? "带入诊断结果去生成计划" : "带入诊断结果到草稿"}
    </button>
  </section>;
}
