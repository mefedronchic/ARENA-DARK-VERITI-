import { readFileSync } from 'node:fs';
import { chromium as pw } from 'playwright-core';
import chromium from '@sparticuz/chromium';
const execPath = await chromium.executablePath();
const browser = await pw.launch({ executablePath: execPath, headless: true,
  env: { ...process.env, LD_LIBRARY_PATH: '/tmp/al2023/lib:/tmp/al2/lib:/tmp/swiftshader' },
  args: [...chromium.args, '--no-sandbox'] });
const page = await browser.newPage();
const b64 = readFileSync('/home/user/ARENA-DARK-VERITI-/test/shot-balance-wall.png').toString('base64');
const res = await page.evaluate(async (b64) => {
  const img = new Image();
  img.src = 'data:image/png;base64,' + b64;
  await img.decode();
  const c = document.createElement('canvas');
  c.width = img.width; c.height = img.height;
  const ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0);
  // горизонтальный срез через центр луча (y=480, центр шара ~x=780)
  const row = [];
  for (let x = 560; x <= 1000; x += 40) {
    const d = ctx.getImageData(x, 480, 1, 1).data;
    row.push(`${x}:(${d[0]},${d[1]},${d[2]})`);
  }
  return { w: img.width, h: img.height, row };
}, b64);
console.log(JSON.stringify(res, null, 1));
await browser.close();
