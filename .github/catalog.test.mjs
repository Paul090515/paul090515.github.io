import test from 'node:test';
import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import { embeddedIcon, repositories } from '../assets/catalog.mjs';
import { update } from './sync.mjs';
import { cacheOfficialIcons, product } from './official-icons.mjs';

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
  assert.deepEqual(numbersOf(removed), numbersOf(first));
  assert.equal(removed.split('<body>')[1], (await update(original, [])).split('<body>')[1]);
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
  const others = count(original, /data-group="other"/g) + 1;
  assert.ok(result.includes('data-filter="other" aria-pressed="false">其他<small>' + others + '</small>'));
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
  const untouched = source => source.split('<!-- auto:end -->')[1]
    .replace(/<a class="item" data-project="kimi-blackbook"[\s\S]*?<\/a>/, '');
  assert.equal(untouched(first), untouched(original));
  assert.match(find(first, 'kimi-blackbook'), /<span>10<\/span>[\s\S]*assets\/brands\/kimi-blackbook\.svg/);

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
  assert.match(find(result, grok.name), /cover black[\s\S]*<span>13<\/span>[\s\S]*assets\/brands\/grok-bot-blackbook\.svg/);
  assert.equal(count(result, /data-auto data-project="new-blackbook"/g), 1);
  assert.match(result, /data-project="new-blackbook"[\s\S]*?src="https:\/\/paul090515\.github\.io\/new-blackbook\/assets\/brand\.svg"/);
  assert.match(result, /data-project="new-blackbook"[\s\S]*?<svg class="line" viewBox="0 0 42 42"/);
  assert.match(result, /data-project="grok-bot-blackbook"[\s\S]*?<h2>Grok Bot 新标题<\/h2>/);
  assert.match(result, /class="brand-icon optional-brand-icon"/);
  assert.ok(result.includes('<b id="total">' + (base+2) + '</b>'));
  assert.equal(await update(result, [grok, nextBook]), result);
});

const find = (source, name) => source.split('data-project="' + name + '"')[1]?.split('</a>')[0];
const numbersOf = source => JSON.parse(source.match(/id="shelf-numbers"[^>]*>([^<]+)/)[1]);
const nextNumber = Math.max(...Object.values(numbersOf(original))) + 1;
const withHead = (title, tags) => new Response('<head><title>' + title + '</title>' + tags + '</head>', {
  headers: { 'content-type': 'text/html' }
});

test('New books get stable numbers by creation time, including after hiding and restoring a project', async t => {
  const first = repo('aurora-blackbook', { id: 111, created_at: '2026-01-01', description: '代码开发' });
  const second = repo('mint-bluebook', { id: 112, created_at: '2026-02-01', topics: ['shelf-office'] });
  const tool = repo('plugin', { id: 110, created_at: '2025-01-01', topics: ['shelf-tools'] });
  t.mock.method(globalThis, 'fetch', async url => {
    if (url.includes('aurora')) {
      await new Promise(resolve => setTimeout(resolve, 8));
      return page('极光使用说明黑皮书');
    }
    if (url.includes('mint')) return page('薄荷使用蓝皮书');
    if (url.includes('plugin')) return page('桌面插件');
    return page('新书使用说明绿皮书');
  });
  const added = await update(original, [second, tool, first, first]);
  assert.equal(count(added, /data-project="aurora-blackbook"/g), 1);
  assert.match(find(added, first.name), /data-group="dev"[\s\S]*cover black/);
  assert.match(find(added, second.name), /data-group="office"[\s\S]*cover azure/);
  assert.ok(find(added, first.name).includes('<span>' + nextNumber + '</span>'));
  assert.ok(find(added, second.name).includes('<span>' + (nextNumber + 1) + '</span>'));
  assert.doesNotMatch(find(added, tool.name), /<span>\d+<\/span>/);
  assert.equal(await update(added, [first, tool, second]), added);
  const third = repo('new-guide', { id: 113, created_at: '2026-03-01' });
  const hidden = await update(added, [first, third]);
  assert.equal(find(hidden, second.name), undefined);
  assert.ok(find(hidden, third.name).includes('<span>' + (nextNumber + 2) + '</span>'));
  const restored = await update(hidden, [second, third, first]);
  assert.equal(find(restored, second.name), find(added, second.name));
  const renamed = await update(restored, [{ ...second, name: 'mint-edition' }, third, first]);
  assert.ok(find(renamed, 'mint-edition').includes('<span>' + (nextNumber + 1) + '</span>'));
  assert.equal(new Set(Object.values(numbersOf(renamed))).size, Object.keys(numbersOf(renamed)).length);
});

