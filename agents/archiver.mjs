// Nemesis-Kaltim — archiver: snapshot tier-★ (offline:true) -> disk + hash -> SQL.
// Menyimpan bita MENTAH apa adanya ke arsip/<id>/<ts>.<ext>, hitung sha256,
// dedup via sha (lewati jika identik dgn snapshot terakhir), tulis load-arsip.sql.
// Prinsip PISS-KTB: rekam jejak publik yang bisa ditarik/diubah, apa adanya.
import { writeFileSync, mkdirSync, existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { ambil, sha256, sqlStr, loadSources, sleep } from './lib.mjs';

const DIR = dirname(fileURLToPath(import.meta.url));      // /work/agents
const ROOT = dirname(DIR);                                 // /work
const OUT = join(DIR, 'out');
const ARSIP = join(ROOT, 'arsip');
mkdirSync(OUT, { recursive: true });
mkdirSync(ARSIP, { recursive: true });

// Prioritas: default hanya Kaltim + nasional inti (daerah lain: ONLY_KALTIM=0 utk ikut).
const ONLY_KALTIM = process.env.ONLY_KALTIM !== '0';

// state sha terakhir per source utk hindari berkas duplikat di disk.
const STATE = join(OUT, 'arsip-state.json');
let state = {};
try { if (existsSync(STATE)) state = JSON.parse(readFileSync(STATE, 'utf8')); } catch {}

function ext(mime, url) {
  if (/pdf/.test(mime)) return 'pdf';
  if (/json/.test(mime)) return 'json';
  if (/xml/.test(mime)) return 'xml';
  if (/html/.test(mime) || /^text\//.test(mime)) return 'html';
  const m = (url.split('?')[0].match(/\.([a-z0-9]{2,5})$/i) || [])[1];
  return (m || 'bin').toLowerCase();
}
function tsName() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}-${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}`;
}

const sumber = loadSources(join(DIR, 'sources.json')).filter(
  (s) => s.enabled !== false && s.offline === true &&
    (!ONLY_KALTIM || s.prioritas === 'kaltim' || s.prioritas === 'nasional')
);

const rows = [];
const report = [];
let ok = 0, gagal = 0, baru = 0, sama = 0;

for (const s of sumber) {
  const r = await ambil(s.url, { timeoutMs: 30000 });
  if (!r.ok || !r.buf || r.buf.length === 0) {
    gagal++;
    report.push({ id: s.id, url: s.url, status: r.status, error: r.error || 'http', simpan: false });
    await sleep(800);
    continue;
  }
  const hash = sha256(r.buf);
  ok++;
  if (state[s.id] === hash) {
    sama++;
    report.push({ id: s.id, status: r.status, bytes: r.buf.length, simpan: false, alasan: 'identik' });
    await sleep(800);
    continue;
  }
  const e = ext(r.mime, r.finalUrl);
  const rel = join('arsip', s.id, `${tsName()}.${e}`);
  const abs = join(ROOT, rel);
  mkdirSync(dirname(abs), { recursive: true });
  writeFileSync(abs, r.buf);
  state[s.id] = hash;
  baru++;
  rows.push(
    `(${sqlStr(s.id)},${sqlStr(r.finalUrl.slice(0, 1024))},${sqlStr(rel)},` +
    `${sqlStr(r.mime || null)},${r.buf.length},${sqlStr(hash)},${r.status})`
  );
  report.push({ id: s.id, status: r.status, bytes: r.buf.length, simpan: true, path: rel });
  await sleep(800);
}

let sql = '-- auto: archiver\n';
if (rows.length) {
  sql +=
    'INSERT IGNORE INTO arsip_snapshot (source_id,url,path_berkas,mime,ukuran,sha256,http_status) VALUES\n' +
    rows.join(',\n') + ';\n';
}
writeFileSync(join(OUT, 'load-arsip.sql'), sql);
writeFileSync(STATE, JSON.stringify(state, null, 2));
writeFileSync(join(OUT, 'archiver-report.json'), JSON.stringify({ ts: new Date().toISOString(), ok, gagal, baru, sama, sumber: report }, null, 2));

console.log(`[archiver] sumber=${sumber.length} ok=${ok} gagal=${gagal} baru=${baru} sama=${sama}`);
for (const r of report) console.log(`  ${r.simpan ? 'NEW' : (r.alasan === 'identik' ? '== ' : 'XX ')} ${r.id.padEnd(20)} status=${r.status} ${r.bytes ? r.bytes + 'b' : (r.error || '')}`);
