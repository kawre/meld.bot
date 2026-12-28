import ast
import asyncio
import copy
import email.utils
import hashlib
import http.client
import inspect
import json
import linecache
import os
import re
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from html.parser import HTMLParser
from xml.etree import ElementTree

__all__ = ['step', 'agent', 'check', 'ask', 'end', 'start', 'sh', 'get', 'feed', 'words', 'parallel', 'memory']
MOST = 10_000_000
dumps = json.dumps

MAKERS = {'agent': 'prompt', 'check': 'question', 'ask': 'question', 'end': 'text', 'start': 'text'}
OPTIONS = {
    'step': {'title', 'after', 'retries', 'minutes'},
    'agent': {'title', 'after', 'retries', 'minutes', 'prompt', 'by', 'each', 'returns'},
    'check': {'title', 'after', 'retries', 'minutes', 'question', 'by'},
    'ask': {'title', 'after', 'question'},
    'end': {'title', 'after', 'text'},
    'start': {'text'},
}


class Step:
    def __init__(self, run=None):
        self.run = run
        self.yes = self
        self.no = self

    def __call__(self, *args, **named):
        return self.run(*args, **named)


def step(run=None, **options):
    return Step(run) if callable(run) else Step


def agent(*args, **options):
    return Step()


check = ask = end = start = agent


def sh(command, input=''):
    program = ['powershell', '-NoProfile', '-NonInteractive', '-Command', command] if os.name == 'nt' else ['bash', '-c', command]
    done = subprocess.run(program, input=input, capture_output=True, text=True, encoding='utf-8', errors='replace')
    if done.returncode:
        raise RuntimeError((done.stderr.strip() or done.stdout.strip() or 'The command failed.') + f' (exit {done.returncode})')
    return done.stdout.rstrip()


class Page:
    def __init__(self, url, status, data, charset=None):
        self.url, self.status, self.data = url, status, data
        found = re.search(rb'charset=["\']?([\w-]+)', data[:2000])
        try:
            self.text = data.decode(charset or (found.group(1).decode() if found else 'utf-8'), 'replace')
        except LookupError:
            self.text = data.decode('utf-8', 'replace')

    def json(self):
        return json.loads(self.text)

    def _read(self):
        if not hasattr(self, '_words'):
            self._words = Words(self.url)
            self._words.feed(self.text)
            self._words.close()
        return self._words

    @property
    def title(self):
        return ' '.join(self._read().title.split())

    @property
    def words(self):
        return tidy(''.join(self._read().parts))

    @property
    def links(self):
        return [{'url': url, 'text': ' '.join(text.split())} for url, text in self._read().links if text.strip()]


class Words(HTMLParser):
    HIDDEN = {'script', 'style', 'noscript', 'template', 'svg', 'nav', 'footer', 'aside', 'form', 'head'}
    BLOCKS = {'p', 'div', 'br', 'li', 'tr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'article', 'section', 'blockquote', 'pre'}

    def __init__(self, url=''):
        super().__init__()
        self.url, self.title, self.parts, self.links, self.hidden, self.titled, self.link = url, '', [], [], [], False, None

    def handle_starttag(self, tag, attrs):
        if tag == 'title' and not self.title:
            self.titled = True
        if tag in self.HIDDEN:
            self.hidden.append(tag)
        if tag in self.BLOCKS:
            self.parts.append('\n')
        if tag == 'a' and dict(attrs).get('href'):
            self.link = [urllib.parse.urljoin(self.url, dict(attrs)['href']), '']

    def handle_endtag(self, tag):
        if tag == 'title':
            self.titled = False
        if tag in self.hidden:
            while self.hidden.pop() != tag:
                pass
        if tag in self.BLOCKS:
            self.parts.append('\n')
        if tag == 'a' and self.link:
            self.links.append(tuple(self.link))
            self.link = None

    def handle_data(self, data):
        if self.titled:
            self.title += data
        if self.link:
            self.link[1] += data
        if not self.hidden and not self.titled:
            self.parts.append(data)


def tidy(text):
    lines = [' '.join(line.split()) for line in text.splitlines()]
    return re.sub(r'\n{3,}', '\n\n', '\n'.join(lines)).strip()


def words(html):
    page = Words()
    page.feed(html)
    page.close()
    return tidy(''.join(page.parts))


def get(url, params=None, headers=None, data=None, json=None, timeout=20, tries=3):
    if not re.match(r'https?://', url):
        raise ValueError(f'{url!r} is not a web address.')
    if params:
        url += ('&' if '?' in url else '?') + urllib.parse.urlencode(params, doseq=True)
    sent = {'User-Agent': 'Mozilla/5.0 (compatible; Meldbot)', 'Accept': '*/*', **(headers or {})}
    body = data.encode() if isinstance(data, str) else data
    if json is not None:
        body = dumps(json).encode()
        sent = {'Content-Type': 'application/json', **sent}
    for left in range(max(1, tries) - 1, -1, -1):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, body, sent), timeout=timeout) as reply:
                return Page(reply.url, reply.status, reply.read(MOST), reply.headers.get_content_charset())
        except urllib.error.HTTPError as error:
            problem = f'{url} answered {error.code} {error.reason}'
            if error.code not in (408, 425, 429, 500, 502, 503, 504) or body is not None:
                break
        except (OSError, http.client.HTTPException) as error:
            problem = f'{url} did not answer: {getattr(error, "reason", None) or error or type(error).__name__}'
            if body is not None:
                break
        if left:
            print(f'{problem}. Trying again.')
            time.sleep(2 * (tries - left))
    raise RuntimeError(problem)


