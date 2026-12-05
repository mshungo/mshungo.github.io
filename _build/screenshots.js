// Screenshot every page of a running preview server.
// Usage: node _build/screenshots.js <outdir> [baseURL] [bootstrap.min.css]
// The 3rd argument serves a local Bootstrap copy when the CDN is unreachable.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const [outdir, base = 'http://localhost:8000', bs] = process.argv.slice(2);
const site = JSON.parse(fs.readFileSync(path.join(__dirname, 'site.json'), 'utf8'));
const pages = [['fr', '/'], ['en', '/en/'], ...(site.pages || []).map(p => [p.path.replace(/\W+/g, '_').replace(/^_|_$/g, ''), p.path])];
(async () => {
  fs.mkdirSync(outdir, { recursive: true });
  const b = await chromium.launch();
  for (const [vw, tag] of [[1200, 'desktop'], [390, 'mobile']]) {
    const ctx = await b.newContext({ viewport: { width: vw, height: 800 }, deviceScaleFactor: 2 });
    if (bs) await ctx.route('**/bootstrap.min.css', r => r.fulfill({ path: bs, contentType: 'text/css', headers: { 'access-control-allow-origin': '*' } }));
    for (const [name, p] of pages) {
      const page = await ctx.newPage();
      const errs = [];
      page.on('console', m => m.type() === 'error' && errs.push(m.text()));
      const res = await page.goto(base + p);
      const file = path.join(outdir, `${name}-${tag}.png`);
      await page.screenshot({ path: file, fullPage: true });
      console.log(res.status(), file, errs.length ? errs : '');
    }
    await ctx.close();
  }
  await b.close();
})();
