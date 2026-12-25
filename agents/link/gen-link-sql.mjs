// Nemesis-Kaltim — generator SQL tautan berita<->paket dari SATU kamus.
// Keluaran: db/link-tag.sql, db/metrik-opd.sql, db/export-berita.sql,
//           db/export-metrik.sql, db/export-region.sql, db/export-toppaket.sql
// Jalankan lokal:  node agents/link/gen-link-sql.mjs  (tulis ke ../../db relatif)
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const DIR = dirname(fileURLToPath(import.meta.url));
const DB = join(DIR, '..', '..', 'db');
mkdirSync(DB, { recursive: true });

const PAKET = 'nemesis_kaltim.paket'; // paket = sumber kebenaran di DB nemesis (cross-db, server sama)
const KALTIM = "provinsi LIKE '%Kalimantan Timur%'";
const TXT = "CONCAT(judul,' ',COALESCE(ringkas,''))"; // collation ci -> case-insensitive REGEXP

// [nilai kabkota persis di paket.kabkota, pola REGEXP di teks berita, kecuali?]
const KABKOTA = [
  ['Samarinda (Kota)', 'samarinda'],
  ['Balikpapan (Kota)', 'balikpapan'],
  ['Bontang (Kota)', 'bontang'],
  ['Kutai Kartanegara (Kab.)', 'kutai kartanegara|kukar|tenggarong'],
  ['Kutai Timur (Kab.)', 'kutai timur|kutim|sangatta|sangkulirang'],
  ['Kutai Barat (Kab.)', 'kutai barat|kubar|sendawar|\\bmelak\\b'],
  ['Berau (Kab.)', 'berau|tanjung redeb'],
  ['Paser (Kab.)', 'paser', 'penajam'], // exclude: 'paser' juga ada di "Penajam Paser Utara"
  ['Penajem Paser Utara (Kab.)', 'penajam|\\bppu\\b|sepaku'],
  ['Mahakam Ulu (Kab.)', 'mahakam ulu|mahulu|ujoh bilang'],
];

// [opd, pola di paket.satker, pola kuat di berita (skor2), pola lemah di berita (skor1)]
const OPD = [
  ['PUPR', 'pekerjaan umum|bina marga|cipta karya|PUPR|penataan ruang', 'pupr|pekerjaan umum|bina marga', 'jalan raya|jembatan|drainase|infrastruktur'],
  ['Pendidikan', 'pendidikan', 'disdik|dinas pendidikan', 'sekolah|guru|siswa|beasiswa'],
  ['Kesehatan', 'kesehatan|rumah sakit|RSUD|puskesmas', 'dinkes|dinas kesehatan|rsud|rumah sakit|puskesmas', 'stunting|pasien|imunisasi'],
  ['Perhubungan', 'perhubungan', 'dishub|perhubungan', 'terminal|angkutan|transportasi|pelabuhan'],
  ['Lingkungan Hidup', 'lingkungan hidup', 'dlh|lingkungan hidup', 'sampah|limbah|pencemaran|kebersihan'],
  ['Pertanian', 'pertanian|perkebunan|tanaman pangan|peternakan|perikanan|kehutanan', 'dinas pertanian|perkebunan|peternakan|perikanan|kehutanan', 'petani|sawit|panen|nelayan'],
  ['Sosial', '\\bsosial\\b', 'dinas sosial|dinsos', 'bansos|bantuan sosial|kemiskinan'],
  ['Keuangan', 'keuangan|pendapatan|BPKAD|pengelola keuangan', 'bpkad|bapenda|pendapatan daerah', 'apbd|anggaran daerah|pajak daerah|retribusi'],
  ['DPRD', 'DPRD', '\\bdprd\\b', 'paripurna|reses|legislatif|anggota dewan'],
];
const KABKOTA_IN = KABKOTA.map(([k]) => `'${k.replace(/'/g, "''")}'`).join(',');

