// Tiny static server that mimics the Vercel config (headers from vercel.json, .vercelignore'd paths 404).
import http from "node:http";
import { readFileSync, existsSync, statSync } from "node:fs";
import { join, extname, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const vercel = JSON.parse(readFileSync(join(root, "vercel.json"), "utf8"));
const ignored = readFileSync(join(root, ".vercelignore"), "utf8").split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
const types = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".xml": "application/xml", ".txt": "text/plain", ".json": "application/json" };
export function serve(port = 0) {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, "http://x");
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
