"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { planningRequest as api, PlanningError, explainConflict, taskChanges } from "@/lib/api/negotiated-plans";
import type { StudyDraft, StudyTask, Assessment, PlanState, Proposal, Resource, Topic } from "@/lib/api/negotiated-plans";
import { conciseChanges, sameTaskPlan } from "./change-summary";
import FocusedEditor from "./focused-editor";
import TaskBudgetPanel from "./task-budget-panel";
import { ordered } from "./task-budget";
import DraftReview, { PlanDetails } from "./draft-review";
import {TopicProvider} from "./topic-context";
import type { Results } from "./self-assessment";
import Intake from "./intake";
import CheckIn from "./check-in";
import Diagnostics from "./diagnostics";
import styles from "./planning.module.css";

const EMPTY: StudyDraft = { goal: "", success_metric: "", background: "", daily_hours: [1, 1, 1, 1], estimated_hours: 4, tasks: [], evidence: [], reason: "首次规划" };

const copy = <T,>(v: T): T => structuredClone(v);
type Course = { id: string; name: string };

export default function PlanningPage(){return <TopicProvider><PlanningPageContent/></TopicProvider>;}

function PlanningPageContent() {
  const [courses, setCourses] = useState<Course[]>([]);
  const [course, setCourse] = useState("");
  const [newName, setNewName] = useState("");
  const [resources, setResources] = useState<Record<string, Resource>>({});
  const [view, setView] = useState<PlanState | null>(null);
  const [draft, setDraft] = useState<StudyDraft>(copy(EMPTY));
  const [hours, setHours] = useState("1, 1, 1, 1");
  const [assessment, setAssessment] = useState<Assessment | null>(null);
  const [pending, setPending] = useState<Proposal | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [rounds, setRounds] = useState<{id:string; base_version:number; plan:StudyDraft; assessment:Assessment}[]>([]);
  const [tab,setTab]=useState<"plan"|"learning"|"history">("plan");
  const [advanced,setAdvanced]=useState(false);
  const [previousDraft,setPreviousDraft]=useState<StudyDraft|null>(null);
  const [visited,setVisited] = useState(false);
  const [results,setResults] = useState<Results>();
  const [guided, setGuided] = useState(true);
  const [explanation, setExplanation] = useState("");

  function invalidate() { setAssessment(null); setPending(null); setNotice(""); setExplanation(""); }
  function change(next: StudyDraft) { setDraft(next); invalidate(); }
  function applyDraft(next: StudyDraft) { setDraft(copy(next)); setHours(next.daily_hours.join(", ")); invalidate(); }
  function payload(): StudyDraft {
    const pieces = hours.trim().split(/[,，\s]+/).filter(Boolean);
    const daily = pieces.map(Number);
    if (!daily.length || daily.some(n => !Number.isFinite(n) || n < 0 || n > 24)) throw new Error("每日预算请输入 0—24 的有效小时数，以逗号分隔。");
    return { ...draft, daily_hours: daily };
  }
  async function read(id = course): Promise<PlanState> {
    const result = await api<PlanState>(`/negotiated-plans/${id}`);
    setView(result); return result;
  }
  async function action(label: string, work: () => Promise<void>) {
    if (busy) return;
    setBusy(label); setError(""); setNotice("");
    try { await work(); }
    catch (e) {
      setError(e instanceof Error ? e.message : "操作失败，请重试。");
      if (e instanceof PlanningError && e.status === 409) {
        setAssessment(null); setPending(null);
        try { await read(); } catch { setView(null); }
      }
    } finally { setBusy(""); }
  }
  useEffect(() => {
    let live = true;
    Promise.all([api<Course[]>("/courses/"), api<Record<string, Resource>>("/negotiated-plans/resources")])
      .then(([list, catalogue]) => { if (live) { setCourses(list); setResources(catalogue); const requested = new URLSearchParams(window.location.search).get("course"); if (requested && list.some(c => c.id === requested)) setCourse(requested); else if (list[0]) setCourse(list[0].id); } })
      .catch(() => { if (live) setError("无法连接课程服务，请确认本地后端已启动。"); });
    return () => { live = false; };
  }, []);
  useEffect(() => {
    if (!course) return;
    let live = true;
    setVisited(false); setResults(undefined); setView(null); setTab("plan"); setAdvanced(false); setPreviousDraft(null); setGuided(true); setRounds([]); setBusy("读取课程"); setError(""); applyDraft(copy(EMPTY));
    Promise.all([api<PlanState>(`/negotiated-plans/${course}`),api<typeof rounds>(`/negotiated-plans/${course}/rounds`)]).then(([result,history])=>{
      if(!live)return;setView(result);setRounds(history);
      const saved=result.active || history.find(r=>r.base_version===result.version&&r.plan.tasks.length)?.plan;
      if(saved){setDraft(copy(saved));setHours(saved.daily_hours.join(", "));setGuided(false);if(!result.active)setNotice("已恢复你保存的草稿，请核对后确认。");}
    }).catch(()=>{if(live)setError("课程或草稿读取失败，请刷新重试。");}).finally(()=>{if(live)setBusy("");});
    return () => { live = false; };
    // applyDraft only updates local form state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [course]);
  function transfer(result: Results) {
    if (guided) {
      setResults(result);
    } else {
      const previous = draft.evidence.filter(e => e.source.startsWith("诊断对照："));
      const oldSummary = previous.map(e => e.source).join("；");
      const existing = draft.evidence.filter(e => !previous.includes(e));
      const original = draft.background.split("\n").filter(line => !oldSummary || line !== oldSummary).join("\n");
      const background = original ? original + "\n" + result.summary : result.summary;
      if (background.length > 1000 || existing.length + result.evidence.length > 20) {
        setError("当前基础或证据已满，请先整理草稿。原草稿保持不变。");
        return;
      }
      applyDraft({ ...draft, background, evidence: [...existing, ...result.evidence] });
    }
    setError("");
    setTab("plan");
    setNotice("诊断已带入，未请求模型，生效计划未改变。");
  }
  function updateTask(index: number, patch: Partial<StudyTask>) {
    change({ ...draft, tasks: draft.tasks.map((t, i) => i === index ? { ...t, ...patch } : t) });
  }
  const locked = Boolean(busy);
  const isActivePlan = !!view?.active && JSON.stringify(draft) === JSON.stringify(view.active);
  const ready = Boolean(course && view);
  const changes = taskChanges(view?.active || null, pending?.plan || { ...draft, daily_hours: hours.split(/[,，\s]+/).filter(Boolean).map(Number) });
  const canDecide = pending?.status === "proposed" && pending.base_version === view?.version;

  async function assessDraft() { await action("评估草稿", async () => { setPending(null); setAssessment(await api<Assessment>(`/negotiated-plans/${course}/assess`, "POST", payload())); }); }
  async function suggest() { await action("生成建议", async () => {
    setPending(null); setAssessment(null);
    const result = await api<{ assessment: Assessment; draft: StudyDraft | null; explanation: string; base_version?: number }>(`/negotiated-plans/${course}/suggest`, "POST", payload());
    if (result.draft) { setDraft(result.draft); setHours(result.draft.daily_hours.join(", ")); }
    setAssessment(result.assessment); setExplanation(result.explanation);
    setNotice("建议尚未生效，请检查任务和资源，再提交确认。");
  }); }
  async function submit() { await action("保存待确认建议", async () => {
    const p = payload();
    const result = await api<{ id: string }>(`/negotiated-plans/${course}/proposals`, "POST", { base_version: view!.version, plan: p });
    const state = await read(); setPending(state.proposals.find(x => x.id === result.id) || null);
    setNotice("待确认建议已保存。生效计划尚未改变，请核对下方差异。");
  }); }
  async function decide(accept: boolean) { await action(accept ? "确认生效" : "拒绝建议", async () => {
    await api(`/negotiated-plans/${course}/proposals/${pending!.id}/decision`, "POST", { action: accept ? "accept" : "reject" });
    const state = await read(); setPending(null); setAssessment(null);
    if (state.active) { setDraft(copy(state.active)); setHours(state.active.daily_hours.join(", ")); }
    setNotice(accept ? `已确认，当前生效版本为 v${state.version}。` : "已拒绝，当前生效计划保持不变。你可以继续编辑或结束本次调整。");
  }); }

  return <div className={styles.page}>
    <header className={styles.header}><Link href="/">← 返回课程</Link><Link href="/budget-checker">学习时间预算检查器</Link></header>
    <section className={styles.hero}><div><p className={styles.kicker}>先判断，再共同决定</p><h1>让学习计划跟得上真实进展</h1><p>记录目标、时间和学习反馈。先核对依据，再决定是否调整。</p></div><div className={styles.version}>当前生效<br /><strong>{view?.active ? `v${view.version}` : "尚无计划"}</strong></div></section>
    <section className={styles.courseBar} aria-label="课程选择">
      <label>当前课程<select value={course} disabled={locked} onChange={e => setCourse(e.target.value)}><option value="">请选择课程</option>{courses.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <label>新课程名称<input value={newName} disabled={locked} placeholder="例如：Python 基础自学" onChange={e => setNewName(e.target.value)} /></label>
      <button disabled={locked || !newName.trim()} onClick={() => action("创建课程", async () => { const c = await api<Course>("/courses/", "POST", { name: newName.trim() }); setCourses(v => [...v, c]); setCourse(c.id); setNewName(""); })}>创建课程</button>
    </section>
    <div aria-live="polite" role="status">{busy && <p className={styles.info}>{busy}…{busy === "生成建议" && " 可能需要约一分钟，请勿重复提交。"}</p>}{notice && <p className={styles.success}>{notice}</p>}</div>
    {error && <p className={styles.error} role="alert">{error}</p>}
    {guided && ready && <div hidden={tab==="learning"}><Intake key={course} results={results} onDiagnose={()=>{setVisited(true);setTab("learning");}} busy={locked} onManual={answers => {if(results) applyDraft({...draft, ...answers, evidence:results.evidence});setGuided(false);setAdvanced(true);}} onBuild={async input => { await action("生成建议", async () => {
      const result = await api<{draft:StudyDraft|null;assessment:Assessment;explanation:string}>(`/negotiated-plans/${course}/suggest`,"POST",input);
      if (!result.draft?.tasks.length) throw new Error("本次未生成任务草稿，你的回答仍保留。可返回检查目标、基础和时间，或选择手动编辑。");
      const candidate={...result.draft,estimated_hours:Math.max(0.1,result.draft.tasks.reduce((sum,t)=>sum+t.hours,0))};
      const checked=await api<Assessment>(`/negotiated-plans/${course}/assess`,"POST",candidate);
      applyDraft(candidate);setAssessment(checked);setExplanation(result.explanation);setGuided(false);setNotice("草稿已生成，尚未生效。请审阅任务、资源及时间冲突后再确认。");
    }); }} /></div>}
    {!guided && ready && <nav aria-label="计划工作区" className={styles.actions}>{([['plan','计划'],['learning','诊断与学习记录'],['history','历史']] as const).map(([key,label])=><button key={key} disabled={advanced} aria-pressed={tab===key} className={tab===key?undefined:styles.secondary} onClick={()=>{if(key==="learning")setVisited(true);setTab(key);setAdvanced(false);}}>{label}</button>)}</nav>}
    {!guided && ready && !advanced && tab==="plan" && <>
      {draft.tasks.length > 0 && !pending && (
        <div style={{maxWidth:880,margin:"0 auto"}}>
          <TaskBudgetPanel draft={draft} active={isActivePlan} busy={locked} onChange={next => {
            setPreviousDraft(draft);
            change(next);
            setNotice("草稿已更新，请重新检查后确认。生效计划未改变。");
          }} />
        </div>
      )}
      <DraftReview plan={draft} resources={resources} busy={locked} isActive={isActivePlan} canConfirm={ordered(draft.tasks) && !!assessment?.eligible_for_confirmation && (!pending || canDecide)} confirmLabel={pending?"确认并开始学习":"准备确认"} onEdit={()=>setAdvanced(true)} onConfirm={()=>{if(pending)void decide(true);else void submit();}} onAdjust={async text=>{await action("生成建议",async()=>{
        const current=payload();if((current.clarifications||[]).length>=20)throw new Error("协商记录已满，请进入其他操作整理记录。");
        const input={...current,reason:"用户调整要求："+text.slice(0,800),clarifications:[...(current.clarifications||[]),{question:"哪里不合适？",answer:text.slice(0,1000)}]};
        const result=await api<{draft:StudyDraft|null;explanation:string}>(`/negotiated-plans/${course}/suggest`,"POST",input);
        if(!result.draft?.tasks.length) throw new Error("本次未生成调整任务，原草稿已保留。可补充具体要求或直接编辑。");
        const next={...result.draft,estimated_hours:Math.max(0.1,result.draft.tasks.reduce((sum,t)=>sum+t.hours,0))};
        if(sameTaskPlan(current,next)){setExplanation(result.explanation);setPreviousDraft(null);setNotice("模型未修改任务，原草稿已保留。你可以补充具体要求或直接编辑；本次不会自动重试。");return;}
        const checked=await api<Assessment>(`/negotiated-plans/${course}/assess`,"POST",next);
        setPreviousDraft(current);applyDraft(next);setAssessment(checked);setExplanation(result.explanation);setNotice("调整草稿已返回，请查看具体变化；生效计划未改变。");
      });}}/>
      <section style={{maxWidth:880,margin:"0 auto"}}>
       {!assessment&&JSON.stringify(draft)!==JSON.stringify(view?.active)&&<button disabled={locked} onClick={assessDraft}>检查草稿是否可确认</button>}
       {assessment?.questions.map((q,i)=><p key={"question-"+i} className={styles.info}>{q}</p>)}
       {assessment?.conflicts.map(c=><p className={styles.error} key={c}>{explainConflict(c)}</p>)}
       {pending?.status==="proposed"&&<p className={styles.info}>待确认建议已保存，生效计划未改变。再次确认才生效。<button disabled={locked} onClick={()=>decide(false)}>{view?.active?"保留原计划，拒绝这份建议":"暂不采用这份草稿"}</button></p>}
       {previousDraft&&<section><h2>这次改了什么</h2><ul style={{paddingLeft:20,lineHeight:1.9}}>{conciseChanges(previousDraft,draft).map((text,i)=><li key={i}>{text}</li>)}</ul><details><summary>展开完整改动</summary>{taskChanges(previousDraft,draft).map((r,i)=><p key={i}><strong>{r.label}</strong>：{r.before} → {r.after}</p>)}</details></section>}
       {explanation&&<details><summary>为什么这样安排</summary><p>{explanation}</p></details>}
       {JSON.stringify(draft)!==JSON.stringify(view?.active)&&<button className={styles.secondary} disabled={locked} onClick={()=>action("保存草稿",async()=>{await api(`/negotiated-plans/${course}/rounds`,"POST",{base_version:view!.version,plan:payload()});setNotice("草稿已保存，尚未生效。");})}>保存草稿，稍后继续</button>}

      </section>
    </>}
    {!guided && ready && advanced && <FocusedEditor plan={payload()} resources={resources} onResources={found=>setResources(old=>({...old,...found}))} onCancel={()=>setAdvanced(false)} onApply={next=>{setPreviousDraft(draft);applyDraft(next);setAdvanced(false);setNotice("修改已进入草稿，请检查并确认；生效计划未改变。");}}/>}
    {ready && view && visited && <section hidden={tab!=="learning"} style={{maxWidth:1180,margin:"24px auto"}}>
      {guided && <button onClick={()=>setTab("plan")}>返回规划问答</button>}
      <Diagnostics key={course} guided={guided} onTransfer={transfer}
        reminders={view.active && <details><summary>检查提醒设置</summary><CheckIn course={course}/></details>}
        course={course} version={view.active ? view.version : 0} getDraft={payload}
        onDraft={next=>{setPreviousDraft(draft);applyDraft(next);setTab("plan");}}/>
    </section>}
    {!guided && ready && tab==="history" && <section style={{maxWidth:880,margin:"24px auto"}}><h2>协商与计划历史</h2>{rounds.map(r=><p key={r.id}>已存草稿 · {r.plan.goal} <button disabled={locked||r.base_version!==view?.version} onClick={()=>{applyDraft(r.plan);setTab("plan");}}>恢复草稿</button></p>)}
      <ProposalHistory proposals={view?.proposals ?? []} resources={resources} locked={locked}
        onProposed={p=>{applyDraft(p.plan);setPending(p);setAssessment(p.assessment);setTab("plan");}} />
    </section>}
    <footer className={styles.footer}>当前仅支持有限知识点与资源目录。作答反馈是学习线索，平台不保证成绩或目标达成。</footer>
  </div>;
}

function proposalLabel(p: Proposal) {
  if (p.status === "accepted" && p.accepted_version !== null) return "已接受 v" + p.accepted_version;
  const status = p.status === "rejected" ? "已拒绝" : p.status === "accepted" ? "已接受" : "待确认";
  return status + "（基于 v" + p.base_version + "）";
}

function dailyMinutes(plan: StudyDraft) {
  const fallback = "分钟分配待核对";
  const totals = plan.daily_hours.map(() => 0);
  if (!totals.length) return fallback;
  for (const { day, hours } of plan.tasks) {
    if (!Number.isInteger(day) || day < 1 || day > totals.length) return fallback;
    if (!Number.isFinite(hours) || hours < 0) return fallback;
    totals[day - 1] += Math.round(hours * 60);
    if (!Number.isFinite(totals[day - 1])) return fallback;
  }
  return totals.join("/") + " 分钟";
}

function ProposalHistory({ proposals, resources, locked, onProposed }: {
  proposals: Proposal[];
  resources: Record<string, Resource>;
  locked: boolean;
  onProposed: (proposal: Proposal) => void;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const item = proposals.find(p => p.id === selected && p.status !== "proposed");
  if (item) {
    const accepted = item.status === "accepted";
    return <section className={styles.editor}>
      <h3>{accepted && item.accepted_version !== null
        ? "历史已接受版本 v" + item.accepted_version
        : (accepted ? "历史已接受建议" : "历史已拒绝建议") + "（基于 v" + item.base_version + "）"}</h3>
      <p>{accepted ? "这是当时已接受的计划。" : "这份建议已被拒绝。"}仅供查阅，当前生效计划不变。</p>
      <button className={styles.secondary} onClick={() => setSelected(null)}>返回历史列表</button>
      <PlanDetails plan={item.plan} resources={resources} />
    </section>;
  }
  return proposals.map(p => (
    <p key={p.id}>
      {proposalLabel(p)} · {dailyMinutes(p.plan)} · {p.plan.reason}{" "}
      <button disabled={locked} onClick={() => p.status === "proposed" ? onProposed(p) : setSelected(p.id)}>
        查看这份建议
      </button>
    </p>
  ));
}
