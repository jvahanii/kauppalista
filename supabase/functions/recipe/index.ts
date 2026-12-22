// Reads the ingredients of a recipe page, for adding them to the shopping list.
//
// The browser cannot read other sites' pages itself, so the app sends the address here. The
// function fetches the page and gives back only the recipe's name and ingredient lines, from
// the page's schema.org Recipe data (JSON-LD, or microdata as a fallback). It never returns the
// page itself, and it only fetches public web addresses.
//
// Deployed with verify_jwt off: the app's publishable key is not a JWT.

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'apikey, authorization, content-type, x-client-info',
};

const MAX_BYTES = 3_000_000;
const TIMEOUT_MS = 10_000;
const MAX_REDIRECTS = 4;
const MAX_LINES = 150;

function reply(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
}

// ------------------------------------------------------------ public addresses only

function privateV4(ip: string) {
  const p = ip.split('.').map(Number);
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b] = p;
  return a === 0 || a === 10 || a === 127 || a >= 224
    || (a === 100 && b >= 64 && b <= 127) // shared address space
    || (a === 169 && b === 254) // link-local, cloud metadata
    || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && b === 168)
    || (a === 192 && b === 0)
    || (a === 198 && (b === 18 || b === 19));
}

function privateV6(ip: string) {
  const v = ip.toLowerCase().replace(/^\[|\]$/g, '');
  if (v === '::' || v === '::1') return true;
  const mapped = v.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return privateV4(mapped[1]);
  return /^(?:f[cd]|fe[89ab]|ff)/.test(v) || v.startsWith('::ffff:') || v.startsWith('64:ff9b:');
}

async function assertPublic(url: URL) {
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('bad address');
  if (url.port && url.port !== '80' && url.port !== '443') throw new Error('bad address');
  if (url.username || url.password) throw new Error('bad address');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
    if (privateV4(host)) throw new Error('bad address');
    return;
  }
  if (host.includes(':')) {
    if (privateV6(host)) throw new Error('bad address');
    return;
  }
  if (!host.includes('.') || /\.(?:local|localhost|internal|lan|home|corp)$/i.test(host)) throw new Error('bad address');
  const found: string[] = [];
  for (const type of ['A', 'AAAA'] as const) {
    try { found.push(...await Deno.resolveDns(host, type)); } catch { /* no such records */ }
  }
  if (!found.length) throw new Error('not found');
  if (found.some((ip) => (ip.includes(':') ? privateV6(ip) : privateV4(ip)))) throw new Error('bad address');
}

// Fetches the page, following redirects by hand so that every hop is checked.
async function fetchPage(address: string) {
  let url = new URL(address);
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    await assertPublic(url);
    const res = await fetch(url, {
      redirect: 'manual',
      signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; OstoslistaRecipeImport/1.0; +https://www.ostoslista.app)',
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'fi,en;q=0.8',
      },
    });
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      await res.body?.cancel();
      url = new URL(res.headers.get('location')!, url);
      continue;
    }
    if (!res.ok) throw new Error(`page ${res.status}`);
    const type = res.headers.get('content-type') || '';
    if (type && !/html|xml/i.test(type)) throw new Error('not a page');
    return await readText(res);
  }
  throw new Error('too many redirects');
}

async function readText(res: Response) {
  const reader = res.body!.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (size < MAX_BYTES) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.length;
  }
  await reader.cancel().catch(() => {});
  const all = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) { all.set(c, at); at += c.length; }
  return new TextDecoder().decode(all.subarray(0, Math.min(size, MAX_BYTES)));
}

// ------------------------------------------------------------ reading the recipe

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  frac12: '½', frac14: '¼', frac34: '¾', auml: 'ä', ouml: 'ö', aring: 'å', Auml: 'Ä', Ouml: 'Ö', Aring: 'Å',
  eacute: 'é', ndash: '–', mdash: '—', deg: '°' };

function decode(text: string) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/gi, (whole, name: string) => {
    if (name[0] === '#') {
      const n = name[1].toLowerCase() === 'x' ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : whole;
    }
    return ENTITIES[name] ?? whole;
  });
}

