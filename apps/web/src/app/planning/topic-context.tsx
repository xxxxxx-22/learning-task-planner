"use client";
import {createContext,useContext,useEffect,useState} from "react";
import {planningRequest as api} from "@/lib/api/negotiated-plans";
export type TopicMap=Record<string,{title:string;prerequisites:string[];content_scope:string[];sources:{url:string;section:string}[]}>;
const Topics=createContext<TopicMap>({});
export const useTopics=()=>useContext(Topics);
export function TopicProvider({children}:{children:React.ReactNode}){
 const [topics,setTopics]=useState<TopicMap>({});const [error,setError]=useState(false);
 useEffect(()=>{let live=true;api<TopicMap>("/negotiated-plans/topics").then(data=>{if(!data||Array.isArray(data)||!Object.keys(data).length)throw new Error("empty metadata");if(live)setTopics(data);}).catch(()=>{if(live)setError(true);});return()=>{live=false;};},[]);
 return <Topics.Provider value={topics}>{error&&<p role="alert">知识点配置读取失败，请刷新或检查后端；不会使用猜测的知识点提交。</p>}{children}</Topics.Provider>;
}
