import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { cacheOfficialIcons, encodeIcon } from './official-icons.mjs';
import { discovery, publicAddress } from './site-discovery.mjs';

const png = Buffer.from('valid png fixture');
const cask = (name, homepage, token = name.toLowerCase()) => ({name:[name], homepage, token});
const html = (title, icon='/icon.png') => Buffer.from(`<html><head><title>${title}</title><link rel="icon" href="${icon}"></head></html>`);
const setup = (rows, opts={}) => discovery({
  directoryReader: async () => rows,
  brandReader: async () => [],
  websiteReader: async () => [],
  bookSources: async () => [],
  read: async url => url.pathname === '/' ? {status:200,type:'text/html',bytes:html('Obsidian - Notes')} : {status:200,type:'image/png',bytes:png},
  ...opts
});
const encode = (bytes, type) => type === 'image/png' && bytes.equals(png) ? 'data:image/png;base64,fixture' : undefined;

test('accepts a unique cask after checking the site title and icon', async () => {
  const readUrls=[];
  const find=setup([cask('Obsidian','https://obsidian.md/')], {
    read: async url => {readUrls.push(url.href);return url.pathname==='/'
      ? {status:200,type:'text/html',bytes:html('Obsidian - Notes')}
      : {status:200,type:'image/png',bytes:png};}
  });
  assert.deepEqual(await find('obsidian','https://paul090515.github.io/obsidian/',encode), {
    image:'data:image/png;base64,fixture',
    entry:{name:'Obsidian',cask:'obsidian',homepage:'https://obsidian.md/',icon:'https://obsidian.md/icon.png'}
  });
  assert.deepEqual(readUrls,['https://obsidian.md/','https://obsidian.md/icon.png']);
});

test('reuses one public directory and accepts same-site www redirects', async () => {
  let directories=0;
  const find=discovery({
    directoryReader:async()=>{directories++;return [cask('Raycast','https://raycast.com/')];},
    bookSources:async()=>['raycast.com'],
    read:async url=>url.hostname==='raycast.com'?{status:308,location:'https://www.raycast.com/',type:'text/html'}
      :url.pathname==='/'?{status:200,type:'text/html',bytes:html('Raycast - Launcher')}
      :{status:200,type:'image/png',bytes:png}
  });
  assert.ok(await find('raycast','https://owner.github.io/raycast/',encode));
  assert.ok(await find('raycast','https://owner.github.io/raycast/',encode));
  assert.equal(directories,1);
});

test('rejects ambiguous directory records and a conflicting book reference', async () => {
  let reads=0;
  const find=setup([cask('Same','https://one.example.org/'),cask('Same','https://two.example.net/')],
    {read:async()=>{reads++;return {status:200,type:'text/html',bytes:html('Same')}}});
  assert.equal(await find('same','https://owner.github.io/same/',encode),undefined);
  const conflict=setup([cask('Obsidian','https://obsidian.md/')], {bookSources:async()=>['other.example.net']});
  assert.equal(await conflict('obsidian','https://owner.github.io/obsidian/',encode),undefined);
  assert.equal(reads,0);
});

test('rejects title mismatches, cross-site icons, unsafe redirects and non-HTTPS homes', async () => {
  const mismatch=setup([cask('Obsidian','https://obsidian.md/')],
    {read:async()=>({status:200,type:'text/html',bytes:html('Something Else')})});
  assert.equal(await mismatch('obsidian','https://owner.github.io/obsidian/',encode),undefined);
  const foreign=setup([cask('Obsidian','https://obsidian.md/')],
    {read:async url=>url.pathname==='/'?{status:200,type:'text/html',bytes:html('Obsidian','https://attacker.example.net/logo.png')}
      :{status:200,type:'image/png',bytes:png}});
  assert.equal(await foreign('obsidian','https://owner.github.io/obsidian/',encode),undefined);
  const redirect=setup([cask('Obsidian','http://obsidian.md/')]);
  assert.equal(await redirect('obsidian','https://owner.github.io/obsidian/',encode),undefined);
  const unsafe=setup([cask('Obsidian','https://obsidian.md/')], {
    read:async()=>({status:302,location:'https://other.example.net/',type:'text/html'})});
  assert.equal(await unsafe('obsidian','https://owner.github.io/obsidian/',encode),undefined);
});

test('allows public IPv4 addresses and blocks local and reserved ranges', () => {
  for (const ip of ['8.8.8.8','1.1.1.1']) assert.equal(publicAddress(ip),true,ip);
  for (const ip of ['127.0.0.1','10.0.0.1','172.16.0.1','192.168.1.1','169.254.1.1','198.18.0.1','::1','localhost']) {
    assert.equal(publicAddress(ip),false,ip);
  }
});

