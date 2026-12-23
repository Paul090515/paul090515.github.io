import test from 'node:test';
import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import { repositories } from '../assets/catalog.mjs';
import { update } from './sync.mjs';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const original = html.replace(/<!-- auto:start -->[\s\S]*?<!-- auto:end -->/, '<!-- auto:start -->\n        <!-- auto:end -->');
const count = (s, pattern) => [...s.matchAll(pattern)].length;
const base = count(original, /data-project="/g);
const owner = { login: 'Paul090515' };
const repo = (name, overrides) => ({
  owner, name, private: false, visibility: 'public', has_pages: true, ...overrides
});
const json = data => new Response(JSON.stringify(data));
const page = title => new Response('<html><head><title>' + title + '</title></head><body>正文</body></html>',
  {headers: {'content-type': 'text/html; charset=utf-8'}});

test('Fixed book cards retain their numbers and colors and use local brand artwork', async () => {
  const books = new Map([
    ['chatgpt-blackbook','svg'], ['qianwen-office-greenbook','png'], ['claude-code-orangebook','svg'],
    ['gemini-bluebook','svg'], ['workbuddy-greenbook','png'], ['codex-whitepaper','svg'],
    ['deepseek-bluebook','svg'], ['doubao-work-whitepaper','svg'], ['antigravity-whitepaper','svg'],
    ['kimi-blackbook','svg'], ['grok-bot-blackbook','svg'], ['orca-blackbook','svg']
  ]);
  const total = count(html, /data-project="/g);
  assert.ok(html.includes('<b id="total">' + total + '</b>'));
  assert.ok(html.includes('全部<small>' + total + '</small>'));
  for (const [name, extension] of books) {
    const card = html.match(new RegExp('<a class="item"[^>]*data-project="' + name + '"[\\s\\S]*?<\\/a>'))?.[0];
    if (['grok-bot-blackbook', 'orca-blackbook'].includes(name) && !card) continue; // May have been hidden via shelf-hide.
    assert.ok(card, name);
    assert.match(card, /<span>\d{2}<\/span>/);
    assert.match(card, /<span class="cover \w+"/);
    assert.match(card, new RegExp('src="assets/brands/' + name + '\\.' + extension + '"'));
    assert.match(card, /<svg(?: class="line")? viewBox="0 0 42 42"/);
    await access(new URL('../assets/brands/' + name + '.' + extension, import.meta.url));
  }
  for (const name of ['desktop-pet','dsh-system-cleanup']) {
    const card = html.match(new RegExp('<a class="item"[^>]*data-project="' + name + '"[\\s\\S]*?<\\/a>'))?.[0];
    assert.ok(card);
    assert.doesNotMatch(card, /brand-icon/);
  }
});

test('Only anonymous published owner projects are eligible, including page two of the API', async t => {
  const ignored = [
    repo('paul090515.github.io'), repo('hidden', { topics: ['shelf-hide'] }),
    repo('unpublished', { has_pages: false }), repo('private', { private: true }),
    repo('archived', { archived: true }), repo('disabled', { disabled: true }),
    repo('unsafe/path'), repo('..'), repo('foreign', {owner:{login:'another-account'}})
  ];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(new URL(url).hostname, 'api.github.com');
    assert.equal(options.headers.Authorization, 'Bearer mock');
    return json(url.endsWith('page=1') ? [...ignored, ...Array(100-ignored.length).fill(repo('guide'))]
      : [repo('GUIDE'), repo('second')]);
  });
  const data = await repositories('mock');
  assert.deepEqual(data.map(x => x.name.toLowerCase()).sort(), ['guide','second']);
});