def when_of(text):
    text = (text or '').strip()
    for read in (email.utils.parsedate_to_datetime, lambda one: datetime.fromisoformat(re.sub(r'\.\d+', '', one).replace('Z', '+00:00'))):
        try:
            found = read(text)
            return found if found.tzinfo else found.replace(tzinfo=timezone.utc)
        except (TypeError, ValueError, IndexError):
            continue
    return None


def feed(url, hours=None, limit=None, **options):
    try:
        root = ElementTree.fromstring(get(url, **options).data.strip())
    except ElementTree.ParseError as error:
        raise RuntimeError(f'{url} is not an RSS or Atom feed: {error}')
    plain = lambda node: node.tag.rsplit('}', 1)[-1] if isinstance(node.tag, str) else ''
    source = next((' '.join(''.join(one.itertext()).split()) for one in root.iter() if plain(one) == 'title'), url)
    found = []
    for item in root.iter():
        if plain(item) not in ('item', 'entry'):
            continue
        parts = {}
        for one in item:
            name = plain(one)
            if name == 'link' and one.get('href') and one.get('rel', 'alternate') != 'alternate':
                continue
            parts.setdefault(name, one.get('href') or ''.join(one.itertext()).strip())
        time = when_of(parts.get('pubDate') or parts.get('published') or parts.get('updated') or parts.get('date'))
        if hours and time and time < datetime.now(timezone.utc) - timedelta(hours=hours):
            continue
        text = parts.get('description') or parts.get('summary') or parts.get('encoded') or parts.get('content') or ''
        found.append({
            'title': words(parts.get('title', '')), 'url': urllib.parse.urljoin(url, parts.get('link') or parts.get('guid') or parts.get('id') or ''),
            'text': words(text)[:1000], 'time': time.isoformat() if time else None, 'source': source,
        })
    found.sort(key=lambda one: when_of(one['time']).timestamp() if one['time'] else 0, reverse=True)
    print(f'{url}: {len(found)} items')
    return found[:limit]


def parallel(run, items, at_once=8, strict=False):
    items = list(items)
    results, problems = [], []
    with ThreadPoolExecutor(max(1, at_once)) as pool:
        for item, work in [(one, pool.submit(run, one)) for one in items]:
            try:
                results.append(work.result())
            except Exception as error:
                problems.append(error)
                print(f'Skipped {str(item)[:200]}: {type(error).__name__}: {error}')
    if problems and (strict or not results):
        raise RuntimeError(f'{len(problems)} of {len(items)} did not work. The last one: {problems[-1]}')
    return results


