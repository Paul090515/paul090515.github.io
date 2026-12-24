'use strict';

const select = (selector) => document.querySelector(selector);
const filters = [...document.querySelectorAll('[data-filter]')];
const query = select('#query');
const clear = select('#clear');
const share = select('#share');
const manual = select('#manual');
const catalog = () => import('./catalog.mjs?v=7');
const brandIconState = async event => {
  const image = event.target;
  if (!(image instanceof HTMLImageElement) || !image.matches('.optional-brand-icon')) return;
  image.dataset.requested ||= image.src;
  const ready = event.type === 'load' && image.naturalWidth > 0;
  image.classList.toggle('is-ready', ready);
  if (!ready && image.complete && !image.naturalWidth) {
    const root = image.closest('[data-project]')?.href;
    const failed = image.src;
    const fallback = image.dataset.official;
    if (!root || (fallback && failed === new URL(fallback, location.href).href)) return;
    let next;
    if (!failed.startsWith('data:')) {
      try {
        const { embeddedIcon, brandPaths } = await catalog();
        const index = brandPaths.findIndex(path => failed === root + path) + 1;
        next = brandPaths[index] ? root + brandPaths[index] : await embeddedIcon(root);
      } catch {
        // The cached official icon also works if the reading page is offline.
      }
    }
    if (!image.isConnected || image.src !== failed) return;
    if (next || image.dataset.official) image.src = next || image.dataset.official;
  }
};
document.addEventListener('load', brandIconState, true);
document.addEventListener('error', brandIconState, true);
document.querySelectorAll('.optional-brand-icon').forEach(image => {
  image.dataset.requested ||= image.src;
  if (image.complete) brandIconState({target:image,type:image.naturalWidth ? 'load' : 'error'});
});

// Show the bundled artwork until the current edition's own image really loads.
function useBrand(image, url) {
  if (!image || !url || image.dataset.requested === url) return;
  image.dataset.requested = url;
  if (image.classList.contains('optional-brand-icon')) {
    if (image.src !== url) {
      image.classList.remove('is-ready');
      image.src = url;
    }
    return;
  }
  const probe = new Image();
  probe.onload = () => {
    if (probe.naturalWidth && image.dataset.requested === url) image.src = url;
  };
  probe.src = url;
}
document.querySelectorAll('.brand-icon:not(.optional-brand-icon)').forEach(image => {
  const root = image.closest('[data-project]').href;
  const url = image.dataset.brand || (image.src.endsWith('.svg') && root + 'assets/brand.svg');
  useBrand(image, url);
});
const normalize = s => s.normalize('NFKC').toLowerCase().replace(/[\s·_\-，。、]/g, '');
// Preserve the full source strings for search while avoiding a repeated book name.
const indexCards = () => [...document.querySelectorAll('[data-project]')].map(link => {
  const heading = link.querySelector('.info h2');
  const intro = link.querySelector('.info p');
  const title = heading.textContent;
  const summary = intro.textContent;
  const [name, ...rest] = title.split(' · ');
  if (rest.length) {
    const subtitle = document.createElement('span');
    subtitle.textContent = ' · ' + rest.join(' · ');
    heading.replaceChildren(name, subtitle);
  }
  intro.hidden = summary === title;
  const prefix = summary.split('｜')[0];
  const bookName = value => value.replace(/\s+\d+\.\d+$/, '').replace(/\s/g, '');
  if (prefix && summary.length > prefix.length + 1 && summary.startsWith(prefix + '｜')
      && bookName(prefix) === bookName(name)) {
    const duplicate = document.createElement('span');
    duplicate.hidden = true;
    duplicate.textContent = prefix + '｜';
    intro.replaceChildren(duplicate, summary.slice(prefix.length + 1));
  } else if (intro.firstElementChild) {
    intro.textContent = summary;
  }
  return { link, terms: normalize([title, summary, link.dataset.terms, link.dataset.project].join(' ')) };
});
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
async function syncShelf() {
  const { repositories, syncProjects } = await catalog();
  const repos = await repositories();
  const numbers = JSON.parse(select('#shelf-numbers').textContent);
  const current = new Map(entries.map(({ link }) => [link.dataset.project.toLowerCase(), {
    group: link.dataset.group, terms: link.dataset.terms, color: link.querySelector('.cover').classList[1],
    number: link.querySelector('.cover > span')?.textContent
  }]));
  const { fresh, changes } = await syncProjects(repos, current, numbers);
  let changed = false;
  for (const { link } of entries) {
    const info = changes.get(link.dataset.project.toLowerCase());
    if (!info) {
      // Keep the original links, retire auto-added items no longer in the public list.
      if (link.hasAttribute('data-auto')) {
        link.remove();
        changed = true;
      }
      continue;
    }
    const title = link.querySelector('.info h2');
    const description = link.querySelector('.info p');
    if (info.title && title.textContent !== info.title) {
      // A renamed project may describe a different product. Wait for the
      // scheduled job to confirm its new official icon before showing it.
      const image = link.querySelector('[data-official]');
      if (image && title.textContent.split(/[·｜|：:—]/, 1)[0] !== info.title.split(/[·｜|：:—]/, 1)[0]) {
        if (image.src === new URL(image.dataset.official, location.href).href) {
          image.classList.remove('is-ready');
          image.src = image.dataset.requested;
        }
        delete image.dataset.official;
        delete image.dataset.product;
      }
      title.textContent = info.title;
      changed = true;
    }
    if (info.description !== undefined && description.textContent !== info.description) {
      description.textContent = info.description;
      changed = true;
    }
    if (info.group) {
      const cover = link.querySelector('.cover');
      if (link.dataset.group !== info.group) {
        link.dataset.group = info.group;
        link.dataset.terms = info.terms;
        changed = true;
      }
      cover.className = 'cover ' + info.color;
      if (info.number) {
        const number = document.createElement('span');
        number.textContent = info.number;
        cover.prepend(number);
      }
      const image = cover.querySelector('.brand-icon');
      if (image && (image.matches('.optional-brand-icon') || info.explicitIcon || image.dataset.brand)) {
        useBrand(image, info.brand);
      }
    }
  }
  if (!changed && !fresh.length) return;
  if (fresh.length) select('.grid').insertAdjacentHTML('afterbegin', fresh.join('\n'));
  entries = indexCards();
  select('#total').textContent = entries.length;
  for (const filter of filters) {
    const key = filter.dataset.filter;
    const n = key === 'all' ? entries.length : entries.filter(item => item.link.dataset.group === key).length;
    filter.querySelector('small').textContent = n;
    if (key === 'other') {
      filter.hidden = n === 0;
      if (!n && group === key) group = 'all';
    }
  }
  refresh();
}
if (location.protocol === 'https:') {
  syncShelf().catch(() => console.warn('使用已发布的书架目录。'));
}
