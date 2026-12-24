import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { cacheOfficialIcons } from './official-icons.mjs';
import { escape, repositories, syncProjects } from '../assets/catalog.mjs';

const start = '        <!-- auto:start -->\n';
const end = '        <!-- auto:end -->';
const links = /data-project="([^"]+)" data-group="([^"]+)"/g;

export async function update(html, repos) {
  const sections = html.split(start);
  const parts = sections[1]?.split(end);
  if (sections.length !== 2 || parts?.length !== 2) throw Error('Missing or duplicate catalog markers');
  const [old, after] = parts;
  const manual = [...(sections[0] + after).matchAll(links)].map(m => m[1].toLowerCase());
  if (!manual.length) throw Error('Missing original projects');
  const known = new Set(manual);
  const published = new Set(repos.map(r => r.name.toLowerCase()));
  const saved = [];
  const previous = [...old.matchAll(/        <a class="item" data-auto data-project="([^"]+)"[\s\S]*?<\/a>\n/g)];
  if (previous.map(match => match[0]).join('') !== old) throw Error('Unexpected edits inside automatic catalog');
  for (const match of previous) {
    const name = match[1].toLowerCase();
    if (!published.has(name) || known.has(name)) continue;
    saved.push(match[0].trimEnd());
    known.add(name);
  }
  const ledger = /(<script id="shelf-numbers" type="application\/json">)([^<]+)(<\/script>)/;
  const numbers = JSON.parse(html.match(ledger)?.[2]);
  const current = new Map();
  for (const [card, name, group, terms] of html.matchAll(/<a class="item"[^>]* data-project="([^"]+)" data-group="(\w+)" data-terms="([^"]*)"[\s\S]*?<\/a>/g)) {
    current.set(name.toLowerCase(), {
      group, terms, color: card.match(/class="cover (\w+)"/)[1],
      number: card.match(/<span>(\d+)<\/span>/)?.[1]
    });
  }
  if (current.size !== [...html.matchAll(links)].length) throw Error('Missing or duplicate project metadata');
  const { fresh, changes } = await syncProjects(repos, current, numbers);
  const automatic = [...fresh, ...saved].map(card => card + '\n').join('');
  const catalog = sections[0] + start + automatic + end + after;
  const next = catalog.replace(/<a class="item"[^>]* data-project="([^"]+)"[^>]*>[\s\S]*?<\/a>/g, (card, name) => {
    const info = changes.get(name.toLowerCase());
    if (!info) return card;
    if (info.title) card = card.replace(/<h2>[\s\S]*?<\/h2>/, () => '<h2>' + escape(info.title) + '</h2>');
    if (info.description !== undefined) {
      card = card.replace(/<p>[\s\S]*?<\/p>/, () => '<p>' + escape(info.description) + '</p>');
    }
    if (info.group) {
      card = card.replace(/data-group="[^"]+" data-terms="[^"]*"/,
        () => 'data-group="' + info.group + '" data-terms="' + info.terms + '"')
        .replace(/class="cover \w+"/, 'class="cover ' + info.color + '"');
      if (info.number) {
        card = card.replace(/(<span class="cover \w+"[^>]*>)/, '$1\n            <span>' + info.number + '</span>');
      }
      if (info.brand) {
        card = card.replace(/<img class="brand-icon[^>]+>/, image => {
          if (image.includes('optional-brand-icon')) return image.replace(/src="[^"]+"/, 'src="' + info.brand + '"');
          // Retain the local artwork as a fallback for the original editions.
          const local = image.replace(/ data-brand="[^"]+"/, '');
          return !info.explicitIcon ? local : local.replace(' alt=', ' data-brand="' + info.brand + '" alt=');
        });
      }
    }
    return card;
  }).replace(ledger, (_, open, data, close) => open + JSON.stringify(numbers) + close);
  const items = [...next.matchAll(links)];
  const counts = { all: items.length };
  for (const [, , group] of items) counts[group] = (counts[group] || 0) + 1;
  return next
    .replace(/<b id="total">\d+<\/b>/, '<b id="total">' + counts.all + '</b>')
    .replace(/(data-filter="(\w+)" aria-pressed="\w+")(?: hidden)?(>[^<]+<small>)\d+/g,
      (_, attr, group, label) => attr + (group === 'other' && !counts.other ? ' hidden' : '') + label + (counts[group] || 0));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const path = new URL('../index.html', import.meta.url);
  const html = await readFile(path, 'utf8');
  const repos = await repositories(process.env.GH_TOKEN);
  const sites = new URL('./verified-sites.json', import.meta.url);
  const current = await readFile(sites, 'utf8');
  const registry = JSON.parse(current);
  if (!registry || typeof registry !== 'object' || Array.isArray(registry)) throw Error('Invalid verified site list');
  const next = await cacheOfficialIcons(await update(html, repos), registry);
  const saved = JSON.stringify(registry, null, 2) + '\n';
  if (current !== saved) await writeFile(sites, saved);
  console.log('Public Pages projects:', repos.length, 'Listed:', [...next.matchAll(links)].length);
  if (next !== html) await writeFile(path, next);
}
