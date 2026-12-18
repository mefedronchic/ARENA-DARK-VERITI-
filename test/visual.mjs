import { chromium as pw } from 'playwright-core';
import chromium from '@sparticuz/chromium';
const execPath = await chromium.executablePath();
const browser = await pw.launch({ executablePath: execPath, headless: true,
  env: { ...process.env, LD_LIBRARY_PATH: '/tmp/al2023/lib:/tmp/al2/lib:/tmp/swiftshader' },
  args: [...chromium.args, '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('pageerror', e => console.log('PAGEERROR', e.message));
await page.goto('http://localhost:4173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(4000);
await page.screenshot({ path: 'test/shot-menu2.png' }); // меню с освещением
await page.evaluate(() => [...document.querySelectorAll('.menu-btn')].find(x => x.textContent.includes('Новая игра')).click());
await page.waitForTimeout(2000);
await page.evaluate(() => {
  const g = window.__game;
  g.input.onLockChange = () => {};
  g.ui.hideAll();
  g.state = 'playing';
  g.startTravel();
});
try { await page.waitForFunction(() => !window.__game.travel, { timeout: 25000 }); } catch {}
await page.evaluate(() => {
  const g = window.__game;
  g.player.position.set(0, 0, 6);
  g.player.yaw = Math.PI; // смотрим вглубь этажа (+z)
  g.flashlight.on = true; g.flashlight._apply();
  g.ui.hideAll();
  g.state = 'playing';
});
await page.waitForTimeout(1200);
await page.screenshot({ path: 'test/shot-corridor.png' });
// этаж 7 — спец
await page.evaluate(() => {
  const g = window.__game;
  g.loadFloorInto(7, 4242);
  g.player.position.set(0, 0, 6);
  g.player.yaw = Math.PI;
  g.ui.hideAll();
  g.state = 'playing';
});
await page.waitForTimeout(1200);
await page.screenshot({ path: 'test/shot-floor7.png' });
console.log('done');
await browser.close();
