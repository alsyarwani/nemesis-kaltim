// Nemesis-Kaltim — builder "Jejak Isu": berita <-> paket terkait -> web/berita-paket.html
// Konsumsi out/j-{berita,metrik,region,toppaket}.jsonl (ekspor MariaDB). Tanpa dependensi.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const DIR = dirname(fileURLToPath(import.meta.url));     // /work/agents/link
const AROOT = join(DIR, '..', '..');                     // /work
const OUT = join(DIR, '..', 'out');
const WEB = join(AROOT, 'web');
mkdirSync(WEB, { recursive: true });

const jl = (f) => {
  try { return readFileSync(join(OUT, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); }
  catch { return []; }
};
const berita = jl('j-berita.jsonl');
const metrik = new Map(jl('j-metrik.jsonl').map((m) => [m.kabkota + '||' + m.opd, m]));
const region = new Map(jl('j-region.jsonl').map((r) => [r.kabkota, r]));
const topMap = new Map();
for (const t of jl('j-toppaket.jsonl')) {
  const k = t.kabkota + '||' + t.opd; if (!topMap.has(k)) topMap.set(k, []); topMap.get(k).push(t);
}

const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const rp = (n) => 'Rp ' + Math.round(Number(n || 0)).toLocaleString('id-ID');
const rpSingkat = (n) => { n = Number(n || 0); if (n >= 1e12) return 'Rp ' + (n / 1e12).toFixed(2) + ' T'; if (n >= 1e9) return 'Rp ' + (n / 1e9).toFixed(1) + ' M'; if (n >= 1e6) return 'Rp ' + (n / 1e6).toFixed(0) + ' jt'; return rp(n); };
const sevWarna = { low: '#5b6b7a', med: '#c9a227', high: '#c7613f', absurd: '#b3324a' };

const referenced = new Set();
let nTertaut = 0;
const kabSet = new Set();

const cards = berita.map((b) => {
  const kab = Array.isArray(b.kabkota) ? b.kabkota : [];
  const opds = Array.isArray(b.opd) ? b.opd.map((o) => ({ nilai: o[0], skor: o[1] })) : [];
  kab.forEach((k) => kabSet.add(k));
  const tertaut = kab.length > 0 || opds.length > 0;
  if (tertaut) nTertaut++;

  const combos = [];
  for (const k of kab) for (const o of opds) {
    const mk = metrik.get(k + '||' + o.nilai);
    if (mk && mk.jml > 0) combos.push({ kabkota: k, opd: o.nilai, skor: o.skor, jml: mk.jml, pagu: +mk.pagu, flagged: mk.flagged, top: topMap.get(k + '||' + o.nilai) || [] });
  }
  if (opds.length === 0 && kab.length) for (const k of kab) { const r = region.get(k); if (r) combos.push({ kabkota: k, opd: null, jml: r.jml, pagu: +r.pagu, flagged: r.flagged, top: [] }); }
  combos.sort((a, b) => b.pagu - a.pagu);
  combos.forEach((c) => { if (c.opd) { referenced.add(c.kabkota + '||' + c.opd); } });

  const kabChips = kab.map((k) => `<span class="chip kab">${esc(k.replace(/ \((Kota|Kab\.)\)/, ''))}</span>`).join('');
  const opdChips = opds.map((o) => `<span class="chip opd${o.skor >= 2 ? ' kuat' : ''}">${esc(o.nilai)}</span>`).join('');

  const totalPagu = combos.reduce((s, c) => s + (c.opd ? c.pagu : 0), 0);
  const badge = combos.length
    ? `<span class="badge">${combos.reduce((s, c) => s + c.jml, 0).toLocaleString('id-ID')} paket · ${rpSingkat(totalPagu || combos[0].pagu)}</span>` : '';

  const detail = combos.length ? `<div class="detail">${combos.map((c) => {
    const tops = (c.top || []).map((p) => `<li><span class="sev" style="background:${sevWarna[p.severity] || '#5b6b7a'}"></span>${esc(p.paket)} <em>${esc(p.satker || '')}</em> <b>${rpSingkat(p.pagu)}</b>${p.flagged ? ' <span class="flag">ditandai</span>' : ''}</li>`).join('');
    return `<div class="combo"><div class="combo-h">${esc(c.kabkota.replace(/ \((Kota|Kab\.)\)/, ''))}${c.opd ? ' · ' + esc(c.opd) : ' · (seluruh OPD)'} — <b>${c.jml.toLocaleString('id-ID')} paket</b> · ${rpSingkat(c.pagu)}${c.flagged ? ` · <span class="flag">${c.flagged} ditandai</span>` : ''}</div>${tops ? `<ul>${tops}</ul>` : ''}</div>`;
  }).join('')}</div>` : '';

  const regionAttr = kab.map((k) => k).join('|') || '-';
  const tgl = b.terbit ? esc(String(b.terbit).slice(0, 10)) : '';
  return { tertaut, totalPagu, html:
`<article class="card${tertaut ? '' : ' kosong'}" data-region="${esc(regionAttr)}" data-tertaut="${tertaut ? 1 : 0}">
  <div class="meta"><span class="src">${esc(b.source)}</span>${tgl ? `<span class="tgl">${tgl}</span>` : ''}</div>
  <a class="judul" href="${esc(b.url)}" target="_blank" rel="noopener">${esc(b.judul)}</a>
  <div class="chips">${kabChips}${opdChips}${badge || (tertaut ? '' : '<span class="chip none">tak tertaut</span>')}</div>
  ${detail ? `<details><summary>paket terkait</summary>${detail}</details>` : ''}
</article>` };
});

const paguReferenced = [...referenced].reduce((s, k) => s + (+(metrik.get(k)?.pagu) || 0), 0);
const blindspots = [...metrik.values()].filter((m) => !referenced.has(m.kabkota + '||' + m.opd) && m.jml > 0)
  .sort((a, b) => b.pagu - a.pagu).slice(0, 8);
const hotspots = [...referenced].map((k) => metrik.get(k)).filter((m) => m && m.flagged > 0)
  .sort((a, b) => b.flagged - a.flagged || b.pagu - a.pagu).slice(0, 8);

const kabList = [...kabSet].sort();
const cardsSorted = cards.sort((a, b) => (b.tertaut - a.tertaut) || (b.totalPagu - a.totalPagu));

const html = `<!DOCTYPE html>
<html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Jejak Isu — Berita ↔ Paket (Kaltim)</title>
<style>
:root{--bg:#0e1621;--panel:#16222f;--line:#243444;--ink:#e6edf3;--mut:#8aa0b4;--kab:#2f6f9f;--opd:#4f7a4a;--acc:#c9a227}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 system-ui,Segoe UI,Roboto,sans-serif}
header{padding:20px 22px;border-bottom:1px solid var(--line);background:linear-gradient(180deg,#16222f,#0e1621)}
h1{margin:0 0 4px;font-size:20px}.sub{color:var(--mut);font-size:13px}
.tiles{display:flex;flex-wrap:wrap;gap:12px;padding:16px 22px}
.tile{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:12px 16px;min-width:150px}
.tile b{display:block;font-size:22px}.tile span{color:var(--mut);font-size:12px}
.wrap{display:grid;grid-template-columns:1fr 320px;gap:18px;padding:0 22px 40px}
@media(max-width:900px){.wrap{grid-template-columns:1fr}}
.filters{display:flex;flex-wrap:wrap;gap:6px;padding:0 22px 12px}
.fbtn{background:var(--panel);border:1px solid var(--line);color:var(--ink);border-radius:999px;padding:5px 12px;font-size:13px;cursor:pointer}
.fbtn.on{background:var(--kab);border-color:var(--kab)}
.card{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:14px 16px;margin-bottom:12px}
.card.kosong{opacity:.55}
.meta{display:flex;justify-content:space-between;color:var(--mut);font-size:12px;margin-bottom:4px}
.judul{color:var(--ink);font-weight:600;text-decoration:none;font-size:16px}.judul:hover{color:#fff;text-decoration:underline}
.chips{margin-top:8px;display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.chip{font-size:12px;padding:2px 9px;border-radius:999px;border:1px solid var(--line)}
.chip.kab{background:rgba(47,111,159,.22);border-color:var(--kab)}
.chip.opd{background:rgba(79,122,74,.18);border-color:var(--opd)}
.chip.opd.kuat{font-weight:700}
.chip.none,.chip.none+*{color:var(--mut)}
.badge{margin-left:auto;background:var(--acc);color:#1b1500;font-weight:700;font-size:12px;padding:3px 10px;border-radius:999px}
details{margin-top:10px}summary{cursor:pointer;color:var(--mut);font-size:13px}
.combo{margin:10px 0;padding:8px 10px;background:#101a26;border:1px solid var(--line);border-radius:8px}
.combo-h{font-size:13px}.combo ul{margin:6px 0 0;padding-left:4px;list-style:none}
.combo li{font-size:12.5px;color:#cdd9e3;padding:3px 0;border-top:1px dashed var(--line)}
.combo li em{color:var(--mut);font-style:normal}.combo li b{color:var(--acc)}
.sev{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:6px;vertical-align:middle}
.flag{color:#e28f76;font-weight:600}
aside{position:sticky;top:12px;align-self:start}
.box{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:12px 14px;margin-bottom:14px}
.box h3{margin:0 0 8px;font-size:14px}.box .row{font-size:12.5px;display:flex;justify-content:space-between;gap:8px;padding:4px 0;border-top:1px solid var(--line)}
.box .row span{color:var(--mut)}.muted{color:var(--mut);font-size:12px}
footer{padding:16px 22px;color:var(--mut);font-size:12px;border-top:1px solid var(--line)}
</style></head><body>
<header>
  <h1>Jejak Isu — Berita ↔ Paket Pengadaan (Kaltim)</h1>
  <div class="sub">Tautan heuristik berita publik ke lembaga/OPD & paket SIRUP per kab/kota. Label <b>indikasi</b>, bukan tuduhan. Dibuat ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC.</div>
</header>
<div class="tiles">
  <div class="tile"><b>${berita.length.toLocaleString('id-ID')}</b><span>berita terindeks</span></div>
  <div class="tile"><b>${nTertaut.toLocaleString('id-ID')}</b><span>berita tertaut</span></div>
  <div class="tile"><b>${kabList.length}</b><span>kab/kota tercakup</span></div>
  <div class="tile"><b>${rpSingkat(paguReferenced)}</b><span>pagu paket pada isu tertaut</span></div>
</div>
<div class="filters" id="filters">
  <button class="fbtn on" data-f="*">Semua</button>
  <button class="fbtn" data-f="tertaut">Hanya tertaut</button>
  ${kabList.map((k) => `<button class="fbtn" data-f="${esc(k)}">${esc(k.replace(/ \((Kota|Kab\.)\)/, ''))}</button>`).join('')}
</div>
<div class="wrap">
  <main id="list">${cardsSorted.map((c) => c.html).join('\n')}</main>
  <aside>
    <div class="box"><h3>⚠️ Titik buta (pagu besar, belum ada berita)</h3>
      ${blindspots.length ? blindspots.map((m) => `<div class="row"><span>${esc(m.kabkota.replace(/ \((Kota|Kab\.)\)/, ''))} · ${esc(m.opd)}</span><b>${rpSingkat(m.pagu)}</b></div>`).join('') : '<div class="muted">—</div>'}
    </div>
    <div class="box"><h3>🔥 Hotspot (ada berita + paket ditandai)</h3>
      ${hotspots.length ? hotspots.map((m) => `<div class="row"><span>${esc(m.kabkota.replace(/ \((Kota|Kab\.)\)/, ''))} · ${esc(m.opd)}</span><b>${m.flagged} ditandai</b></div>`).join('') : '<div class="muted">Belum ada paket ditandai (analyzer AI belum jalan).</div>'}
    </div>
    <div class="box muted">Severity paket saat ini mayoritas <i>low</i> karena label anomali AI belum dijalankan. Jalankan analyzer utk mengisi "ditandai".</div>
  </aside>
</div>
<footer>Sumber: pemantau Nemesis-Kaltim (feed/sitemap berita + arsip) ↔ paket SIRUP 2026 (MariaDB nemesis_kaltim). Tautan dibentuk dari kecocokan nama kab/kota & kata kunci OPD pada judul/ringkas berita.</footer>
<script>
const btns=[...document.querySelectorAll('.fbtn')],cards=[...document.querySelectorAll('.card')];
document.getElementById('filters').addEventListener('click',e=>{const b=e.target.closest('.fbtn');if(!b)return;
 btns.forEach(x=>x.classList.toggle('on',x===b));const f=b.dataset.f;
 cards.forEach(c=>{let v=true;if(f==='tertaut')v=c.dataset.tertaut==='1';else if(f!=='*')v=(c.dataset.region||'').split('|').includes(f);c.style.display=v?'':'none';});});
</script>
</body></html>`;

writeFileSync(join(WEB, 'berita-paket.html'), html);
console.log(`[link] berita=${berita.length} tertaut=${nTertaut} kabkota=${kabList.length} metrik=${metrik.size} -> web/berita-paket.html (${Math.round(html.length / 1024)} KB)`);
