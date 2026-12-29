"use client";
import {useState} from "react";
import type {StudyDraft} from "@/lib/api/negotiated-plans";
import type { Results } from "./self-assessment";
import {useTopics} from "./topic-context";
import styles from "./planning.module.css";
export default function Intake({busy,onBuild,onManual,onDiagnose,results}:{onDiagnose?:()=>void;results?:Results;busy:boolean;onBuild:(p:StudyDraft)=>Promise<void>;onManual:(answers:Pick<StudyDraft,"goal"|"background"|"success_metric">)=>void}) {
 const topics=useTopics();
 const [step,setStep]=useState(0);const [goal,setGoal]=useState("");const [background,setBackground]=useState("");const [metric,setMetric]=useState("");const [days,setDays]=useState(3);const [hours,setHours]=useState(1);
 const combined = [background.trim(), results?.summary].filter(Boolean).join("\n");
 const valid=combined.length <= 1000 && [!!goal.trim(),!!combined,!!metric.trim(),Number.isInteger(days)&&days>=1&&days<=90&&hours>0&&hours<=24][step];
 const headings=["你想学会什么？","你现在能做到什么？","做到什么才算完成？","这次能投入多少时间？"];
 async function build(){await onBuild({goal:goal.trim(),background:combined,success_metric:metric.trim(),daily_hours:Array(days).fill(hours),estimated_hours:days*hours,tasks:[],evidence:results?.evidence ?? [],clarifications:[{question:"初次规划的估时依据",answer:"当前总估时暂以可用时间占位，非学习耗时预测；生成后按任务估时重新评估。"}],reason:"首次问答：先形成待审阅草稿，不保证在预算内掌握"});}
 return <section className={styles.editor} style={{maxWidth:720,margin:"24px auto"}}><p className={styles.muted}>{step===0?"开始一个学习目标":"问题 "+step+" / 3"} · 当前支持：{Object.values(topics).map(t=>t.title).join("、") || "读取中"}</p><h2>{headings[step]}</h2><fieldset disabled={busy}>
 {onDiagnose && <button className={styles.secondary} onClick={onDiagnose}>先做课前自评与诊断（可选，不消耗模型额度）</button>}
 {results && <p>将带入当前基础：{results.summary}</p>}
 {step===0&&<label>学习目标<input value={goal} onChange={e=>setGoal(e.target.value)} placeholder="例如：能看懂并独立写简单for循环"/></label>}
 {combined.length>1000 && <p role="alert">当前基础含诊断摘要不能超过 1000 字，请缩短后继续。</p>}
 {step===1&&<label>当前基础<textarea value={background} onChange={e=>setBackground(e.target.value)} placeholder="例如：会变量和if，但还不会循环；不确定也可以说明"/></label>}
 {step===2&&<label>完成标准<textarea value={metric} onChange={e=>setMetric(e.target.value)} placeholder="例如：不看答案写出循环求和，并解释停止条件"/></label>}
 {step===3&&<><div className={styles.two}><label>计划天数<input type="number" min="1" max="90" value={days} onChange={e=>setDays(Number(e.target.value))}/></label><label>每天可用小时<input type="number" min="0.1" max="24" step="0.5" value={hours} onChange={e=>setHours(Number(e.target.value))}/></label></div><p>共可用 {days*hours} 小时。时间够不够仍需核对草稿，不保证达成。</p><p className={styles.muted}>下一步向学校模型请求一次草稿，会使用额度。失败不自动重试，回答保留；草稿需要你审阅确认。</p></>}
 <div className={styles.actions}>{step>0&&<button className={styles.secondary} onClick={()=>setStep(step-1)}>上一步</button>}{step<3?<button disabled={!valid} onClick={()=>setStep(step+1)}>下一步</button>:<button disabled={!valid||!Object.keys(topics).length} onClick={build}>请求AI草稿（使用学校额度）</button>}</div><details style={{marginTop:24}}><summary>已有任务，手动编辑</summary><p>可以使用原编辑器，不调用模型。</p><button className={styles.secondary} disabled={combined.length > 1000} onClick={()=>onManual({goal:goal.trim(),background:combined,success_metric:metric.trim()})}>进入手动编辑器</button></details></fieldset></section>;
}
