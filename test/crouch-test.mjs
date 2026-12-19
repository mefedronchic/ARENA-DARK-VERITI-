import { chromium as pw } from 'playwright-core';
import chromium from '@sparticuz/chromium';
const errors = [];
const execPath = await chromium.executablePath();
const browser = await pw.launch({ executablePath: execPath, headless: true,
  env: { ...process.env, LD_LIBRARY_PATH: '/tmp/al2023/lib:/tmp/al2/lib:/tmp/swiftshader' },
  args: [...chromium.args, '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto('http://localhost:4173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
await page.evaluate(() => [...document.querySelectorAll('.menu-btn')].find((x) => x.textContent.includes('Новая игра')).click());
await page.waitForTimeout(1800);
await page.evaluate(() => { const g = window.__game; g.input.onLockChange = () => {}; g.ui.hideAll(); g.state = 'playing'; });
// присед (Ctrl) + вперёд (W)
await page.keyboard.down('Control');
await page.keyboard.down('w');
for (let i = 0; i < 30; i++) {
  await page.evaluate(() => { const g = window.__game; g.state = 'ui'; g.updatePlaying(1/60); g.state = 'playing'; });
}
await page.keyboard.up('w');
await page.keyboard.up('Control');
const st = await page.evaluate(() => {
  const g = window.__game;
  return { crouching: g.player.crouching, height: +g.player.height.toFixed(2), pos: g.player.position.toArray().map(n=>+n.toFixed(2)) };
});
console.log('CROUCH+W:', JSON.stringify(st), 'ERRORS:', errors.length, errors.slice(0,3));
await browser.close();
process.exit(errors.length ? 1 : 0);
