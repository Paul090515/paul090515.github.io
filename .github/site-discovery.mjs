// Only the Node sync job contacts a new publisher. Readers receive a
// local icon, and neither a book link nor a guessed domain is a fetch target.
import { lookup } from 'node:dns/promises';
import { get } from 'node:https';
import { BlockList, isIPv4 } from 'node:net';
import { brandDirectory, keyOf, readJSON, searchSites, websiteDirectory } from './product-search.mjs';

const directory = 'https://formulae.brew.sh/api/cask.json';
const hostKey = url => url.hostname.replace(/^www\./, '');
const ranges = new BlockList();
for (const [address, bits] of [
  ['0.0.0.0',8], ['10.0.0.0',8], ['100.64.0.0',10], ['127.0.0.0',8],
  ['169.254.0.0',16], ['172.16.0.0',12], ['192.0.0.0',24], ['192.0.2.0',24],
  ['192.88.99.0',24], ['192.168.0.0',16], ['198.18.0.0',15], ['198.51.100.0',24],
  ['203.0.113.0',24], ['224.0.0.0',3]
]) ranges.addSubnet(address, bits);

export const publicAddress = ip => isIPv4(ip) && !ranges.check(ip);

function site(value) {
  let u;
  try { u = new URL(value); } catch { return; }
  if (u.protocol !== 'https:' || u.username || u.password || u.port || u.hash ||
      !/^(?:[a-z0-9][a-z0-9-]*\.)+[a-z]{2,24}$/.test(u.hostname) || u.hostname.includes('xn--') ||
      /(?:^|\.)(?:github\.io|github\.com|pages\.dev|vercel\.app|netlify\.app|web\.app|blogspot\.com)$/.test(u.hostname) ||
      /\.(?:localhost|internal|local|test|invalid|example|onion|home|arpa)$/.test(u.hostname)) return;
  return u;
}

// Connect to the checked address without a second DNS lookup. Keep normal
// certificate verification and SNI for the original hostname.
async function request(url, limit) {
  const addresses = await lookup(url.hostname, {family: 4, all: true});
  if (!addresses.length || addresses.some(a => !publicAddress(a.address))) throw Error('Non-public destination');
  const response = await new Promise((resolve, reject) => {
    get(url, {
      agent: false, family: 4, signal: AbortSignal.timeout(8000),
      lookup: (_host, _opts, cb) => cb(null, addresses[0].address, 4),
      headers: { 'Accept-Encoding': 'identity', 'User-Agent': 'Paul-AI-Bookshelf/1.0' }
    }, resolve).on('error', reject);
  });
  const result = {status: response.statusCode, location: response.headers.location,
    type: (response.headers['content-type'] || '').split(';')[0].trim().toLowerCase()};
  if (result.status !== 200) {
    response.destroy();
    return result;
  }
  const parts = [];
  let size = 0;
  for await (const chunk of response) {
    parts.push(chunk.subarray(0, limit + 1 - size));
    size += chunk.length;
    if (size > limit) break;
  }
  result.bytes = Buffer.concat(parts);
  return result;
}

async function catalog() {
  // One shared public catalog per sync, fetched only for an unknown product.
  const res = await fetch(directory, {
    credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(45000)
  });
  if (!res.ok || !res.body) throw Error('Software directory unavailable');
  const entries = await readJSON(res, 48 * 1024 * 1024);
  return entries.filter(r => !r.disabled && !r.deprecated && Array.isArray(r.name))
    .map(({name, token, homepage}) => ({name, token, homepage}));
}

