import { spawn, spawnSync } from "node:child_process";
import { resolve } from "node:path";

const node = process.execPath;
const wrangler = resolve("node_modules/wrangler/bin/wrangler.js");
const vite = resolve("node_modules/vite/bin/vite.js");
const port = Number(process.env.VITE_PORT) || 5173;
const run = (file, args) => {
  const result = spawnSync(file, args, { stdio: "inherit" });
  if (result.status !== 0) process.exit(result.status ?? 1);
};

if (!process.env.npm_execpath) throw new Error("Run this script with `npm run dev`.");
run(node, [process.env.npm_execpath, "run", "build"]);
run(node, [wrangler, "d1", "migrations", "apply", "iclix", "--local", "--force"]);
const pages = spawn(node, [wrangler, "pages", "dev", "--port", "8788"], { stdio: "inherit" });
let viteProcess;
let stopping = false;

function stop(signal = "SIGTERM") {
  if (stopping) return;
  stopping = true;
  pages.kill(signal);
  viteProcess?.kill(signal);
}

process.once("SIGINT", () => stop("SIGINT"));
process.once("SIGTERM", () => stop("SIGTERM"));
pages.once("exit", (code) => {
  if (stopping) return;
  stop();
  process.exitCode = code ?? 1;
});

try {
  let ready = false;
  for (let attempt = 0; attempt < 30; attempt += 1) {
    if (pages.exitCode !== null) throw new Error("Wrangler Pages stopped before becoming ready.");
    try {
      const response = await fetch("http://127.0.0.1:8788/api/admin/status", { signal: AbortSignal.timeout(1000) });
      if (response.ok) {
        ready = true;
        break;
      }
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  if (!ready) throw new Error("Wrangler Pages did not start on port 8788.");
  viteProcess = spawn(node, [vite, "--host", "127.0.0.1", "--port", String(port)], { stdio: "inherit" });
  const code = await new Promise((resolve) => viteProcess.once("exit", resolve));
  stop();
  process.exitCode = typeof code === "number" ? code : 1;
} catch (error) {
  stop();
  console.error(error);
  process.exitCode = 1;
}
