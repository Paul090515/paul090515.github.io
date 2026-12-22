import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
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
  const { fresh, changes } = await syncProjects(repos, known);
  const automatic = [...fresh, ...saved].map(card => card + '\n').join('');
  const catalog = sections[0] + start + automatic + end + after;
  const next = catalog.replace(/<a class="item"[^>]* data-project="([^"]+)"[^>]*>[\s\S]*?<\/a>/g, (card, name) => {
    const info = changes.get(name.toLowerCase());
    if (!info) return card;
    if (info.title) card = card.replace(/<h2>[\s\S]*?<\/h2>/, () => '<h2>' + escape(info.title) + '</h2>');
    if (info.description !== undefined) {
      card = card.replace(/<p>[\s\S]*?<\/p>/, () => '<p>' + escape(info.description) + '</p>');
    }
    return card;
  });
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
  const next = await update(html, repos);
  console.log('Public Pages projects:', repos.length, 'Listed:', [...next.matchAll(links)].length);
  if (next !== html) await writeFile(path, next);
}