// Only a genuinely absent product can start a second search. A conflicting
// or invalid Homebrew entry must not be bypassed through another channel.
function candidate(records, key) {
  let found;
  for (const row of records) {
    if (row.disabled || row.deprecated || !Array.isArray(row.name)) continue;
    const name = row.name.find(n => typeof n === 'string' && keyOf(n) === key);
    if (!name) continue;
    const home = site(row.homepage);
    if (!home || home.search || typeof row.token !== 'string' || !/^[a-z0-9@.+-]+$/.test(row.token)) return null;
    if (found && (hostKey(found.home) !== hostKey(home) ||
        found.home.pathname.replace(/\/$/, '') !== home.pathname.replace(/\/$/, ''))) return null;
    if (!found) found = {home, name, source:{cask:row.token}, names:row.name};
  }
  return found;
}

// A reference in the book can veto a mismatch or confirm a different brand
// domain. Never follow the reference itself, including arbitrary redirects.
async function references(root) {
  const r = await fetch(root + 'sources.json', {
    credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(6000)
  });
  if (r.status === 404 || r.status === 410 || r.ok && !/application\/json/i.test(r.headers.get('content-type') || '')) {
    await r.body?.cancel();
    return [];
  }
  const rows = await readJSON(r, 256 * 1024);
  return Array.isArray(rows) ? rows.filter(r => /官网|官方网站|官方主页|official (?:web)?site/i.test(r?.label))
    .map(r => hostKey(site(r.url) || {hostname: ''})) : [];
}

