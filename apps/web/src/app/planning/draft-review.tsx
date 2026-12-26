"use client";
import {useState} from "react";
import type {StudyDraft,Resource} from "@/lib/api/negotiated-plans";
import styles from "./planning.module.css";
type Props={plan:StudyDraft;resources:Record<string,Resource>;busy:boolean;canConfirm:boolean;onConfirm:()=>void;onAdjust:(text:string)=>Promise<void>;onEdit:()=>void;confirmLabel?:string;isActive?:boolean};
export default function DraftReview({plan,resources,busy,canConfirm,onConfirm,onAdjust,onEdit,confirmLabel="准备确认",isActive=false}:Props){
 const [adjusting,setAdjusting]=useState(false);const [text,setText]=useState("");
 return <section className={styles.editor} style={{maxWidth:880,margin:"24px auto"}}><h2>{isActive?"当前学习计划":"审阅你的计划草稿"}</h2>
 <PlanDetails plan={plan} resources={resources} draft={!isActive}/>
 <p className={styles.muted}>{isActive?"这是当前生效计划。提出调整会先生成新草稿。":"草稿尚未生效。请核对任务、时间和资源，确认后才开始使用。"}</p><div className={styles.actions}>{!isActive&&<button disabled={busy||!canConfirm} onClick={onConfirm}>{confirmLabel}</button>}<button disabled={busy} className={styles.secondary} onClick={()=>setAdjusting(true)}>我想调整</button></div>
 {adjusting&&<div style={{marginTop:20}}><label>哪里不合适？<textarea value={text} onChange={e=>setText(e.target.value)} placeholder="例如：第一天内容太多；我已经会条件判断，想多练循环"/></label><p className={styles.muted}>你的要求用于提出新草稿，不会直接修改生效计划。请求会使用学校模型额度，不自动重试。</p><div className={styles.actions}><button disabled={busy||!text.trim()} onClick={()=>onAdjust(text.trim())}>请求调整草稿（使用学校额度）</button><button disabled={busy} className={styles.secondary} onClick={()=>setAdjusting(false)}>保留这份草稿</button></div></div>}
 <details style={{marginTop:24}}><summary>其他操作</summary><button disabled={busy} className={styles.secondary} onClick={onEdit}>直接编辑任务与约束</button></details>
 </section>;
}

export function PlanDetails({plan,resources,draft=false}:Pick<Props,"plan"|"resources"> & {draft?:boolean}) {
 const days=[...new Set(plan.tasks.map(t=>t.day))].sort((a,b)=>a-b);
 return <><p>{plan.goal}</p><p className={styles.muted}>{plan.daily_hours.length}天 · 可用{plan.daily_hours.reduce((a,b)=>a+b,0)}小时 · {draft?"草稿":"计划"}任务约{plan.tasks.reduce((sum,t)=>sum+t.hours,0)}小时，仍需试行验证</p>
 <details><summary>查看我的回答</summary><p>基础：{plan.background}</p><p>完成标准：{plan.success_metric}</p></details>
 {days.map(day=><section key={day}><h3 style={{marginTop:24}}>第{day}天</h3>{plan.tasks.filter(t=>t.day===day).map(t=><article key={t.id} className={styles.task}><strong>{t.title}</strong><p>{t.hours}小时{t.completed?" · 已完成":""}</p><p>完成时做到：{t.criterion}</p>{t.resource_ids.map(id=>resources[id]?<p key={id}><a href={resources[id].url} target="_blank" rel="noreferrer">{resources[id].title}</a>{resources[id].scope.trim()!==resources[id].title.trim()&&<> · {resources[id].scope}</>}</p>:<p key={id}>资源待核对：{id}</p>)}</article>)}</section>)}
 </>;
}
