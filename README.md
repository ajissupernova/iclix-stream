# iClix

Katalog film dan serial TV (tanpa pemutaran) dengan React, TypeScript, Vite,
Tailwind CSS, dan data asli dari TMDb (The Movie Database).

iClix tidak menyimpan, memutar, atau mendistribusikan video apa pun. Trailer
hanya membuka video YouTube resmi dari TMDb.

## Persiapan

```bash
npm install
Copy-Item .dev.vars.example .dev.vars
```

Isi `.dev.vars` dengan `TMDB_API_KEY` atau `TMDB_READ_ACCESS_TOKEN` dan,
jika panel admin akan digunakan, `ADMIN_SECRET`. File ini tidak masuk Git.
Buat secret admin acak dengan:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

## Menjalankan dan memeriksa

```bash
npm run dev       # Vite HMR :5173, API Pages Functions :8788
npm run typecheck
npm run build
npm run preview   # build dan pratinjau Pages/Workers di :8788
```

`npm run dev` mem-proxy permintaan `/api/*` dan `/media/*` dari Vite ke Wrangler.
Wrangler menyimpan data pengembangan di `.wrangler/`. `.data/` lama tidak
digunakan otomatis. Ikuti bagian migrasi di
[CLOUDFLARE_DEPLOYMENT.md](./CLOUDFLARE_DEPLOYMENT.md) untuk mengimpor konten
dan unggahan lama tanpa menghapus salinannya.

## Fitur

- Beranda: carousel spotlight, section katalog yang dapat disusun dari panel
  admin, koleksi pilihan, dan pengumuman
- Panel kurasi `/kelola`: spotlight populer/tren/acak/manual, atur section,
  koleksi dan panduan menonton, pengumuman, draft, publikasi, serta pemulihan
  riwayat
- Katalog film (`/catalog`) dan serial (`/series`), pencarian (`/search`), detail
  film, serial dan orang, serta daftar Saya di localStorage
- Tombol bahasa ID/EN untuk data dari TMDb
- Sinopsis, biografi, dan sinopsis episode dapat diterjemahkan ke Indonesia
- Sports (`/sports`) with event search, sport/status filters, a spotlight,
  live and upcoming schedules, competition listings, and a rights-gated player

## API dan penyimpanan

- `functions/[[path]].ts` menangani Pages Functions untuk TMDb, terjemahan,
  konfigurasi situs, admin, dan media
- Kredensial TMDb, Google Translate, dan admin hanya dibaca dari environment
  server Cloudflare
- Sports events are fetched from StreamFree's public
  `https://strmfree.st/api/v1/streams` endpoint. The API needs no key and allows
  cross-origin requests. Its docs say streams can be embedded directly in an
  iframe. iClix caches the event list in memory for 60 seconds and only accepts
  HTTPS embed URLs on the documented StreamFree hosts.
- StreamFree only supplies streams that are currently up. Upcoming status is
  inferred from the API's `match_timestamp` when it is in the future; if no
  timestamp is supplied, the UI does not invent one. Competition names,
  thumbnails, and viewer counts are shown only when the API supplies them.
- Workers KV menyimpan JSON konten situs, gambar unggahan, dan cache terjemahan
- D1 menyimpan penghitung rate limit lintas instance
- Cache API Workers menyimpan respons TMDb di edge
- Draft, konten terbit, dan 20 revisi terakhir tetap memakai format JSON lama

## Deployment

Lihat [CLOUDFLARE_DEPLOYMENT.md](./CLOUDFLARE_DEPLOYMENT.md) untuk membuat
Pages project, KV namespace, database D1, mengatur secrets, mengimpor data lama,
dan memverifikasi deployment.
