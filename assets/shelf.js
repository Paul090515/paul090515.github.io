'use strict';

const select = (selector) => document.querySelector(selector);
const filters = [...document.querySelectorAll('[data-filter]')];
const query = select('#query');
const clear = select('#clear');
const share = select('#share');
const manual = select('#manual');
const normalize = s => s.normalize('NFKC').toLowerCase().replace(/[\s·_\-，。、]/g, '');
const indexCards = () => [...document.querySelectorAll('[data-project]')].map(link => ({
  link,
  terms: normalize([link.querySelector('.info').textContent, link.dataset.terms, link.dataset.project].join(' '))
}));
let entries = indexCards();
let group = 'all';

function refresh() {
  const terms = query.value.toLowerCase().trim().split(/\s+/).map(normalize);
  let count = 0;
  for (const button of filters) {
    button.setAttribute('aria-pressed', String(button.dataset.filter === group));
  }
  for (const item of entries) {
    item.link.hidden = (group !== 'all' && item.link.dataset.group !== group)
      || !terms.every(term => item.terms.includes(term));
    if (!item.link.hidden) count++;
  }
  select('#count').textContent = '共找到 ' + count + ' 项';
  select('#empty').hidden = count !== 0;
  clear.hidden = !query.value;
  select('kbd').hidden = !clear.hidden;
}

function clearSearch() {
  query.value = '';
  refresh();
  query.focus();
}
filters.forEach(button => button.addEventListener('click', () => {
  group = button.dataset.filter;
  refresh();
}));
query.addEventListener('input', refresh);
clear.addEventListener('click', clearSearch);
select('#reset').addEventListener('click', () => {
  group = 'all';
  clearSearch();
});
document.addEventListener('keydown', e => {
  if (e.isComposing || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === '/' && e.target.tagName !== 'INPUT') {
    e.preventDefault();
    query.focus();
  } else if (e.key === 'Escape') {
    if (!manual.hidden) closeManual();
    else if (e.target === query) clearSearch();
  }
});

function closeManual() {
  manual.hidden = true;
  share.focus();
}
select('#close').addEventListener('click', closeManual);
let timer;
share.addEventListener('click', async () => {
  const url = select('#url');
  if (!manual.hidden) return closeManual();
  try {
    await navigator.clipboard.writeText(url.value);
    const label = share.querySelector('span');
    clearTimeout(timer);
    label.textContent = '已复制';
    share.classList.add('copied');
    timer = setTimeout(() => {
      label.textContent = '复制链接';
      share.classList.remove('copied');
    }, 2300);
  } catch {
    manual.hidden = false;
    url.focus();
    url.select();
  }
});

select('.toolbar').hidden = false;
share.hidden = false;
refresh();
window.addEventListener('pageshow', refresh);

// Keep the static shelf usable even when the public API is offline or rate-limited.
async function includeNewProjects() {
  const { repositories, additions } = await import('./catalog.mjs');
  const repos = await repositories();
  const cards = await additions(repos, entries.map(item => item.link.dataset.project));
  if (!cards.length) return;
  select('.grid').insertAdjacentHTML('afterbegin', cards.join('\n'));
  entries = indexCards();
  select('#total').textContent = entries.length;
  for (const filter of filters) {
    const key = filter.dataset.filter;
    const n = key === 'all' ? entries.length : entries.filter(item => item.link.dataset.group === key).length;
    filter.querySelector('small').textContent = n;
    if (key === 'other') filter.hidden = n === 0;
  }
  refresh();
}
if (location.protocol === 'https:') {
  includeNewProjects().catch(() => console.warn('使用已发布的书架目录。'));
}
