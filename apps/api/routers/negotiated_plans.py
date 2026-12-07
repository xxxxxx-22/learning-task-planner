"""Explicit evaluation -> draft proposal -> user decision, with optimistic locking."""
import time
import asyncio
import hashlib
import json
import uuid
from typing import Literal
from datetime import datetime, timezone
from fastapi import APIRouter,Depends,HTTPException
from pydantic import BaseModel,Field
from sqlalchemy import select,update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from database import get_db
from models.user import User
from models.negotiated_plan import NegotiatedPlan,PlanProposal,PlanningRound,DiagnosticAttempt,DiagnosticReview,LearningLog,CheckSchedule
from services.auth.dependency import get_current_user
from services.course_access import get_course_or_404
from services.negotiated_planning import PlanningInput,RESOURCES,assess,generate

from services.learning_topics import TopicId, public_topics

router=APIRouter()

@router.get("/topics")
async def topic_metadata(user:User=Depends(get_current_user)):
    return public_topics()


class ProposalRequest(BaseModel):
    base_version:int=Field(ge=0)
    plan:PlanningInput

async def owned(course_id,user,db):
    await get_course_or_404(db,course_id,user_id=user.id)

async def head(course_id,db):
    return await db.get(NegotiatedPlan,course_id)

@router.get('/resources')
async def resources(user:User=Depends(get_current_user)):
    return RESOURCES

class ResourceSearch(BaseModel):
    topic: TopicId

@router.post('/resources/search')
async def search_resources(request:ResourceSearch,user:User=Depends(get_current_user)):
    from services.resource_search import search, save, merge
    try:
        found=await asyncio.wait_for(search(request.topic), timeout=20)
        merged=save(merge(RESOURCES, found))
        RESOURCES.update(merged)
        found={key: merged[key] for key in found}
    except Exception:
        raise HTTPException(502,'官方资源检索暂不可用，请稍后手动重试；生效计划未改变。') from None
    return {'resources':found,'active_changed':False}

@router.post('/{course_id}/assess')
async def evaluate(course_id:uuid.UUID,p:PlanningInput,user:User=Depends(get_current_user),db:AsyncSession=Depends(get_db)):
    await owned(course_id,user,db);h=await head(course_id,db)
    return assess(p,h.active if h else None)

@router.post('/{course_id}/suggest')
async def suggest(course_id:uuid.UUID,p:PlanningInput,user:User=Depends(get_current_user),db:AsyncSession=Depends(get_db)):
    await owned(course_id,user,db);h=await head(course_id,db)
    before=assess(p,h.active if h else None)
    if before['status']=='conflict':return {'assessment':before,'draft':None,'explanation':'请先协商并修改冲突的目标或约束，系统未更改生效计划。'}
    if any(not value.strip() for value in (p.goal,p.success_metric,p.background)):
        return {'assessment':before,'draft':None,'explanation':'请先补充目标、验收方式和当前基础，再生成任务。'}
    try:
        result=await generate(p)
        candidate=p.model_copy(update={'tasks':result.tasks})
        # Validate again as a complete object, then enforce deterministic resource/capacity rules.
        candidate=PlanningInput.model_validate(candidate.model_dump())
        checked=assess(candidate,h.active if h else None)
    except Exception:
        # Do not log upstream response/headers or persist partial generation.
        raise HTTPException(502,'模型输出不完整、格式无效或服务不可用。生效计划未改变。') from None
    return {'assessment':checked,'draft':candidate.model_dump(),'explanation':result.explanation,'base_version':h.version if h else 0}

@router.get('/{course_id}')
async def current(course_id:uuid.UUID,user:User=Depends(get_current_user),db:AsyncSession=Depends(get_db)):
    await owned(course_id,user,db);h=await head(course_id,db)
    proposals=(await db.execute(select(PlanProposal).where(PlanProposal.course_id==course_id).order_by(PlanProposal.created_at.desc()))).scalars().all()
    return {'version':h.version if h else 0,'active':h.active if h else None,
            'proposals':[{'id':p.id,'status':p.status,'base_version':p.base_version,'accepted_version':p.accepted_version,'created_at':p.created_at,'decided_at':p.decided_at,'plan':p.payload,'assessment':p.assessment} for p in proposals]}

