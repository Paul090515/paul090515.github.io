// The published site and the scheduled job use the same eligibility rules.
const user = 'Paul090515';
const host = 'paul090515.github.io';
const groups = {
  dev: ['编程开发', 'silver', /编程|代码|开发|终端|程序设计|软件工程|\b(code|coding|developer|programming|cli|api|ide|codex)\b/i],
  office: ['办公协作', 'green', /办公|文档|表格|演示文稿|会议|协作|excel|office|ppt|word|workbuddy/i],
  talk: ['对话与研究', 'azure', /对话|搜索|研究|调研|问答|聊天|大模型|chat|research|gemini|deepseek|kimi/i],
  tools: ['实用工具', 'mint', /工具|素材|插件|清理|桌面|快捷指令|utility|\btools?\b/i],
  other: ['其他', 'lavender']
};

const colors = {
  black: ['黑', 'black'], white: ['白', 'ivory'], blue: ['蓝', 'azure'],
  green: ['绿', 'green'], orange: ['橙', 'orange'], red: ['红', 'red'],
  purple: ['紫', 'purple'], yellow: ['黄', 'yellow'], pink: ['粉', 'pink'], gray: ['灰', 'gray']
};
// Existing editions keep their individual shade when the color family matches.
const variants = { mint: 'green', blue: 'blue', silver: 'white', cream: 'white' };
function bookColor(value) {
  const text = value.toLowerCase().replace(/[\s_-]/g, '').replaceAll('書', '书')
    .replaceAll('藍', '蓝').replaceAll('綠', '绿').replaceAll('紅', '红').replaceAll('黃', '黄');
  const match = text.match(/([黑白蓝绿橙红紫黄粉灰])皮书|(black|white|blue|green|orange|red|purple|yellow|pink|gray)(?:book|paper)/);
  return match && (match[2] || Object.keys(colors).find(key => colors[key][0] === match[1]));
}

function groupFor(repo, title, category) {
  const topics = repo.topics || [];
  const keys = Object.keys(groups);
  const override = keys.find(key => topics.includes('shelf-' + key));
  if (override) return override;
  if (Object.hasOwn(groups, category)) return category;
  // A subtitle or an example in the introduction can mention a different product.
  const subject = title.split(/[·｜|：:]/, 1)[0];
  if (/桌面宠物|系统清理|安全清理|desktop-pet|system-cleanup/i.test(subject)) return 'tools';
  if (/Orca|Antigravity|Claude[\s-]*Code/i.test(subject)) return 'dev';
  if (/千问办公|WorkBuddy|豆包工作|doubao-work/i.test(subject)) return 'office';
  if (/^Open\s*AI\s*白皮书|Grok|ChatGPT/i.test(subject)) return 'talk';
  for (const text of [subject, title, repo.name, ...topics, repo.description || '']) {
    const group = keys.find(key => groups[key][2]?.test(text));
    if (group) return group;
  }
  return 'other';
}

function presentation(repo, page, previous) {
  const title = page.title || repo.name;
  const group = groupFor(repo, title, page.category);
  const [label, defaultColor] = groups[group];
  const terms = previous?.terms || label;
  const old = previous?.color;
  const keywords = previous && previous.group !== group
    ? (terms.replace(groups[previous.group][0], '').trim() + ' ' + label).trim() : terms;
  if (old === 'pet' || old === 'clean') return { group, color: old, terms: keywords };
  const colorKey = Object.hasOwn(colors, page.color) ? page.color :
    bookColor(title) || bookColor(repo.name) || bookColor(repo.description || '');
  const color = colorKey ? (variants[old] === colorKey ? old : colors[colorKey][1]) : defaultColor;
  return {
    group, color, terms: keywords, icon: page.icon || 'assets/brand.svg', explicitIcon: !!page.icon
  };
}