class Memory:
    def __init__(self):
        self.data, self.changes = {}, {}

    def get(self, name, default=None):
        return copy.deepcopy(self.changes.get(name, self.data.get(name, default)))

    def set(self, name, value):
        if len(dumps({**self.data, **self.changes, name: value}).encode()) > 60_000:
            raise ValueError('The memory of a workflow can hold at most 60,000 characters.')
        self.changes[name] = copy.deepcopy(value)

    def mark(self, item, key=None):
        one = key(item) if callable(key) else item[key] if key else item
        return hashlib.sha1(dumps(one, sort_keys=True).encode()).hexdigest()[:12]

    def fresh(self, items, key=None, name='seen', limit=None):
        items = list(items)
        seen = self.get(name, [])
        known, new, later = set(seen), [], set()
        for item in items:
            mark = self.mark(item, key)
            if mark in known:
                continue
            if limit is not None and len(new) >= limit:
                later.add(mark)
            else:
                known.add(mark)
                seen.append(mark)
                new.append(item)
        self.set(name, seen[-2000:])
        print(f'{len(new)} of {len(items)} are new' + (f', {len(later)} more wait for the next run' if later else ''))
        return new

    def later(self, items, key=None, name='seen'):
        left = {self.mark(item, key) for item in items}
        if left:
            self.set(name, [mark for mark in self.get(name, []) if mark not in left])
            print(f'{len(left)} left for the next run')


memory = Memory()


class Wrong(Exception):
    def __init__(self, text, node=None):
        super().__init__(text)
        self.line = getattr(node, 'lineno', None)


def called(node):
    target = node.func if isinstance(node, ast.Call) else node
    if isinstance(target, ast.Attribute) and isinstance(target.value, ast.Name) and target.value.id == 'meldbot':
        return target.attr
    return target.id if isinstance(target, ast.Name) else None


