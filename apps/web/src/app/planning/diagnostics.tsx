"use client";
import {useEffect,useState} from "react";
import {planningRequest as api} from "@/lib/api/negotiated-plans";
import type {StudyDraft} from "@/lib/api/negotiated-plans";
import Calibration from "./calibration";
import type { Results } from "./self-assessment";
import {useTopics} from "./topic-context";
import {conciseChanges,sameTaskPlan} from "./change-summary";
import styles from "./planning.module.css";
import type {ReactNode} from "react";
type Question={id:string;prompt:string;topic:string};
type Attempt={id:string;question_id?:string;topic?:string;question:string;original_answer:string;correct:boolean;expected_answer:string;scoring_basis:string;recommendation:string};
type Review={id:string;reason:string;claimed_correct:boolean};
export default function Diagnostics({course,version,getDraft,onDraft,reminders,guided=false,onTransfer}:{guided?:boolean;onTransfer?:(result:Results)=>void;course:string;version:number;reminders?:ReactNode;getDraft:()=>StudyDraft;onDraft:(draft:StudyDraft)=>void}) {
 const topics=useTopics();
 const [data,setData]=useState<{questions:Question[];attempts:Attempt[]}>({questions:[],attempts:[]});
 const [answers,setAnswers]=useState<Record<string,string>>({});
 const [reasons,setReasons]=useState<Record<string,string>>({});
 const [reviews,setReviews]=useState<Record<string,Review[]>>({});
 const [logs,setLogs]=useState<{id:string;topic:string;actual_hours:number;difficulty:string;cause:string}[]>([]);
 const [topic,setTopic]=useState("");const [actualHours,setActualHours]=useState("1");const [difficulty,setDifficulty]=useState("");const [cause,setCause]=useState("practice");const [logId,setLogId]=useState("");const [attemptId,setAttemptId]=useState("");
 useEffect(()=>{let live=true;if(course)api<typeof logs>(`/negotiated-plans/${course}/learning-logs`).then(value=>{if(live)setLogs(value);}).catch(()=>{if(live)setError("学习记录读取失败");});return()=>{live=false;};},[course]);
 const [busy,setBusy]=useState(false); const [error,setError]=useState(""); const [notice,setNotice]=useState("");
 async function refresh(){const result=await api<typeof data>(`/negotiated-plans/${course}/diagnostics`);setData(result);const entries=await Promise.all(result.attempts.map(async a=>[a.id,await api<Review[]>(`/negotiated-plans/${course}/diagnostics/${a.id}/reviews`)] as const));setReviews(Object.fromEntries(entries));}
 useEffect(()=>{let live=true;setData({questions:[],attempts:[]});setAnswers({});setReasons({});setReviews({});setError("");setNotice("");if(course)api<typeof data>(`/negotiated-plans/${course}/diagnostics`).then(async result=>{const entries=await Promise.all(result.attempts.map(async a=>[a.id,await api<Review[]>(`/negotiated-plans/${course}/diagnostics/${a.id}/reviews`)] as const));if(live){setData(result);setReviews(Object.fromEntries(entries));}}).catch(()=>{if(live)setError("诊断记录读取失败，请刷新重试。");});return()=>{live=false;};},[course]);
 const [preview,setPreview]=useState<{key:string;base:StudyDraft;draft:StudyDraft;explanation:string}|null>(null);
 async function act(work:()=>Promise<void>){if(busy)return;setPreview(null);setBusy(true);setError("");setNotice("");try{await work();}catch(e){setError(e instanceof Error?e.message:"操作失败");}finally{setBusy(false);}}
 const selectedLog = logs.find(log => log.id === logId);
 const selectedAttempt = data.attempts.find(attempt => attempt.id === attemptId);
 const previewBlock = !selectedLog || !selectedAttempt
   ? "先选一条学习记录和一次作答。"
   : selectedLog.topic !== (selectedAttempt.topic ?? data.questions.find(question => question.id === selectedAttempt.question_id)?.topic)
     ? "请选择同一知识点的学习记录和作答。"
     : reviews[selectedAttempt.id]?.length
       ? "这次作答有复核意见，请先核对评分分歧。"
       : ["time", "goal", "uncertain"].includes(selectedLog.cause)
         ? "请先明确时间、目标或困难原因，再调整计划。"
         : "";
 const mode = selectedAttempt?.correct ? "shorten" : "practice";
 const previewKey=JSON.stringify([course,version,logId,attemptId,mode]);
 const shownPreview=!previewBlock&&preview?.key===previewKey&&JSON.stringify(preview.base)===JSON.stringify(getDraft())?preview:null;
 const visibleQuestions = data.questions.filter(question => question.topic === topic);
 const alreadyIncluded = mode === "practice" && !!selectedAttempt &&
   !!shownPreview?.base.tasks.some(task => task.id === "practice-" + selectedAttempt.id.slice(0, 12));
 function renderAttempt(a:Attempt,showQuestion=false){return <article key={a.id} className={styles.answerResult}><h4>作答结果</h4>{showQuestion&&<p className={styles.questionPrompt}>{a.question}</p>}<p><strong>你的答案：</strong>{a.original_answer}（{a.correct?"符合答案":"未符合答案"}）</p><p><strong>参考答案：</strong>{a.expected_answer}</p><p><strong>评分依据：</strong>{a.scoring_basis}</p><p>{a.recommendation}</p>{reviews[a.id]?.map(r=><p key={r.id}>复核意见：{r.claimed_correct?"认为应判正确":"认为应判错误"}；{r.reason}（保留原评分）</p>)}<details><summary>复核与调整</summary><label>复核理由<input value={reasons[a.id]||""} onChange={e=>setReasons({...reasons,[a.id]:e.target.value})}/></label><button disabled={!reasons[a.id]?.trim()} onClick={()=>act(async()=>{await api(`/negotiated-plans/${course}/diagnostics/${a.id}/reviews`,"POST",{reason:reasons[a.id],claimed_correct:!a.correct});await refresh();setNotice("复核意见已保存，原答与规则评分保留。");})}>提交复核意见</button>{version > 0 && <button onClick={()=>act(async()=>{const result=await api<{draft:StudyDraft}>(`/negotiated-plans/${course}/diagnostics/${a.id}/draft`,"POST",{base_version:version,plan:getDraft()});onDraft(result.draft);setNotice("证据已带入草稿，请编辑任务并重新评估，确认后才生效。");})}>将本题证据带入调整草稿</button>}</details></article>;}
 return <section id="learning-feedback">{error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
 {onTransfer && <Calibration key={course} course={course} attempts={data.attempts} guided={guided} busy={busy} onTransfer={onTransfer}/>}
 {!version && <p>基于反馈调整生效计划与周期提醒需在确认首版计划后使用。</p>}
 <fieldset className={styles.learningLayout} disabled={busy||!course}><section className={styles.learningPanel}><h2>{version ? "学习记录与提醒" : "选择练习"}</h2>{reminders}<label>知识点（学习记录与练习）<select aria-label="学习记录知识点" value={topic} onChange={e=>setTopic(e.target.value)}><option value="">请选择知识点</option>{Object.entries(topics).map(([id,t])=><option key={id} value={id}>{t.title}</option>)}</select></label>{version > 0 && <><label>实际投入小时<input type="number" min="0" max="24" step="0.5" value={actualHours} onChange={e=>setActualHours(e.target.value)}/></label><label>学习情况与困难<input value={difficulty} onChange={e=>setDifficulty(e.target.value)}/></label><label>自述困难原因<select value={cause} onChange={e=>setCause(e.target.value)}><option value="practice">练习不足</option><option value="prerequisite">先修基础困难</option><option value="time">时间变化</option><option value="goal">目标变化</option><option value="uncertain">尚不确定</option></select></label><button disabled={!difficulty.trim()||!actualHours.trim()||!topics[topic]} onClick={()=>act(async()=>{await api(`/negotiated-plans/${course}/learning-logs`,"POST",{topic,actual_hours:Number(actualHours),difficulty,cause});setLogs(await api<typeof logs>(`/negotiated-plans/${course}/learning-logs`));setNotice("实际投入与困难已保存，任务完成和掌握情况未改变。");})}>保存学习记录</button>
 <h3>根据反馈调整计划</h3><label>调整依据学习记录<select value={logId} onChange={e=>{setLogId(e.target.value);setPreview(null);}}><option value="">请选择</option>{logs.map(log=><option key={log.id} value={log.id}>{log.topic} · {log.actual_hours}小时 · {log.difficulty}</option>)}</select></label><label>调整依据作答<select value={attemptId} onChange={e=>{setAttemptId(e.target.value);setPreview(null);}}><option value="">请选择</option>{data.attempts.map(a=><option key={a.id} value={a.id}>{a.question} · 原答 {a.original_answer}</option>)}</select></label>{previewBlock ? <p className={styles.muted}>{previewBlock}</p> : <button onClick={()=>act(async()=>{const base=getDraft();const result=await api<{draft:StudyDraft;explanation:string}>(`/negotiated-plans/${course}/feedback-adjustment`,"POST",{base_version:version,plan:base,log_id:logId,attempt_id:attemptId,mode});setPreview({key:previewKey,base,draft:result.draft,explanation:result.explanation});})}>{mode==="practice"?"预览补充练习方案":"预览缩短重复学习方案"}</button>}
{shownPreview && <section className={styles.answerResult} aria-label="调整预览">
  <h4>调整预览</h4>
  <p>{alreadyIncluded ? "当前查看的计划或草稿已包含这次作答对应的补练任务，无需重复添加。" : shownPreview.explanation}</p>
  {sameTaskPlan(shownPreview.base, shownPreview.draft) ? (!alreadyIncluded && <p>这次没有任务变化。</p>) : <>
    <ul>{conciseChanges(shownPreview.base, shownPreview.draft).map(line => <li key={line}>{line}</li>)}</ul>
    <button onClick={() => {setPreview(null);onDraft(shownPreview.draft);}}>打开调整草稿</button>
  </>}
  <button className={styles.secondary} onClick={() => setPreview(null)}>收起预览</button>
</section>}</>}</section><section className={styles.learningPanel}><h2>{topics[topic] ? topics[topic].title + "练习" : "基础练习"}</h2><p className={styles.muted}>{!topic ? "请先在学习记录中选择知识点。" : visibleQuestions.length ? "提交后可查看参考答案与评分依据。" : "这个知识点暂无练习题。"}</p>
{visibleQuestions.map((q,index)=><article key={q.id} className={styles.exercise}><h3>第 {index+1} 题 · {topics[q.topic]?.title ?? q.topic}</h3><p className={styles.questionPrompt}>{q.prompt}</p><label>我的答案<input aria-label={`作答 ${q.id}`} value={answers[q.id]||""} onChange={e=>setAnswers({...answers,[q.id]:e.target.value})}/></label><button disabled={!answers[q.id]?.trim()} onClick={()=>act(async()=>{await api(`/negotiated-plans/${course}/diagnostics`,"POST",{question_id:q.id,answer:answers[q.id]});await refresh();setNotice("原答和规则评分已保存，生效计划未改变。");})} aria-label={`提交 ${q.id}`}>提交答案</button>{data.attempts.filter(a=>a.question_id===q.id&&a.question===q.prompt).map(a=>renderAttempt(a))}</article>)}
 {data.attempts.some(a=>!data.questions.some(q=>q.id===a.question_id&&q.prompt===a.question))&&
 <details><summary>其他历史作答</summary>{data.attempts.filter(a=>!data.questions.some(q=>q.id===a.question_id&&q.prompt===a.question)).map(a=>renderAttempt(a,true))}</details>}
 </section></fieldset></section>;
}
