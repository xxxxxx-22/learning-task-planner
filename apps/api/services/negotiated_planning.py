"""Deterministic negotiation rules and a strictly bounded optional model adapter."""
import json
from datetime import date
from typing import Literal
import httpx
from pydantic import BaseModel, ConfigDict, Field, model_validator
from config import settings

# Curated official documentation, not a live-link availability guarantee.
from services.learning_topics import load_resources, TopicId, public_topics
RESOURCES = load_resources()

from services.resource_search import load
RESOURCES.update(load())

class Strict(BaseModel):
    model_config=ConfigDict(extra='forbid')

class Evidence(Strict):
    topic: TopicId
    source: str = Field(min_length=1,max_length=500)
    attempted: int = Field(ge=1,le=100)
    correct: int = Field(ge=0,le=100)
    @model_validator(mode='after')
    def counts(self):
        if self.correct>self.attempted: raise ValueError('correct exceeds attempted')
        return self

class Task(Strict):
    id: str=Field(min_length=1,max_length=60)
    title: str=Field(min_length=1,max_length=200)
    topic: TopicId
    day: int=Field(ge=1,le=90)
    hours: float=Field(gt=0,le=24,allow_inf_nan=False)
    resource_ids: list[str]=Field(min_length=1,max_length=5)
    criterion: str=Field(min_length=1,max_length=500)
    depends_on: list[str]=Field(default_factory=list,max_length=20)
    completed: bool=False

class Clarification(Strict):
    question: str=Field(min_length=1,max_length=500)
    answer: str=Field(min_length=1,max_length=1000)

class PlanningInput(Strict):
    goal: str=Field(default="",max_length=500)
    success_metric: str=Field(default="",max_length=500)
    background: str=Field(default="",max_length=1000)
    daily_hours: list[float]=Field(min_length=1,max_length=90)
    estimated_hours: float=Field(gt=0,le=2160,allow_inf_nan=False)
    tasks: list[Task]=Field(default_factory=list,max_length=100)
    evidence: list[Evidence]=Field(default_factory=list,max_length=20)
    clarifications: list[Clarification]=Field(default_factory=list,max_length=20)
    reason: str=Field(min_length=1,max_length=1000)
    @model_validator(mode='after')
    def capacity(self):
        import math
        if any(not math.isfinite(h) or h<0 or h>24 for h in self.daily_hours):
            raise ValueError('daily hours must be finite and between 0 and 24')
        return self

def assess(p:PlanningInput, active:dict|None=None)->dict:
    conflicts=[];questions=[];by_day={};ids={t.id:t for t in p.tasks}
    if len(ids)!=len(p.tasks):conflicts.append('duplicate_task_ids')
    missing=[]
    for field, question in [('goal','你希望掌握哪些具体内容？'),('success_metric','准备如何验证自己已经学会？'),('background','目前学过什么，能独立完成什么？')]:
        if not getattr(p,field).strip():
            missing.append(field)
            questions.append(question)
    capacity=sum(p.daily_hours)
    if p.estimated_hours>capacity+1e-6:conflicts.append('estimated_work_exceeds_capacity')
    if not p.tasks:questions.append('需要先提交可编辑的任务草稿与完成标准')
    if sum(t.hours for t in p.tasks)>capacity+1e-6:conflicts.append('task_work_exceeds_capacity')
    if sum(t.hours for t in p.tasks)>p.estimated_hours+1e-6:conflicts.append('task_work_exceeds_estimate')
    for t in p.tasks:
        by_day[t.day]=by_day.get(t.day,0)+t.hours
        if t.day>len(p.daily_hours):conflicts.append('task_outside_horizon:'+t.id)
        for rid in t.resource_ids:
            r=RESOURCES.get(rid)
            if not r or t.topic not in r['topics']:conflicts.append('resource_mismatch:'+t.id+':'+rid)
        for dep in t.depends_on:
            if dep not in ids:conflicts.append('missing_dependency:'+t.id)
            elif dep==t.id or ids[dep].day>t.day:conflicts.append('invalid_dependency:'+t.id)
    for day,h in by_day.items():
        if day<=len(p.daily_hours) and h>p.daily_hours[day-1]+1e-6:conflicts.append('daily_capacity_exceeded:'+str(day))
    visiting=set();done=set()
    def visit(tid):
        if tid in visiting:return False
        if tid in done:return True
        visiting.add(tid)
        for dep in ids[tid].depends_on:
            if dep in ids and not visit(dep):return False
        visiting.remove(tid);done.add(tid);return True
    if any(not visit(tid) for tid in ids):conflicts.append('dependency_cycle')
    if active:
        for old in active.get('tasks',[]):
            if old['completed'] and (old['id'] not in ids or ids[old['id']].model_dump()!=old):
                conflicts.append('completed_task_changed:'+old['id'])
    weak=[e.model_dump() for e in p.evidence if e.correct/e.attempted<0.6]
    for e in weak:questions.append('需核查 '+e['topic']+' 的错题原答与困难原因，不能仅凭完成勾选认定掌握')
    return {'status':'conflict' if conflicts else 'needs_info' if missing or not p.tasks else 'conditional_trial',
            'capacity_hours':round(capacity,4),'estimated_hours':p.estimated_hours,
            'conflicts':sorted(set(conflicts)),'questions':questions,'evidence':weak,
            'assumptions':['预计耗时由用户提供，不是达成保证','作答统计是有限且待核查的证据'],
            'options':['调整范围','调整期限或可用时间','补充基础诊断'] if conflicts else [],
            'eligible_for_confirmation':bool(p.tasks) and not conflicts and not missing}

