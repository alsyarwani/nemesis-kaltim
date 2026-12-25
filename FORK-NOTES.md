# Nemesis-Kaltim — catatan fork

Repo ini fork dari **assai-id/nemesis** (dashboard + DB parser, open-source) + adaptor Kaltim.

## Yang DIBUKA (open-source, ikut upstream)
- Seluruh dashboard & `src/backend/seed.js` (DB parser) — tanpa modifikasi.
- `db/schema.mariadb.sql`, `db/to-sql.mjs`, `db/refresh-dashboard.sh` — adaptor MariaDB.
- `puller/README.md`, `puller/sirup.config.example.json` — cara pakai penarik.

## Yang DITUTUP (binary only, TIDAK di-commit — lihat .gitignore)
- `puller/cli.mjs`, `pipeline/scrape.mjs`, `pipeline/analyze.mjs` — teknik penarikan
  & prompt analisa. Didistribusikan sebagai **binary** `nemesis-puller` via GitHub Releases.

## Alasan
Agar teknik akses data publik SIRUP tidak mudah dipersempit pemerintah, sementara
masyarakat tetap bisa memakai binary untuk memantau daerahnya sendiri.
