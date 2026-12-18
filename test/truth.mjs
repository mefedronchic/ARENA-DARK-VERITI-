import { chromium as pw } from 'playwright-core';
import chromium from '@sparticuz/chromium';
const execPath = await chromium.executablePath();
const errors = [];
const browser = await pw.launch({ executablePath: execPath, headless: true,
  env: { ...process.env, LD_LIBRARY_PATH: '/tmp/al2023/lib:/tmp/al2/lib:/tmp/swiftshader' },
  args: [...chromium.args, '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto('http://localhost:4173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
await page.evaluate(() => [...document.querySelectorAll('.menu-btn')].find((x) => x.textContent.includes('Новая игра')).click());
await page.waitForTimeout(1800);

async function cond(name, { flash, lit }) {
  await page.evaluate(({ flash, lit }) => {
    const g = window.__game;
    g.input.onLockChange = () => {};
    g.ui.hideAll();
    g.currentFloor.builder.lights.forEach((W) => { W.base = lit ? W.origBase : 0; W.enabled = lit; });
    g.scene.traverse((o) => { if (o.isAmbientLight) o.intensity = lit ? 0.55 : 0.05; });
    g.flashlight.on = flash; g.flashlight._apply();
    g.player.position.set(0, 0, 6);
    g.player.yaw = Math.PI;
    g.state = 'playing';
  }, { flash, lit });
  await page.waitForTimeout(400);
  const pre = await page.evaluate(() => {
    const g = window.__game;
    const p = document.getElementById('pause-screen');
    return { state: g.state, pause: p ? (p.style.display || getComputedStyle(p).display) : '?' };
  });
  await page.screenshot({ path: `test/tr-${name}.png` });
  console.log(name, 'PRE-SHOT:', JSON.stringify(pre));
  const s = await page.evaluate(() => {
    const g = window.__game;
    const lights = [];
    g.scene.traverse((o) => { if (o.isLight && o.intensity > 0.01 && o.visible) {
      o.updateWorldMatrix(true, false);
      const e = o.matrixWorld.elements;
      lights.push(`${o.type} i=${o.intensity.toFixed(1)} @(${e[12].toFixed(1)},${e[13].toFixed(1)},${e[14].toFixed(1)})`);
    }});
    return {
      state: g.state, flashOn: g.flashlight.on, flashI: +g.flashlight.light.intensity.toFixed(1),
      lights, passSceneIsGame: g.postfx.renderPass.scene === g.scene,
      pos: g.player.position.toArray().map(n => +n.toFixed(1)), yaw: +g.player.yaw.toFixed(2),
    };
  });
  console.log(name, JSON.stringify(s));
}
await cond('A-dark-off', { flash: false, lit: false });
await cond('B-dark-on', { flash: true, lit: false });
await cond('C-lit-off', { flash: false, lit: true });
console.log('ERRORS:', errors.length, errors.slice(0, 3));
await browser.close();
