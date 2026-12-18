import { chromium as pw } from 'playwright-core';
import chromium from '@sparticuz/chromium';
const execPath = await chromium.executablePath();
const browser = await pw.launch({ executablePath: execPath, headless: true,
  env: { ...process.env, LD_LIBRARY_PATH: '/tmp/al2023/lib:/tmp/al2/lib:/tmp/swiftshader' },
  args: [...chromium.args, '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const page = await browser.newPage();
page.on('pageerror', e => console.log('PAGEERROR', e.message));
await page.goto('http://localhost:4173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(1200);
await page.evaluate(() => [...document.querySelectorAll('.menu-btn')].find(x => x.textContent.includes('Новая игра')).click());
await page.waitForTimeout(1500);
const out = await page.evaluate(() => {
  const g = window.__game;
  g.input.onLockChange = () => {};
  g.state = 'ui';
  g.player.yaw = 0; g.player.velocity.set(0,0,0);
  g.player.position.set(0, 0, 0.5);
  g.input.keys.clear(); g.input.keys.add('KeyW');
  const log = [];
  log.push({ step: 0, enabled: g.input.enabled, isDown: g.input.isDown('KeyW'), dead: g.player.dead, state: g.state });
  for (let i = 1; i <= 4; i++) {
    g.updatePlaying(1/60);
    log.push({ step: i, z: +g.player.position.z.toFixed(4), vz: +g.player.velocity.z.toFixed(4), vx: +g.player.velocity.x.toFixed(4), yaw: g.player.yaw });
  }
  // прямой вызов player.update
  g.input.keys.clear(); g.input.keys.add('KeyW');
  g.player.velocity.set(0,0,0);
  g.player.update(1/60, g.getActiveColliders());
  log.push({ direct: true, vz: +g.player.velocity.z.toFixed(4), wishCheck: g.input.isDown('KeyW') });
  return log;
});
console.log(JSON.stringify(out, null, 1));
await browser.close();
