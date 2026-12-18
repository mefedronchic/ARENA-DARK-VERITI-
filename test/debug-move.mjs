import { chromium as pw } from 'playwright-core';
import chromium from '@sparticuz/chromium';

const execPath = await chromium.executablePath();
const browser = await pw.launch({
  executablePath: execPath,
  headless: true,
  env: { ...process.env, LD_LIBRARY_PATH: '/tmp/al2023/lib:/tmp/al2/lib:/tmp/swiftshader' },
  args: [...chromium.args, '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
});
const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await page.goto('http://localhost:4173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
await page.evaluate(() => {
  const btns = [...document.querySelectorAll('.menu-btn')];
  btns.find((x) => x.textContent.includes('Новая игра')).click();
});
await page.waitForTimeout(2000);
await page.evaluate(() => {
  const g = window.__game;
  g.input.onLockChange = () => {};
  g.state = 'ui';
  g.player.yaw = 0; g.player.pitch = 0;
  g.player.velocity.set(0, 0, 0);
  g.player.position.set(0, 0, 0.5);
  g.input.keys.clear();
  g.input.keys.add('KeyW');
  const dt = 1 / 60;
  const out = [];
  for (let i = 0; i < 420; i++) {
    g.updatePlaying(dt);
    if (i % 60 === 0) out.push({ i, z: +g.player.position.z.toFixed(3), vz: +g.player.velocity.z.toFixed(2), grounded: g.player.grounded, keys: [...g.input.keys] });
  }
  // какие коллизии пересекают игрока
  const p = g.player;
  const hits = [];
  for (const bb of g.getActiveColliders()) {
    if (p.position.x + p.radius > bb.min.x && p.position.x - p.radius < bb.max.x &&
        p.position.z + p.radius > bb.min.z && p.position.z - p.radius < bb.max.z &&
        p.position.y < bb.max.y && p.position.y + p.height > bb.min.y) {
      hits.push({ min: bb.min.toArray().map(v => +v.toFixed(2)), max: bb.max.toArray().map(v => +v.toFixed(2)) });
    }
  }
  window.__dbg = { out, pos: p.position.toArray().map(v => +v.toFixed(3)), hits, colliders: g.getActiveColliders().length };
});
const dbg = await page.evaluate(() => window.__dbg);
console.log(JSON.stringify(dbg, null, 2));
await browser.close();
