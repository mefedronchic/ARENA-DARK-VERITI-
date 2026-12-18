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

async function shot(name, { x, z, yaw, flash, lit }) {
  await page.evaluate(({ x, z, yaw, flash, lit }) => {
    const g = window.__game;
    g.input.onLockChange = () => {}; g.ui.hideAll();
    g.currentFloor.builder.lights.forEach((W) => { W.base = lit ? W.origBase : 0; W.enabled = lit; });
    g.scene.traverse((o) => { if (o.isAmbientLight) o.intensity = lit ? 0.55 : 0.05; });
    g.flashlight.on = flash; g.flashlight._apply();
    g.player.position.set(x, 0, z); g.player.yaw = yaw;
    g.state = 'playing';
  }, { x, z, yaw, flash, lit });
  await page.waitForTimeout(350);
  await page.screenshot({ path: `test/tune-${name}.png` });
  console.log('shot', name);
}
// 1) тёмный коридор, фонарик, взгляд вглубь (+z = yaw PI)
await shot('dark-far', { x: 0, z: 6, yaw: Math.PI, flash: true, lit: false });
// 2) стена вплотную: игрок у правой стены, взгляд в нее (правая стена x+ => yaw -PI/2)
await shot('dark-wall', { x: 1.1, z: 6, yaw: -Math.PI / 2, flash: true, lit: false });
// 3) освещённый этаж + фонарик (обычный режим)
await shot('lit-far', { x: 0, z: 6, yaw: Math.PI, flash: true, lit: true });
console.log('done');
await browser.close();
