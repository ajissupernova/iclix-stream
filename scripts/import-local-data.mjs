import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";

const root = process.cwd();
const bucket = process.env.R2_BUCKET || "iclix-content";
const remote = process.argv.includes("--remote");
const confirmed = process.argv.includes("--confirm-empty-bucket");
const source = resolve(root, ".data/site-content.json");
const uploads = resolve(root, ".data/uploads");
const output = resolve(root, ".wrangler/migration/site-content.json");

if (!confirmed) {
  console.error("Create a new empty R2 bucket first, back up .data, then pass --confirm-empty-bucket.");
  process.exit(1);
}
if (!existsSync(source)) throw new Error(`Missing ${source}`);
const store = JSON.parse(readFileSync(source, "utf8"));

function migrateUrls(value) {
  if (Array.isArray(value)) return value.map(migrateUrls);
  if (!value || typeof value !== "object") {
    if (typeof value !== "string" || !value.includes("vercel-storage.com")) return value;
    try {
      const url = new URL(value);
      const match = url.pathname.match(/\/iclix\/uploads\/([a-f0-9]{32}\.(?:jpg|png|webp))$/);
      return match ? `/media/${match[1]}` : value;
    } catch {
      return value;
    }
  }
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, migrateUrls(item)]));
}

function wrangler(args) {
  const result = spawnSync(process.execPath, [resolve(root, "node_modules/wrangler/bin/wrangler.js"), ...args], { stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`wrangler ${args.join(" ")} failed`);
}

mkdirSync(dirname(output), { recursive: true });
writeFileSync(output, JSON.stringify(migrateUrls(store), null, 2));
const files = existsSync(uploads) ? readdirSync(uploads) : [];
for (const filename of files) {
  if (!/^[a-f0-9]{32}\.(?:jpg|png|webp)$/i.test(filename)) continue;
  const file = resolve(uploads, filename);
  const extension = filename.split(".").pop()?.toLowerCase();
  const contentType = extension === "jpg" ? "image/jpeg" : extension === "png" ? "image/png" : extension === "webp" ? "image/webp" : null;
  if (!contentType) continue;
  wrangler(["r2", "object", "put", `${bucket}/iclix/uploads/${filename}`, `--file=${file}`, `--content-type=${contentType}`, remote ? "--remote" : "--local"]);
}
wrangler(["r2", "object", "put", `${bucket}/iclix/site-content.json`, `--file=${output}`, "--content-type=application/json", remote ? "--remote" : "--local"]);
console.log(`Imported ${files.length} local upload entries and site content. Original .data files were not changed.`);
