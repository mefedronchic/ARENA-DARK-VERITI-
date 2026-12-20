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
await page.evaluate(() => {
  const g = window.__game;
  g.input.onLockChange = () => {}; g.ui.hideAll(); g.state = 'playing';
  g.player.yaw = Math.PI;
  window.__posLog = [];
  const v = g.player.position;
  const orig = v.set.bind(v);
  v.set = function (x, y, z) {
    if (window.__posLog.length < 40) {
      window.__posLog.push({ to: [+x.toFixed(2), +y.toFixed(2), +z.toFixed(2)],
        stack: (new Error().stack || '').split('\n').slice(2, 5).map(s => s.trim().replace(/^at /, '')).join(' <- ') });
    }
    return orig(x, y, z);
  };
});
await page.keyboard.down('w');
await page.waitForTimeout(800);
await page.keyboard.up('w');
const log = await page.evaluate(() => ({ pos: window.__game.player.position.toArray().map(n=>+n.toFixed(3)), log: window.__posLog }));
console.log('POS:', JSON.stringify(log.pos));
const seen = {};
for (const e of log.log) { seen[e.stack] = (seen[e.stack] || 0) + 1; }
console.log(JSON.stringify(seen, null, 1));
console.log('samples:', JSON.stringify(log.log.slice(0, 6), null, 1));
await browser.close();
