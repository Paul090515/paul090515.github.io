import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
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

test('A new project is searchable, escaped and stable across syncs; manual cards never change', async t => {
  const list = [repo('chatgpt-blackbook'), repo('new-guide', {description:'测评 <img src=x> {{example}}'})];
  let requests = 0;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    requests++;
    assert.equal(url, 'https://paul090515.github.io/new-guide/');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.headers, undefined);
    return page('网页开发 &amp; 实践');
  });
  const first = await update(original, list);
  assert.equal(count(first, /data-project="/g), base + 1);
  assert.ok(first.includes('<b id="total">' + (base+1) + '</b>'));
  assert.match(first, /data-project="new-guide" data-group="dev"/);
  assert.match(first, /网页开发 &#38; 实践/);
  assert.doesNotMatch(first, /<img src=x>|\{\{example\}\}/);
  assert.equal(first.split('<!-- auto:end -->')[1], original.split('<!-- auto:end -->')[1]);
  assert.equal(await update(first, list), first);
  assert.equal(requests, 1);
  const removed = await update(first, []);
  assert.equal(removed, await update(original, []));
});

test('Broken links and attachments are skipped independently; failed API reads never replace the shelf', async t => {
  t.mock.method(globalThis, 'fetch', async url => {
    if (url.endsWith('/missing/')) return new Response('Not found', {status:404});
    if (url.endsWith('/download/')) return new Response('download', {headers:{'content-type':'text/html','content-disposition':'attachment'}});
    if (url.endsWith('/file/')) return new Response('pdf',{headers:{'content-type':'application/pdf'}});
    if (url.endsWith('/ready/')) return page('展览记录');
    return new Response('try later', {status:503});
  });
  await assert.rejects(repositories(), /503/);
  const result = await update(original, ['missing','file','download','ready'].map(name => repo(name)));
  assert.equal(count(result,/data-auto data-project=/g),1);
  assert.match(result,/data-project="ready" data-group="other"/);
  assert.match(result,/data-filter="other" aria-pressed="false">其他<small>1/);
});