@router.post('/{course_id}/proposals')
async def propose(course_id:uuid.UUID,r:ProposalRequest,user:User=Depends(get_current_user),db:AsyncSession=Depends(get_db)):
    await owned(course_id,user,db);h=await head(course_id,db)
    if r.base_version!=(h.version if h else 0):raise HTTPException(409,'计划版本已改变，请重新预览')
    a=assess(r.plan,h.active if h else None)
    if not a['eligible_for_confirmation']:raise HTTPException(422,detail=a)
    if not h:
        h=NegotiatedPlan(course_id=course_id,version=0,active=None);db.add(h)
    p=PlanProposal(course_id=course_id,base_version=r.base_version,payload=r.plan.model_dump(),assessment=a)
    db.add(p)
    from sqlalchemy.exc import IntegrityError
    try:await db.commit()
    except IntegrityError:
        await db.rollback();raise HTTPException(409,'并发创建，请重新读取计划') from None
    return {'id':p.id,'status':p.status,'base_version':p.base_version,'assessment':a,'draft':p.payload,'active_changed':False}

class Decision(BaseModel):
    action:str=Field(pattern='^(accept|reject)$')

@router.post('/{course_id}/proposals/{proposal_id}/decision')
async def decide(course_id:uuid.UUID,proposal_id:str,r:Decision,user:User=Depends(get_current_user),db:AsyncSession=Depends(get_db)):
    await owned(course_id,user,db)
    p=await db.get(PlanProposal,proposal_id)
    if not p or p.course_id!=course_id:raise HTTPException(404,'建议不存在')
    target='accepted' if r.action=='accept' else 'rejected'
    if p.status==target:return {'status':p.status,'accepted_version':p.accepted_version,'idempotent':True}
    if p.status!='proposed':raise HTTPException(409,'该建议已有决定')
    if r.action=='reject':
        changed=await db.execute(update(PlanProposal).where(PlanProposal.id==p.id,PlanProposal.status=='proposed').values(status='rejected',decided_at=datetime.now(timezone.utc)))
        if changed.rowcount!=1:await db.rollback();raise HTTPException(409,'建议状态已改变')
        await db.commit();return {'status':'rejected','active_changed':False}
    h=await head(course_id,db)
    a=assess(PlanningInput.model_validate(p.payload),h.active if h else None)
    if not a['eligible_for_confirmation']:raise HTTPException(422,detail=a)
    version=p.base_version+1
    # First claim the proposal, then CAS the active head in the same transaction.
    changed=await db.execute(update(PlanProposal).where(PlanProposal.id==p.id,PlanProposal.status=='proposed').values(status='accepted',accepted_version=version,decided_at=datetime.now(timezone.utc)))
    if changed.rowcount!=1:await db.rollback();raise HTTPException(409,'建议状态已改变')
    swapped=await db.execute(update(NegotiatedPlan).where(NegotiatedPlan.course_id==course_id,NegotiatedPlan.version==p.base_version).values(version=version,active=p.payload))
    if swapped.rowcount!=1:
        await db.rollback();raise HTTPException(409,'生效计划已更新，请重新预览')
    await db.commit();return {'status':'accepted','accepted_version':version,'active_changed':True}


@router.post('/{course_id}/rounds')
async def save_round(course_id:uuid.UUID,r:ProposalRequest,user:User=Depends(get_current_user),db:AsyncSession=Depends(get_db)):
    await owned(course_id,user,db)
    h=await head(course_id,db)
    if r.base_version != (h.version if h else 0):
        raise HTTPException(409,'生效版本已变化，请重新读取并评估')
    checked=assess(r.plan,h.active if h else None)
    identity=json.dumps({'course':str(course_id),'version':r.base_version,'plan':r.plan.model_dump()},sort_keys=True,ensure_ascii=False)
    record_id=str(uuid.UUID(hashlib.sha256(identity.encode()).hexdigest()[:32]))
    previous=await db.get(PlanningRound,record_id)
    if previous:
        return {'id':previous.id,'assessment':previous.assessment,'active_changed':False,'idempotent':True}
    record=PlanningRound(id=record_id,course_id=course_id,base_version=r.base_version,payload=r.plan.model_dump(),assessment=checked,created_at=datetime.now(timezone.utc))
    db.add(record)
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        previous=await db.get(PlanningRound,record_id)
        if previous is None:
            raise
        return {'id':previous.id,'assessment':previous.assessment,'active_changed':False,'idempotent':True}
    await db.refresh(record)
    return {'id':record.id,'assessment':checked,'active_changed':False}


