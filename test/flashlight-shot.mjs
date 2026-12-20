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
// погасить весь этажевой свет, включить фонарик, смотреть в стену
await page.evaluate(() => {
  const g = window.__game;
  g.input.onLockChange = () => {};
  g.ui.hideAll();
  g.state = 'playing';
  g.currentFloor.builder.lights.forEach((L) => { L.intensity = 0; L.visible = false; });
  g.scene.traverse((o) => { if (o.isAmbientLight) o.intensity = 0.06; });
  g.player.position.set(0, 0, 4);
  g.player.yaw = Math.PI; // взгляд вглубь коридора
  g.flashlight.on = true;
  g.flashlight._apply();
  g.flashlight.update(1 / 60, g.player);
});
await page.waitForTimeout(600);
await page.screenshot({ path: 'test/shot-flashlight.png' });
// и вариант без фонарика для сравнения
await page.evaluate(() => {
  const g = window.__game;
  g.flashlight.on = false;
  g.flashlight._apply();
});
await page.waitForTimeout(400);
await page.screenshot({ path: 'test/shot-dark.png' });
console.log('done');
await browser.close();
