"""Small authored question bank; deterministic scoring, no code execution."""
from services.learning_topics import load_questions
BANK = load_questions()


def questions():
 return [{'id':key,**{k:v for k,v in item.items() if k not in {'answer','basis'}}} for key,item in BANK.items()]


def score(question_id, answer):
 item=BANK[question_id]
 correct=answer.strip()==item['answer']
 return {'question_id':question_id,'question_version':item['version'],'question':item['prompt'],'topic':item['topic'],'original_answer':answer,'correct':correct,'expected_answer':item['answer'],'scoring_basis':item['basis'],'scoring_method':'exact_normalized_text_v1','resource_ids':item['resource_ids'],'recommendation':('本题符合规则答案，可考虑减少同类重复练习；需更多证据再判断掌握。' if correct else '本题未符合规则答案，建议核对原答并补充对应基础练习；不应仅顺延时间。'),'source_refs':item.get('source_refs',[]),'source':'项目自编确定答案题；非标准化能力测验'}
