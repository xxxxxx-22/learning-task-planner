import { describe, expect, it } from "vitest";
import type { StudyTask } from "@/lib/api/negotiated-plans";
import { suggestTasks } from "./task-budget";

function task(id: string, day: number, minutes: number, dependency?: string, completed = false): StudyTask {
  return { id, title: id, day, hours: minutes / 60, completed, topic: "functions",
    depends_on: dependency ? [dependency] : [], criterion: id, resource_ids: [id] };
}

describe("Issue #18 · 独立手算", () => {
  it("甲 · 整项超过缺口，插在同日后继前", () => {
    const tasks = [task("A",1,50), task("B",1,30,"A"), task("C",2,30,"B")];
    const r = suggestTasks([1,1], tasks);
    expect(r).toMatchObject({canApply:true, before:[80,30], after:[50,60], moves:[{id:"B",from:1,to:2,minutes:30}]});
    expect(r.reason).toMatch(/总投入仍为\s*110\s*分钟/);
    expect(r.tasks).toEqual([tasks[0], {...tasks[1],day:2}, tasks[2]]);
    expect(tasks[1].day).toBe(1);
  });
  it("乙 · 不能把两天分散的空余拼起来", () => {
    const tasks = [task("A",1,50,undefined,true), task("B",1,30), task("C",2,45), task("D",3,45)];
    const snapshot = structuredClone(tasks);
    const r = suggestTasks([1,1,1], tasks);
    expect(r).toMatchObject({canApply:false, moves:[], before:[80,45,45], after:[80,45,45]});
    expect(r.tasks).toEqual(snapshot);
    expect(tasks).toEqual(snapshot);
    expect(r.reason).toMatch(/容量/);
    expect(r.reason).toMatch(/不可拆分/);
    expect(r.reason).toMatch(/已完成/);
  });
  it("R-06 · 目标日能放下整项任务，已完成仍不可移动", () => {
    const tasks = [task("A",1,60,undefined,true)];
    const r = suggestTasks([0.5,1], tasks);
    expect(r).toMatchObject({canApply:false, moves:[], before:[60,0], after:[60,0]});
    expect(r.tasks).toEqual([task("A",1,60,undefined,true)]);
    expect(r.reason).toMatch(/已完成/);
  });
  it("丙 · A 受依赖限制，B 放不下", () => {
    const tasks = [task("A",1,30),task("B",1,50,"A"),task("C",2,30,"B")];
    const snapshot = structuredClone(tasks);
    const r = suggestTasks([1,1], tasks);
    expect(r).toMatchObject({canApply:false, moves:[], before:[80,30], after:[80,30]});
    expect(r.tasks).toEqual(snapshot);
    expect(tasks).toEqual(snapshot);
    expect(r.reason).toMatch(/依赖/);
    expect(r.reason).toMatch(/容量/);
  });
  it("丁 · 真实草稿仅移动 C，保留依赖链", () => {
    const tasks = [task("A",1,30),task("B",1,30,"A"),task("C",1,30,"B"),task("D",2,30,"C")];
    const r = suggestTasks([1,1], tasks);
    expect(r).toMatchObject({canApply:true,before:[90,30],after:[60,60],moves:[{id:"C",from:1,to:2,minutes:30}]});
    expect(r.tasks).toEqual([tasks[0],tasks[1],{...tasks[2],day:2},tasks[3]]);
    expect(tasks[2].day).toBe(1);
    expect(r.reason).toMatch(/总投入仍为\s*120\s*分钟/);
  });
  it("0.1 + 0.2 小时不产生超时", () => {
    expect(suggestTasks([0.3],[task("A",1,6),task("B",1,12)])).toMatchObject({before:[18],moves:[],reason:"每天都在预算内"});
  });
});
it("等距优先往后，选择可消除超时的最短任务", () => {
  const r = suggestTasks([1,1,1],[task("A",2,35),task("B",2,25),task("C",2,20)]);
  expect(r).toMatchObject({after:[0,60,20],moves:[{id:"C",from:2,to:3,minutes:20}]});
});

it("部分调配失败时不泄漏中间结果", () => {
  const tasks = [task("A",1,55,undefined,true),task("B",1,30),task("C",1,20),task("D",2,30),task("E",3,45)];
  expect(suggestTasks([1,1,1],tasks)).toMatchObject({tasks,after:[105,30,45],canApply:false,moves:[]});
});

it("同一天不得让后继先于前置任务", () => {
  const r = suggestTasks([1],[task("B",1,30,"A"),task("A",1,30)]);
  expect(r.canApply).toBe(false);
  expect(r.reason).toMatch(/依赖/);
});

it("可前移并排在已有前置任务之后", () => {
  const r = suggestTasks([1,1],[task("A",1,30),task("B",2,30,"A"),task("C",2,60,"B")]);
  expect(r.tasks.map(t => [t.id,t.day])).toEqual([["A",1],["B",1],["C",2]]);
});
