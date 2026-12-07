import {describe,it,expect} from "vitest";
import {conciseChanges,sameTaskPlan} from "./change-summary";
import type {StudyDraft} from "@/lib/api/negotiated-plans";
const before:StudyDraft={goal:"循环",success_metric:"求和",background:"变量",daily_hours:[1,1],estimated_hours:1,tasks:[{id:"t1",title:"任务",topic:"loops",day:1,hours:1,resource_ids:["web-private-id"],criterion:"写循环",depends_on:[],completed:false}],evidence:[],reason:"原说明"};
describe("concise change summary",()=>{
 it("does not treat a recorded request or explanation as an adjusted task",()=>{expect(sameTaskPlan(before,{...before,reason:"第二天增加内容",clarifications:[{question:"哪里不合适",answer:"加练习"}]})).toBe(true);const changed=structuredClone(before);changed.tasks[0].criterion="新增返回值练习";expect(sameTaskPlan(before,changed)).toBe(false);});
 it("reports actual day workload rather than model claims",()=>{const after=structuredClone(before);after.tasks[0].hours=1.5;const text=conciseChanges(before,after).join(" ");expect(text).toContain("第1天：60分钟 → 90分钟（增加30分钟）");expect(text).not.toContain("web-private-id");expect(text).toContain("1项原任务");});
 it("flags goal and time changes without dumping fields",()=>{const after={...before,goal:"新目标",daily_hours:[2,2]};const text=conciseChanges(before,after).join(" ");expect(text).toContain("学习目标有变化");expect(text).toContain("可用时间设置有变化");});
});
