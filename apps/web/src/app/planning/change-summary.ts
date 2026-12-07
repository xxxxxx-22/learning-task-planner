import type {StudyDraft} from "@/lib/api/negotiated-plans";
export function sameTaskPlan(before:StudyDraft,after:StudyDraft):boolean{
 const normalize=(p:StudyDraft)=>p.tasks.map(t=>[t.id,t.title,t.topic,t.day,t.hours,[...t.resource_ids].sort(),t.criterion,[...t.depends_on].sort(),t.completed]);
 return JSON.stringify(normalize(before))===JSON.stringify(normalize(after));
}
export function conciseChanges(before:StudyDraft,after:StudyDraft):string[]{
 const rows:string[]=[];const minutes=(hours:number)=>Math.round(hours*60);
 const oldTotal=minutes(before.tasks.reduce((sum,t)=>sum+t.hours,0));const newTotal=minutes(after.tasks.reduce((sum,t)=>sum+t.hours,0));
 if(oldTotal!==newTotal)rows.push(`总学习时间：${oldTotal}分钟 → ${newTotal}分钟`);
 for(const day of [...new Set([...before.tasks,...after.tasks].map(t=>t.day))].sort((a,b)=>a-b)){
 const a=minutes(before.tasks.filter(t=>t.day===day).reduce((sum,t)=>sum+t.hours,0));const b=minutes(after.tasks.filter(t=>t.day===day).reduce((sum,t)=>sum+t.hours,0));
 if(a!==b)rows.push(`第${day}天：${a}分钟 → ${b}分钟（${b>a?"增加":"减少"}${Math.abs(b-a)}分钟）`);
 }
 const old=new Map(before.tasks.map(t=>[t.id,t]));const next=new Map(after.tasks.map(t=>[t.id,t]));
 const added=after.tasks.filter(t=>!old.has(t.id)).length;const removed=before.tasks.filter(t=>!next.has(t.id)).length;
 const changed=after.tasks.filter(t=>old.has(t.id)&&JSON.stringify(old.get(t.id))!==JSON.stringify(t)).length;
 if(added)rows.push(`新增${added}项任务`);if(removed)rows.push(`移除${removed}项任务`);if(changed)rows.push(`${changed}项原任务的内容或安排有变化`);
 if(before.goal!==after.goal)rows.push("学习目标有变化，请展开核对");
 if(before.success_metric!==after.success_metric)rows.push("整体完成标准有变化，请展开核对");
 if(JSON.stringify(before.daily_hours)!==JSON.stringify(after.daily_hours))rows.push("可用时间设置有变化，请展开核对");
 return rows.length?rows:["任务和时间未变化；可展开查看说明等其他字段变化。"];
}
