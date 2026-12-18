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
await page.evaluate(() => { const g = window.__game; g.input.onLockChange = () => {}; g.ui.hideAll(); g.state = 'playing'; });
await page.keyboard.down('w');
await page.waitForTimeout(300);
const st = await page.evaluate(() => {
  const g = window.__game;
  return { keys: [...g.input.keys], enabled: g.input.enabled, locked: g.input.locked,
    lockEl: document.pointerLockElement === g.canvas, state: g.state,
    vel: g.player.velocity.toArray().map(n => +n.toFixed(2)), pos: g.player.position.toArray().map(n => +n.toFixed(2)),
    yaw: g.player.yaw };
});
console.log(JSON.stringify(st));
await page.keyboard.up('w');
await browser.close();