function inspect(html, home, key) {
  const head = html.replace(/<!--[\s\S]*?(?:-->|$)|<(script|style|template|noscript)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi, '')
    .split(/<\/head>|<body\b/i, 1)[0];
  const title = head.match(/<title\b[^>]*>([^<]{1,450})<\/title>/i)?.[1] || '';
  const labels = title.split(/\s+[-–—·]\s+|[|｜:：]/);
  const icons = [];
  let declared = false;
  for (const [tag] of head.matchAll(/<(?:meta|link)\s[^>]{1,1500}>/gi)) {
    const a = Object.fromEntries([...tag.matchAll(/\s([\w-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g)]
      .map(([, name, x, y, z]) => [name.toLowerCase(), (x ?? y ?? z).trim()]));
    if (/^(?:og:site_name|application-name)$/i.test(a.name || a.property) && a.content) labels.push(a.content);
    if (!/^<link/i.test(tag) || !/(?:^|\s)(icon|apple-touch-icon(?:-precomposed)?)(?:$|\s)/i.test(a.rel) || !a.href) continue;
    declared = true;
    let icon;
    try { icon = site(new URL(a.href, home).href); } catch { continue; }
    if (icon?.origin !== home.origin || !/\.(?:ico|png)$/i.test(icon.pathname)) continue;
    // Cache a public, stable file path without analytics or signed parameters.
    icon.search = '';
    icons.push({icon, score: (/\.png$/i.test(icon.pathname) ? 1000 : 0) + Math.min(256, parseInt(a.sizes, 10) || 0)});
  }
  if (!labels.some(label => keyOf(label) === key)) return [];
  if (!declared) return [new URL('/favicon.ico', home).href];
  return [...new Set(icons.sort((a,b) => b.score - a.score).map(i => i.icon.href))].slice(0, 3);
}

function wikiMatch(row, key) {
  if (typeof row?.name !== 'string' || keyOf(row.name) !== key || !/^Q[1-9]\d*$/.test(row.id)) return;
  const home = site(row.homepage);
  if (!home || home.search) return;
  return {name:row.name, names:[row.name], home, source:{wikidata:row.id}};
}

function websiteMatch(name, domain, key, homepage) {
  if (typeof name !== 'string' || keyOf(name) !== key || typeof domain !== 'string' ||
      !/^[a-z0-9.-]+$/.test(domain)) return;
  const listed = site('https://' + domain + '/');
  const home = homepage === undefined ? listed : site(homepage);
  if (!listed || !home || home.search || hostKey(listed) !== hostKey(home)) return;
  return {name, names:[name], home, source:{twofa:domain}};
}

// Look up public catalogs locally first. A brand link or a book reference
// can confirm a directory host, but never becomes the destination itself.
async function alternate(key, links, brands, websites, entityReader) {
  const rows = brands.filter(b => typeof b?.title === 'string' && keyOf(b.title) === key);
  const entries = websites.filter(w => typeof w?.name === 'string' && keyOf(w.name) === key);
  if (rows.length > 1 || entries.length > 1) return;
  const brand = rows[0];
  const hosts = new Set(links);
  for (const value of [brand?.source, brand?.guidelines]) {
    const url = value && site(value);
    if (url) hosts.add(hostKey(url));
  }
  if (hosts.size > 1 || hosts.has('')) return;
  if (entries.length) {
    const {name, domain} = entries[0];
    const listed = websiteMatch(brand?.title || name, domain, key);
    if (!listed) return;
    const host = hostKey(listed.home);
    if (hosts.size) return hosts.has(host) ? listed : undefined;
    hosts.add(host);
  }
  if (!hosts.size) return;
  const query = brand?.title || entries[0]?.name || key;
  if (!/^[\p{Script=Han}a-zA-Z0-9 _-]{2,64}$/u.test(query)) return;
  let match;
  for (const row of await entityReader(query)) {
    const next = wikiMatch(row, key);
    if (!next || !hosts.has(hostKey(next.home))) return;
    if (match && (match.source.wikidata !== next.source.wikidata || match.home.href !== next.home.href)) return;
    match = next;
  }
  return match;
}

export function discovery({
  directoryReader = catalog, read = request, bookSources = references,
  brandReader = brandDirectory, websiteReader = websiteDirectory, entityReader = searchSites
} = {}) {
  let records, directories;
  const searches = new Map();
  let paused = false;
  const search = async query => {
    if (paused) return [];
    if (!searches.has(query)) searches.set(query, entityReader(query));
    try {
      return await searches.get(query);
    } catch (error) {
      // Let the next scheduled sync retry. Other catalogs remain usable.
      paused = true;
      throw error;
    }
  };
  return async (key, root, encode, registered) => {
    if (!/^[\p{Script=Han}a-z0-9]{2,48}$/u.test(key) || !/[\p{Script=Han}a-z]/u.test(key)) return;
    let match;
    if (registered) {
      if (registered.twofa) {
        match = websiteMatch(registered.name, registered.twofa, key, registered.homepage);
      } else if (registered.wikidata) {
        match = wikiMatch({...registered, id:registered.wikidata}, key);
      } else {
        match = candidate([{name:[registered.name], token:registered.cask, homepage:registered.homepage}], key);
      }
      if (!match) return;
    } else {
      records ??= directoryReader();
      match = candidate(await records, key);
      if (match === null) return;
    }
    const links = await bookSources(root);
    if (!match) {
      directories ??= Promise.allSettled([brandReader(), websiteReader()]);
      const [brands, websites] = await directories;
      match = await alternate(key, links, brands.value || [], websites.value || [], search);
      if (!match) return;
    }
    let {home} = match;
    const domain = hostKey(home);
    const ownDomain = match.names.some(n => typeof n === 'string' && keyOf(n) === keyOf(domain.split('.')[0]));
    if (links.length ? links.some(host => host !== domain) : !registered && !ownDomain) return;
    const limit = 192 * 1024;
    let page = await read(home, limit);
    // Permit the common bare-domain to www transition only, never another site.
    if ([301,302,307,308].includes(page.status) && page.location) {
      const next = site(new URL(page.location, home).href);
      if (!next || hostKey(next) !== domain || next.search) return;
      home = next;
      page = await read(home, limit);
    }
    if (page.status !== 200 || page.type !== 'text/html') return;
    for (const href of inspect(page.bytes.toString('utf8'), home, key)) {
      const res = await read(new URL(href), 256 * 1024);
      if (res.status !== 200) continue;
      const image = encode(res.bytes, res.type);
      if (image) return {image, entry: {name:match.name, ...match.source, homepage:home.href, icon:href}};
    }
  };
}
