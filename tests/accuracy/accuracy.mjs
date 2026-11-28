// Tailwind accuracy benchmark: npm install && npm test (inside tests/accuracy)
// 1. Compiles fixture.html with real Tailwind v3.4 and v4.1.
// 2. Renders it in Chromium, runs StyleSnap's converter on every element's computed style.
// 3. Reports how many authored utility classes are reproduced exactly, and what is extra.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const work = mkdtempSync(join(tmpdir(), "ssp-acc-"));
const fixture = readFileSync(join(here, "fixture.html"), "utf8");
writeFileSync(join(work, "fixture.html"), fixture);

// v3
writeFileSync(join(work, "in3.css"), "@tailwind base; @tailwind components; @tailwind utilities;");
writeFileSync(join(work, "tailwind.config.cjs"), `module.exports={content:[${JSON.stringify(join(work, "fixture.html"))}]}`);
execFileSync(process.execPath, [require.resolve("tailwindcss/lib/cli.js"), "-c", join(work, "tailwind.config.cjs"), "-i", join(work, "in3.css"), "-o", join(work, "out3.css")], { stdio: "ignore" });
// v4
const v4css = join(dirname(require.resolve("tailwindcss4/package.json")), "index.css");
writeFileSync(join(work, "in4.css"), `@import ${JSON.stringify(v4css)};\n@source ${JSON.stringify(join(work, "fixture.html"))};\n`);
execFileSync(process.execPath, [join(here, "node_modules/@tailwindcss/cli/dist/index.mjs"), "-i", join(work, "in4.css"), "-o", join(work, "out4.css")], { stdio: "ignore" });

const ext = join(here, "../../extension/");
const libs = ["lib/color.js", "lib/cssgen.js", "lib/tailwind.js"].map((f) => readFileSync(ext + f, "utf8")).join("\n;\n");
const browser = await chromium.launch();
let failed = false;
for (const [ver, css] of [["v3", "out3.css"], ["v4", "out4.css"]]) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.setContent(fixture.replace("<!-- compiled Tailwind CSS is inlined here by accuracy.mjs -->", "<style>" + readFileSync(join(work, css), "utf8") + "</style>"));
  await page.addScriptTag({ content: libs });
  const res = await page.evaluate((ver) => {
    const IGNORE = /^(font-sans|antialiased|hover:|focus:|group|peer)/;
    let hit = 0, tot = 0, extra = 0;
    const diffs = [];
    for (const el of document.querySelectorAll("body [class]")) {
      const real = el.getAttribute("class").split(/\s+/).filter((c) => c && !IGNORE.test(c));
      const gen = StyleSnapTailwind.toTailwind(StyleSnapCSS.snapshot(el), { version: ver }).classes;
      const miss = real.filter((c) => !gen.includes(c));
      const ex = gen.filter((c) => !real.includes(c));
      hit += real.length - miss.length;
      tot += real.length;
      extra += ex.length;
      if (miss.length || ex.length) diffs.push(`<${el.tagName.toLowerCase()}> missing [${miss.join(" ")}] extra [${ex.join(" ")}]`);
    }
    return { hit, tot, extra, diffs };
  }, ver);
  const pct = (100 * res.hit) / res.tot;
  console.log(`Tailwind ${ver}: ${res.hit}/${res.tot} authored classes reproduced (${pct.toFixed(1)}%), ${res.extra} extra`);
  res.diffs.forEach((d) => console.log("  " + d));
  if (pct < 92 || res.extra > 8) failed = true;
  await page.close();
}
await browser.close();
process.exit(failed ? 1 : 0);
