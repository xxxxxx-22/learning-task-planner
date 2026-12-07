import hashlib
import json
import logging
import os
import tempfile
from threading import RLock
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin, urlsplit, urldefrag, unquote
from datetime import date
import httpx
from services.learning_topics import enabled_topics

INDEX = 'https://docs.python.org/zh-cn/3/tutorial/'
_LOCK = RLock()
STORE = Path(__file__).resolve().parents[4] / 'resource-search-catalog.json'

class Links(HTMLParser):
    def __init__(self):
        super().__init__(); self.links=[]; self.href=None; self.label=[]
    def handle_starttag(self, tag, attrs):
        if tag == 'a': self.href=dict(attrs).get('href'); self.label=[]
    def handle_data(self, data):
        if self.href: self.label.append(data)
    def handle_endtag(self, tag):
        if tag == 'a' and self.href:
            self.links.append((self.href, ''.join(self.label).strip())); self.href=None

def extract(html, topic):
    if topic not in enabled_topics():
        raise ValueError('unsupported_topic')
    parser=Links(); parser.feed(html); result={}
    terms={key:value.search_terms for key,value in enabled_topics().items()}
    for href, title in parser.links:
        url=urljoin(INDEX, href); parts=urlsplit(url)
        if parts.scheme!='https' or parts.netloc!='docs.python.org' or not parts.path.startswith('/zh-cn/3/tutorial/') or not parts.fragment: continue
        if not any(term in title for term in terms[topic]): continue
        rid='web-'+hashlib.sha256(url.encode()).hexdigest()[:20]
        result[rid]={'title':title, 'url':url, 'topics':[topic], 'scope':title, 'reviewed_at':date.today().isoformat(), 'source_url':INDEX, 'reason':'官方教程章节与所选知识点关键词匹配；需结合当前基础试读，不代表难度或学习效果已验证。'}
    return result

class Anchors(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids = set()
    def handle_starttag(self, tag, attrs):
        values = dict(attrs)
        for key in ('id', 'name'):
            if values.get(key):
                self.ids.add(values[key])


async def fetch_html(client, url):
    parts = urlsplit(url)
    if (parts.scheme != 'https' or parts.netloc != 'docs.python.org'
            or not parts.path.startswith('/zh-cn/3/tutorial/') or parts.query):
        raise ValueError('invalid_source_url')
    async with client.stream('GET', url) as response:
        response.raise_for_status()
        if response.status_code != 200 or 'text/html' not in response.headers.get('content-type', ''):
            raise ValueError('invalid_source')
        body = bytearray()
        async for chunk in response.aiter_bytes():
            body.extend(chunk)
            if len(body) > 1000000:
                raise ValueError('source_too_large')
    return body.decode('utf-8')


async def search(topic):
    if topic not in enabled_topics():
        raise ValueError('unsupported_topic')
    async with httpx.AsyncClient(timeout=5, follow_redirects=False, trust_env=False) as client:
        candidates = extract(await fetch_html(client, INDEX), topic)
        pages = {}
        verified = {}
        for rid, resource in list(candidates.items())[:12]:
            page, anchor = urldefrag(resource['url'])
            if page not in pages:
                parser = Anchors()
                parser.feed(await fetch_html(client, page))
                pages[page] = parser.ids
            if unquote(anchor) in pages[page]:
                resource['verification'] = 'target_page_and_anchor'
                verified[rid] = resource
    return verified


def merge(existing, incoming):
    result = {key: dict(value) for key, value in existing.items()}
    for key, value in incoming.items():
        previous = result.get(key, {})
        result[key] = {**value, 'topics': sorted(set(previous.get('topics', [])) | set(value['topics']))}
    return result


def load(strict=False):
    if not STORE.exists():
        return {}
    try:
        data = json.loads(STORE.read_text(encoding='utf-8'))
        if not isinstance(data, dict):
            raise ValueError('catalog must be an object')
        for key, value in data.items():
            if not isinstance(value, dict) or not isinstance(value.get('topics'), list):
                raise ValueError('invalid resource record')
            if not value['topics'] or any(topic not in enabled_topics() for topic in value['topics']):
                raise ValueError('invalid resource topics')
            parts = urlsplit(value.get('url', ''))
            if parts.scheme != 'https' or parts.netloc != 'docs.python.org' or not parts.path.startswith('/zh-cn/3/tutorial/') or parts.query:
                raise ValueError('invalid catalog source')
            if key.startswith('web-') and key != 'web-' + hashlib.sha256(value['url'].encode()).hexdigest()[:20]:
                raise ValueError('resource identity mismatch')
        return data
    except (ValueError, OSError):
        if strict:
            raise
        logging.getLogger(__name__).warning('Resource catalog unavailable; original file preserved')
        return {}


def save(resources):
    # Single-process local service: serialize merges and use unique atomic temp files.
    with _LOCK:
        merged = merge(load(strict=True), resources)
        descriptor, name = tempfile.mkstemp(prefix='resource-catalog-', suffix='.tmp', dir=STORE.parent)
        try:
            with os.fdopen(descriptor, 'w', encoding='utf-8') as output:
                json.dump(merged, output, ensure_ascii=False, indent=2)
            os.replace(name, STORE)
        finally:
            if os.path.exists(name):
                os.unlink(name)
        return merged
