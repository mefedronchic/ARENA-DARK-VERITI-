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
await page.evaluate(() => { const g = window.__game; g.input.onLockChange = () => {}; g.ui.hideAll(); g.state = 'playing'; g.player.yaw = Math.PI; });
await page.keyboard.down('w');
await page.waitForTimeout(1500);
const st = await page.evaluate(() => {
  const g = window.__game;
  const p = g.player;
  const pos = p.position;
  // AABB игрока
  const R = p.radius ?? 0.35;
  const h = p.height ?? 1.8;
  const px = [pos.x - R, pos.x + R], py = [0, h], pz = [pos.z - R, pos.z + R];
  const overl = [];
  for (const c of g.getActiveColliders()) {
    if (px[1] > c.min.x && px[0] < c.max.x && py[1] > c.min.y && py[0] < c.max.y && pz[1] > c.min.z && pz[0] < c.max.z) {
      overl.push({ x: [+c.min.x.toFixed(2), +c.max.x.toFixed(2)], z: [+c.min.z.toFixed(2), +c.max.z.toFixed(2)], y: [+c.min.y.toFixed(2), +c.max.y.toFixed(2)] });
    }
  }
  return { pos: pos.toArray().map(n => +n.toFixed(3)), vel: p.velocity.toArray().map(n => +n.toFixed(2)),
    R, h, keys: [...g.input.keys], overlapping: overl,
    doorBBInList: g.elevator.colliders.includes(g.elevator.doorBB), doorsOpen: g.elevator.doorsOpen };
});
console.log(JSON.stringify(st, null, 1));
await page.keyboard.up('w');
await browser.close();
