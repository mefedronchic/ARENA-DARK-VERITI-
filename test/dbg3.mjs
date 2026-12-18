import { chromium as pw } from 'playwright-core';
import chromium from '@sparticuz/chromium';
const execPath = await chromium.executablePath();
const browser = await pw.launch({ executablePath: execPath, headless: true,
  env: { ...process.env, LD_LIBRARY_PATH: '/tmp/al2023/lib:/tmp/al2/lib:/tmp/swiftshader' },
  args: [...chromium.args, '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const page = await browser.newPage();
await page.goto('http://localhost:4173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(1200);
await page.evaluate(() => [...document.querySelectorAll('.menu-btn')].find(x => x.textContent.includes('Новая игра')).click());
await page.waitForTimeout(1500);
const out = await page.evaluate(() => {
  const g = window.__game;
  const list = g.getActiveColliders().map((bb, i) => ({
    i,
    min: bb.min.toArray().map(v => +v.toFixed(2)),
    max: bb.max.toArray().map(v => +v.toFixed(2)),
  })).filter(c => c.min[0] < 0.5 && c.max[0] > -0.5 && c.min[2] < 3 && c.max[2] > -2.5);
  return { near: list, total: g.getActiveColliders().length };
});
console.log(JSON.stringify(out, null, 1));
await browser.close();
