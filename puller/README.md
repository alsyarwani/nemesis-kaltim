# nemesis-puller

Penarik & penganalisa data pengadaan **SIRUP** (`sirup.inaproc.id`) untuk dashboard
[Nemesis](https://github.com/assai-id/nemesis). Ini adalah **lapisan tertutup** (closed/compiled):
kode sumber penarikan sengaja tidak dibuka agar teknik akses data publik tidak mudah
dipersempit. Dashboard Nemesis sendiri tetap open-source.

Binary ini **tanpa dependensi** — satu file, jalan langsung.

## Pakai

```sh
./nemesis-puller help                 # bantuan
./nemesis-puller scrape               # tarik Kaltim 2026 (config bawaan) -> out/raw-kaltim-2026.jsonl
./nemesis-puller analyze              # label anomali                     -> out/year-2026.part-00001.jsonl
./nemesis-puller to-sql               # -> load-kaltim-2026.sql (MariaDB)
./nemesis-puller all                  # ketiganya berurutan
```

## Daerah lain

Penarik ini **scope Kaltim secara bawaan**, tetapi bisa dipakai developer daerah mana pun:
sediakan `sirup.config.json` versi daerah Anda (daftar `lokasi` id kab/kota dari SIRUP),
lalu:

```sh
./nemesis-puller all --config kalsel.json
```

Urutan pencarian config: `--config <file>` → `./sirup.config.json` → default Kaltim bawaan.

### Contoh `sirup.config.json`

```json
{
  "endpoint": "https://sirup.inaproc.id/sirup/caripaketctr/search",
  "referer":  "https://sirup.inaproc.id/sirup/caripaketctr/index",
  "userAgent": "Mozilla/5.0 ...",
  "tahunAnggaran": 2026,
  "pageLength": 500,
  "requestDelayMs": 350,
  "maxRetries": 5,
  "scope": "kalsel",
  "lokasi": [ { "id": 14920, "nama": "Banjarmasin (Kota)" } ]
}
```

## Analisa AI (opsional)

Tanpa kunci → mode **heuristik jujur**: semua paket `low`, tidak mengarang anomali
(`_ai.analyzed=false`). Dengan kunci → panggil endpoint OpenAI-compatible:

```sh
NEMESIS_AI_KEY=sk-...  NEMESIS_AI_MODEL=gpt-4o-mini  ./nemesis-puller analyze
```

| env | default | arti |
|---|---|---|
| `NEMESIS_AI_KEY` | (kosong) | kosong = heuristik; isi = mode AI |
| `NEMESIS_AI_BASE_URL` | `https://api.openai.com/v1` | boleh endpoint lokal/kompatibel |
| `NEMESIS_AI_MODEL` | `gpt-4o-mini` | model |
| `NEMESIS_AI_CONCURRENCY` | `4` | paralelisme permintaan |

## Muat ke dashboard

1. **MariaDB** (sumber kebenaran): `mariadb ... nemesis_<scope> < db/schema.mariadb.sql`
   lalu `mariadb ... < load-<scope>-<tahun>.sql`.
2. **Dashboard SQLite** (read-cache): salin `out/year-*.part-*.jsonl` ke `nemesis/dataset/`
   lalu `npm run db:reset`, atau pakai `db/refresh-dashboard.sh` (regen dari MariaDB).

## Kompilasi ulang

```sh
bun build --compile --minify --target=bun-linux-x64   cli.mjs --outfile dist/nemesis-puller
bun build --compile --minify --target=bun-linux-arm64 cli.mjs --outfile dist/nemesis-puller-arm64
bun build --compile --minify --target=bun-darwin-arm64 cli.mjs --outfile dist/nemesis-puller-mac
bun build --compile --minify --target=bun-windows-x64 cli.mjs --outfile dist/nemesis-puller.exe
```

© Albanjari Center.
