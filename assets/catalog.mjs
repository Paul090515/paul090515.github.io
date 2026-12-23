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

function groupFor(repo, title) {
  const topics = repo.topics || [];
  const keys = Object.keys(groups);
  const override = keys.find(key => topics.includes('shelf-' + key));
  const words = [title, repo.name, repo.description, ...topics].join(' ');
  return override || keys.find(key => groups[key][2]?.test(words)) || 'other';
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

async function pageTitle(url) {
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
    while (html.length < 65536 && !/<\/title\s*>|<\/head>|<body\b/i.test(html)) {
      const { value, done } = await reader.read();
      if (done) break;
      html += decoder.decode(value, { stream: true });
    }
  } finally {
    await reader.cancel();
  }
  if (!html.trim()) return null;
  const title = html.split(/<body\b/i, 1)[0].match(/<title\b[^>]*>([\s\S]*?)<\/title\s*>/i)?.[1] || '';
  return clean(decode(title));
}

function card(repo, url, title, intro) {
  const key = groupFor(repo, title);
  const [label, color] = groups[key];
  const brand = url + 'assets/brand.svg';
  return `        <a class="item" data-auto data-project="${repo.name}" data-group="${key}" data-terms="${label}" href="${url}">
          <span class="cover ${color}" aria-hidden="true">
            <img class="brand-icon optional-brand-icon" src="${brand}" alt="" decoding="async">
            <svg class="line" viewBox="0 0 42 42"><path d="M21 12Q13 6 4 8v24q9-2 17 4 8-6 17-4V8q-9-2-17 4v24"/></svg>
          </span>
          <div class="info">
            <h2>${escape(title)}</h2>
            <p>${escape(intro)}</p>
          </div>
          <svg class="line arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 19 19 5M6 5h13v13"/></svg>
        </a>`;
}

// Keep presentation (cover, links, groups) separate from the two live fields.
// The API token never goes to a Pages URL. Limit concurrent requests on mobile.
export async function syncProjects(repos, known) {
  const names = new Set([...known].map(name => name.toLowerCase()));
  const unique = new Map();
  for (const repo of repos) {
    if (eligible(repo)) unique.set(repo.name.toLowerCase(), repo);
  }
  const projects = [...unique.values()];
  const changes = new Map();
  const cards = [];
  let next = 0;
  async function worker() {
    while (next < projects.length) {
      const index = next++;
      const repo = projects[index];
      const name = repo.name.toLowerCase();
      const url = 'https://' + host + '/' + repo.name + '/';
      let title = null;
      try {
        title = await pageTitle(url);
      } catch {
        console.warn('Pages unavailable, will retry: ' + repo.name);
      }
      // GitHub uses null for an explicitly cleared description. A missing field
      // is not a request to erase the previous text.
      const description = repo.description === null ? '' :
        typeof repo.description === 'string' ? clean(repo.description) : undefined;
      if (names.has(name)) {
        changes.set(name, { title, description });
      } else if (title !== null) {
        cards[index] = card(repo, url, title || repo.name, description || '');
      }
    }
  }
  await Promise.all(Array.from({length: Math.min(4, projects.length)}, worker));
  return { fresh: cards.filter(Boolean), changes };
}
