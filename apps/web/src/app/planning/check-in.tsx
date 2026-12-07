"use client";
import {useEffect,useState} from "react";
import {planningRequest as api} from "@/lib/api/negotiated-plans";
type State={version:number;enabled:boolean;interval_days:number;due:boolean;message?:string;next_at?:number};
export default function CheckIn({course}:{course:string}){
 const [state,setState]=useState<State|null>(null);const [days,setDays]=useState(7);const [error,setError]=useState("");const [busy,setBusy]=useState(false);
 const path=`/negotiated-plans/${course}/check-in`;
 useEffect(()=>{let live=true;async function refresh(){if(!course||document.hidden)return;try{const value=await api<State>(path);if(live){setState(value);}}catch{if(live)setError("周期检查读取失败，请手动刷新");}}if(course)api<State>(path).then(s=>{if(live){setState(s);setDays(s.interval_days);}}).catch(()=>{if(live)setError("周期检查读取失败");});const timer=setInterval(refresh,60000);window.addEventListener("focus",refresh);return()=>{live=false;clearInterval(timer);window.removeEventListener("focus",refresh);};},[course,path]);
 async function run(work:()=>Promise<unknown>){setBusy(true);setError("");try{await work();setState(await api<State>(path));}catch(e){setError(e instanceof Error?e.message:"操作失败");}finally{setBusy(false);}}
 return <section><h2>周期学习检查</h2><p>页面打开、重新获得焦点及每分钟检查到期；不发送邮件或后台推送，不自动调整计划。</p>{error&&<p role="alert">{error}</p>}<fieldset disabled={busy||!state}><label>检查间隔（天）<input type="number" min="1" max="30" value={days} onChange={e=>setDays(Number(e.target.value))}/></label><button onClick={()=>run(()=>api(path,"PUT",{version:state!.version,enabled:true,interval_days:days}))}>启用或重设周期</button><button onClick={()=>run(()=>api(path,"PUT",{version:state!.version,enabled:false,interval_days:days}))}>关闭检查</button>{state?.due?<div role="status"><p>{state.message}</p><a href="#learning-feedback">填写学习反馈并查看调整建议</a>{([['snooze','暂缓一天'],['dismiss','本周期不调整'],['reviewed','已检查学习反馈']] as const).map(([action,label])=><button key={action} onClick={()=>run(()=>api(path+"/decision","POST",{version:state.version,action}))}>{label}</button>)}</div>:<p>{state?.enabled?`下次检查：${new Date((state.next_at||0)*1000).toLocaleString("zh-CN")}`:"周期检查已关闭"}</p>}</fieldset></section>;
}