test('rejects invalid records, shared hosting or ambiguity within one domain', async () => {
  const row = cask('Obsidian', 'https://obsidian.md/');
  const find = setup([row]);
  assert.equal(await find('obsidian', '', encode, {homepage:'https://previous.org/'}), undefined);
  for (const rows of [
    [cask('Obsidian', 'https://obsidian.github.io/')],
    [row, cask('Obsidian', 'https://obsidian.md/another/')],
    [cask('Obsidian', 'https://obsidian.md:8080/')],
    [cask('Obsidian', 'https://10.0.0.1/')],
    [{...row, disabled:true}]
  ]) assert.equal(await setup(rows)('obsidian', '', encode), undefined);
  assert.ok(await setup([row, {...row,token:'obsidian@beta'}])('obsidian', '', encode));
});

test('another book reuses the saved domain without a directory query or a silent domain change', async () => {
  const entry = {name:'Obsidian', cask:'obsidian', homepage:'https://obsidian.md/', icon:'https://obsidian.md/icon.png'};
  const options = {directoryReader:async () => assert.fail('unexpected directory lookup')};
  const find = setup([], options);
  assert.deepEqual((await find('obsidian', '', encode, entry)).entry, entry);
  const conflict = setup([], {...options, bookSources:async () => ['another.org']});
  assert.equal(await conflict('obsidian', '', encode, entry), undefined);
  const redirect = setup([], {...options, read:async () => ({status:301,location:'https://another.org/'})});
  assert.equal(await redirect('obsidian', '', encode, entry), undefined);
});

test('only a verified image registers a new product, and a repeat sync reuses both entries', async t => {
  const root = 'https://paul090515.github.io/example-book/';
  const card = '<a class="item" data-auto data-project="example-book"><img class="brand-icon optional-brand-icon" src="' +
    root + 'assets/brand.svg"><h2>钉钉使用说明书</h2></a>';
  const registry = {};
  const image = await readFile(new URL('../assets/brands/qianwen-office-greenbook.png', import.meta.url));
  let valid = false, calls = 0, source = 'https://www.dingtalk.com/';
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.ok(url.startsWith(root));
    assert.equal(options.credentials, 'omit');
    assert.equal(options.headers?.Authorization, undefined);
    if (url.endsWith('sources.json')) return Response.json([{label:'钉钉官网', url:source}]);
    if (url.includes('?shelf=')) return new Response('<title>钉钉使用白皮书</title>', {headers:{'Content-Type':'text/html'}});
    return new Response('', {status:404});
  });
  const find = discovery({
    directoryReader: async () => [{token:'dingtalk', name:['DingTalk','钉钉'], homepage:'https://www.dingtalk.com/'}],
    read: async url => {
      calls++;
      return url.pathname === '/' ? {status:200, type:'text/html', bytes:html('钉钉')}
        : {status:200, type:'image/png', bytes:valid ? image : Buffer.from('<html>')};
    }
  });
  assert.equal(await cacheOfficialIcons(card, registry, find), card);
  assert.deepEqual(registry, {});
  assert.equal(calls, 2);
  valid = true;
  source = 'https://different.org/';
  assert.equal(await cacheOfficialIcons(card, registry, find), card);
  assert.deepEqual(registry, {});
  assert.equal(calls, 2);
  source = 'https://dingtalk.com/';
  const result = await cacheOfficialIcons(card, registry, find);
  assert.match(result, /data-product="auto-[a-f0-9]+" data-official="data:image\/png;base64,/);
  assert.deepEqual(registry['钉钉'], {name:'钉钉', cask:'dingtalk', homepage:'https://www.dingtalk.com/', icon:'https://www.dingtalk.com/icon.png'});
  assert.equal(await cacheOfficialIcons(result, JSON.parse(JSON.stringify(registry)), find), result);
  assert.equal(calls, 4);
});

// Opt-in network test. No book is created and no result is written to the shelf.
if (process.env.CHECK_SITES === 'true') test('live directory and vendor icons', {timeout:150000}, async () => {
  const find = discovery({bookSources:async () => []});
  let checked = 0, alternate = 0;
  for (const key of ['obsidian', 'raycast', 'typora', 'zed', 'openrouter', 'excalidraw', 'kaggle', 'huggingface', 'elevenlabs']) {
    try {
      const result = await find(key, '', encodeIcon);
      if (!result) continue;
      console.log('Verified site', result.entry.name, result.entry.wikidata || result.entry.twofa || result.entry.cask, result.entry.homepage, result.entry.icon);
      if (result.entry.wikidata || result.entry.twofa) alternate++;
      checked++;
    } catch (error) {
      console.warn('Site check unavailable', key, error.message);
    }
  }
  assert.ok(checked > alternate, 'No Homebrew icons received');
  assert.ok(alternate > 0, 'No independently confirmed non-Homebrew icons received');
});
