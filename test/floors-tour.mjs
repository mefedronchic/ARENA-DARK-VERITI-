// Тур: загрузка каждого специального этажа + спавн всех монстров + их обновление
import { chromium as pw } from 'playwright-core';
import chromium from '@sparticuz/chromium';

const errors = [];
const execPath = await chromium.executablePath();
const browser = await pw.launch({
  executablePath: execPath,
  headless: true,
  env: { ...process.env, LD_LIBRARY_PATH: '/tmp/al2023/lib:/tmp/al2/lib:/tmp/swiftshader' },
  args: [...chromium.args, '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message));

await page.goto('http://localhost:4173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
await page.evaluate(() => [...document.querySelectorAll('.menu-btn')].find((x) => x.textContent.includes('Новая игра')).click());
await page.waitForTimeout(2000);

const floors = [1, 3, 7, 13, 24, 33, 39, 50, 66, 77, 88, 99, 100];
const report = await page.evaluate((floors) => {
  const g = window.__game;
  g.input.onLockChange = () => {};
  g.state = 'ui';
  const results = [];
  const dt = 1 / 60;

  for (const n of floors) {
    try {
      const seed = 12345 + n;
      g.loadFloorInto(n, seed);
      const fl = g.currentFloor;
      // прогоняем немного геймплея
      g.player.position.set(0, 0, 4);
      for (let i = 0; i < 120; i++) g.updatePlaying(dt);
      // выходим в середину этажа
      if (fl.waypoints?.length) {
        const wp = fl.waypoints[Math.floor(fl.waypoints.length / 2)];
        g.player.position.set(wp.x, 0, wp.z);
      }
      for (let i = 0; i < 120; i++) g.updatePlaying(dt);
      results.push({
        floor: n,
        ok: true,
        task: fl.taskSpec?.kind,
        monsters: g.monsters.length,
        colliders: fl.colliders.length,
        interactables: fl.builder.interactables.length,
        lights: fl.builder.lights.length,
      });
    } catch (e) {
      results.push({ floor: n, ok: false, error: String(e && e.message || e) });
    }
  }
  return results;
}, floors);

for (const r of report) {
  console.log(r.ok
    ? `FLOOR ${r.floor}: OK task=${r.task} monsters=${r.monsters} colliders=${r.colliders} interact=${r.interactables} lights=${r.lights}`
    : `FLOOR ${r.floor}: FAIL ${r.error}`);
}

// спавн всех типов монстров и их ИИ
const monsters = await page.evaluate(() => {
  const g = window.__game;
  g.loadFloorInto(5, 777);
  const types = ['listener', 'observer', 'mannequin', 'copier', 'crawler', 'mask', 'toy', 'passenger', 'concierge'];
  const res = [];
  const dt = 1 / 60;
  for (const t of types) {
    try {
      g.spawnMonsterSpecs([{ type: t, pos: new (window.__game.player.position.constructor)(2, 0, 8), opts: {} }]);
      const m = g.monsters[g.monsters.length - 1];
      // даём поработать ИИ
      for (let i = 0; i < 300; i++) g.updatePlaying(dt);
      // бьём по нему, пока не умрёт (проверка боёвки)
      for (let i = 0; i < 40 && !m.dead; i++) m.takeDamage(30, { x: 0, z: 1 });
      for (let i = 0; i < 30; i++) g.updatePlaying(dt);
      res.push({ type: t, ok: true, state: m.state, dead: m.dead, hp: m.health });
    } catch (e) {
      res.push({ type: t, ok: false, error: String(e && e.message || e) });
    }
  }
  return res;
});
for (const m of monsters) {
  console.log(m.ok
    ? `MONSTER ${m.type}: OK state=${m.state} dead=${m.dead} hp=${m.hp}`
    : `MONSTER ${m.type}: FAIL ${m.error}`);
}

// испытание концовок
const endings = await page.evaluate(() => {
  const g = window.__game;
  const keys = ['good', 'bad', 'secret', 'cyclic', 'true'];
  const res = [];
  for (const k of keys) {
    try {
      g.triggerEnding(k);
      const visible = document.getElementById('ending-screen').style.display !== 'none';
      const title = document.querySelector('#ending-screen h1')?.textContent;
      res.push({ key: k, ok: visible, title });
      // вернуться в меню для следующей итерации
      g.endingToMenu();
      [...document.querySelectorAll('.menu-btn')].find((x) => x.textContent.includes('Новая игра')).click();
      g.input.onLockChange = () => {};
      g.state = 'ui';
    } catch (e) {
      res.push({ key: k, ok: false, error: String(e && e.message || e) });
    }
  }
  return res;
});
for (const e of endings) {
  console.log(e.ok ? `ENDING ${e.key}: OK «${e.title}»` : `ENDING ${e.key}: FAIL ${e.error}`);
}

console.log('--- ERRORS (' + errors.length + ') ---');
errors.slice(0, 20).forEach((e) => console.log(e));
await browser.close();
process.exit(errors.length || report.some((r) => !r.ok) || monsters.some((m) => !m.ok) || endings.some((e) => !e.ok) ? 1 : 0);