test('Changes refresh the cover, category, brand and search label without renumbering', async t => {
  const kimi = repo('kimi-blackbook', {topics:['shelf-dev'], description:'更新后的开发手册'});
  const newBook = repo('old-bluebook', { description:'资料整理' });
  let title = '新版白皮书';
  let tags = '<meta content="office" name="shelf-category"><meta name="shelf-icon" content="./images/edition.png">';
  t.mock.method(globalThis, 'fetch', async url => url.includes('kimi')
    ? withHead('Kimi 使用说明橙皮书', '<meta name="shelf-icon" content="images/kimi.svg">')
    : withHead(title, tags));
  const added = await update(original, [kimi, newBook]);
  const card = find(added, kimi.name);
  assert.match(card, /data-group="dev" data-terms="[^"]*编程开发"/);
  assert.doesNotMatch(card, /对话与研究/);
  assert.match(card, /cover orange[\s\S]*<span>10<\/span>/);
  assert.match(card, /data-brand="https:\/\/paul090515\.github\.io\/kimi-blackbook\/images\/kimi.svg"/);
  assert.match(card, /更新后的开发手册/);
  assert.match(find(added, newBook.name), /data-group="office"[\s\S]*cover ivory[\s\S]*\/images\/edition.png/);
  title = '新版办公黑皮书';
  tags = '<meta name="shelf-color" content="purple"><meta name="shelf-category" content="talk"><link rel="icon" href="app.webp">';
  const changed = await update(added, [kimi, newBook]);
  assert.match(find(changed, newBook.name), /data-group="talk" data-terms="对话与研究"[\s\S]*cover purple[\s\S]*\/app.webp/);
  assert.deepEqual(numbersOf(added), numbersOf(changed));
  assert.equal(await update(changed, [kimi, newBook]), changed);
  tags = '';
  const cleared = await update(changed, [kimi, newBook]);
  assert.match(find(cleared, newBook.name), /data-group="office"[\s\S]*cover black[\s\S]*\/assets\/brand.svg/);
});

test('Unsafe paths, fake tags, invalid categories and color values cannot enter the catalog', async t => {
  let icon;
  t.mock.method(globalThis, 'fetch', async () => withHead('开发红皮书',
    '<meta name="shelf-category" content="__proto__"><meta name="shelf-color" content="constructor">' +
    '<script>const x = \'<meta name="shelf-category" content="talk">\'</script>' +
    '<!-- <meta name="shelf-icon" content="wrong.svg"> -->' +
    '<meta name="shelf-icon" content="' + icon + '">'));
  for (icon of ['../bad.svg', '//untrusted.example/a.png', 'javascript:foo', 'a%2f..%2fb.png', 'example.html']) {
    const result = await update(original, [repo('demo')]);
    assert.match(find(result, 'demo'), /data-group="dev"[\s\S]*cover red[\s\S]*\/demo\/assets\/brand.svg/);
    assert.ok(!result.includes(icon));
  }
});

test('Mixed product titles and worked examples keep the correct primary subject', async t => {
  const cases = [
    ['orca-blackbook', 'Orca 使用说明黑皮书 · 多 Agent 协作', 'dev', 'black', '14'],
    ['chatgpt-blackbook', 'Open AI白皮书 · ChatGPT 与 Codex 使用指南', 'talk', 'ivory', '01'],
    ['desktop-pet', 'Codex Pets 桌面宠物素材包', 'tools', 'pet', '11'],
    ['deepseek-bluebook', 'DeepSeek 使用说明蓝皮书', 'talk', '(blue|azure)', '07'],
    ['workbuddy-greenbook', 'WorkBuddy 使用说明绿皮书', 'office', '(mint|green)', '05']
  ];
  t.mock.method(globalThis, 'fetch', async url => page(cases.find(([name]) => url.includes('/' + name + '/'))[1]));
  const result = await update(html, cases.map(([name]) => repo(name, {description:'提供 API 与办公协作示例'})));
  for (const [name, , group, color, number] of cases) {
    const card = find(result, name);
    assert.ok(card.includes('data-group="' + group + '"'));
    assert.match(card, new RegExp('class="cover ' + color + '"'));
    assert.ok(card.includes('<span>' + number + '</span>'));
  }
});

