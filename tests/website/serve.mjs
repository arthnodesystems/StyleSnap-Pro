// Tiny static server that mimics the Vercel config (headers from vercel.json, .vercelignore'd paths 404,
// rewrites, and api/*.js serverless functions run in-process).
import http from "node:http";
import { createRequire } from "node:module";
import { readFileSync, existsSync, statSync } from "node:fs";
import { join, extname, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const vercel = JSON.parse(readFileSync(join(root, "vercel.json"), "utf8"));
const ignored = readFileSync(join(root, ".vercelignore"), "utf8").split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
const types = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".xml": "application/xml", ".txt": "text/plain", ".json": "application/json" };
const require = createRequire(import.meta.url);
function rewrite(url) {
  for (const r of vercel.rewrites || []) {
    const names = [];
    const re = new RegExp("^" + r.source.replace(/:(\w+)(\([^)]*\))?/g, (_, n, g) => (names.push(n), g || "([^/]+)")) + "$");
    const m = re.exec(url.pathname);
    if (!m) continue;
    let dest = r.destination;
    names.forEach((n, i) => (dest = dest.replace(":" + n, m[i + 1])));
    return new URL(dest, "http://x");
  }
  return url;
}
async function runApi(name, url, req, res) {
  const file = join(root, "api", name + ".js");
  if (name.startsWith("_") || !existsSync(file)) return false;
  const handler = require(file);
  req.query = Object.fromEntries(url.searchParams);
  if (req.method === "POST") {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const raw = Buffer.concat(chunks).toString("utf8");
    try { req.body = raw ? JSON.parse(raw) : {}; } catch (e) { req.body = raw; }
  }
  await handler(req, res);
  return true;
}
export function serve(port = 0) {
  const server = http.createServer(async (req, res) => {
    const url = rewrite(new URL(req.url, "http://x"));
    const api = /^\/api\/([\w-]+)$/.exec(url.pathname);
    if (api && (await runApi(api[1], url, req, res))) return;
    // Vercel serves the Web Analytics script itself in production; stand in for it locally.
    if (url.pathname === "/_vercel/insights/script.js") {
      res.setHeader("content-type", "text/javascript; charset=utf-8");
      return res.end("window.__vaLoaded = true;");
    }
    let p = decodeURIComponent(url.pathname);
    if (p === "/") p = "/index.html";
    const rel = p.replace(/^\/+/, "");
    const blocked = ignored.some((g) => (g.endsWith("/") ? rel.startsWith(g) : g.startsWith("*") ? rel.endsWith(g.slice(1)) : rel === g)) || rel.startsWith(".");
    let file = join(root, rel);
    if (!blocked && !extname(file) && existsSync(file + ".html")) file += ".html";
    for (const h of vercel.headers) {
      const re = new RegExp("^" + h.source.replace(/\(\.\*\)/g, ".*") + "$");
      if (re.test(p)) for (const { key, value } of h.headers) if (key !== "Strict-Transport-Security") res.setHeader(key, value.replace("; upgrade-insecure-requests", ""));
    }
    if (blocked || !existsSync(file) || statSync(file).isDirectory()) {
      res.statusCode = 404;
      res.setHeader("content-type", types[".html"]);
      return res.end(readFileSync(join(root, "404.html")));
    }
    res.setHeader("content-type", types[extname(file)] || "application/octet-stream");
    res.end(readFileSync(file));
  });
  return new Promise((r) => server.listen(port, () => r(server)));
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const s = await serve(+process.argv[2] || 8080);
  console.log("http://localhost:" + s.address().port);
}
