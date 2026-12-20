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
const res = await page.evaluate(() => {
  const g = window.__game;
  g.input.onLockChange = () => {}; g.ui.hideAll(); g.state = 'playing';
  g.currentFloor.builder.lights.forEach((W) => { W.base = 0; W.enabled = false; });
  g.scene.traverse((o) => { if (o.isAmbientLight) o.intensity = 0.05; });
  g.flashlight.on = false; g.flashlight._apply();
  g.player.position.set(0, 0, 6);
  g.player.yaw = Math.PI;
  // рейкаст в точку шара (810,350 из 1280x720)
  const out = { state: g.state, hits: [] };
  // используем raycaster через camera — нужен доступ к THREE... собираем вручную
  const cam = g.camera;
  cam.updateMatrixWorld(true);
  const ndc = { x: (810 / 1280) * 2 - 1, y: -((350 / 720) * 2 - 1) };
  // ray в мировых координатах из camera
  const v = new (Object.getPrototypeOf(cam.position).constructor)(ndc.x, ndc.y, 0.5);
  v.unproject(cam);
  const dir = v.sub(cam.position).normalize();
  // обход всех мешей: проекция центра + расстояние до луча
  const THREE = { v: null };
  const camPos = cam.position.clone();
  const list = [];
  g.scene.traverse((o) => {
    if (!o.isMesh && !o.isPoints && !o.isSprite) return;
    o.updateWorldMatrix(true, false);
    const wp = new cam.position.constructor();
    o.getWorldPosition(wp);
    const toObj = wp.clone().sub(camPos);
    const along = toObj.dot(dir);
    if (along <= 0.1 || along > 30) return;
    const perp = toObj.clone().sub(dir.clone().multiplyScalar(along)).length();
    // грубый радиус = половина диагонали габарита
    const bb = new (Object.getPrototypeOf(cam).constructor === Object ? Object : Object)();
    list.push({ name: o.name || o.type, mat: o.material?.type, emis: o.material?.emissive ? o.material.emissive.getHexString() : null, emisI: o.material?.emissiveIntensity, color: o.material?.color?.getHexString(), dist: +along.toFixed(2), perp: +perp.toFixed(2) });
  });
  list.sort((a, b) => a.perp - b.perp);
  out.near = list.slice(0, 12);
  out.state2 = g.state;
  return out;
});
console.log(JSON.stringify(res, null, 1));
await browser.close();
