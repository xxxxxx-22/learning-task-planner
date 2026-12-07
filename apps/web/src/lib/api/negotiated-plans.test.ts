import {afterEach,describe,it,expect,vi} from "vitest";
vi.mock("./client",()=>({API_BASE:"/api",buildSecureRequestInit:(x:unknown)=>x}));
import {planningRequest} from "./negotiated-plans";
afterEach(()=>vi.unstubAllGlobals());
function conflict(detail:string){vi.stubGlobal("fetch",vi.fn().mockResolvedValue({ok:false,status:409,json:async()=>({detail})}));}
describe("planning conflict messages",()=>{
 it("shows actionable legacy reset instruction",async()=>{conflict("旧版暂缓记录缺少原周期起点，请重新设置周期；学习反馈保留");await expect(planningRequest("/negotiated-plans/course/check-in/decision","POST",{})).rejects.toThrow("请点击“启用或重设周期”；已有学习反馈保留");});
 it("keeps cycle CAS conflict separate",async()=>{conflict("检查已处理，请刷新");await expect(planningRequest("/negotiated-plans/course/check-in/decision")).rejects.toThrow("周期检查状态已变化");});
 it("retains plan conflict guidance without claiming an automatic reload",async()=>{conflict("生效版本已变化");await expect(planningRequest("/negotiated-plans/course/proposals")).rejects.toThrow("请重新读取记录");});
 it("does not reveal unknown conflict details",async()=>{conflict("private internal failure");await expect(planningRequest("/negotiated-plans/course/check-in/decision")).rejects.not.toThrow("private internal failure");});
});
