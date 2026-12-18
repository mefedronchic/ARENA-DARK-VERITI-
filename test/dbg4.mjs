import { chromium as pw } from 'playwright-core';
import chromium from '@sparticuz/chromium';
const execPath = await chromium.executablePath();
const browser = await pw.launch({ executablePath: execPath, headless: true,
  env: { ...process.env, LD_LIBRARY_PATH: '/tmp/al2023/lib:/tmp/al2/lib:/tmp/swiftshader' },
  args: [...chromium.args, '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const page = await browser.newPage();
await page.goto('http://localhost:4173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(1200);
await page.evaluate(() => [...document.querySelectorAll('.menu-btn')].find(x => x.textContent.includes('Новая игра')).click());
await page.waitForTimeout(1500);
const out = await page.evaluate(() => {
  const g = window.__game;
  const doors = [];
  const walk = (b, tag) => {
    if (!b) return;
    for (const mesh of b.interactables) {
      const api = mesh.userData.interact;
      if (api && api.type === 'door') {
        const p = api.state.pivot.position;
        doors.push({ tag, x: p.x, z: p.z, rotY: +api.state.pivot.rotation.y.toFixed(2), open: api.state.open, angle: +api.state.angle.toFixed(2), bb: api.state.bb ? [api.state.bb.min.toArray().map(v=>+v.toFixed(2)), api.state.bb.max.toArray().map(v=>+v.toFixed(2))] : null });
      }
    }
  };
  walk(g.currentFloor?.builder, 'floor');
  // подозрительные коллайдеры
  const sus = g.getActiveColliders().map((bb, i) => ({ i, min: bb.min.toArray().map(v=>+v.toFixed(2)), max: bb.max.toArray().map(v=>+v.toFixed(2)) }))
    .filter(c => c.min[1] === 0 && c.max[1] === 2.15);
  return { doors, sus, floor: g.currentFloorNumber };
});
console.log(JSON.stringify(out, null, 1));
await browser.close();
