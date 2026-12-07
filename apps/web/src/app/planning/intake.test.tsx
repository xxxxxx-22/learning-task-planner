import {describe,it,expect,vi,afterEach} from "vitest";
import {render,screen,fireEvent,cleanup} from "@testing-library/react";
vi.mock("./topic-context",()=>({useTopics:()=>({loops:{title:"循环",prerequisites:[],content_scope:[],sources:[]}})}));
import Intake from "./intake";
afterEach(cleanup);
describe("guided intake",()=>{
 it("collects answers before explicitly requesting a draft",()=>{
 const build=vi.fn().mockResolvedValue(undefined);render(<Intake busy={false} onBuild={build} onManual={()=>{}}/>);
 expect(screen.getByRole("button",{name:"下一步"})).toBeDisabled();
 for(const [label,value] of [["学习目标","学习循环"],["当前基础","会变量"],["完成标准","独立循环求和"]]){fireEvent.change(screen.getByLabelText(label),{target:{value}});fireEvent.click(screen.getByRole("button",{name:"下一步"}));}
 expect(build).not.toHaveBeenCalled();fireEvent.click(screen.getByRole("button",{name:"请求AI草稿（使用学校额度）"}));expect(build).toHaveBeenCalledTimes(1);expect(build.mock.calls[0][0]).toMatchObject({goal:"学习循环",background:"会变量",success_metric:"独立循环求和",tasks:[]});fireEvent.click(screen.getByRole("button",{name:"上一步"}));expect(screen.getByLabelText("完成标准")).toHaveValue("独立循环求和");
 });
 it("supports manual editing without model call",()=>{const manual=vi.fn();const build=vi.fn();render(<Intake busy={false} onBuild={build} onManual={manual}/>);fireEvent.click(screen.getByRole("button",{name:"进入手动编辑器"}));expect(manual).toHaveBeenCalledOnce();expect(build).not.toHaveBeenCalled();});
});
