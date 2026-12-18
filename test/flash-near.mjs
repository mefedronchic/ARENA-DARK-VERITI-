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
  g.input.onLockChange = () => {};
  g.ui.hideAll();
  g.state = 'playing';
  g.player.position.set(-1.0, 0, 3);   // вплотную к левой стене
  g.player.yaw = Math.PI / 2;          // взгляд прямо в стену (~0.6 м)
  g.flashlight.on = true;
  g.flashlight._apply();
  g.flashlight.update(1 / 60, g.player);
});
await page.waitForTimeout(500);
await page.screenshot({ path: 'test/shot-flash-wall.png' });
console.log('done');
await browser.close();
