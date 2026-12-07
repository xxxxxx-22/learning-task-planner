"use client";
import {useEffect,useState} from "react";
import Link from "next/link";
import {planningRequest as api} from "@/lib/api/negotiated-plans";
import type {PlanState} from "@/lib/api/negotiated-plans";
export function ConfirmedPlanNotice({courseId}:{courseId:string}) {
 const [state,setState]=useState<PlanState|null>(null);const [failed,setFailed]=useState(false);
 useEffect(()=>{let live=true;setState(null);setFailed(false);async function refresh(){try{const value=await api<PlanState>(`/negotiated-plans/${courseId}`);if(live){setState(value);setFailed(false);}}catch{if(live)setFailed(true);}}void refresh();window.addEventListener("focus",refresh);return()=>{live=false;window.removeEventListener("focus",refresh);};},[courseId]);
 return <aside className="p-3 border-b text-sm" aria-label="已确认计划状态"><p>当前确认计划：{failed?"读取失败，请到协商页核实":state?state.active?`v${state.version} · ${state.active.goal}`:"尚无已确认计划":"读取中…"}</p><p>本面板内容为旧版生成草稿或历史材料；选用批次、保存或批准代理任务不会使其成为已确认学习计划。</p><Link href={`/planning?course=${encodeURIComponent(courseId)}`}>查看生效任务与协商调整</Link></aside>;
}
