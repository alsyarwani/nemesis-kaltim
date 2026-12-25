#!/usr/bin/env node
// Nemesis-Kaltim — konverter JSONL siap-dashboard -> berkas SQL bulk MariaDB.
// Menghitung owner_type / severity / risk_score / is_priority / is_flagged /
// provinsi / kabkota (menyalin logika seed.js Nemesis) supaya MariaDB setara dashboard.
// Driver-free: hasilnya diterapkan dengan klien `mariadb`/`mysql` + kredensial.
//
// Jalankan: node db/to-sql.mjs [--in out/year-2026.part-00001.jsonl] [--out db/load-kaltim-2026.sql]

import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : d; };

const IN = path.resolve(ROOT, arg('in', 'out/year-2026.part-00001.jsonl'));
const OUT = path.resolve(ROOT, arg('out', 'db/load-kaltim-2026.sql'));
const SEV = { low: 1, med: 2, high: 3, absurd: 4 };

function ownerType(lembaga) {
  const s = String(lembaga || '').toLowerCase();
  if (/(kementerian|lembaga|instansi pusat|badan nasional|mabes|kepolisian|kejaksaan|tni)/.test(s)) return 'central';
  if (/(provinsi|pemprov|pemerintah provinsi)/.test(s)) return 'provinsi';
  if (/(kab\.|kabupaten|kota|pemkab|pemkot|pemerintah kab|pemerintah kota)/.test(s)) return 'kabkota';
  return 'other';
}
function clamp(v, max) { return v == null ? v : String(v).slice(0, max); }
function dedupSumber(v) {
  if (!v) return v;
  const seen = new Set(), out = [];
  for (const t of String(v).split(',').map((x) => x.trim()).filter(Boolean)) {
    if (!seen.has(t)) { seen.add(t); out.push(t); }
  }
  return out.join(', ');
}
function splitLok(lok) {
  // paket bisa multi-lokasi (dipisah '|'); ambil lokasi pertama utk provinsi/kabkota.
  const first = String(lok || '').split('|')[0];
  const parts = first.split(',').map((x) => x.trim()).filter(Boolean);
  return { provinsi: clamp(parts[0] || null, 100), kabkota: clamp(parts.slice(1).join(', ') || null, 150) };
}
const q = (v) => (v === null || v === undefined ? 'NULL' : `'${String(v).replace(/\\/g, '\\\\').replace(/'/g, "''")}'`);
const n = (v) => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? 'NULL' : String(Number(v)));
const b = (v) => (v === true || v === 1 ? 1 : v === false || v === 0 ? 0 : 'NULL');

const COLS = ['id','tahun','lembaga','owner_type','satker','paket','jenis_pengadaan','metode','lokasi_raw','provinsi','kabkota','pagu','pemilihan','sumber_dana','is_umkm','dalam_negeri','volume','uraian','spesifikasi','severity','reason','potensi_pemborosan','is_mencurigakan','is_pemborosan','risk_score','is_priority','is_flagged','ai_analyzed','ai_model','id_kldi','ids_lokasi','lokasi_filter_id','ditarik','dianalisis'];

function rowValues(r) {
  const t = r.tags || {};
  const sev = SEV[t.isInappropriateUse] ? t.isInappropriateUse : 'low';
  const mencurigakan = !!t.isMencurigakan, pemborosan = !!t.isPemborosan;
  const pot = Number(r.potensiPemborosan || 0);
  const risk = (mencurigakan ? 1 : 0) + (pemborosan ? 1 : 0) + SEV[sev];
  const active = (mencurigakan ? 1 : 0) + (pemborosan ? 1 : 0) + (sev !== 'low' ? 1 : 0);
  const { provinsi, kabkota } = splitLok(r.lokasi);
  const s = r._sirup || {}, ai = r._ai || {};
  const vals = [
    n(r.id), n(r._sirup?.tahunAnggaran || 2026), q(clamp(r.lembaga, 512)), q(ownerType(r.lembaga)), q(clamp(r.satker, 512)), q(r.paket),
    q(clamp(r.jenisPengadaan, 80)), q(clamp(r.metode, 120)), q(r.lokasi), q(provinsi), q(kabkota), n(r.pagu), q(clamp(r.pemilihanDate, 40)), q(clamp(dedupSumber(r.sumberDana), 512)),
    b(r.isUMKM), b(r.dalamNegeri), q(clamp(r.volumePekerjaan, 512)), q(r.uraianPekerjaan), q(r.spesifikasiPekerjaan),
    q(sev), q(r.reason), (Number.isFinite(pot) ? pot.toFixed(2) : '0.00'), mencurigakan ? 1 : 0, pemborosan ? 1 : 0,
    risk, pot > 0 || risk >= 2 ? 1 : 0, active > 0 ? 1 : 0, ai.analyzed ? 1 : 0, q(ai.model),
    q(s.idKldi), q(s.idsLokasi), n(s.lokasiFilterId), q((s.ditarik || '').replace('T', ' ').replace('Z', '').slice(0, 19) || null), q((ai.at || '').replace('T', ' ').replace('Z', '').slice(0, 19) || null),
  ];
  return `(${vals.join(',')})`;
}

async function main() {
  if (!fs.existsSync(IN)) { console.error(`Input tak ada: ${IN}`); process.exit(1); }
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  const out = fs.createWriteStream(OUT);
  out.write(`-- auto-generated ${new Date().toISOString()} dari ${path.basename(IN)}\nUSE nemesis_kaltim;\nSET autocommit=0;\n`);
  const upd = COLS.filter((c) => c !== 'id').map((c) => `${c}=VALUES(${c})`).join(',');
  const rl = readline.createInterface({ input: fs.createReadStream(IN), crlfDelay: Infinity });
  let buf = [], total = 0;
  const flush = () => {
    if (!buf.length) return;
    out.write(`INSERT INTO paket (${COLS.join(',')}) VALUES\n${buf.join(',\n')}\nON DUPLICATE KEY UPDATE ${upd};\n`);
    buf = [];
  };
  for await (const line of rl) {
    const t = line.trim(); if (!t) continue;
    let r; try { r = JSON.parse(t); } catch { continue; }
    buf.push(rowValues(r)); total++;
    if (buf.length >= 500) flush();
  }
  flush();
  out.write('COMMIT;\n');
  await new Promise((r) => out.end(r));
  console.log(`${total} paket -> ${OUT}`);
  console.log(`Terapkan (butuh kredensial MariaDB):`);
  console.log(`  mariadb -h <DB_HOST> -u nemesis -p nemesis_kaltim < db/schema.mariadb.sql`);
  console.log(`  mariadb -h <DB_HOST> -u nemesis -p < ${path.relative(ROOT, OUT)}`);
}
main().catch((e) => { console.error('FATAL:', e.message); process.exit(1); });
