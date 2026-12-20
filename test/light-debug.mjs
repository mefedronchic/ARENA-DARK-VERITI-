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
const info = await page.evaluate(() => {
  const g = window.__game;
  const lights = g.currentFloor.builder.lights;
  const sample = lights.slice(0, 3).map((L) => ({
    type: L.type || typeof L,
    hasUserData: !!L.userData,
    isLight: !!L.isLight,
    intensity: L.intensity,
    keys: Object.keys(L).slice(0, 8),
  }));
  // все реальные источники света в сцене
  const real = [];
  g.scene.traverse((o) => {
    if (o.isLight) real.push({ type: o.type, i: +o.intensity.toFixed(1), visible: o.visible, parent: o.parent?.type });
  });
  return { builderCount: lights.length, sample, realCount: real.length, real: real.slice(0, 14), toneMapping: g.renderer.toneMapping, exposure: g.renderer.toneMappingExposure, flashI: g.flashlight.light.intensity };
});
console.log(JSON.stringify(info, null, 1));
await browser.close();