@router.get('/{course_id}/rounds')
async def rounds(course_id:uuid.UUID,user:User=Depends(get_current_user),db:AsyncSession=Depends(get_db)):
    await owned(course_id,user,db)
    records=(await db.execute(select(PlanningRound).where(PlanningRound.course_id==course_id).order_by(PlanningRound.created_at.desc(),PlanningRound.id.desc()).limit(50))).scalars().all()
    return [{'id':r.id,'base_version':r.base_version,'plan':r.payload,'assessment':r.assessment,'created_at':r.created_at} for r in records]


class DiagnosticAnswer(BaseModel):
    question_id: str=Field(max_length=60)
    answer: str=Field(min_length=1,max_length=2000)

@router.get('/{course_id}/diagnostics')
async def diagnostics(course_id:uuid.UUID,user:User=Depends(get_current_user),db:AsyncSession=Depends(get_db)):
    await owned(course_id,user,db)
    from services.learning_diagnostics import questions
    attempts=(await db.execute(select(DiagnosticAttempt).where(DiagnosticAttempt.course_id==course_id).order_by(DiagnosticAttempt.created_at.desc()).limit(50))).scalars().all()
    return {'questions':questions(),'attempts':[{'id':a.id,**a.payload,'created_at':a.created_at} for a in attempts]}

@router.post('/{course_id}/diagnostics')
async def answer_diagnostic(course_id:uuid.UUID,r:DiagnosticAnswer,user:User=Depends(get_current_user),db:AsyncSession=Depends(get_db)):
    await owned(course_id,user,db)
    from services.learning_diagnostics import BANK,score
    if r.question_id not in BANK:raise HTTPException(422,'未知题目')
    result=score(r.question_id,r.answer)
    attempt=DiagnosticAttempt(course_id=course_id,payload=result)
    db.add(attempt)
    await db.commit()
    await db.refresh(attempt)
    return {'id':attempt.id,**result,'active_changed':False}


class ReviewInput(BaseModel):
    reason: str=Field(min_length=1,max_length=1000)
    claimed_correct: bool

@router.post('/{course_id}/diagnostics/{attempt_id}/reviews')
async def review_diagnostic(course_id:uuid.UUID,attempt_id:str,r:ReviewInput,user:User=Depends(get_current_user),db:AsyncSession=Depends(get_db)):
    await owned(course_id,user,db)
    attempt=await db.get(DiagnosticAttempt,attempt_id)
    if not attempt or attempt.course_id!=course_id:raise HTTPException(404,'作答记录不存在')
    if not r.reason.strip():raise HTTPException(422,'请填写复核理由')
    review=DiagnosticReview(attempt_id=attempt_id,payload=r.model_dump())
    db.add(review)
    await db.commit()
    await db.refresh(review)
    return {'id':review.id,'original_score_unchanged':True,'active_changed':False}

@router.get('/{course_id}/diagnostics/{attempt_id}/reviews')
async def diagnostic_reviews(course_id:uuid.UUID,attempt_id:str,user:User=Depends(get_current_user),db:AsyncSession=Depends(get_db)):
    await owned(course_id,user,db)
    attempt=await db.get(DiagnosticAttempt,attempt_id)
    if not attempt or attempt.course_id!=course_id:raise HTTPException(404,'作答记录不存在')
    rows=(await db.execute(select(DiagnosticReview).where(DiagnosticReview.attempt_id==attempt_id).order_by(DiagnosticReview.created_at.desc()))).scalars().all()
    return [{'id':row.id,**row.payload,'created_at':row.created_at} for row in rows]

@router.post('/{course_id}/diagnostics/{attempt_id}/draft')
async def diagnostic_draft(course_id:uuid.UUID,attempt_id:str,r:ProposalRequest,user:User=Depends(get_current_user),db:AsyncSession=Depends(get_db)):
    await owned(course_id,user,db)
    h=await head(course_id,db)
    if r.base_version!=(h.version if h else 0):raise HTTPException(409,'生效版本已变化，请重新评估')
    attempt=await db.get(DiagnosticAttempt,attempt_id)
    if not attempt or attempt.course_id!=course_id:raise HTTPException(404,'作答记录不存在')
    reviews=(await db.execute(select(DiagnosticReview).where(DiagnosticReview.attempt_id==attempt_id))).scalars().all()
    payload=r.plan.model_dump()
    if len(payload['clarifications'])>=20:raise HTTPException(422,'协商记录已满，请另存本轮后整理草稿')
    evidence=attempt.payload
    detail={'attempt_id':attempt_id,**evidence,'reviews':[row.payload for row in reviews]}
    # Snapshot both the authoritative rule result and user objections; never overwrite either.
    payload['clarifications'].append({'question':'诊断证据 '+attempt_id,'answer':json.dumps(detail,ensure_ascii=False)[:1000]})
    payload['reason']='根据诊断记录 '+attempt_id+' 核对原答并讨论调整；尚未生效'
    return {'draft':payload,'evidence':detail,'recommendation':evidence['recommendation'],'active_changed':False}


