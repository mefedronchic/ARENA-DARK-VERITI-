// Реальный ввод: выходим из лифта, крутимся у глушителей, возвращаемся, жмём кнопку
import { chromium as pw } from 'playwright-core';
import chromium from '@sparticuz/chromium';

const errors = [];
const execPath = await chromium.executablePath();
const browser = await pw.launch({
  executablePath: execPath, headless: true,
  env: { ...process.env, LD_LIBRARY_PATH: '/tmp/al2023/lib:/tmp/al2/lib:/tmp/swiftshader' },
  args: [...chromium.args, '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('console', (m) => { if (m.type() === 'error') errors.push('CONSOLE: ' + m.text()); });
page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message + ' @ ' + (e.stack || '').split('\n').slice(1, 3).join(' | ')));

await page.goto('http://localhost:4173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
await page.evaluate(() => [...document.querySelectorAll('.menu-btn')].find((x) => x.textContent.includes('Новая игра')).click());
await page.waitForTimeout(2000);

// стабилизация headless: без автопаузы
await page.evaluate(() => {
  const g = window.__game;
  g.input.onLockChange = () => {};
  g.ui.hideAll();
  g.state = 'playing';
});

const snap = (label) => page.evaluate((label) => {
  const g = window.__game;
  return {
    label, floor: g.currentFloorNumber, state: g.state, travel: !!g.travel,
    pos: g.player.position.toArray().map((n) => +n.toFixed(1)),
    hp: Math.round(g.player.health), task: g.taskSystem.state, prog: g.taskSystem.progress,
    listener: g.monsters.filter((m) => m.type === 'listener').map((m) => ({ s: m.state, d: +m.distToPlayer().toFixed(1) })),
    dead: g.player.dead,
  };
}, label);

const walk = async (ms, yaw) => {
  await page.evaluate((yaw) => { window.__game.player.yaw = yaw; }, yaw);
  await page.keyboard.down('w');
  await page.waitForTimeout(ms);
  await page.keyboard.up('w');
};

console.log(JSON.stringify(await snap('start')));

// 1) выходим из лифта вглубь этажа (yaw=PI -> +z), бегом чтобы шумел
await page.keyboard.down('Shift');
await walk(3500, Math.PI);
await page.keyboard.up('Shift');
console.log(JSON.stringify(await snap('outside')));

// 2) крутимся у правой стены, жмём E попеременно в стороны (глушители у стен)
for (let i = 0; i < 6; i++) {
  await page.evaluate((a) => { window.__game.player.yaw = a; }, -Math.PI / 2 + (i % 2) * Math.PI);
  await page.keyboard.press('e');
  await page.waitForTimeout(250);
}
console.log(JSON.stringify(await snap('spamE')));

// 3) возвращаемся в лифт (yaw=0 -> -z)
await walk(4000, 0);
console.log(JSON.stringify(await snap('back')));

// 4) жмём E (панель лифта) — поездка
await page.evaluate(() => { window.__game.player.yaw = Math.PI; window.__game.player.position.set(0, 0, 0.6); });
await page.keyboard.press('e');
await page.waitForTimeout(1000);
console.log(JSON.stringify(await snap('afterE')));

// 5) ждём поездку/лавку до 25с
for (let i = 0; i < 50; i++) {
  await page.waitForTimeout(500);
  const s = await snap('t' + i);
  if (!s.travel && s.floor === 8) { console.log(JSON.stringify(s)); break; }
  if (i === 49) console.log(JSON.stringify({ ...s, note: 'TIMEOUT' }));
}
// даём поработать на новом этаже
await page.evaluate(() => { const g = window.__game; g.state = 'playing'; g.ui.hideAll(); });
await walk(2000, Math.PI);
console.log(JSON.stringify(await snap('floor8-walk')));
await page.screenshot({ path: 'test/floor7-keys-end.png' });

console.log('--- ERRORS(' + errors.length + ') ---');
errors.slice(0, 10).forEach((e) => console.log(e));
await browser.close();
process.exit(errors.length ? 1 : 0);
