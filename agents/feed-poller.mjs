// Nemesis-Kaltim — feed-poller: RSS/Atom & Google-News sitemap -> dedup -> SQL.
// Jalan di node 22 dalam docker (--network host). Tidak menyentuh DB langsung;
// menulis agents/out/load-berita.sql yang dimuat run.sh via mysql client.
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { ambil, parseFeed, parseSitemap, titleFromUrl, sha256, sqlStr, sqlDate, loadSources, sleep } from './lib.mjs';

const DIR = dirname(fileURLToPath(import.meta.url));
const OUT = join(DIR, 'out');
mkdirSync(OUT, { recursive: true });

const MAX = Number(process.env.MAX_PER_SOURCE || 50);
const XMLACCEPT = 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*';

async function fromFeed(url) {
  const r = await ambil(url, { accept: XMLACCEPT });
  if (!r.ok || !r.buf) return { status: r.status, error: r.error || 'http', items: [] };
  let items = [];
  try { items = parseFeed(r.buf.toString('utf8')); } catch {}
  return { status: r.status, items: items.slice(0, MAX) };
}

async function fromSitemap(url) {
  const r = await ambil(url, { accept: XMLACCEPT });
  if (!r.ok || !r.buf) return { status: r.status, error: r.error || 'http', items: [] };
  let p;
  try { p = parseSitemap(r.buf.toString('utf8')); } catch { return { status: r.status, items: [] }; }
  if (p.kind === 'index') {
    // pilih satu anak: utamakan yg bau 'news/berita/post', else lastmod terbaru, else pertama
    let child = p.children.find((c) => /news|berita|post|artikel|content/i.test(c.loc));
    if (!child) { p.children.sort((a, b) => new Date(b.lastmod || 0) - new Date(a.lastmod || 0)); child = p.children[0]; }
    if (!child) return { status: r.status, items: [] };
    const r2 = await ambil(child.loc, { accept: XMLACCEPT });
    if (!r2.ok || !r2.buf) return { status: r2.status, error: r2.error || 'http', items: [] };
    try { p = parseSitemap(r2.buf.toString('utf8')); } catch { return { status: r2.status, items: [] }; }
  }
  const items = (p.items || []).map((it) => {
    let terbit = null;
    if (it.ndate) { const d = new Date(it.ndate); if (!isNaN(d)) terbit = d.toISOString(); }
    return { judul: it.ntitle || titleFromUrl(it.loc), url: it.loc, ringkas: '', terbit, guid: it.loc };
  });
  items.sort((a, b) => new Date(b.terbit || 0) - new Date(a.terbit || 0));
  return { status: r.status, items: items.slice(0, MAX) };
}

const sumber = loadSources(join(DIR, 'sources.json'))
  .filter((s) => s.enabled !== false && (s.feed || s.sitemap));

const rows = [];
const report = [];
let ok = 0, gagal = 0;

for (const s of sumber) {
  const via = s.feed ? 'feed' : 'sitemap';
  const res = s.feed ? await fromFeed(s.feed) : await fromSitemap(s.sitemap);
  if (res.items.length === 0 && res.error) gagal++; else ok++;
  for (const it of res.items) {
    if (!it.judul || !(it.url || it.guid)) continue;
    const hash = sha256(s.id + '\u0000' + it.guid);
    rows.push(
      `(${sqlStr(s.id)},${sqlStr(String(it.guid).slice(0, 768))},${sqlStr(it.judul.slice(0, 1024))},` +
      `${sqlStr(String(it.url).slice(0, 1024))},${sqlStr((it.ringkas || '').slice(0, 2000))},` +
      `${sqlDate(it.terbit)},${sqlStr(hash)})`
    );
  }
  report.push({ id: s.id, via, url: s.feed || s.sitemap, status: res.status, items: res.items.length, error: res.error });
  await sleep(600);
}

let sql = '-- auto: feed-poller\n';
if (rows.length) {
  sql += 'INSERT IGNORE INTO berita (source_id,guid,judul,url,ringkas,terbit,hash_item) VALUES\n' + rows.join(',\n') + ';\n';
}
writeFileSync(join(OUT, 'load-berita.sql'), sql);
writeFileSync(join(OUT, 'poller-report.json'), JSON.stringify({ ts: new Date().toISOString(), ok, gagal, baris: rows.length, sumber: report }, null, 2));

console.log(`[poller] sumber=${sumber.length} ok=${ok} gagal=${gagal} baris=${rows.length}`);
for (const r of report) console.log(`  ${r.items > 0 ? 'OK ' : 'XX '} ${r.id.padEnd(20)} ${r.via.padEnd(8)} items=${r.items} status=${r.status}${r.error ? ' ' + r.error : ''}`);