class Reader:
    def __init__(self, source):
        self.source = source
        self.steps = [{'id': 'start', 'kind': 'start', 'title': 'Start', 'text': ''}]
        self.links = []
        self.values = {}
        self.known = {'start': 'start'}
        self.seen = set()

    def value(self, node):
        if isinstance(node, ast.Name) and node.id in self.values:
            return self.values[node.id]
        if isinstance(node, ast.BinOp) and isinstance(node.op, ast.Add):
            left, right = self.value(node.left), self.value(node.right)
            if isinstance(left, str) and isinstance(right, str):
                return left + right
        try:
            return ast.literal_eval(node)
        except (ValueError, TypeError):
            raise Wrong('Write this value out as plain text or a number, because the pipeline is read without running it.', node)

    def ways(self, node):
        if isinstance(node, (ast.List, ast.Tuple)):
            return [way for one in node.elts for way in self.ways(one)]
        name, when = node, None
        if isinstance(node, ast.Attribute) and node.attr in ('yes', 'no'):
            name, when = node.value, node.attr
        if not isinstance(name, ast.Name) or name.id not in self.known:
            raise Wrong('`after` takes the names of steps written above this one.', node)
        kind = self.known[name.id]
        if kind == 'end':
            raise Wrong('Nothing can follow an end.', node)
        if (kind == 'check') != (when is not None):
            raise Wrong(f'After a check write {name.id}.yes or {name.id}.no.' if kind == 'check' else 'Only a check has .yes and .no.', node)
        return [{'from': name.id, **({'when': when} if when else {})}]

    def add(self, name, kind, call, node, takes=None):
        self.seen.add(id(call))
        options = {}
        if isinstance(call, ast.Call):
            spots = ['title'] if kind == 'step' else ['text'] if kind == 'start' else ['title', MAKERS[kind]]
            if len(call.args) > len(spots):
                raise Wrong(f'Too many values for {kind}(). Name them, for example after=...', call)
            for spot, value in list(zip(spots, call.args)) + [(one.arg, one.value) for one in call.keywords]:
                if spot not in OPTIONS[kind] or spot in options:
                    raise Wrong(f'{kind}() has no option {spot!r} here. It takes: {", ".join(sorted(OPTIONS[kind]))}.', call)
                options[spot] = value
        text = self.value(options[MAKERS[kind]]) if kind != 'step' and MAKERS[kind] in options else ''
        if not isinstance(text, str):
            raise Wrong(f'{MAKERS[kind]} must be text.', call)
        if kind == 'start':
            self.steps[0].update(text=text.strip(), line=node.lineno, last=node.end_lineno)
            return
        if name in self.known:
            raise Wrong(f'There are two steps called {name}.', node)
        if len(name) > 64 or not re.fullmatch(r'[A-Za-z0-9_]+', name) or name in ('input', 'main', 'meldbot'):
            raise Wrong(f'{name} cannot be the name of a step.', node)
        for one in takes or []:
            if one != 'input' and one not in self.known:
                raise Wrong(f'{name} takes {one}, but no step above has this name. A parameter is `input` or the name of an earlier step.', node)
        each = options.get('each')
        if each is not None and (not isinstance(each, ast.Name) or self.known.get(each.id) not in ('step', 'agent')):
            raise Wrong('`each` takes the name of one earlier step that returns a list.', call)
        if 'after' in options:
            ways = self.ways(options['after'])
            if each is not None and not any(way['from'] == each.id for way in ways):
                ways.append({'from': each.id})
        elif each is not None:
            ways = [{'from': each.id}]
        elif takes and any(one != 'input' for one in takes):
            ways = [{'from': one} for one in takes if one != 'input' and one in self.known and self.known[one] != 'check']
        else:
            last = self.steps[-1]
            if last['kind'] in ('check', 'end'):
                raise Wrong(f'Say what {name} follows, with after=...', node)
            ways = [{'from': last['id']}]
        if not ways:
            raise Wrong(f'Say what {name} follows, with after=...', node)
        title = self.value(options['title']) if 'title' in options else name.replace('_', ' ').strip().capitalize()
        if not isinstance(title, str) or not title.strip() or len(title) > 40:
            raise Wrong('A title is a text of 1 to 40 characters.', call)
        found = {'id': name, 'kind': 'script' if kind == 'step' else kind, 'title': ' '.join(title.split()), 'text': text.strip(), 'line': node.lineno, 'last': node.end_lineno}
        if kind == 'step':
            found['line'] = min([node.lineno] + [one.lineno for one in node.decorator_list])
            found['text'] = '\n'.join(self.source.splitlines()[found['line'] - 1:node.end_lineno])[:4000]
            found['takes'] = takes
        if kind in ('agent', 'check'):
            found['agent'] = self.value(options['by']) if 'by' in options else 'meldbot'
        if each is not None:
            found['each'] = each.id
        if 'returns' in options:
            found['returns'] = self.value(options['returns'])
            if not isinstance(found['returns'], (dict, list)) or not found['returns']:
                raise Wrong('`returns` is an example of the answer, such as {"title": "text", "score": 1} or [{"title": "text"}].', call)
            try:
                json.dumps(found['returns'])
            except (TypeError, ValueError):
                raise Wrong('`returns` may hold only what JSON can hold.', call)
        for option, most in (('retries', 5), ('minutes', 120)):
            if option in options:
                number = self.value(options[option])
                if type(number) is not int or not 0 <= number <= most or (option == 'minutes' and number == 0):
                    raise Wrong(f'{option} is a whole number up to {most}.', call)
                found[option] = number
        self.steps.append(found)
        self.known[name] = kind
        for way in ways:
            link = {'from': way['from'], 'to': name, **({'when': way['when']} if 'when' in way else {})}
            if link not in self.links:
                self.links.append(link)

    def read(self):
        tree = ast.parse(self.source, 'main.py')
        for node in tree.body:
            if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
                marks = [one for one in node.decorator_list if called(one) == 'step']
                if marks:
                    spots = node.args
                    if spots.vararg or spots.kwarg or spots.posonlyargs:
                        raise Wrong('A step takes only plain parameters: `input` and names of earlier steps.', node)
                    self.add(node.name, 'step', marks[0], node, [one.arg for one in spots.args + spots.kwonlyargs])
            elif isinstance(node, ast.Assign) and len(node.targets) == 1 and isinstance(node.targets[0], ast.Name):
                name = node.targets[0].id
                if isinstance(node.value, ast.Call) and called(node.value) in MAKERS:
                    self.add(name, called(node.value), node.value, node)
                else:
                    try:
                        self.values[name] = self.value(node.value)
                    except Wrong:
                        self.values.pop(name, None)
            elif isinstance(node, ast.Expr) and isinstance(node.value, ast.Call) and called(node.value) in ('start', 'end'):
                self.add('result', called(node.value), node.value, node)
        for node in ast.walk(tree):
            marks = getattr(node, 'decorator_list', [])
            if any(called(one) == 'step' and id(one) not in self.seen for one in marks) or (isinstance(node, ast.Call) and called(node) in MAKERS and id(node) not in self.seen):
                raise Wrong('Steps stand at the top level of main.py, one by one, each with its own name: summary = agent(...).', node)
        return {'steps': self.steps, 'links': self.links}


