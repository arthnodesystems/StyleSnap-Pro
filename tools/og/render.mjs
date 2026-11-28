// Renders the social preview image and favicons. Run from repo root: node tools/og/render.mjs
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.goto(pathToFileURL(join(root, "tools/og/og-image.html")).href);
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: join(root, "assets/img/og.png") });
for (const [size, name] of [[180, "apple-touch-icon.png"], [32, "favicon-32.png"]]) {
  const p = await browser.newPage({ viewport: { width: size, height: size } });
  await p.setContent(`<style>html,body{margin:0;background:transparent}</style><img src="${pathToFileURL(join(root, "assets/img/favicon.svg")).href}" width="${size}" height="${size}">`);
  await p.waitForTimeout(100);
  await p.screenshot({ path: join(root, "assets/img/" + name), omitBackground: true });
}
await browser.close();
console.log("Rendered og.png, apple-touch-icon.png, favicon-32.png");
