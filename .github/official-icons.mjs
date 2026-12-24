// Keep the curated endpoints separate from automatically verified sites.
import { discovery } from './site-discovery.mjs';
import { embeddedIcon, brandPaths } from '../assets/catalog.mjs';

// The fixed URLs include vendor CDNs linked from the official home pages.
const sources = {
  muse: 'https://muse.ai/favicon.ico',
  notion: 'https://www.notion.com/front-static/logo-ios-v2.png',
  cursor: 'https://cursor.com/marketing-static/icon-192x192-light.png',
  kimi: 'https://www.kimi.com/pwa-192.png',
  mira: 'https://mira.pro/apple-icon.png',
  orca: 'https://orca.dev/apple-icon.png',
  doubaowork: 'https://lf-flow-web-cdn.doubao.com/obj/flow-doubao/doubao/doubaowork_website_logo_76.png',
  qwenwork: 'https://img.alicdn.com/imgextra/i4/O1CN01HdCyPs1MZh3Szwmxo_!!6000000001449-2-tps-180-180.png',
  deepseek: 'https://www.deepseek.com/favicon.ico',
  gemini: 'https://www.gstatic.com/lamda/images/gemini_sparkle_4g_512_lt_f94943af3be039176192d.png',
  claude: 'https://claude.ai/favicon.ico',
  openai: 'https://openai.com/apple-icon.png',
  chatgpt: 'https://chatgpt.com/cdn/assets/startup-v2/optimized/assets/favicon-48x48.7d42b2e65f.png',
  figma: 'https://static.figma.com/app/icon/2/icon-128.png',
  notebooklm: 'https://notebook.google/assets/favicons/light_mode/favicon-32x32.png',
  canva: 'https://static.canva.com/domain-assets/canva/static/images/apple-touch-180x180-1.png',
  antigravity: 'https://antigravity.google/apple-touch-icon.png',
  perplexity: 'https://www.perplexity.ai/favicon.ico'
};
// Use the series artwork where the site offers only a generic parent-company
// icon, an unsupported format or a blocked download.
const bundled = {
  claudecode: 'assets/brands/claude-code-orangebook.svg',
  codex: 'assets/brands/codex-whitepaper.svg',
  grok: 'assets/brands/grok-bot-blackbook.svg',
  workbuddy: 'assets/brands/workbuddy-greenbook.png'
};
const aliases = new Map([
  ['metamuse', 'muse'], ['miraai', 'mira'], ['orcaide', 'orca'], ['grokbot', 'grok'],
  ['googleantigravity', 'antigravity'], ['googlegemini', 'gemini'], ['googlenotebooklm', 'notebooklm'],
  ['千问办公', 'qwenwork'], ['通义千问办公', 'qwenwork'], ['豆包工作', 'doubaowork'],
  ['深度求索', 'deepseek'], ['腾讯workbuddy', 'workbuddy'], ['perplexityai', 'perplexity']
]);

// Only a complete product name in the main title can trigger a lookup.
// Mixed titles and examples in subtitles do not identify a single product.
function bookKey(title) {
  return title.normalize('NFKC').split(/[·｜|：:—]/, 1)[0].toLowerCase()
    .replace(/[\s_-]+/g, '').replace(/v?\d+(?:\.\d+)+$/, '')
    .replace(/(?:入门|实用|用户|操作|使用|说明书?|指南|手册|教程|[白黑蓝绿橙黄红紫粉灰]皮书|whitepaper|handbook|guide)+$/, '');
}

export function product(title) {
  const key = bookKey(title);
  const id = aliases.get(key) || key;
  return Object.hasOwn(sources, id) || Object.hasOwn(bundled, id) ? id : undefined;
}

const options = () => ({
  credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
  signal: AbortSignal.timeout(6000)
});
const maxSize = 256 * 1024;

function format(bytes) {
  const dimension = n => n >= 16 && n <= 1024;
  if (bytes.length >= 45 && bytes.toString('hex', 0, 16) === '89504e470d0a1a0a0000000d49484452' &&
      dimension(bytes.readUInt32BE(16)) && dimension(bytes.readUInt32BE(20)) &&
      bytes.toString('ascii', bytes.length - 8, bytes.length - 4) === 'IEND') return 'png';
  if (bytes.length < 22 || bytes.readUInt32LE(0) !== 65536) return;
  const count = bytes.readUInt16LE(4);
  if (!count || count > 32 || bytes.length < 6 + count * 16) return;
  for (let n = 6; n < 6 + count * 16; n += 16) {
    const offset = bytes.readUInt32LE(n + 12), size = bytes.readUInt32LE(n + 8);
    if (size < 40 || offset < 6 + count * 16 || offset + size > bytes.length) return;
  }
  return 'x-icon';
}

