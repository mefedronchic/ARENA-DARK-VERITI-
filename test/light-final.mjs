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

const dir = await page.evaluate(() => {
  const g = window.__game;
  g.input.onLockChange = () => {}; g.ui.hideAll(); g.state = 'playing';
  const d = { x: 0, y: 0, z: 0 };
  // направление камеры
  const v = { x: -Math.sin(g.player.yaw) * Math.cos(g.player.pitch), y: Math.sin(g.player.pitch), z: -Math.cos(g.player.yaw) * Math.cos(g.player.pitch) };
  return { yaw: g.player.yaw, dir: v, pos: g.player.position.toArray().map(n => +n.toFixed(2)) };
});
console.log('VIEW:', JSON.stringify(dir));

async function shot(name, { flash, lit }) {
  await page.evaluate(({ flash, lit }) => {
    const g = window.__game;
    g.currentFloor.builder.lights.forEach((W) => { W.base = lit ? W.origBase : 0; W.enabled = lit; });
    g.scene.traverse((o) => { if (o.isAmbientLight) o.intensity = lit ? 0.55 : 0.05; });
    g.flashlight.on = flash; g.flashlight._apply();
    if (flash) g.flashlight.update(1 / 60, g.player);
    g.player.position.set(0, 0, 6); // глубже в коридор, подальше от лифта
    g.player.yaw = 0;               // вглубь этажа
  }, { flash, lit });
  await page.waitForTimeout(350);
  await page.screenshot({ path: `test/pf-${name}.png` });
  console.log('saved', name);
}
await shot('1-dark-noflash', { flash: false, lit: false });
await shot('2-dark-flash', { flash: true, lit: false });
await shot('3-lit-noflash', { flash: false, lit: true });
await shot('4-lit-flash', { flash: true, lit: true });
// пиксельный срез луча для сцены 2
const b64 = (await page.screenshot()).toString('base64');
console.log('done');
await browser.close();
