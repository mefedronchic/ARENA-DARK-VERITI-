import { chromium as pw } from 'playwright-core';
import chromium from '@sparticuz/chromium';
const execPath = await chromium.executablePath();
const browser = await pw.launch({ executablePath: execPath, headless: true,
  env: { ...process.env, LD_LIBRARY_PATH: '/tmp/al2023/lib:/tmp/al2/lib:/tmp/swiftshader' },
  args: [...chromium.args, '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await page.goto('http://localhost:4173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
await page.evaluate(() => [...document.querySelectorAll('.menu-btn')].find((x) => x.textContent.includes('Новая игра')).click());
await page.waitForTimeout(1800);
const st = await page.evaluate(() => {
  const g = window.__game;
  // путь игрока: x∈[-0.34,0.34], y∈[0,1.72], z∈[-0.1, 2.2]
  const hits = [];
  for (const c of g.getActiveColliders()) {
    if (c.max.x > -0.34 && c.min.x < 0.34 && c.max.y > 0 && c.min.y < 1.72 && c.max.z > -0.1 && c.min.z < 2.2) {
      hits.push({ x: [+c.min.x.toFixed(2), +c.max.x.toFixed(2)], y: [+c.min.y.toFixed(2), +c.max.y.toFixed(2)], z: [+c.min.z.toFixed(2), +c.max.z.toFixed(2)] });
    }
  }
  return { hits, R: g.player.radius, h: g.player.height, pos: g.player.position.toArray() };
});
console.log(JSON.stringify(st, null, 1));
await browser.close();
