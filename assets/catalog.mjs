// The published site and the scheduled job use the same eligibility rules.
const user = 'Paul090515';
const host = 'paul090515.github.io';
export const brandPaths = ['assets/brand.svg', 'assets/brand.png', 'assets/brand.webp'];
const groups = {
  dev: ['编程开发', 'silver', /编程|代码|开发|终端|程序设计|软件工程|调试|仓库|命令行|\b(code|coding|developer|programming|debugging|cli|api|ide|codex|git|vscode)\b/i],
  office: ['办公协作', 'green', /办公|文档|表格|演示文稿|会议|协作|日程管理|团队管理|幻灯片|飞书|钉钉|企业微信|excel|office|ppt|workbuddy|\b(word|notion|slack|spreadsheet|slides|workspace|collaboration)\b/i],
  talk: ['对话与研究', 'azure', /对话|搜索|研究|调研|问答|聊天|大模型|推理|知识库|个人\s*(AI\s*)?助手|智能问答|chat|research|gemini|deepseek|kimi|perplexity|notebooklm|\b(llm|chatbot|search)\b/i],
  tools: ['实用工具', 'mint', /工具|素材|插件|清理|桌面|快捷指令|剪辑|修图|绘图|录屏|utility|\btools?\b/i],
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

// Use the book's subject before considering examples in the subtitle or description.
const subjectOf = text => text.split(/[·｜|：:—]/, 1)[0].replaceAll('_', ' ');
function groupFor(repo, page) {
  const topics = repo.topics || [];
  const keys = Object.keys(groups);
  const override = keys.find(key => topics.includes('shelf-' + key));
  if (override) return override;
  if (Object.hasOwn(groups, page.category)) return page.category;
  const subjects = [page.title, page.heading, repo.name].map(subjectOf);
  for (const subject of subjects) {
    if (/桌面宠物|系统清理|安全清理|desktop-pet|system-cleanup/i.test(subject)) return 'tools';
    if (/\b(Orca|Mira|Antigravity|Cursor|Windsurf)\b|Claude[\s-]*Code|GitHub[\s-]*Copilot/i.test(subject)) return 'dev';
    if (/千问办公|WorkBuddy|豆包工作|doubao-work/i.test(subject)) return 'office';
    if (/^Open\s*AI\s*白皮书|\b(Muse|Grok|ChatGPT|Kimi|DeepSeek|Gemini)\b/i.test(subject)) return 'talk';
    const direct = keys.find(key => groups[key][2]?.test(subject));
    if (direct) return direct;
  }
  for (const text of [...topics, page.title, page.heading, repo.description, page.summary, page.intro]) {
    if (!text) continue;
    const group = keys.find(key => groups[key][2]?.test(text));
    if (group) return group;
  }
  return 'other';
}

// Match a standard theme color to the shelf's existing cover palette.
function themeColor(value = '') {
  const css = value.trim().toLowerCase();
  if (Object.hasOwn(colors, css)) return css;
  if (!/^#(?:[a-f0-9]{3}|[a-f0-9]{6})$/.test(css)) return;
  const hex = css.length === 4 ? css.slice(1).replace(/./g, '$&$&') : css.slice(1);
  const [r, g, b] = hex.match(/../g).map(pair => parseInt(pair, 16));
  const high = Math.max(r, g, b), low = Math.min(r, g, b), delta = high - low;
  if (high < 48) return 'black';
  if (low > 230) return 'white';
  if (delta < 24) return 'gray';
  const hue = ((high === r ? (g-b)/delta : high === g ? 2+(b-r)/delta : 4+(r-g)/delta) * 60 + 360) % 360;
  if (hue < 15 || hue >= 348) return 'red';
  if (hue < 43) return 'orange';
  if (hue < 70) return 'yellow';
  if (hue < 174) return 'green';
  if (hue < 253) return 'blue';
  return hue < 305 ? 'purple' : 'pink';
}

function presentation(repo, page, previous) {
  const title = page.title || repo.name;
  const group = groupFor(repo, page);
  const [label, defaultColor] = groups[group];
  const terms = previous?.terms || label;
  const old = previous?.color;
  const keywords = previous && previous.group !== group
    ? (terms.replace(groups[previous.group][0], '').trim() + ' ' + label).trim() : terms;
  if (old === 'pet' || old === 'clean') return { group, color: old, terms: keywords };
  const colorKey = Object.hasOwn(colors, page.color) ? page.color :
    bookColor(subjectOf(title)) || bookColor(page.heading) || bookColor(title) ||
    bookColor(repo.name) || bookColor(repo.description || '') || bookColor(page.summary) || themeColor(page.theme);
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

async function preview(url, purpose, bytes) {
  // Use a separate cache key for a range request, never for the full reading page.
  const res = await fetch(url + '?shelf=' + purpose, {
    ...options(), cache: 'no-store', headers: { Range: 'bytes=0-' + (bytes-1) }
  });
  if (![200, 206].includes(res.status) || !/^text\/html\b/i.test(res.headers.get('content-type') || '')
      || /attachment/i.test(res.headers.get('content-disposition') || '') || !res.body) return '';
  const reader = res.body.getReader(), decoder = new TextDecoder();
  let html = '', left = bytes;
  try {
    while (left > 0) {
      const { value, done } = await reader.read();
      if (done) break;
      html += decoder.decode(value.subarray(0, left), { stream: true });
      left -= value.byteLength;
    }
  } finally {
    await reader.cancel();
  }
  return html.replace(/<!--[\s\S]*?(?:-->|$)|<(script|style|template|noscript)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi, '');
}

function attributes(tag) {
  return Object.fromEntries([...tag.matchAll(/\s([\w-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g)]
    .map(([, key, a, b, c]) => [key.toLowerCase(), decode(a ?? b ?? c).trim()]));
}

// Never embed an arbitrary article image, a foreign URL or raw HTML in a book card.
const logo = /(?:^|[\s_./-])(?:logo|brand|app-icon|favicon)(?:$|[\s_./-])|品牌图标|产品图标/i;
function artwork(html) {
  const covers = [], icons = [];
  for (const [tag] of html.matchAll(/<(?:link|img)\s[^>]*>/gi)) {
    const a = attributes(tag);
    if (/^<link/i.test(tag)) {
      if (/(?:^|\s)(?:icon|apple-touch-icon(?:-precomposed)?)(?:$|\s)/i.test(a.rel)) icons.push(a.href);
    } else if (logo.test([a.class, a.id, a.alt].join(' ')) || logo.test(a.src?.split(/[?#]/)[0].split('/').pop())) {
      covers.push(a.src);
    }
  }
  return [...covers, ...icons].filter(Boolean);
}

function projectIcon(value, root) {
  if (!value || value.startsWith('data:')) return;
  const path = value.split(/[?#]/, 1)[0];
  const prefix = new URL(root).pathname;
  const local = path.startsWith(root) ? path.slice(root.length) :
    path.startsWith(prefix) ? path.slice(prefix.length) : path.replace(/^\.\//, '');
  if (/^(?:[\w-]+\/)*[\w-][\w.-]*\.(?:svg|png|webp|jpe?g|ico|avif)$/i.test(local)) return local;
}

// Only a browser missing all normal logo files needs this larger prefix. Do not
// serialize inline images in index.html, or put untrusted SVG markup in the DOM.
export async function embeddedIcon(url) {
  const root = 'https://' + host + '/';
  if (!url.startsWith(root) || !/^(?!\.+\/)[\w.-]+\/$/.test(url.slice(root.length))) return;
  const html = await preview(url, 'icon', 256 * 1024);
  return artwork(html).find(src => /^data:image\/(?:svg\+xml|png|webp|jpeg|x-icon|avif);base64,[a-z0-9+/]+=*$/i.test(src));
}

async function pageInfo(url) {
  const html = await preview(url, 'title', 16384);
  if (!html.trim()) return null;
  const head = html.split(/<\/head>|<body\b/i, 1)[0];
  const metadata = new Map();
  for (const [tag] of head.matchAll(/<meta\s[^>]{1,2048}>/gi)) {
    const a = attributes(tag);
    if (a.content) metadata.set((a.name || a.property || '').toLowerCase(), a.content);
  }
  const plain = text => clean(decode((text || '').replace(/<[^>]*>/g, '')));
  const title = plain(head.match(/<title\b[^>]*>([\s\S]*?)<\/title\s*>/i)?.[1]) || clean(metadata.get('og:title') || '');
  const heading = plain(html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1\s*>/i)?.[1]);
  const intro = plain(html.match(/<p\b[^>]*>([\s\S]{1,600}?)<\/p\s*>/i)?.[1]);
  const summary = [metadata.get('description'), metadata.get('og:description'), metadata.get('keywords')].join(' ');
  const share = metadata.get('og:image');
  const icon = [metadata.get('shelf-icon'), ...artwork(html), logo.test(share) && share]
    .map(value => projectIcon(value, url)).find(Boolean);
  return { title: title || heading, heading, intro, summary, theme: metadata.get('theme-color'),
    category: metadata.get('shelf-category'), color: metadata.get('shelf-color'), icon };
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
