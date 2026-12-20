// Пролоцедурные текстуры (canvas) — грязные стены, обои, ржавые двери, табло
import * as THREE from 'three';

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

function noise(ctx, w, h, alpha, count, colorFn) {
  for (let i = 0; i < count; i++) {
    const x = Math.random() * w, y = Math.random() * h;
    const s = 1 + Math.random() * 3;
    ctx.fillStyle = colorFn(Math.random());
    ctx.globalAlpha = alpha * Math.random();
    ctx.fillRect(x, y, s, s);
  }
  ctx.globalAlpha = 1;
}

function stains(ctx, w, h, count, base) {
  for (let i = 0; i < count; i++) {
    const x = Math.random() * w, y = Math.random() * h;
    const r = 8 + Math.random() * 46;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const dark = Math.random() > 0.4;
    g.addColorStop(0, dark ? `rgba(20,18,10,${0.18 + Math.random() * 0.3})` : `rgba(${base},0.14)`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
}

function finish(canvas, repeatX = 1, repeatY = 1) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// ---- Стена подъезда: облупившаяся краска ----
export function wallPaintTexture(seedHue = 90) {
  const [c, ctx] = makeCanvas(512, 512);
  const base = seedHue === 90 ? '#5a6149' : seedHue === 60 ? '#6a6248' : '#51584f';
  ctx.fillStyle = base; ctx.fillRect(0, 0, 512, 512);

  // нижняя часть — другая краска (плинтус-зона)
  ctx.fillStyle = seedHue === 60 ? '#4c4632' : '#3f4636';
  ctx.fillRect(0, 384, 512, 128);

  // облупившиеся участки (светлый штукатурный слой)
  for (let i = 0; i < 26; i++) {
    const x = Math.random() * 512, y = Math.random() * 512;
    const w = 12 + Math.random() * 70, h = 8 + Math.random() * 50;
    ctx.fillStyle = `rgba(160,154,132,${0.35 + Math.random() * 0.4})`;
    ctx.beginPath();
    for (let k = 0; k < 8; k++) {
      const px = x + (Math.random() - 0.5) * w;
      const py = y + (Math.random() - 0.5) * h;
      k === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
    }
    ctx.closePath(); ctx.fill();
    // тень от края краски
    ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 2; ctx.stroke();
  }

  // трещины
  ctx.strokeStyle = 'rgba(20,18,12,0.55)';
  for (let i = 0; i < 7; i++) {
    ctx.lineWidth = 0.6 + Math.random() * 1.4;
    ctx.beginPath();
    let x = Math.random() * 512, y = Math.random() * 512;
    ctx.moveTo(x, y);
    for (let s = 0; s < 10; s++) {
      x += (Math.random() - 0.5) * 46; y += Math.random() * 30;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  stains(ctx, 512, 512, 16, '90,86,50');
  noise(ctx, 512, 512, 0.08, 9000, (r) => (r > 0.5 ? '#1a1a10' : '#8a8a70'));
  return finish(c, 2, 1);
}

// ---- Старые обои ----
export function wallpaperTexture() {
  const [c, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#6b6546'; ctx.fillRect(0, 0, 512, 512);

  // вертикальная полосатая структура обоев
  for (let x = 0; x < 512; x += 32) {
    ctx.fillStyle = 'rgba(90,84,56,0.55)';
    ctx.fillRect(x, 0, 14, 512);
    ctx.fillStyle = 'rgba(140,132,96,0.35)';
    ctx.fillRect(x + 20, 0, 3, 512);
    // орнамент-точки
    for (let y = 8; y < 512; y += 34) {
      ctx.fillStyle = 'rgba(70,66,42,0.5)';
      ctx.beginPath(); ctx.arc(x + 7, y, 2.4, 0, Math.PI * 2); ctx.fill();
    }
  }

  // отклеившиеся полосы
  for (let i = 0; i < 5; i++) {
    const x = Math.random() * 480, y = Math.random() * 400;
    const w = 30 + Math.random() * 60, h = 60 + Math.random() * 140;
    const g = ctx.createLinearGradient(x, y, x + w, y + h);
    g.addColorStop(0, 'rgba(40,36,24,0.85)');
    g.addColorStop(1, 'rgba(70,64,44,0.1)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + w * 0.3, y + h * 0.4, x + w * 0.1, y + h);
    ctx.lineTo(x + w, y + h * 0.9);
    ctx.quadraticCurveTo(x + w * 0.7, y + h * 0.3, x + w, y);
    ctx.closePath(); ctx.fill();
  }

  stains(ctx, 512, 512, 14, '110,100,50');
  noise(ctx, 512, 512, 0.09, 8000, (r) => (r > 0.5 ? '#221f12' : '#9a9270'));
  return finish(c, 2, 1);
}

// ---- Пол: старая плитка ----
export function floorTileTexture(dark = false) {
  const [c, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = dark ? '#2e3128' : '#43463a'; ctx.fillRect(0, 0, 512, 512);
  const size = 64;
  for (let y = 0; y < 512; y += size) {
    for (let x = 0; x < 512; x += size) {
      const v = (Math.random() - 0.5) * 16;
      ctx.fillStyle = `rgb(${64 + v},${67 + v},${54 + v})`;
      if (dark) ctx.fillStyle = `rgb(${44 + v},${47 + v},${38 + v})`;
      ctx.fillRect(x + 2, y + 2, size - 4, size - 4);
      // сколы
      if (Math.random() > 0.75) {
        ctx.fillStyle = 'rgba(20,20,14,0.6)';
        ctx.fillRect(x + 4 + Math.random() * 40, y + 4 + Math.random() * 40, 6, 5);
      }
    }
  }
  stains(ctx, 512, 512, 18, '30,30,18');
  noise(ctx, 512, 512, 0.1, 10000, (r) => (r > 0.5 ? '#15150e' : '#7a7a60'));
  return finish(c, 6, 6);
}

// ---- Бетонный пол (коридоры) ----
export function concreteFloorTexture() {
  const [c, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#454539'; ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 40; i++) {
    const x = Math.random() * 512, y = Math.random() * 512;
    const r = 20 + Math.random() * 80;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${30 + Math.random() * 30},${30 + Math.random() * 30},${24 + Math.random() * 20},0.35)`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  // швы плит
  ctx.strokeStyle = 'rgba(20,20,14,0.6)'; ctx.lineWidth = 3;
  for (let i = 0; i <= 2; i++) {
    ctx.beginPath(); ctx.moveTo(i * 256, 0); ctx.lineTo(i * 256, 512); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i * 256); ctx.lineTo(512, i * 256); ctx.stroke();
  }
  noise(ctx, 512, 512, 0.1, 12000, (r) => (r > 0.5 ? '#181812' : '#80806a'));
  return finish(c, 8, 8);
}

// ---- Потолок ----
export function ceilingTexture() {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#565648'; ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 64) {
    ctx.strokeStyle = 'rgba(25,25,18,0.7)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(256, y); ctx.stroke();
  }
  stains(ctx, 256, 256, 8, '60,60,40');
  noise(ctx, 256, 256, 0.08, 3500, (r) => (r > 0.5 ? '#1c1c14' : '#77775f'));
  return finish(c, 4, 4);
}

// ---- Ржавая металлическая дверь ----
export function rustyDoorTexture(label = '') {
  const [c, ctx] = makeCanvas(256, 512);
  ctx.fillStyle = '#4d4238'; ctx.fillRect(0, 0, 256, 512);

  // панели двери
  ctx.strokeStyle = 'rgba(20,16,12,0.8)'; ctx.lineWidth = 5;
  ctx.strokeRect(18, 24, 220, 200);
  ctx.strokeRect(18, 260, 220, 220);

  // ржавчина
  for (let i = 0; i < 60; i++) {
    const x = Math.random() * 256, y = Math.random() * 512;
    const r = 4 + Math.random() * 26;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const rc = 110 + Math.random() * 60;
    g.addColorStop(0, `rgba(${rc},${60 + Math.random() * 30},30,0.55)`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }

  // потёки
  for (let i = 0; i < 14; i++) {
    const x = Math.random() * 256;
    const g = ctx.createLinearGradient(x, 0, x, 512);
    g.addColorStop(0, 'rgba(30,22,14,0.5)');
    g.addColorStop(1, 'rgba(30,22,14,0)');
    ctx.fillStyle = g; ctx.fillRect(x, 0, 2 + Math.random() * 5, 512);
  }

  if (label) {
    ctx.fillStyle = '#c9b46a';
    ctx.font = 'bold 46px Courier New, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(label, 128, 400);
    ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 2;
    ctx.strokeText(label, 128, 400);
  }

  noise(ctx, 256, 512, 0.1, 6000, (r) => (r > 0.5 ? '#17130d' : '#8a7a5a'));
  const tex = finish(c, 1, 1);
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

// ---- Дерево (ящик, мебель) ----
export function woodTexture() {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#5b4a33'; ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 4) {
    ctx.strokeStyle = `rgba(${40 + Math.random() * 30},${30 + Math.random() * 20},16,0.4)`;
    ctx.lineWidth = 1 + Math.random() * 2;
    ctx.beginPath(); ctx.moveTo(0, y + Math.random() * 3);
    ctx.bezierCurveTo(80, y - 4, 170, y + 5, 256, y); ctx.stroke();
  }
  noise(ctx, 256, 256, 0.07, 3000, (r) => (r > 0.5 ? '#1d160d' : '#8a7450'));
  return finish(c, 1, 1);
}

// ---- Металл (пульт, панели) ----
export function metalTexture(tone = '#565b52') {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = tone; ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 300; i++) {
    ctx.strokeStyle = `rgba(255,255,255,${Math.random() * 0.05})`;
    ctx.beginPath();
    const y = Math.random() * 256;
    ctx.moveTo(0, y); ctx.lineTo(256, y + (Math.random() - 0.5) * 6); ctx.stroke();
  }
  noise(ctx, 256, 256, 0.09, 4000, (r) => (r > 0.5 ? '#10120e' : '#88907f'));
  return finish(c, 1, 1);
}

// ---- Текст для табло лифта ----
export function displayTexture(text, warn = false) {
  const [c, ctx] = makeCanvas(256, 128);
  ctx.fillStyle = '#07090a'; ctx.fillRect(0, 0, 256, 128);
  ctx.fillStyle = warn ? '#c4433a' : '#d8c96a';
  ctx.font = 'bold 78px Courier New, monospace';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.shadowColor = warn ? '#c4433a' : '#d8c96a';
  ctx.shadowBlur = 18;
  ctx.fillText(String(text), 128, 68);
  ctx.shadowBlur = 0;
  // сегментная сетка
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  for (let y = 0; y < 128; y += 3) ctx.fillRect(0, y, 256, 1);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ---- Подпись на двери / стене ----
export function signTexture(text, w = 256, h = 96, bg = '#3a3d33', fg = '#c9c29a') {
  const [c, ctx] = makeCanvas(w, h);
  ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 4; ctx.strokeRect(3, 3, w - 6, h - 6);
  ctx.fillStyle = fg;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  // подгонка шрифта: текст любого размера не должен вылезать за края табло
  let size = Math.floor(h * 0.4);
  const maxW = w - 24;
  ctx.font = `bold ${size}px Courier New, monospace`;
  while (ctx.measureText(text).width > maxW && size > 8) {
    size -= 2;
    ctx.font = `bold ${size}px Courier New, monospace`;
  }
  ctx.fillText(text, w / 2, h / 2 + 1);
  noise(ctx, w, h, 0.12, w * 4, (r) => (r > 0.5 ? '#101010' : '#909090'));
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ---- Иконка предмета для инвентаря (canvas dataURL) ----
export function itemIcon(type) {
  const [c, ctx] = makeCanvas(48, 48);
  ctx.clearRect(0, 0, 48, 48);
  const S = (fn) => { fn(); };
  switch (type) {
    case 'flashlight':
      S(() => {
        ctx.fillStyle = '#6a6f5e'; ctx.fillRect(8, 20, 24, 10);
        ctx.fillStyle = '#8d9280'; ctx.fillRect(32, 18, 8, 14);
        ctx.fillStyle = '#d8c96a'; ctx.fillRect(40, 20, 5, 10);
      }); break;
    case 'battery':
      S(() => {
        ctx.fillStyle = '#3f4a33'; ctx.fillRect(14, 10, 20, 30);
        ctx.fillStyle = '#8aa055'; ctx.fillRect(18, 6, 12, 5);
        ctx.fillStyle = '#b8a15a'; ctx.fillRect(18, 22, 12, 4);
      }); break;
    case 'medkit':
      S(() => {
        ctx.fillStyle = '#7d3a30'; ctx.fillRect(8, 14, 32, 24);
        ctx.fillStyle = '#d8d2c0'; ctx.fillRect(20, 18, 8, 16); ctx.fillRect(16, 22, 16, 8);
      }); break;
    case 'lockpick':
      S(() => {
        ctx.strokeStyle = '#9aa08c'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(10, 36); ctx.lineTo(34, 12); ctx.stroke();
        ctx.beginPath(); ctx.arc(36, 10, 5, 0, Math.PI * 2); ctx.stroke();
      }); break;
    case 'fuse':
      S(() => {
        ctx.fillStyle = '#8a7b34'; ctx.fillRect(14, 16, 20, 16);
        ctx.fillStyle = '#c9c29a'; ctx.fillRect(10, 18, 5, 12); ctx.fillRect(33, 18, 5, 12);
        ctx.fillStyle = '#555'; ctx.fillRect(18, 20, 12, 8);
      }); break;
    case 'keys':
      S(() => {
        ctx.strokeStyle = '#b8a15a'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(16, 16, 8, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(21, 21); ctx.lineTo(38, 38); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(32, 32); ctx.lineTo(28, 36); ctx.stroke();
      }); break;
    case 'radio':
      S(() => {
        ctx.fillStyle = '#4a4f42'; ctx.fillRect(12, 16, 24, 24);
        ctx.strokeStyle = '#8a8f7c'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(30, 16); ctx.lineTo(36, 4); ctx.stroke();
        ctx.fillStyle = '#b8a15a'; ctx.fillRect(16, 20, 8, 6);
        ctx.fillStyle = '#222'; ctx.fillRect(16, 30, 16, 6);
      }); break;
    case 'candle':
      S(() => {
        ctx.fillStyle = '#d8d2b8'; ctx.fillRect(20, 20, 8, 20);
        ctx.fillStyle = '#d8933a'; ctx.beginPath(); ctx.arc(24, 14, 6, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#f0e090'; ctx.beginPath(); ctx.arc(24, 15, 3, 0, Math.PI * 2); ctx.fill();
      }); break;
    case 'energy':
      S(() => {
        ctx.fillStyle = '#3a5a3a'; ctx.fillRect(16, 12, 16, 28);
        ctx.fillStyle = '#8ac06a'; ctx.fillRect(16, 20, 16, 8);
        ctx.fillStyle = '#c9c29a'; ctx.fillRect(20, 8, 8, 5);
      }); break;
    case 'pills':
      S(() => {
        ctx.fillStyle = '#c9c2d8'; ctx.fillRect(12, 18, 24, 18);
        ctx.fillStyle = '#5a5a70'; ctx.fillRect(12, 14, 24, 6);
        ctx.fillStyle = '#3a3a50'; ctx.font = 'bold 9px monospace'; ctx.fillText('S', 21, 31);
      }); break;
    case 'detector':
      S(() => {
        ctx.fillStyle = '#4a4f42'; ctx.fillRect(10, 14, 28, 24);
        ctx.fillStyle = '#1a2a1a'; ctx.fillRect(14, 18, 20, 12);
        ctx.fillStyle = '#b8493a'; ctx.beginPath(); ctx.arc(32, 34, 3, 0, Math.PI * 2); ctx.fill();
      }); break;
    case 'crowbar':
      S(() => {
        ctx.strokeStyle = '#8a4034'; ctx.lineWidth = 5;
        ctx.beginPath(); ctx.moveTo(10, 38); ctx.lineTo(34, 14); ctx.stroke();
        ctx.beginPath(); ctx.arc(36, 11, 6, Math.PI * 0.8, Math.PI * 1.9); ctx.stroke();
      }); break;
    case 'emergency':
      S(() => {
        ctx.fillStyle = '#7d3a30'; ctx.fillRect(10, 10, 28, 28);
        ctx.strokeStyle = '#d8d2c0'; ctx.lineWidth = 3; ctx.strokeRect(10, 10, 28, 28);
        ctx.fillStyle = '#d8d2c0'; ctx.font = 'bold 16px monospace'; ctx.fillText('!', 21, 31);
      }); break;
    case 'note':
      S(() => {
        ctx.fillStyle = '#d8d2b0'; ctx.fillRect(12, 8, 24, 32);
        ctx.strokeStyle = '#8a8468'; ctx.lineWidth = 1;
        for (let y = 14; y < 36; y += 5) { ctx.beginPath(); ctx.moveTo(16, y); ctx.lineTo(32, y); ctx.stroke(); }
      }); break;
    case 'token':
      S(() => {
        ctx.fillStyle = '#b8a15a'; ctx.beginPath(); ctx.arc(24, 24, 14, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#8a7b34'; ctx.beginPath(); ctx.arc(24, 24, 9, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#d8c96a'; ctx.font = 'bold 12px monospace'; ctx.textAlign = 'center'; ctx.fillText('Л', 24, 28);
      }); break;
    default:
      S(() => {
        ctx.fillStyle = '#6a6f5e'; ctx.fillRect(12, 12, 24, 24);
      });
  }
  return c.toDataURL();
}