class LogInput(BaseModel):
    topic: TopicId
    actual_hours: float=Field(ge=0,le=24,allow_inf_nan=False)
    difficulty: str=Field(min_length=1,max_length=1000)
    cause: Literal['time','prerequisite','practice','goal','uncertain']

@router.post('/{course_id}/learning-logs')
async def save_learning_log(course_id:uuid.UUID,r:LogInput,user:User=Depends(get_current_user),db:AsyncSession=Depends(get_db)):
    await owned(course_id,user,db)
    if not r.difficulty.strip():raise HTTPException(422,'请说明困难或学习情况')
    record=LearningLog(course_id=course_id,payload=r.model_dump())
    db.add(record)
    await db.commit()
    await db.refresh(record)
    return {'id':record.id,**record.payload,'active_changed':False}

@router.get('/{course_id}/learning-logs')
async def learning_logs(course_id:uuid.UUID,user:User=Depends(get_current_user),db:AsyncSession=Depends(get_db)):
    await owned(course_id,user,db)
    records=(await db.execute(select(LearningLog).where(LearningLog.course_id==course_id).order_by(LearningLog.created_at.desc()).limit(50))).scalars().all()
    return [{'id':row.id,**row.payload,'created_at':row.created_at} for row in records]

class AdjustmentInput(ProposalRequest):
    log_id: str
    attempt_id: str
    mode: Literal['practice','shorten']

@router.post('/{course_id}/feedback-adjustment')
async def feedback_adjustment(course_id:uuid.UUID,r:AdjustmentInput,user:User=Depends(get_current_user),db:AsyncSession=Depends(get_db)):
    await owned(course_id,user,db)
    h=await head(course_id,db)
    if r.base_version!=(h.version if h else 0):raise HTTPException(409,'生效版本已变化，请重新评估')
    log=await db.get(LearningLog,r.log_id)
    attempt=await db.get(DiagnosticAttempt,r.attempt_id)
    if not log or not attempt or log.course_id!=course_id or attempt.course_id!=course_id:raise HTTPException(404,'反馈或作答记录不存在')
    if log.payload['topic']!=attempt.payload['topic']:raise HTTPException(422,'反馈和作答知识点不同')
    reviews=(await db.execute(select(DiagnosticReview).where(DiagnosticReview.attempt_id==attempt.id))).scalars().all()
    payload=r.plan.model_dump()
    basis={'log_id':log.id,'attempt_id':attempt.id,'cause':log.payload['cause'],'actual_hours':log.payload['actual_hours'],'scoring_basis':attempt.payload['scoring_basis']}
    explanation=''
    if reviews:
        explanation='作答存在用户复核意见，请先核查分歧，不自动调整任务。'
    elif log.payload['cause'] in {'time','goal','uncertain'}:
        explanation='需要先协商可用时间、目标或困难原因；保持任务不变，不自动顺延。'
    elif r.mode=='practice' and not attempt.payload['correct']:
        explanation='依据本题错答及自述困难，建议补充同知识点练习；单题不代表稳定能力结论。'
        task_id='practice-'+attempt.id[:12]
        if not any(task['id']==task_id for task in payload['tasks']):
            payload['tasks'].append({'id':task_id,'title':'核对原答并补充基础练习','topic':attempt.payload['topic'],'day':1,'hours':0.5,'resource_ids':attempt.payload['resource_ids'],'criterion':'解释本题评分依据，并独立完成一题同类练习','depends_on':[],'completed':False})
    elif r.mode=='shorten' and attempt.payload['correct']:
        target=next((task for task in payload['tasks'] if task['topic']==attempt.payload['topic'] and not task['completed'] and task['hours']>=1),None)
        if target:
            target['hours']=round(target['hours']-0.5,4)
            explanation='本题符合规则答案，提供可撤销的试行缩短0.5小时方案；不认定已掌握，需用户核对任务范围。'
        else:explanation='没有适合缩短的未完成任务，保持原计划。'
    else:explanation='当前证据不支持所选调整方式，保持任务不变并补充证据。'
    payload['reason']=explanation+' 依据反馈 '+log.id+' 和作答 '+attempt.id
    checked=assess(PlanningInput.model_validate(payload),h.active if h else None)
    return {'draft':payload,'assessment':checked,'basis':basis,'explanation':explanation,'active_changed':False}


