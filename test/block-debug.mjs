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
await page.evaluate(() => { const g = window.__game; g.input.onLockChange = () => {}; g.ui.hideAll(); g.state = 'playing'; });
await page.evaluate(() => { window.__game.player.yaw = Math.PI; }); // вперёд +z
await page.keyboard.down('w');
await page.waitForTimeout(1500);
await page.keyboard.up('w');
const st = await page.evaluate(() => {
  const g = window.__game;
  const p = g.player.position;
  // коллайдеры рядом с игроком
  const near = [];
  for (const c of g.getActiveColliders()) {
    const cx = (c.min.x + c.max.x) / 2, cz = (c.min.z + c.max.z) / 2;
    const d = Math.hypot(cx - p.x, cz - p.z);
    // только препятствия на пути вперёд (+z) в районе дверного проёма
    if (c.max.z > p.z && c.min.z < 3 && c.max.x > -0.9 && c.min.x < 0.9 && c.min.y < 1.6) {
      near.push({ x: [+c.min.x.toFixed(2), +c.max.x.toFixed(2)], z: [+c.min.z.toFixed(2), +c.max.z.toFixed(2)],
        y: [+c.min.y.toFixed(2), +c.max.y.toFixed(2)], d: +d.toFixed(2) });
    }
  }
  return { pos: p.toArray().map(n => +n.toFixed(2)), doorsOpen: g.elevator.doorsOpen, doorT: +g.elevator.doorT.toFixed(2), near };
});
console.log(JSON.stringify(st, null, 1));
await browser.close();
