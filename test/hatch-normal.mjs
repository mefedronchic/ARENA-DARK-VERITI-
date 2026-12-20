import { chromium as pw } from 'playwright-core';
import chromium from '@sparticuz/chromium';
const execPath = await chromium.executablePath();
const browser = await pw.launch({
  executablePath: execPath, headless: true,
  env: { ...process.env, LD_LIBRARY_PATH: '/tmp/al2023/lib:/tmp/al2/lib:/tmp/swiftshader' },
  args: [...chromium.args, '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
page.on('dialog', (d) => d.accept());
await page.goto('http://localhost:4173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
await page.evaluate(() => [...document.querySelectorAll('.menu-btn')].find((x) => x.textContent.includes('Новая игра')).click());
await page.waitForTimeout(1800);
const info = await page.evaluate(() => {
  const g = window.__game;
  g.input.onLockChange = () => {};
  g.ui.hideAll();
  g.state = 'playing';
  g.player.position.set(0, 0, 0.2);
  g.player.pitch = 1.2;
  for (let i = 0; i < 5; i++) g.updatePlaying(1 / 60);
  const api = g.raycastInteract();
  return {
    plateVisible: g.elevator.hatchPlate.visible,
    noStall: !g.travel,
    rayApi: api ? api.type : null, // в обычном режиме подсказки быть не должно
    pos: g.elevator.hatchPlate.getWorldPosition(new (Object.getPrototypeOf(g.player.position).constructor)()).toArray().map(n => +n.toFixed(2)),
  };
});
console.log('NORMAL:', JSON.stringify(info));
await page.screenshot({ path: 'test/hatch-normal.png' });
await browser.close();
