import test from 'node:test';
import assert from 'node:assert/strict';
import { discovery } from './site-discovery.mjs';
import { searchSites } from './product-search.mjs';

const key = 'openrouter', home = 'https://openrouter.ai/';
const icon = 'https://openrouter.ai/icon.png', bytes = Buffer.from('icon fixture');
const encode = (data, type) => type === 'image/png' && data.equals(bytes) ? 'data:image/png;base64,fixture' : undefined;
const row = { title: 'OpenRouter', source: home };
const entity = { name: 'OpenRouter', id: 'Q140795851', homepage: home };
const page = Buffer.from('<title>OpenRouter</title><link rel="icon" href="/icon.png">');
const setup = ({brew = [], brands = [row], sites = [], entities = [entity], sources = [], onRead} = {}) =>
  discovery({
    directoryReader: async () => brew,
    bookSources: async () => sources,
    brandReader: async () => brands,
    websiteReader: async () => sites,
    entityReader: async () => entities,
    read: async url => onRead?.(url) ?? (url.pathname === '/'
      ? { status: 200, type: 'text/html', bytes: page }
      : { status: 200, type: 'image/png', bytes })
  });

test('registers a Homebrew miss when both independent sources and the site agree', async () => {
  const result = await setup()(key, '', encode);
  assert.equal(result.entry.name, 'OpenRouter');
  assert.equal(result.entry.homepage, home);
  assert.equal(result.entry.icon, icon);
  assert.equal(result.entry.wikidata, entity.id);
  assert.equal(result.entry.cask, undefined);
});

test('rejects source conflicts, book-site conflicts and an uncorroborated Wikidata result', async () => {
  const conflict = { ...row, source: 'https://another.example.org/' };
  assert.equal(await setup({ brands: [row, conflict] })(key, '', encode), undefined);
  assert.equal(await setup({ sources: ['another.example.org'] })(key, '', encode), undefined);
  assert.equal(await setup({ brands: [] })(key, '', encode), undefined);
});

test('accepts a Wikidata match confirmed by the book official-site link', async () => {
  const result = await setup({ brands: [], sources: ['openrouter.ai'] })(key, '', encode);
  assert.equal(result.entry.homepage, home);
  assert.equal(result.entry.wikidata, entity.id);
});

test('a named directory and matching brand work independently of Wikidata and can be reused', async () => {
  const sites = [{name:'OpenRouter',domain:'openrouter.ai'}];
  const result = await setup({sites,entities:[]})(key, '', encode);
  assert.equal(result.entry.twofa, 'openrouter.ai');
  assert.equal(result.entry.homepage, home);
  assert.equal(result.entry.wikidata, undefined);
  const reuse = setup({sites:[],brands:[],entities:[]});
  assert.deepEqual(await reuse(key,'',encode,result.entry), result);
  assert.equal(await reuse(key,'',encode,{...result.entry,homepage:'https://other.org/'}), undefined);
  assert.equal(await setup({sites,brands:[],entities:[]})(key,'',encode), undefined);
  assert.equal((await setup({sites,brands:[]})(key,'',encode)).entry.wikidata, entity.id);
});

test('a conflicting or malformed domain cannot be sent to the vendor or overridden by another source', async () => {
  for (const domain of ['elsewhere.org','10.0.0.1','x@openrouter.ai','openrouter.ai/path','openrouter.ai:81']) {
    const sites = [{name:'OpenRouter',domain}];
    assert.equal(await setup({sites,onRead:() => assert.fail('unexpected request')})(key,'',encode),undefined);
  }
});

test('a Wikidata outage cannot prevent two independent directories from agreeing', async t => {
  let loads = 0;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(options.credentials, 'omit');
    assert.equal(options.redirect, 'error');
    assert.equal(options.headers.Authorization, undefined);
    loads++;
    if (url === 'https://api.2fa.directory/v3/all.json') return Response.json([['OpenRouter',{domain:'openrouter.ai'}]]);
    assert.equal(new URL(url).hostname, 'raw.githubusercontent.com');
    return Response.json([row]);
  });
  const find = discovery({
    directoryReader:async () => [], bookSources:async () => [],
    entityReader:async () => assert.fail('unnecessary external search'),
    read:async url => url.pathname === '/' ? {status:200,type:'text/html',bytes:page} : {status:200,type:'image/png',bytes}
  });
  assert.equal((await find(key, '', encode)).entry.twofa, 'openrouter.ai');
  assert.equal((await find(key, '', encode)).entry.twofa, 'openrouter.ai');
  assert.equal(loads, 2);
});

