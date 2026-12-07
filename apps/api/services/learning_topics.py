"""Shared, validated topic metadata for planning, resources and diagnostics."""
import json
from pathlib import Path
from typing import Annotated
from pydantic import AfterValidator
from pydantic import BaseModel,ConfigDict,Field,model_validator
TOPIC_FILE=Path(__file__).resolve().parents[1]/'data/learning_topics.json'
class SourceReference(BaseModel):
    model_config=ConfigDict(extra='forbid',strict=True)
    url:str=Field(pattern=r'^https://docs\.python\.org/zh-cn/3\.11/')
    section:str=Field(min_length=1)
    checked_at:str=Field(pattern=r'^\d{4}-\d{2}-\d{2}$')
    supports:list[str]=Field(min_length=1)
class TopicDefinition(BaseModel):
    model_config=ConfigDict(extra='forbid',strict=True)
    title:str=Field(min_length=1,max_length=60)
    enabled:bool
    prerequisites:list[str]
    search_terms:list[str]=Field(min_length=1)
    content_scope:list[str]=Field(min_length=1)
    scope_basis:str=Field(min_length=1)
    sources:list[SourceReference]
class TopicCatalog(BaseModel):
    model_config=ConfigDict(extra='forbid',strict=True)
    schema_version:int
    topics:dict[str,TopicDefinition]
    @model_validator(mode='after')
    def valid(self):
        if self.schema_version!=1:raise ValueError('unsupported topic schema')
        if not self.topics:raise ValueError('empty topic catalog')
        for key,value in self.topics.items():
            if not key or not key.isascii() or not key.replace('_','').isalnum():raise ValueError('invalid topic id')
            if any(p not in self.topics or p==key for p in value.prerequisites):raise ValueError('invalid prerequisite')
        visiting=set();done=set()
        def visit(key):
            if key in visiting:raise ValueError('prerequisite cycle')
            if key in done:return
            visiting.add(key)
            for dep in self.topics[key].prerequisites:visit(dep)
            visiting.remove(key);done.add(key)
        for key in self.topics:visit(key)
        return self

def load_catalog(path=TOPIC_FILE):
    return TopicCatalog.model_validate(json.loads(Path(path).read_text(encoding='utf-8')))


def enabled_topics():
    return {key:value for key,value in load_catalog().topics.items() if value.enabled}

class QuestionDefinition(BaseModel):
    model_config=ConfigDict(extra='forbid',strict=True)
    version:int=Field(ge=1)
    topic:str
    prompt:str=Field(min_length=1)
    answer:str=Field(min_length=1)
    basis:str=Field(min_length=1)
    resource_ids:list[str]=Field(min_length=1)
    source_refs:list[str]=Field(default_factory=list)

def load_resources(path=None,include_disabled=False):
    from urllib.parse import urlsplit
    data=json.loads(Path(path or TOPIC_FILE.with_name('learning_resources.json')).read_text(encoding='utf-8'))
    topics=load_catalog().topics
    if not isinstance(data,dict):raise ValueError('resource config must be object')
    for key,value in data.items():
        if not isinstance(key,str) or not isinstance(value,dict):raise ValueError('invalid resource config')
        if not all(isinstance(value.get(field),str) and value[field].strip() for field in ['title','url','scope','reviewed_at']):raise ValueError('resource metadata missing')
        if not isinstance(value.get('topics'),list) or not value['topics'] or any(t not in topics for t in value['topics']):raise ValueError('unknown resource topic')
        url=urlsplit(value['url'])
        if url.scheme!='https' or url.netloc!='docs.python.org' or not url.path.startswith('/zh-cn/3/tutorial/') or url.query:raise ValueError('resource source rejected')
    if include_disabled:return data
    return {key:{**value,'topics':[t for t in value['topics'] if topics[t].enabled]} for key,value in data.items() if any(topics[t].enabled for t in value['topics'])}

def load_questions(path=None):
    data=json.loads(Path(path or TOPIC_FILE.with_name('learning_questions.json')).read_text(encoding='utf-8'))
    topics=load_catalog().topics;resources=load_resources(include_disabled=True)
    if not isinstance(data,dict):raise ValueError('question config must be object')
    result={}
    for key,value in data.items():
        if not isinstance(key,str) or not key:raise ValueError('invalid question id')
        question=QuestionDefinition.model_validate(value)
        if question.topic not in topics:raise ValueError('unknown question topic')
        if any(r not in resources or question.topic not in resources[r]['topics'] for r in question.resource_ids):raise ValueError('question resource mismatch')
        if topics[question.topic].enabled:result[key]=question.model_dump(exclude_defaults=True)
    return result


def validate_enabled_topic(value:str)->str:
    if value not in enabled_topics():raise ValueError('unknown or disabled topic')
    return value

TopicId=Annotated[str,AfterValidator(validate_enabled_topic)]

def public_topics():
    return {key:{'title':value.title,'prerequisites':value.prerequisites,'content_scope':value.content_scope,'sources':[s.model_dump() for s in value.sources]} for key,value in enabled_topics().items()}