class CheckSetting(BaseModel):
    version: int=Field(ge=0)
    enabled: bool
    interval_days: int=Field(ge=1,le=30)

@router.get('/{course_id}/check-in')
async def check_in(course_id:uuid.UUID,user:User=Depends(get_current_user),db:AsyncSession=Depends(get_db)):
    await owned(course_id,user,db)
    row=await db.get(CheckSchedule,course_id)
    if not row:return {'version':0,'enabled':False,'interval_days':7,'due':False}
    value=row.payload
    due=value['enabled'] and time.time()>=value['next_at']
    return {**value,'version':row.version,'due':due,'check_id':str(course_id)+':'+str(value.get('cycle_due_at',value['next_at'])) if due else None,'message':'请记录实际投入、困难及作答证据；没有新证据时保持原计划，调整仍需确认。' if due else ''}

@router.put('/{course_id}/check-in')
async def configure_check(course_id:uuid.UUID,r:CheckSetting,user:User=Depends(get_current_user),db:AsyncSession=Depends(get_db)):
    await owned(course_id,user,db)
    row=await db.get(CheckSchedule,course_id)
    now=int(time.time())
    payload={'enabled':r.enabled,'interval_days':r.interval_days,'cycle_start_at':now,'cycle_due_at':now+r.interval_days*86400,'next_at':now+r.interval_days*86400}
    if not row:
        if r.version!=0:raise HTTPException(409,'检查设置已变化')
        db.add(CheckSchedule(course_id=course_id,version=1,payload=payload))
        try:await db.commit()
        except IntegrityError:
            await db.rollback()
            raise HTTPException(409,'检查设置已变化') from None
    else:
        changed=await db.execute(update(CheckSchedule).where(CheckSchedule.course_id==course_id,CheckSchedule.version==r.version).values(version=r.version+1,payload=payload))
        if changed.rowcount!=1:raise HTTPException(409,'检查设置已变化，请刷新')
        await db.commit()
    return {'saved':True,'active_changed':False}

class CheckDecision(BaseModel):
    version:int=Field(ge=1)
    action:Literal['snooze','dismiss','reviewed']

@router.post('/{course_id}/check-in/decision')
async def decide_check(course_id:uuid.UUID,r:CheckDecision,user:User=Depends(get_current_user),db:AsyncSession=Depends(get_db)):
    await owned(course_id,user,db)
    row=await db.get(CheckSchedule,course_id)
    if not row or not row.payload['enabled'] or time.time()<row.payload['next_at']:raise HTTPException(409,'本周期检查尚未到期或已处理')
    now=int(time.time())
    cycle_start=row.payload.get('cycle_start_at')
    if cycle_start is None:
        if row.payload.get('last_action')=='snooze':
            raise HTTPException(409,'旧版暂缓记录缺少原周期起点，请重新设置周期；学习反馈保留')
        cycle_start=row.payload['next_at']-row.payload['interval_days']*86400
    linked_log=None
    if r.action=='reviewed':
        logs=(await db.execute(select(LearningLog).where(LearningLog.course_id==course_id).order_by(LearningLog.created_at.desc()).limit(1))).scalars().all()
        if not logs:raise HTTPException(422,'请先填写学习反馈；没有新证据时可选择本周期不调整')
        timestamp=logs[0].created_at
        if timestamp.tzinfo is None:timestamp=timestamp.replace(tzinfo=timezone.utc)
        if timestamp.timestamp()<cycle_start or timestamp.timestamp()>now:
            raise HTTPException(422,'本周期没有新的学习反馈，请先补充或选择不调整')
        linked_log=logs[0].id
    next_at=now+(86400 if r.action=='snooze' else row.payload['interval_days']*86400)
    payload={**row.payload,'feedback_log_id':linked_log,'next_at':next_at,'last_action':r.action,'last_check_at':row.payload['next_at'],'cycle_start_at':cycle_start if r.action=='snooze' else now,'cycle_due_at':row.payload.get('cycle_due_at',row.payload['next_at']) if r.action=='snooze' else next_at}
    changed=await db.execute(update(CheckSchedule).where(CheckSchedule.course_id==course_id,CheckSchedule.version==r.version).values(version=r.version+1,payload=payload))
    if changed.rowcount!=1:raise HTTPException(409,'检查已处理，请刷新')
    await db.commit()
    return {'saved':True,'active_changed':False}