test('does not use alternate sources to bypass an ambiguous Homebrew match', async () => {
  const brew = [
    { name: ['OpenRouter'], token: 'openrouter', homepage: home },
    { name: ['OpenRouter'], token: 'openrouter-alt', homepage: 'https://other.example.org/' }
  ];
  assert.equal(await setup({ brew })(key, '', encode), undefined);
});

test('rechecks a saved alternate source without querying catalogs again', async () => {
  const registered = { name: 'OpenRouter', homepage: home, icon, wikidata: entity.id };
  const result = await setup({ brands: [], entities: [] })(key, '', encode, registered);
  assert.equal(result.entry.wikidata, entity.id);
  assert.equal(result.entry.homepage, home);
});

test('a second active URL, an unrelated label or a malformed item never reaches the vendor', async () => {
  for (const extra of [
    {homepage:'https://elsewhere.org/'}, {homepage:'https://openrouter.ai/other'},
    {id:'Q99'}, {id:'invalid'}, {name:'OpenRouter Helper'}, {homepage:'https://127.0.0.1/'}
  ]) {
    const find = setup({entities:[entity, {...entity,...extra}], onRead:() => assert.fail('unexpected vendor request')});
    assert.equal(await find(key, '', encode), undefined);
  }
});

test('Wikidata reads exact labels and current official statements only, without credentials', async t => {
  const claim = (value, extra={}) => ({rank:'normal', mainsnak:{snaktype:'value', datatype:'url', datavalue:{value}}, ...extra});
  const item = {
    id:entity.id, labels:{mul:{value:entity.name}}, sitelinks:{enwiki:{title:entity.name}},
    claims:{P856:[claim(home), claim('https://old.org/', {qualifiers:{P582:[{}]}}),
      claim('https://retired.org/', {rank:'deprecated'})]}
  };
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const {hostname,searchParams} = new URL(url);
    assert.equal(hostname, 'www.wikidata.org');
    assert.equal(options.redirect, 'error');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.headers.Authorization, undefined);
    if (searchParams.get('action') === 'wbsearchentities') {
      assert.equal(searchParams.get('search'), 'OpenRouter');
      return Response.json({search:[{id:item.id,label:entity.name},{id:'Q88',label:'OpenRouter Extra'}]});
    }
    assert.equal(searchParams.get('ids'), item.id);
    return Response.json({entities:{[item.id]:item}});
  });
  assert.deepEqual(await searchSites(entity.name), [entity]);
  item.sitelinks = {};
  assert.deepEqual(await searchSites(entity.name), []);
});

test('query errors and incomplete results never become a vendor URL', async t => {
  let reply = {'search-continue':12,search:[{id:entity.id,label:entity.name}]};
  let requests = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    requests++;
    return Response.json(reply, {headers:{'Retry-After':'120'}});
  });
  assert.deepEqual(await searchSites(entity.name), []);
  reply = {error:{code:'maxlag'}};
  await assert.rejects(searchSites(entity.name), /unavailable/);
  assert.equal(requests, 2);
});

test('an unavailable search service is deferred for this sync without blocking other catalogs', async () => {
  let calls = 0;
  const find = discovery({
    directoryReader:async () => [], bookSources:async () => [],
    brandReader:async () => [row, {title:'First',source:'https://first.org/'}, {title:'Second',source:'https://second.org/'}],
    websiteReader:async () => [{name:'OpenRouter',domain:'openrouter.ai'}],
    entityReader:async () => { calls++; throw Error('maxlag'); },
    read:async url => url.pathname === '/' ? {status:200,type:'text/html',bytes:page} : {status:200,type:'image/png',bytes}
  });
  await assert.rejects(find('first','',encode), /maxlag/);
  assert.equal(await find('second','',encode), undefined);
  assert.equal((await find(key,'',encode)).entry.twofa, 'openrouter.ai');
  assert.equal(calls, 1);
});

test('only an identified page without an icon declaration can use the default favicon', async () => {
  const seen = [];
  const find = setup({onRead:url => {
    seen.push(url.href);
    if (url.pathname === '/') return {status:200,type:'text/html',bytes:Buffer.from('<title>OpenRouter</title>')};
  }});
  const result = await find(key, '', encode);
  assert.equal(result.entry.icon, home + 'favicon.ico');
  assert.deepEqual(seen, [home, home + 'favicon.ico']);
});