function eligible(repo) {
  return repo.owner?.login?.toLowerCase() === user.toLowerCase()
    && repo.private === false && repo.visibility === 'public' && repo.has_pages === true
    && !repo.disabled && !repo.archived && !repo.topics?.includes('shelf-hide')
    && /^[a-z0-9._-]+$/i.test(repo.name) && !/^\.+$/.test(repo.name)
    && repo.name.toLowerCase() !== host;
}

const options = () => ({
  credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
  signal: AbortSignal.timeout(10000)
});

export async function repositories(token = '') {
  const found = new Map();
  for (let page = 1; ; page++) {
    const url = 'https://api.github.com/users/' + user + '/repos?type=owner&per_page=100&page=' + page;
    const headers = token ? { Authorization: 'Bearer ' + token } : {};
    const response = await fetch(url, { ...options(), headers });
    if (!response.ok) throw Error('GitHub API ' + response.status);
    const batch = await response.json();
    if (!Array.isArray(batch) || !batch.length && page === 1) throw Error('Incomplete repository list');
    for (const repo of batch) {
      if (eligible(repo)) found.set(repo.name.toLowerCase(), repo);
    }
    if (batch.length < 100) break;
  }
  return [...found.values()].sort((a, b) =>
    (b.created_at || '').localeCompare(a.created_at || '') || a.name.localeCompare(b.name));
}