// ---- link-tag.sql ----
let t = '-- auto: gen-link-sql (penanda berita). Idempotent: hapus lalu bangun ulang.\nDELETE FROM berita_tag;\n\n-- KAB/KOTA (skor 2)\n';
for (const [nilai, pola, kecuali] of KABKOTA) {
  const extra = kecuali ? ` AND ${TXT} NOT REGEXP '${kecuali}'` : '';
  t += `INSERT IGNORE INTO berita_tag (berita_id,jenis,nilai,skor) SELECT id,'kabkota','${nilai}',2 FROM berita WHERE ${TXT} REGEXP '${pola}'${extra};\n`;
}
t += '\n-- OPD kuat (skor 2)\n';
for (const [opd, , kuat] of OPD) {
  t += `INSERT INTO berita_tag (berita_id,jenis,nilai,skor) SELECT id,'opd','${opd}',2 FROM berita WHERE ${TXT} REGEXP '${kuat}' ON DUPLICATE KEY UPDATE skor=GREATEST(skor,VALUES(skor));\n`;
}
t += '\n-- OPD lemah (skor 1, domain kata)\n';
for (const [opd, , , lemah] of OPD) {
  if (!lemah) continue;
  t += `INSERT INTO berita_tag (berita_id,jenis,nilai,skor) SELECT id,'opd','${opd}',1 FROM berita WHERE ${TXT} REGEXP '${lemah}' ON DUPLICATE KEY UPDATE skor=GREATEST(skor,VALUES(skor));\n`;
}
writeFileSync(join(DB, 'link-tag.sql'), t);

// ---- metrik-opd.sql ----
let m = '-- auto: gen-link-sql (metrik paket per kabkota x OPD, Kaltim).\nDELETE FROM metrik_opd;\nINSERT INTO metrik_opd (kabkota,opd,jml,pagu,flagged)\n';
m += OPD.map(([opd, satker]) =>
  `SELECT kabkota,'${opd}',COUNT(*),COALESCE(SUM(pagu),0),COALESCE(SUM(is_flagged),0) FROM ${PAKET} WHERE ${KALTIM} AND kabkota IS NOT NULL AND satker REGEXP '${satker}' GROUP BY kabkota`
).join('\nUNION ALL ');
m += ';\n';
writeFileSync(join(DB, 'metrik-opd.sql'), m);

// ---- export-*.sql (JSON per baris; dipakai builder HTML) ----
writeFileSync(join(DB, 'export-berita.sql'),
`SELECT JSON_OBJECT('id',b.id,'source',b.source_id,'judul',b.judul,'url',b.url,'terbit',b.terbit,
 'kabkota',(SELECT JSON_ARRAYAGG(nilai) FROM berita_tag x WHERE x.berita_id=b.id AND x.jenis='kabkota'),
 'opd',(SELECT JSON_ARRAYAGG(JSON_ARRAY(nilai,skor)) FROM berita_tag x WHERE x.berita_id=b.id AND x.jenis='opd'))
FROM berita b ORDER BY b.terbit IS NULL, b.terbit DESC, b.id DESC;\n`);

writeFileSync(join(DB, 'export-metrik.sql'),
`SELECT JSON_OBJECT('kabkota',kabkota,'opd',opd,'jml',jml,'pagu',pagu,'flagged',flagged) FROM metrik_opd;\n`);

writeFileSync(join(DB, 'export-region.sql'),
`SELECT JSON_OBJECT('kabkota',kabkota,'jml',COUNT(*),'pagu',COALESCE(SUM(pagu),0),'flagged',COALESCE(SUM(is_flagged),0))
FROM ${PAKET} WHERE ${KALTIM} AND kabkota IN (${KABKOTA_IN}) GROUP BY kabkota;\n`);

const topBlocks = OPD.map(([opd, satker]) =>
`SELECT * FROM (SELECT kabkota,'${opd}' opd,paket,satker,pagu,severity,is_flagged,
  ROW_NUMBER() OVER (PARTITION BY kabkota ORDER BY pagu DESC) rn
  FROM ${PAKET} WHERE ${KALTIM} AND kabkota IN (${KABKOTA_IN}) AND satker REGEXP '${satker}') z WHERE rn<=3`
).join('\nUNION ALL ');
writeFileSync(join(DB, 'export-toppaket.sql'),
`SELECT JSON_OBJECT('kabkota',kabkota,'opd',opd,'paket',LEFT(paket,180),'satker',satker,'pagu',pagu,'severity',severity,'flagged',is_flagged)
FROM (\n${topBlocks}\n) q ORDER BY kabkota,opd,pagu DESC;\n`);

console.log('SQL tertulis di', DB, '-> link-tag, metrik-opd, export-{berita,metrik,region,toppaket}');