test('A restored title keeps its number and a local brand backup, including an explicit standard path', async t => {
  t.mock.method(globalThis, 'fetch', async () => withHead('Orca 使用说明黑皮书',
    '<meta name="shelf-icon" content="assets/brand.svg">'));
  const orca = repo('orca-blackbook');
  const restored = await update(original, [orca]);
  const card = find(restored, orca.name);
  assert.match(card, /<span>14<\/span>[\s\S]*src="assets\/brands\/orca-blackbook.svg"/);
  assert.match(card, /data-brand="https:\/\/paul090515.github.io\/orca-blackbook\/assets\/brand.svg"/);
  assert.equal(await update(restored, [orca]), restored);
  await assert.rejects(update(original.replace('"orca-blackbook":14', '"orca-blackbook":13'), []),
    /Invalid or duplicate shelf numbers/);
});

const reader = (title, head = '', body = '') => new Response(
  '<html><head><title>' + title + '</title>' + head + '</head><body>' + body + '</body></html>',
  {headers: {'content-type': 'text/html; charset=utf-8'}}
);

test('Recognizes new books and existing products without shelf settings', async t => {
  const pages = {
    'muse-whitepaper': ['Muse 使用白皮书 · 从第一条消息到一份可执行的活动计划',
      '<link rel="icon" href="favicon.ico">', '<img class="product-brand-icon" src="./images/muse.png">'],
    'mira-whitepaper': ['Mira 使用白皮书 1.0 · 从第一次提问到两位助手协作交稿'],
    'aurora-guide': ['Project guide', '',
      '<img src="unrelated-photo.jpg"><h1>Aurora <span>蓝皮书</span></h1>' +
      '<p>办公文档协作</p><img class="cover-product-logo" src="./images/aurora-logo.png">'],
    'unknown-product': ['Product notes', '<meta name="theme-color" content="#2563eb">' +
      '<meta name="description" content="A task and research assistant">'],
    'clover-book': ['Clover 办公绿皮书', '<link rel="shortcut icon" href="favicon.ico">'],
    'orchid': ['Orchid 黑皮书', '<meta name="theme-color" content="#fff"><meta property="og:description" content="代码调试">' +
      '<link rel="apple-touch-icon" href="/orchid/apple.png?v=1">'],
    'cedar': ['', '<meta name="theme-color" content="#f80">', '<h1>松木录屏指南</h1>']
  };
  t.mock.method(globalThis, 'fetch', async url => reader(...pages[new URL(url).pathname.split('/')[1]]));
  const books = Object.keys(pages).map((name, i) => repo(name, { id: 301 + i }));
  const first = await update(original, books);
  for (const [name, group, color, logo] of [
    ['muse-whitepaper', 'talk', 'ivory', 'images/muse.png'],
    ['mira-whitepaper', 'dev', 'ivory', 'assets/brand.svg'],
    ['aurora-guide', 'office', 'azure', 'images/aurora-logo.png'],
    ['unknown-product', 'talk', 'azure', 'assets/brand.svg'],
    ['clover-book', 'office', 'green', 'favicon.ico'],
    ['orchid', 'dev', 'black', 'apple.png'],
    ['cedar', 'tools', 'orange', 'assets/brand.svg']
  ]) {
    const card = find(first, name);
    assert.ok(card.includes('data-group="' + group + '"'), name);
    assert.ok(card.includes('class="cover ' + color + '"'), name);
    assert.ok(card.includes('src="https://paul090515.github.io/' + name + '/' + logo + '"'), name);
  }
  assert.doesNotMatch(first, /unrelated-photo.jpg/);
  assert.equal(await update(first, books), first);
});

test('Ignore unrelated photos, markup inside scripts and links outside the book', async t => {
  let path;
  t.mock.method(globalThis, 'fetch', async () => reader('指南', '<meta property="og:image" content="photos/banner.png">',
    '<!-- <img class="logo" src="wrong.svg"> --><script>"<img class=logo src=wrong.svg>"</script>' +
    '<img src="example.jpg"><img class="product-brand-icon" src="' + path + '">'));
  for (path of ['https://outside.example/logo.svg','../logo.svg','/another-book/logo.png','data:text/html;base64,AAAA']) {
    const source = await update(original, [repo('demo')]);
    assert.ok(find(source, 'demo').includes('/demo/assets/brand.svg'));
    assert.doesNotMatch(source, /wrong\.svg|banner\.png|example\.jpg|outside\.example|another-book|data:text\/html/);
  }
});