const clean = text => text.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim();
export const escape = text => text.replace(/[&<>"'{}]/g, ch => '&#' + ch.charCodeAt(0) + ';');
const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
function decode(text) {
  return text.replace(/&(amp|lt|gt|quot|apos|nbsp|#\d+|#x[\da-f]+);/gi, (s, key) => {
    if (key[0] !== '#') return entities[key.toLowerCase()];
    const n = key[1].toLowerCase() === 'x' ? parseInt(key.slice(2), 16) : Number(key.slice(1));
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : s;
  });
}

async function pageInfo(url) {
  // Keep partial responses out of the cache used for full-page navigation.
  const res = await fetch(url + '?shelf=title', {
    ...options(), cache: 'no-store', headers: { Range: 'bytes=0-16383' }
  });
  if (![200, 206].includes(res.status) || !/^text\/html\b/i.test(res.headers.get('content-type') || '')
      || /attachment/i.test(res.headers.get('content-disposition') || '')) return null;

  // Only the head of the page is needed, even for a large single-file book.
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let html = '';
  try {
    while (html.length < 16384 && !/<\/head>|<body\b/i.test(html)) {
      const { value, done } = await reader.read();
      if (done) break;
      html += decoder.decode(value, { stream: true });
    }
  } finally {
    await reader.cancel();
  }
  if (!html.trim()) return null;

  const head = html.slice(0, 16384).split(/<\/head>|<body\b/i, 1)[0]
    .replace(/<!--[\s\S]*?(?:-->|$)|<(script|style)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi, '');
  const title = head.match(/<title\b[^>]*>([\s\S]*?)<\/title\s*>/i)?.[1] || '';
  const metadata = new Map();
  let favicon;
  for (const [tag] of head.matchAll(/<(?:meta|link)\s[^>]{1,1024}>/gi)) {
    const attrs = Object.fromEntries([...tag.matchAll(/\s([\w-]+)\s*=\s*(["'])(.*?)\2/g)]
      .map(([, key, , value]) => [key.toLowerCase(), value.trim()]));
    if (attrs.name) metadata.set(attrs.name.toLowerCase(), attrs.content);
    if (attrs.rel?.toLowerCase() === 'icon') favicon = attrs.href;
  }
  // Only use files under this project's own path. Never insert downloaded SVG markup.
  const icon = [metadata.get('shelf-icon'), favicon].map(value => value?.replace(/^\.\//, ''))
    .find(value => value && /^(?:[\w-]+\/)*[\w-][\w.-]*\.(?:svg|png|webp|jpe?g)$/i.test(value));
  return { title: clean(decode(title)), category: metadata.get('shelf-category'),
    color: metadata.get('shelf-color'), icon };
}

function card(repo, url, info) {
  const { group, color, terms, number, title, description, icon } = info;
  const restored = ['grok-bot-blackbook', 'orca-blackbook'].includes(repo.name.toLowerCase());
  const brand = restored
    ? '<img class="brand-icon"' + (repo.name.toLowerCase() === 'orca-blackbook' ? ' style="background:#f9faf6;border-radius:22%"' : '') +
      ' src="assets/brands/' + repo.name.toLowerCase() + '.svg"' + (info.explicitIcon ? ' data-brand="' + info.brand + '"' : '')
    : '<img class="brand-icon optional-brand-icon" src="' + url + icon + '"';
  return `        <a class="item" data-auto data-project="${repo.name}" data-group="${group}" data-terms="${terms}" href="${url}">
          <span class="cover ${color}" aria-hidden="true">
            ${number ? '<span>' + number + '</span>\n            ' : ''}${brand} alt="" decoding="async">
            <svg class="line" viewBox="0 0 42 42"><path d="M21 12Q13 6 4 8v24q9-2 17 4 8-6 17-4V8q-9-2-17 4v24"/></svg>
          </span>
          <div class="info">
            <h2>${escape(title || repo.name)}</h2>
            <p>${escape(description || '')}</p>
          </div>
          <svg class="line arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 19 19 5M6 5h13v13"/></svg>
        </a>`;
}

// The API token never goes to a Pages URL. Limit concurrent requests on mobile.
export async function syncProjects(repos, known, numbers) {
  const unique = new Map();
  for (const repo of repos) {
    if (eligible(repo)) unique.set(repo.name.toLowerCase(), repo);
  }
  const projects = [...unique.values()];
  const results = [];
  let next = 0;
  async function worker() {
    while (next < projects.length) {
      const index = next++;
      const repo = projects[index];
      const name = repo.name.toLowerCase();
      const url = 'https://' + host + '/' + repo.name + '/';
      const previous = known.get(name);
      let page = null;
      try {
        page = await pageInfo(url);
      } catch {
        console.warn('Pages unavailable, will retry: ' + repo.name);
      }
      if (!previous && !page) continue;
      // An explicitly cleared description differs from an absent field.
      const description = repo.description === null ? '' :
        typeof repo.description === 'string' ? clean(repo.description) : undefined;
      const info = { title: page?.title, description };
      if (page && (page.title || !previous)) {
        Object.assign(info, presentation(repo, page, previous));
        if (info.icon) info.brand = url + info.icon;
      }
      results[index] = { repo, name, url, info, previous };
    }
  }
  await Promise.all(Array.from({length: Math.min(4, projects.length)}, worker));

  // Assign only after all reads finish. Keep reservations for temporarily hidden books.
  const ready = results.filter(Boolean);
  const reserved = Object.values(numbers);
  if (!reserved.every(n => Number.isSafeInteger(n) && n > 0) || new Set(reserved).size !== reserved.length) {
    throw Error('Invalid or duplicate shelf numbers');
  }
  let last = Math.max(0, ...reserved);
  const oldestFirst = [...ready].sort((a, b) =>
    (a.repo.created_at || '').localeCompare(b.repo.created_at || '') || a.name.localeCompare(b.name));
  for (const { repo, name, info, previous } of oldestFirst) {
    if (!info.group || previous?.number) continue;
    const key = Object.hasOwn(numbers, name) || !Number.isSafeInteger(repo.id) ? name : '#' + repo.id;
    if (!Object.hasOwn(numbers, key)) {
      if (info.group === 'tools' && !bookColor(info.title || '') && !bookColor(repo.name) && !/手册|指南|使用说明/.test(info.title)) continue;
      Object.defineProperty(numbers, key, { value: ++last, enumerable: true });
    }
    info.number = String(numbers[key]).padStart(2, '0');
  }
  const fresh = [];
  const changes = new Map();
  for (const { repo, name, url, info, previous } of ready) {
    if (previous) changes.set(name, info);
    else fresh.push(card(repo, url, info));
  }
  return { fresh, changes };
}