export function encodeIcon(bytes, contentType) {
  if (!bytes?.length || bytes.length > maxSize || !/^image\/(?:png|x-icon|vnd\.microsoft\.icon)$/i.test(contentType)) return;
  const type = format(bytes);
  if (type && (type === 'png') === (contentType.toLowerCase() === 'image/png')) return 'data:image/' + type + ';base64,' + bytes.toString('base64');
}

async function download(id) {
  if (Object.hasOwn(bundled, id)) return bundled[id];
  const res = await fetch(sources[id], options());
  if (res.status !== 200 || !/^image\/(?:png|x-icon|vnd\.microsoft\.icon)(?:;|$)/i.test(res.headers.get('content-type') || '')
      || Number(res.headers.get('content-length')) > maxSize || !res.body) {
    await res.body?.cancel();
    return;
  }
  const parts = [];
  let total = 0;
  for await (const chunk of res.body) {
    total += chunk.byteLength;
    if (total > maxSize) return;
    parts.push(chunk);
  }
  return encodeIcon(Buffer.concat(parts), res.headers.get('content-type').split(';')[0]);
}

// A network error is not evidence that a book is missing its own icon.
async function missing(root, source) {
  const paths = new Set([source, ...brandPaths.map(path => root + path)]);
  for (const url of paths) {
    if (!url.startsWith(root) || !/^(?:[\w-]+\/)*[\w-][\w.-]*$/.test(url.slice(root.length))) return false;
    const r = await fetch(url, { ...options(), headers: { Range: 'bytes=0-63' } });
    await r.body?.cancel();
    if ([404, 410].includes(r.status)) continue;
    if (!r.ok || /^image\//i.test(r.headers.get('content-type') || '')) return false;
  }
  return !(await embeddedIcon(root));
}

// Store the validated bytes in the static shelf, not an external image URL.
// A successful match is reused until the primary product changes.
export async function cacheOfficialIcons(html, registry, discover = discovery()) {
  const autoCards = /<a class="item" data-auto data-project="([\w.-]+)"[^>]*>[\s\S]*?<\/a>/g;
  const cards = [...html.matchAll(autoCards)];
  const cached = new Map(), replacements = new Map();
  const attr = / data-product="([\w-]+)" data-official="([^"]+)"/;
  for (const [card] of cards) {
    const old = card.match(attr);
    if (old && (old[2] === bundled[old[1]] ||
        /^data:image\/(?:png|x-icon);base64,[a-z0-9+/]+=*$/i.test(old[2]))) cached.set(old[1], old[2]);
  }
  for (const [card, name] of cards) {
    const source = card.match(/<img class="brand-icon optional-brand-icon" src="([^"]+)"/)?.[1];
    if (!source || /^\.+$/.test(name)) continue;
    const title = card.match(/<h2>(.*?)<\/h2>/)?.[1] || '';
    const fixed = product(title);
    const key = bookKey(title);
    const id = fixed || 'auto-' + Buffer.from(key).toString('hex');
    const clean = card.replace(attr, '');
    if (clean !== card) replacements.set(card, clean);
    if (!fixed && (!registry || !/^[\p{Script=Han}a-z0-9]{2,48}$/u.test(key))) continue;
    const root = 'https://paul090515.github.io/' + name + '/';
    try {
      const registered = registry && Object.hasOwn(registry, key) ? registry[key] : undefined;
      if (!cached.has(id) || (!fixed && (!registered || !card.includes('data-product="' + id + '"')))) {
        if (!(await missing(root, source))) continue;
        if (fixed) {
          cached.set(id, await download(id));
        } else {
          const result = await discover(key, root, encodeIcon, registered);
          if (!result) continue;
          registry[key] = result.entry;
          cached.set(id, result.image);
        }
      }
      const image = cached.get(id);
      if (image) {
        const attributes = ' data-product="' + id + '" data-official="' + image + '"';
        replacements.set(card, clean.replace(/<img class="brand-icon optional-brand-icon"[^>]+/, tag => tag + attributes));
      }
    } catch {
      console.warn('Could not check brand icon for ' + name + ', retry on next sync');
    }
  }
  return html.replace(autoCards, card => replacements.get(card) || card);
}
