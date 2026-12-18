import { chromium as pw } from 'playwright-core';
import chromium from '@sparticuz/chromium';
import { readFileSync } from 'node:fs';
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

async function probe(name, setup) {
  const state = await page.evaluate((setup) => {
    const g = window.__game;
    g.input.onLockChange = () => {}; g.ui.hideAll(); g.state = 'playing';
    if (setup === 'dark') {
      g.currentFloor.builder.lights.forEach((W) => { W.base = 0; W.enabled = false; });
      g.scene.traverse((o) => { if (o.isAmbientLight) o.intensity = 0.05; });
      g.flashlight.on = false; g.flashlight._apply();
    } else if (setup === 'dark+flash') {
      g.currentFloor.builder.lights.forEach((W) => { W.base = 0; W.enabled = false; });
      g.scene.traverse((o) => { if (o.isAmbientLight) o.intensity = 0.05; });
      g.flashlight.on = true; g.flashlight._apply(); g.flashlight.update(1/60, g.player);
    } else if (setup === 'lit') {
      g.currentFloor.builder.lights.forEach((W) => { W.base = W.origBase; W.enabled = true; });
      g.scene.traverse((o) => { if (o.isAmbientLight) o.intensity = 0.55; });
      g.flashlight.on = false; g.flashlight._apply();
    }
    g.player.position.set(0, 0, 3); g.player.yaw = Math.PI;
    // сбор реальных источников
    const real = [];
    g.scene.traverse((o) => { if (o.isLight && o.intensity > 0.01 && o.visible) {
      o.updateWorldMatrix(true, false);
      const e = o.matrixWorld.elements;
      real.push(`${o.type} i=${o.intensity.toFixed(1)} d=${o.distance ?? 'inf'} @(${e[12].toFixed(1)},${e[13].toFixed(1)},${e[14].toFixed(1)})`);
    }});
    return { real, amb: [], flashI: g.flashlight.light.intensity, builderBase: g.currentFloor.builder.lights.map(W => W.base) };
  }, setup);
  await page.waitForTimeout(300);
  const shot = await page.screenshot();
  // яркость центра и середины луча через анализ PNG в браузере
  const bright = await page.evaluate(async (b64) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0);
    const px = (x, y) => { const d = ctx.getImageData(x, y, 1, 1).data; return `${d[0]},${d[1]},${d[2]}`; };
    return { center: px(640, 360), beamArea: px(640, 480), corner: px(100, 600) };
  }, shot.toString('base64'));
  console.log(`[${name}]`, JSON.stringify({ ...state, ...bright }));
}

await probe('A: темнота, фонарик ВЫКЛ', 'dark');
await probe('B: темнота, фонарик ВКЛ (i=6)', 'dark+flash');
await probe('C: свет этажа ВКЛ, фонарик ВЫКЛ', 'lit');
await browser.close();
