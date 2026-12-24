// Public catalogs only. No page URL, credentials or book contents are part
// of a Wikidata search. The brand index is shared by all books in one sync.
const brands = 'https://raw.githubusercontent.com/simple-icons/simple-icons/master/data/simple-icons.json';
const api = 'https://www.wikidata.org/w/api.php';
const agent = 'Paul-AI-Bookshelf/1.0 (https://github.com/Paul090515/paul090515.github.io)';

export const keyOf = name => name.normalize('NFKC').toLowerCase().replace(/[\s_-]+/g, '');

export async function readJSON(res, limit) {
  if (!res.ok || !res.body || Number(res.headers.get('content-length')) > limit) {
    await res.body?.cancel();
    throw Error('JSON source unavailable or too large');
  }
  const parts = [];
  let size = 0;
  for await (const chunk of res.body) {
    size += chunk.length;
    if (size > limit) throw Error('JSON source too large');
    parts.push(chunk);
  }
  return JSON.parse(Buffer.concat(parts).toString('utf8'));
}

function publicRequest(url) {
  return fetch(url, {
    credentials:'omit', redirect:'error', referrerPolicy:'no-referrer',
    headers:{'User-Agent':agent, Accept:'application/json'}, signal:AbortSignal.timeout(12000)
  });
}

export async function brandDirectory() {
  const rows = await readJSON(await publicRequest(brands), 4 * 1024 * 1024);
  if (!Array.isArray(rows) || !rows.length) throw Error('Brand directory unavailable');
  return rows;
}

// Only the public service name and domain are used, never sign-in data.
export async function websiteDirectory() {
  const rows = await readJSON(await publicRequest('https://api.2fa.directory/v3/all.json'), 3 * 1024 * 1024);
  if (!Array.isArray(rows) || !rows.length) throw Error('Website directory unavailable');
  return rows.map(([name, info]) => ({name, domain:info.domain}));
}

async function wikidata(params, retry = true) {
  const query = new URLSearchParams({format:'json', maxlag:'5', ...params});
  const response = await publicRequest(api + '?' + query);
  const result = await readJSON(response, 3 * 1024 * 1024);
  if (result.error) {
    const code = String(result.error.code || '').replace(/[^a-z0-9-]/gi, '').slice(0, 60);
    const delay = Math.max(5, Number(response.headers.get('retry-after')));
    if (retry && code === 'maxlag' && delay <= 15) {
      await new Promise(resolve => setTimeout(resolve, delay * 1000));
      return wikidata(params, false);
    }
    throw Error('Wikidata unavailable ' + code);
  }
  return result;
}

// Search results only supply IDs. Check current statements and labels again
// on the entities, including multilingual labels and the end-time qualifier.
export async function searchSites(name) {
  const key = keyOf(name);
  const language = /\p{Script=Han}/u.test(key) ? 'zh' : 'en';
  const results = await wikidata({action:'wbsearchentities', search:name, language, type:'item', limit:'12'});
  if (!Array.isArray(results.search) || results['search-continue']) return [];
  const ids = results.search.filter(r => typeof r?.label === 'string' && keyOf(r.label) === key &&
    /^Q[1-9]\d*$/.test(r.id)).map(r => r.id);
  if (!ids.length || ids.length > 5) return [];
  const {entities} = await wikidata({
    action:'wbgetentities', ids:ids.join('|'), props:'labels|claims|sitelinks',
    languages:'en|zh|zh-hans|zh-hant|mul', sitefilter:'enwiki|zhwiki'
  });
  const sites = [];
  for (const id of ids) {
    const item = entities?.[id];
    if (!item || item.id !== id || 'missing' in item) return [];
    if (!item.sitelinks?.enwiki && !item.sitelinks?.zhwiki) continue;
    const label = Object.values(item.labels || {}).find(l => typeof l?.value === 'string' && keyOf(l.value) === key);
    if (!label) continue;
    for (const claim of item.claims?.P856 || []) {
      if (!['normal','preferred'].includes(claim.rank) || claim.qualifiers?.P582 || claim.qualifiers?.P1534) continue;
      const snak = claim.mainsnak;
      if (snak?.snaktype !== 'value' || snak.datatype !== 'url' || typeof snak.datavalue?.value !== 'string') continue;
      sites.push({id, name:label.value, homepage:snak.datavalue.value});
    }
  }
  return sites;
}