test('An inline icon stays out of static markup and can be recovered separately without credentials', async t => {
  const url = 'https://paul090515.github.io/one-file/';
  const data = 'data:image/png;base64,' + 'AAAA'.repeat(5000);
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async (target, options) => {
    calls++;
    assert.equal(options.credentials, 'omit');
    assert.equal(options.headers.Authorization, undefined);
    assert.equal(options.redirect, 'error');
    if (target.endsWith('shelf=icon')) assert.equal(options.headers.Range, 'bytes=0-262143');
    return reader('单文件蓝皮书', '<link rel="icon" href="' + data + '">');
  });
  const source = await update(original, [repo('one-file')]);
  assert.ok(!source.includes(data));
  assert.equal(await embeddedIcon(url), data);
  assert.equal(await embeddedIcon('https://outside.example/one-file/'), undefined);
  assert.equal(calls, 2);
});

test('Only an unambiguous primary book title identifies an official source', () => {
  for (const [title, id] of [
    ['Muse 使用白皮书 1.0 · Mira 协作', 'muse'], ['Mira 使用白皮书 2.0', 'mira'],
    ['千问办公绿皮书', 'qwenwork'], ['豆包工作 使用说明白皮书', 'doubaowork'],
    ['Claude Code 使用说明橙皮书', 'claudecode'], ['Google Gemini 用户指南', 'gemini']
  ]) assert.equal(product(title), id);
  for (const name of ['MuseScore 白皮书', 'Mira 与 Muse', '新书 · 如何使用 Notion', 'constructor', '未知应用']) {
    assert.equal(product(name), undefined);
  }
});

test('The scheduled job obtains a missing icon once and retains a local copy without changing the book', async t => {
  const png = await readFile(new URL('../assets/brands/qianwen-office-greenbook.png', import.meta.url));
  let title = '千问办公绿皮书', local = false, remote = 0;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(options.credentials, 'omit');
    assert.equal(options.headers?.Authorization, undefined);
    assert.equal(options.redirect, 'error');
    if (url.startsWith('https://paul090515.github.io/')) {
      if (url.includes('?shelf=')) return page(title);
      if (local && url.endsWith('/brand.png')) return new Response(png, {headers:{'content-type':'image/png'}});
      return new Response('', {status:404});
    }
    assert.equal(new URL(url).hostname, 'img.alicdn.com');
    remote++;
    return new Response(png, {headers:{'content-type':'image/png'}});
  });
  const books = [repo('example-handbook', {id: 581})];
  const base = await update(original, books);
  local = true;
  assert.equal(await cacheOfficialIcons(base), base);
  assert.equal(remote, 0);
  local = false;
  const cached = await cacheOfficialIcons(base);
  assert.match(find(cached, books[0].name), /data-product="qwenwork" data-official="data:image\/png;base64,/);
  assert.doesNotMatch(cached, /img\.alicdn\.com/);
  assert.equal(await cacheOfficialIcons(await update(cached, books)), cached);
  assert.equal(remote, 1);
  assert.deepEqual(numbersOf(base), numbersOf(cached));
  title = '另外一款产品白皮书';
  const renamed = await cacheOfficialIcons(await update(cached, books));
  assert.doesNotMatch(find(renamed, books[0].name), /data-official|data-product=/);
  assert.equal(remote, 1);
});

test('Embedded book art, HTML responses, oversized downloads and outages never create a wrong official icon', async t => {
  let embedded = true, reply, calls = 0;
  t.mock.method(globalThis, 'fetch', async url => {
    if (url.startsWith('https://paul090515.github.io/')) {
      if (url.includes('?shelf=')) return withHead('Muse 使用白皮书',
        embedded ? '<link rel="icon" href="data:image/png;base64,AAAA">' : '');
      return new Response('missing', {status:404});
    }
    assert.equal(url,'https://muse.ai/favicon.ico');
    calls++;
    return reply();
  });
  const fixture = await update(original, [repo('new-muse-edition', {id: 593})]);
  assert.equal(await cacheOfficialIcons(fixture),fixture);
  assert.equal(calls,0);
  embedded = false;
  for (reply of [
    () => new Response('blocked', {status:403}),
    () => new Response('<html>login</html>', {headers:{'content-type':'image/png'}}),
    () => new Response(new Uint8Array(262145), {headers:{'content-type':'image/x-icon'}}),
    () => new Response('<svg></svg>', {headers:{'content-type':'image/svg+xml'}}),
    () => { throw Error('network unavailable'); }
  ]) assert.equal(await cacheOfficialIcons(fixture),fixture);
  assert.equal(calls,5);
});