test('A new project is searchable, escaped and stable across syncs; existing designs survive', async t => {
  const list = [repo('new-guide', {description:'测评 <img src=x> {{example}}'})];
  let requests = 0;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    requests++;
    assert.equal(url, 'https://paul090515.github.io/new-guide/?shelf=title');
    assert.equal(options.cache, 'no-store');
    assert.equal(options.headers.Range, 'bytes=0-16383');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.headers.Authorization, undefined);
    return page('网页开发 &amp; 实践');
  });
  const first = await update(original, list);
  assert.equal(count(first, /data-project="/g), base + 1);
  assert.ok(first.includes('<b id="total">' + (base+1) + '</b>'));
  assert.match(first, /data-project="new-guide" data-group="dev"/);
  assert.ok(first.includes('href="https://paul090515.github.io/new-guide/"'));
  assert.match(first, /网页开发 &#38; 实践/);
  assert.doesNotMatch(first, /<img src=x>|\{\{example\}\}/);
  assert.equal(first.split('<!-- auto:end -->')[1], original.split('<!-- auto:end -->')[1]);
  assert.equal(await update(first, list), first);
  assert.equal(requests, 2);
  const removed = await update(first, []);
  assert.equal(removed, await update(original, []));
});

test('Broken links and attachments are skipped independently; failed API reads never replace the shelf', async t => {
  t.mock.method(globalThis, 'fetch', async url => {
    const path = new URL(url).pathname;
    if (path === '/missing/') return new Response('Not found', {status:404});
    if (path === '/download/') return new Response('download', {headers:{'content-type':'text/html','content-disposition':'attachment'}});
    if (path === '/file/') return new Response('pdf',{headers:{'content-type':'application/pdf'}});
    if (path === '/ready/') return page('展览记录');
    return new Response('try later', {status:503});
  });
  await assert.rejects(repositories(), /503/);
  const result = await update(original, ['missing','file','download','ready'].map(name => repo(name)));
  assert.equal(count(result,/data-auto data-project=/g),1);
  assert.match(result,/data-project="ready" data-group="other"/);
  assert.match(result,/data-filter="other" aria-pressed="false">其他<small>1/);
});

test('Both original and generated cards follow title and description independently, without changing their design', async t => {
  const originalRepo = repo('kimi-blackbook', { description:'旧简介' });
  const newRepo = repo('test-notes', { description:'首次介绍', topics:['shelf-tools'] });
  let version = 1;
  t.mock.method(globalThis, 'fetch', async url => {
    const manual = new URL(url).pathname === '/kimi-blackbook/';
    if (version === 3) return new Response('not ready', {status:404});
    if (version === 4) return page('');
    if (version === 5) throw new Error('temporary outage');
    const title = (manual ? '片单' : '笔记') + version + ' &amp; 时间';
    return new Response('<title>' + title + '</title>', {status:206, headers:{'content-type':'text/html'}});
  });
  const list = [originalRepo, newRepo];
  const first = await update(original, list);
  assert.ok(first.includes('<h2>片单1 &#38; 时间</h2>'));
  assert.ok(first.includes('<p>旧简介</p>'));
  assert.ok(first.includes('<h2>笔记1 &#38; 时间</h2>'));
  assert.ok(first.includes('<p>首次介绍</p>'));
  const structure = source => source.replace(/<h2>.*?<\/h2>|<p>.*?<\/p>/g, '');
  assert.equal(structure(first.split('<!-- auto:end -->')[1]), structure(original.split('<!-- auto:end -->')[1]));

  version = 2;
  originalRepo.description = '新版 $& <img onerror=x>';
  newRepo.description = '新的笔记 $1';
  const second = await update(first, list);
  assert.ok(second.includes('<h2>片单2 &#38; 时间</h2>'));
  assert.ok(second.includes('<p>新版 $&#38; &#60;img onerror=x&#62;</p>'));
  assert.ok(second.includes('<h2>笔记2 &#38; 时间</h2>'));
  assert.ok(second.includes('<p>新的笔记 $1</p>'));
  assert.equal(structure(first), structure(second));
  assert.equal(await update(second, list), second);

  version = 3;
  originalRepo.description = '仅简介发生变化';
  delete newRepo.description;
  const partial = await update(second, list);
  assert.ok(partial.includes('<p>仅简介发生变化</p>'));
  assert.ok(partial.includes('<h2>片单2 &#38; 时间</h2>'));
  assert.ok(partial.includes('<p>新的笔记 $1</p>'));
  version = 4;
  assert.equal(await update(partial, list), partial);
  version = 5;
  newRepo.description = null;
  assert.equal(await update(partial, list), partial.replace('<p>新的笔记 $1</p>', '<p></p>'));
});

test('The curated Grok card stays single in auto-sync, and new projects can load a Pages brand.svg', async t => {
  const grok = repo('grok-bot-blackbook', {description:'Grok 介绍'});
  const nextBook = repo('new-blackbook', {description:'另一本书'});
  t.mock.method(globalThis, 'fetch', async url => page(url.includes('/grok-bot-blackbook/')
    ? 'Grok Bot 新标题' : '新书标题'));
  const result = await update(html, [grok, nextBook]);
  assert.equal(count(result, /data-project="grok-bot-blackbook"/g), 1);
  if (html.includes('data-project="grok-bot-blackbook"')) {
    const oldCover = html.split('data-project="grok-bot-blackbook"')[1].split('<div class="info">')[0];
    assert.ok(result.includes(oldCover));
  }
  assert.equal(count(result, /data-auto data-project="new-blackbook"/g), 1);
  assert.match(result, /data-project="new-blackbook"[\s\S]*?src="https:\/\/paul090515\.github\.io\/new-blackbook\/assets\/brand\.svg"/);
  assert.match(result, /data-project="new-blackbook"[\s\S]*?<svg class="line" viewBox="0 0 42 42"/);
  assert.match(result, /data-project="grok-bot-blackbook"[\s\S]*?<h2>Grok Bot 新标题<\/h2>/);
  assert.match(result, /class="brand-icon optional-brand-icon"/);
  assert.ok(result.includes('<b id="total">' + (base+2) + '</b>'));
  assert.equal(await update(result, [grok, nextBook]), result);
});