// One line of text: tags taken away, entities decoded (twice, as some sites encode them twice).
function clean(text: unknown) {
  if (typeof text !== 'string') return '';
  return decode(decode(text.replace(/<[^>]*>/g, ' '))).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

function isRecipe(node: Record<string, unknown>) {
  const type = node['@type'];
  return (Array.isArray(type) ? type : [type]).some((t) => typeof t === 'string' && /(^|[/:])Recipe$/i.test(t));
}

function findRecipes(node: unknown, out: Record<string, unknown>[], depth = 0) {
  if (!node || typeof node !== 'object' || depth > 8) return;
  if (Array.isArray(node)) {
    for (const n of node) findRecipes(n, out, depth + 1);
    return;
  }
  const obj = node as Record<string, unknown>;
  if (isRecipe(obj)) out.push(obj);
  for (const key of ['@graph', 'mainEntity', 'mainEntityOfPage', 'itemListElement', 'item', 'hasPart']) {
    if (key in obj) findRecipes(obj[key], out, depth + 1);
  }
}

function parseJson(text: string) {
  try { return JSON.parse(text); } catch { /* try once more without control characters */ }
  try { return JSON.parse(text.replace(/[\u0000-\u001f]+/g, ' ')); } catch { return null; }
}

function ingredientLines(value: unknown): string[] {
  if (typeof value === 'string') return value.split(/\r?\n/).map(clean).filter(Boolean);
  if (Array.isArray(value)) return value.flatMap(ingredientLines);
  if (value && typeof value === 'object') {
    const v = value as Record<string, unknown>;
    return ingredientLines(v.text ?? v.name ?? '');
  }
  return [];
}

function fromJsonLd(html: string) {
  const recipes: Record<string, unknown>[] = [];
  const scripts = html.matchAll(/<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi);
  for (const [, body] of scripts) findRecipes(parseJson(body.trim().replace(/^<!\[CDATA\[|\]\]>$/g, '')), recipes);
  for (const r of recipes) {
    const ingredients = ingredientLines(r.recipeIngredient ?? r.ingredients);
    if (ingredients.length) return { title: clean(r.name), ingredients };
  }
  return null;
}

function fromMicrodata(html: string) {
  const ingredients: string[] = [];
  const tags = html.matchAll(/<([a-z0-9]+)\b([^>]*\bitemprop\s*=\s*["'](?:recipeIngredient|ingredients)["'][^>]*)>([\s\S]*?)<\/\1>/gi);
  for (const [, , attrs, inner] of tags) {
    const content = attrs.match(/\bcontent\s*=\s*"([^"]*)"|\bcontent\s*=\s*'([^']*)'/i);
    const line = clean(content ? (content[1] ?? content[2]) : inner);
    if (line) ingredients.push(line);
  }
  if (!ingredients.length) return null;
  const name = html.match(/\bitemprop\s*=\s*["']name["'][^>]*>([\s\S]*?)</i);
  return { title: clean(name?.[1] ?? ''), ingredients };
}

function pageTitle(html: string) {
  const og = html.match(/<meta\b[^>]*property\s*=\s*["']og:title["'][^>]*content\s*=\s*["']([^"']*)["']/i);
  const title = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  return clean(og?.[1] ?? title?.[1] ?? '');
}

// ------------------------------------------------------------ serving

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  if (req.method !== 'POST') return reply(405, { error: 'method' });
  let address = '';
  try {
    address = String((await req.json()).url || '').trim();
    new URL(address);
  } catch {
    return reply(400, { error: 'address' });
  }
  let html: string;
  try {
    html = await fetchPage(address);
  } catch (err) {
    return reply(502, { error: 'fetch', detail: String((err as Error).message || err).slice(0, 100) });
  }
  const recipe = fromJsonLd(html) ?? fromMicrodata(html);
  if (!recipe) return reply(404, { error: 'no recipe', title: pageTitle(html) });
  return reply(200, {
    title: (recipe.title || pageTitle(html)).slice(0, 200),
    ingredients: recipe.ingredients.slice(0, MAX_LINES).map((line) => line.slice(0, 200)),
  });
});
