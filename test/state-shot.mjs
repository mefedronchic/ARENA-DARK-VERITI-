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

async function cond(name, { flash, lit }) {
  await page.evaluate(({ flash, lit }) => {
    const g = window.__game;
    g.currentFloor.builder.lights.forEach((W) => { W.base = lit ? W.origBase : 0; W.enabled = lit; });
    g.scene.traverse((o) => { if (o.isAmbientLight) o.intensity = lit ? 0.55 : 0.05; });
    g.flashlight.on = flash; g.flashlight._apply();
    g.player.position.set(0, 0, 6);
    g.player.yaw = Math.PI; // вглубь этажа (+z)
  }, { flash, lit });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `test/st-${name}.png` });
  const s = await page.evaluate(() => {
    const g = window.__game;
    const amb = []; g.scene.traverse((o) => { if (o.isAmbientLight) amb.push(o.intensity); });
    return {
      flashOn: g.flashlight.on, flashI: +g.flashlight.light.intensity.toFixed(1),
      battery: Math.round(g.player.battery), amb,
      bases: g.currentFloor.builder.lights.map(W => W.base),
      pos: g.player.position.toArray().map(n => +n.toFixed(1)), yaw: +g.player.yaw.toFixed(2),
    };
  });
  console.log(name, JSON.stringify(s));
}
await cond('A-d-off', { flash: false, lit: false });
await cond('B-d-on', { flash: true, lit: false });
await cond('C-lit-off', { flash: false, lit: true });
console.log('done');
await browser.close();
