// Nemesis-Kaltim — pustaka bersama agen (tanpa dependensi npm; node 22+).
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

export const UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) ' +
  'Chrome/124.0 Safari/537.36 NemesisKaltimMonitor/0.1 (+pemantau data publik)';

export function sha256(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

// fetch dgn timeout + UA. Mengembalikan {ok, status, buf, mime, finalUrl} atau {ok:false, error}.
export async function ambil(url, { timeoutMs = 25000, accept } = {}) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      redirect: 'follow',
      signal: ac.signal,
      headers: {
        'User-Agent': UA,
        'Accept': accept || 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'id,en;q=0.8',
      },
    });
    const ab = await res.arrayBuffer();
    return {
      ok: res.ok,
      status: res.status,
      buf: Buffer.from(ab),
      mime: (res.headers.get('content-type') || '').split(';')[0].trim(),
      finalUrl: res.url || url,
    };
  } catch (e) {
    return { ok: false, status: 0, error: String(e && e.message || e) };
  } finally {
    clearTimeout(t);
  }
}

// --- Parser RSS/Atom minimalis (regex; cukup utk judul+link+tanggal) ---
function unesc(s) {
  if (s == null) return '';
  return String(s)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/\s+/g, ' ').trim();
}
function tag(block, name) {
  const m = block.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, 'i'));
  return m ? m[1] : '';
}

// Mengembalikan array {judul, url, ringkas, terbit(ISO|null), guid}
export function parseFeed(xml) {
  const items = [];
  const isAtom = /<feed[\s>]/i.test(xml) && /<entry[\s>]/i.test(xml);
  const blocks = xml.match(isAtom ? /<entry[\s>][\s\S]*?<\/entry>/gi : /<item[\s>][\s\S]*?<\/item>/gi) || [];
  for (const b of blocks) {
    let url = '';
    if (isAtom) {
      const l = b.match(/<link[^>]*href=["']([^"']+)["'][^>]*>/i);
      url = l ? l[1] : '';
    } else {
      url = unesc(tag(b, 'link')) || (b.match(/<link[^>]*href=["']([^"']+)["']/i)?.[1] ?? '');
    }
    const judul = unesc(tag(b, 'title'));
    const ringkas = unesc(tag(b, 'description') || tag(b, 'summary') || tag(b, 'content')).slice(0, 2000);
    const rawDate = unesc(tag(b, 'pubDate') || tag(b, 'published') || tag(b, 'updated') || tag(b, 'dc:date'));
    let terbit = null;
    if (rawDate) { const d = new Date(rawDate); if (!isNaN(d)) terbit = d.toISOString(); }
    const guid = unesc(tag(b, 'guid') || tag(b, 'id')) || url || judul;
    if (judul && (url || guid)) items.push({ judul, url: url || guid, ringkas, terbit, guid });
  }
  return items;
}

// Parser sitemap (urlset / sitemapindex, termasuk Google News <news:*>).
// urlset -> {kind:'urlset', items:[{loc,ntitle,ndate}]}
// index  -> {kind:'index', children:[{loc,lastmod}]}
export function parseSitemap(xml) {
  if (/<sitemapindex[\s>]/i.test(xml)) {
    const children = (xml.match(/<sitemap[\s>][\s\S]*?<\/sitemap>/gi) || []).map((b) => ({
      loc: unesc(tag(b, 'loc')),
      lastmod: unesc(tag(b, 'lastmod')),
    })).filter((x) => x.loc);
    return { kind: 'index', children };
  }
  const items = (xml.match(/<url[\s>][\s\S]*?<\/url>/gi) || []).map((b) => ({
    loc: unesc(tag(b, 'loc')),
    ntitle: unesc(tag(b, 'news:title') || tag(b, 'title')),
    ndate: unesc(tag(b, 'news:publication_date') || tag(b, 'lastmod')),
  })).filter((x) => x.loc);
  return { kind: 'urlset', items };
}

// Judul dari slug URL (fallback saat sitemap tak punya news:title).
export function titleFromUrl(u) {
  try {
    const seg = new URL(u).pathname.split('/').filter(Boolean).pop() || u;
    return decodeURIComponent(seg).replace(/\.\w+$/, '').replace(/[-_]+/g, ' ')
      .replace(/\s+/g, ' ').trim().replace(/\b\w/g, (c) => c.toUpperCase()).slice(0, 300);
  } catch { return u.slice(0, 300); }
}

// SQL helpers (loader via mysql client, bukan prepared statement).
export function sqlStr(v) {
  if (v == null) return 'NULL';
  return "'" + String(v).replace(/\\/g, '\\\\').replace(/'/g, "''").replace(/\u0000/g, '') + "'";
}
export function sqlDate(iso) {
  if (!iso) return 'NULL';
  const d = new Date(iso);
  if (isNaN(d)) return 'NULL';
  return "'" + d.toISOString().slice(0, 19).replace('T', ' ') + "'";
}

export function loadSources(path) {
  return JSON.parse(readFileSync(path, 'utf8')).sumber;
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
