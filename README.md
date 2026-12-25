# Nemesis — Kaltim (adapter data & perkakas)

Pendamping untuk dashboard **Nemesis** (audit anomali pengadaan SIRUP/INAPROC),
difokuskan pada **Kalimantan Timur** dengan basis data nasional.

## Isi repo ini (bagian TERBUKA)

- `db/` — skema MariaDB + skema cache SQLite dashboard (adapter data).
- `agents/link/` — generator tautan berita↔paket (heuristik kab/kota & OPD).
- `web/` — halaman "Jejak Isu": berita tertaut ke paket SIRUP + pagu.
- `puller/sirup.config.example.json` — contoh konfigurasi penarik.
- `puller/README.md` — cara memakai biner penarik.

## Yang TIDAK dibuka (disengaja)

Teknik pengambilan & analisis data (scraper + analyzer) **ditutup**. Alasannya
praktis: kalau tekniknya diumbar, celah untuk mengolah data publik ini gampang
ditutup pihak lain. Maka scraper/analyzer dirilis **hanya sebagai biner
siap-pakai** (`nemesis-puller`) di halaman Releases — lihat `BINARY-LICENSE.txt`.

```
SIRUP/INAPROC --(nemesis-puller, biner)--> JSONL
JSONL --(adapter di db/)--> MariaDB / SQLite --> dashboard
```

## Memakai biner penarik

1. Unduh `nemesis-puller` (linux-x64) dari Releases.
2. Salin contoh config lalu sesuaikan tahun & daftar `lokasi` (id kab/kota SIRUP):
   `cp puller/sirup.config.example.json sirup.config.json`
3. Jalankan (mode soft: jeda sopan + backoff saat 403/429):
   ```
   ./nemesis-puller scrape  --config sirup.config.json --tahun 2026
   ./nemesis-puller analyze --config sirup.config.json --tahun 2026
   ./nemesis-puller to-sql  --config sirup.config.json --tahun 2026 --db nemesis_kaltim
   ```
   (atau `./nemesis-puller all --config sirup.config.json --tahun 2026`)
4. Muat `.sql` ke MariaDB, lalu bangun cache dashboard memakai skema di `db/`.

## Dashboard

Dashboard web ada di repo terpisah (fork dari github.com/assai-id/nemesis).
Repo ini hanya menyediakan data + adapter untuk mengisinya.

## Lisensi

- Kode terbuka di repo ini: **MIT** (`LICENSE`). Ingin copyleft kuat
  (mencegah enclosure)? Bisa diganti **AGPL-3.0**.
- Biner `nemesis-puller`: **`BINARY-LICENSE.txt`** (gratis dipakai & disebar apa
  adanya; sumber tertutup).
- Dashboard (fork `assai-id/nemesis`): ikut proyek asal — catatan: upstream
  belum mencantumkan lisensi (lihat `FORK-NOTES.md`).

Data bersumber dari **SIRUP/INAPROC** (data publik); patuhi ketentuan sumber.