SYSTEM='''你是学习规划助手。仅返回一个 JSON 对象，字段为 tasks（数组）与 explanation（字符串）。
若目标、完成标准、基础和可用时间已明确，且已有匹配资源，直接给出可审阅的试行草稿。首次输入 tasks 为空正是需要生成任务，不代表信息不足。resources 的键就是允许引用的资源 ID，一份匹配的材料可以配合自拟练习，无需先征求资源偏好。explanation 仅用一两句话给出安排理由或确实缺失的信息，不输出推理过程和内部字段。
tasks 每项严格包含 id,title,topic,day,hours,resource_ids,criterion,depends_on,completed。
topic只能取提供的topics配置键；content_scope是内容范围而非所有用户固定学习结果。根据用户基础、目标和时间提出完成标准与任务；不确定时追问。day从1开始。只能使用提供的资源ID，不返回URL。
不要推断用户已同意调整，不宣称已保存，不建议抄袭或假装掌握。没有足够信息时 tasks 返回空数组并说明需要追问。
如输入已有容量冲突，tasks 返回空数组，仅说明冲突和需协商事项，不替用户选择方案。
不要在没有证据时承诺学习效果。保留所有已完成任务。回复简短，最多提出8个任务。'''

class ModelDraft(Strict):
    tasks:list[Task]=Field(max_length=8)
    explanation:str=Field(min_length=1,max_length=2000)

def parse_model_output(content:str,finish_reason:str)->ModelDraft:
    if finish_reason!='stop':raise ValueError('model_output_incomplete')
    return ModelDraft.model_validate_json(content)

async def generate(p:PlanningInput)->ModelDraft:
    if not settings.custom_llm_api_key or not settings.custom_llm_base_url:
        raise ValueError('model_not_configured')
    payload={'input':p.model_dump(),'resources':RESOURCES,'topics':public_topics()}
    if p.tasks:
        payload['assessment']=assess(p)
    async with httpx.AsyncClient(timeout=httpx.Timeout(60,connect=10)) as client:
        r=await client.post(settings.custom_llm_base_url.rstrip('/')+'/chat/completions',
            headers={'Authorization':'Bearer '+settings.custom_llm_api_key},
            json={'model':settings.custom_llm_model or settings.llm_model,'messages':[{'role':'system','content':SYSTEM},{'role':'user','content':json.dumps(payload,ensure_ascii=False)}],
                  'max_tokens':1600,'stream':False,'response_format':{'type':'json_object'}})
    r.raise_for_status()
    choice=r.json()['choices'][0]
    return parse_model_output(choice['message'].get('content') or '',choice.get('finish_reason',''))
