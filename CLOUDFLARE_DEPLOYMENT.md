# Cloudflare Pages deployment

The frontend remains a Vite-built React SPA. Pages Functions now provide the
same `/api/tmdb`, `/api/translate`, `/api/site-content`, `/api/admin/*`, and
`/media/*` routes. Runtime configuration is read from Workers bindings, not
`process.env` or Vite variables.

## 1. Create Cloudflare resources

Install dependencies and authenticate Wrangler:

```sh
npm ci
npx wrangler login
npx wrangler d1 create iclix
npx wrangler r2 bucket create iclix-content
```

Copy the `database_id` returned by D1 into `wrangler.jsonc`. Keep the binding
names `DB` and `CONTENT_BUCKET`, or update the matching names in
`functions/[[path]].ts`. The R2 bucket must remain private; images are delivered
through the `/media/*` Function route.

D1 stores only globally shared rate-limit counters. The existing nested content
document and its revision history remain one JSON object in R2, which matches
the current data format and avoids splitting the admin model across tables.
R2 also stores uploaded images and translation cache entries. No KV namespace
is required.

## 2. Configure Pages

1. In Cloudflare, open **Workers & Pages** and create a Pages project from the
   GitHub repository `ajissupernova/iclix-stream`.
2. Select the production branch used by the repository (currently `main`).
3. Set the project root to `/`, build command to `npm run build`, and output
   directory to `dist`.
   Use the **Pages** Git integration/build flow, not Workers Builds. Do not set
   `npx wrangler deploy` as a deploy command. If a custom deploy command is
   required, use `npm run deploy` (or `npx wrangler pages deploy dist
   --project-name iclix-stream`) after the build.
4. The checked-in `wrangler.jsonc` is the Pages Functions configuration source.
   It declares the `DB` and `CONTENT_BUCKET` bindings. If using dashboard
   bindings instead, use those exact variable names and redeploy after adding
   them.
5. Add production secrets under **Settings → Variables and Secrets**:

| Variable | Purpose | Required |
|---|---|---|
| `TMDB_API_KEY` | TMDb v3 API key | One TMDb credential required |
| `TMDB_READ_ACCESS_TOKEN` | TMDb v4 read token | Optional alternative |
| `GOOGLE_TRANSLATE_API_KEY` | Google Translation service | Optional |
| `ADMIN_SECRET` | Admin authentication secret | Required if admin is enabled |

Use Cloudflare secrets for credentials. Do not add these as `VITE_*` variables.
If both TMDb credentials are present, the server uses the read access token.

For manual secret setup with Wrangler:

```sh
npx wrangler pages secret put TMDB_API_KEY --project-name iclix-stream
npx wrangler pages secret put TMDB_READ_ACCESS_TOKEN --project-name iclix-stream
npx wrangler pages secret put GOOGLE_TRANSLATE_API_KEY --project-name iclix-stream
npx wrangler pages secret put ADMIN_SECRET --project-name iclix-stream
```

Only set the credentials you use. Generate an admin secret with:

```sh
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

## 3. Initialize D1

The first migration creates the shared rate-limit table:

```sh
npx wrangler d1 migrations apply iclix --remote
```

For local work, `npm run dev` applies this migration to Wrangler's local D1
database. Local state stays in `.wrangler/`.

## 4. Import existing data without changing its source

The app does not automatically import `.data/` or any Vercel Blob data. Keep a
backup of the old data and create a **new, empty** R2 bucket before importing.
Do not run the import a second time against a bucket that has live content:
Wrangler's object upload command replaces an object with the same key.

For the local `.data/site-content.json` and `.data/uploads/` files:

```sh
npm run import:data -- --confirm-empty-bucket
```

For a new, empty production bucket:

```sh
$env:R2_BUCKET = "iclix-content"
npm run import:data -- --remote --confirm-empty-bucket
```

The importer copies objects to the new bucket, preserves the JSON document and
revision history, remaps old Vercel upload URLs to `/media/<filename>`, and
leaves `.data/` unchanged. It does not remove or modify the old Vercel Blob
objects. If production content only exists in Vercel Blob, first download the
private `iclix/site-content.json` object and all `iclix/uploads/*` objects from
the old Blob store into `.data/` with the same filenames, then run the importer.
Retain the original store until the imported content and images have been
verified.

## 5. Local development and preview

```sh
Copy-Item .dev.vars.example .dev.vars
# Fill .dev.vars with local credentials. Never commit it.
npm run dev
```

`npm run dev` builds the SPA, applies local D1 migrations, starts Wrangler at
`http://localhost:8788`, and starts Vite with HMR at `http://localhost:5173`.
Vite proxies `/api/*` and `/media/*` to the Pages Functions runtime. `npm run
preview` builds and runs the production-like Pages server on port 8788. Wrangler
emulates R2 and D1 locally. `npm run build` and `npm run typecheck` do not need
Cloudflare credentials.

## 6. Deploy and verify

GitHub integration builds and deploys each push to the configured production
branch. The same `npm run build` command and `dist` output are used locally.
After the first deployment, check:

- `/`, `/katalog`, `/serial`, `/cari`, `/film/603`, `/serial/1399`,
  `/orang/287`, `/daftar-saya`, `/kelola`, and a collection URL load directly
  and after refresh.
- `/api/admin/status` returns JSON and reports whether an admin secret is set.
- `/api/site-content` returns the published document.
- `/api/tmdb/movie/popular?language=id-ID` returns a credential error when
  TMDb secrets are absent, and data when a valid secret is configured.
- `/api/translate` returns translated text when the service is available and
  returns the original English text when the service is unavailable.
- Admin login, session status, draft save, publish, restore, and upload work.
- A newly uploaded `/media/<filename>` image loads and has immutable cache
  headers.
- Several bad logins and high-volume translation requests are rate-limited.

## 7. Operational notes

- `/api/admin/*` responses are `no-store`; published content is cached briefly.
- TMDb uses the Workers Cache API with category-specific freshness, stale
  responses while refresh runs, and no public caching for errors.
- Admin content updates use R2 conditional writes. If two editors save at once,
  the later stale save receives `409` instead of silently replacing newer data.
- Translation and login limits use D1, so counters are shared across Worker
  instances. The D1 binding and migration are required even if the admin panel
  is disabled, because translation is still rate-limited.
- Browser watchlists remain in localStorage on each user's device. They are not
  part of server storage.
- Cloudflare resources, secrets, and R2 data must be configured separately in
  production and preview environments.

## Troubleshooting

| Symptom | Check |
|---|---|
| Function returns 500 | Confirm the `DB` and `CONTENT_BUCKET` bindings exist and redeploy. |
| D1 table missing | Run `npx wrangler d1 migrations apply iclix --remote`. |
| Admin reports not configured | Set the `ADMIN_SECRET` secret, then redeploy. |
| Admin content is empty | Confirm `iclix/site-content.json` was imported into the bound R2 bucket. |
| Existing images return 404 | Confirm keys are under `iclix/uploads/` and filenames match the `/media/` URLs. |
| TMDb reports no credentials | Add `TMDB_API_KEY` or `TMDB_READ_ACCESS_TOKEN` as a server-side secret. |
| Direct SPA route fails | Keep Pages output directory `dist`; do not add a root `404.html` that overrides Pages' SPA fallback. |
| Local R2/D1 state is unexpected | Inspect `.wrangler/`; local state is separate from production and `.data/`. |