def plan(files):
    path = 'main.py'
    try:
        for path, text in files.items():
            if path.endswith('.py'):
                ast.parse(text, path)
        path = 'main.py'
        return Reader(files.get('main.py', '')).read()
    except (Wrong, SyntaxError, ValueError, RecursionError) as error:
        line = getattr(error, 'line', None) or getattr(error, 'lineno', None)
        return {'error': getattr(error, 'msg', None) or str(error), 'path': path, **({'line': line} if line else {})}


LOG = 4000


def log_of(name):
    try:
        with open(os.path.join('.meldbot', name + '.log'), encoding='utf-8', errors='replace') as file:
            text = file.read().strip()
    except OSError:
        return {}
    return {'log': text if len(text) <= LOG else '[Only the end.]\n' + text[-LOG:]} if text else {}


def explain(error):
    trace, last = error.__traceback__, None
    while trace:
        file = trace.tb_frame.f_code.co_filename
        if os.path.abspath(file).startswith(os.getcwd() + os.sep) and os.path.basename(file) != 'meldbot.py':
            last = trace
            print(f'{os.path.relpath(file)}, line {trace.tb_lineno}, in {trace.tb_frame.f_code.co_name}: {linecache.getline(file, trace.tb_lineno).strip()}')
        trace = trace.tb_next
    print(f'{type(error).__name__}: {error}'[:1000])
    if last and last.tb_frame.f_code.co_name != '<module>':
        for name, value in list(last.tb_frame.f_locals.items())[:12]:
            try:
                shown = repr(value)
            except Exception:
                continue
            print(f'  {name} = {shown[:200]}{"..." if len(shown) > 200 else ""}')


def perform(name, given, kept):
    out = os.fdopen(os.dup(1), 'w', encoding='utf-8')
    os.makedirs('.meldbot', exist_ok=True)
    with open(os.path.join('.meldbot', name + '.log'), 'w', encoding='utf-8') as file:
        os.dup2(file.fileno(), 1)
        os.dup2(file.fileno(), 2)
    sys.stdout.reconfigure(encoding='utf-8', errors='replace', line_buffering=True)
    sys.stderr.reconfigure(encoding='utf-8', errors='replace', line_buffering=True)
    try:
        import meldbot
        meldbot.memory.data = kept
        import main
        run = getattr(main, name).run
        value = run(**{one: given.get(one) for one in inspect.signature(run).parameters})
        if inspect.iscoroutine(value):
            value = asyncio.run(value)
        plain = value is None or isinstance(value, str)
        result = {'text': value or ''} if plain else {'text': json.dumps(value, ensure_ascii=False), 'json': True}
        if meldbot.memory.changes:
            result['memory'] = meldbot.memory.changes
    except BaseException as error:
        spot, trace = None, error.__traceback__
        while trace:
            file = trace.tb_frame.f_code.co_filename
            if os.path.dirname(os.path.abspath(file)).startswith(os.getcwd()) and os.path.basename(file) != 'meldbot.py':
                spot = f'{os.path.relpath(file)}, line {trace.tb_lineno}'
            trace = trace.tb_next
        result = {'error': f'{type(error).__name__}: {error}'[:400] + (f' ({spot})' if spot else '')}
        explain(error)
    sys.stdout.flush()
    sys.stderr.flush()
    with out:
        json.dump({**result, **log_of(name)}, out, ensure_ascii=False)


def boot(task):
    if task['do'] == 'plan':
        return print(json.dumps(plan(task['files'])))
    home = os.path.join(task.get('home') or os.path.join(os.path.expanduser('~'), 'workflows'), task['workflow'])
    if task['do'] == 'clean':
        for one in os.listdir(home) if os.path.isdir(home) else []:
            if one not in task['keep']:
                shutil.rmtree(os.path.join(home, one), ignore_errors=True)
        return print('{}')
    folder = os.path.join(home, task['run'])
    if task['do'] == 'log':
        if os.path.isdir(folder):
            os.chdir(folder)
            return print(json.dumps(log_of(task['step'])))
        return print('{}')
    for path, text in {**task['files'], 'meldbot.py': task['sdk']}.items():
        place = os.path.join(folder, *path.split('/'))
        os.makedirs(os.path.dirname(place), exist_ok=True)
        with open(place, 'w', encoding='utf-8', newline='\n') as file:
            file.write(text)
    os.chdir(folder)
    os.environ['HOME'] = folder
    sys.path.insert(0, folder)
    sys.dont_write_bytecode = True
    perform(task['step'], task['given'], task.get('memory') or {})


if __name__ == 'boot':
    boot(task)
