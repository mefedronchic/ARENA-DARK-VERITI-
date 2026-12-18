// Ядро генерации этажей: стены, комнаты, свет, реквизит
import * as THREE from 'three';
import * as TX from '../gfx/Textures.js';
import { getMaterials } from './Builder.js';

export const CW = 1.6;      // половина ширины коридора
export const WALL_H = 3.0;
export const Z0 = 1.9;      // начало этажа (за дверью лифта)

// Стена с дверным проёмом
export function wallWithDoor(b, x1, z1, x2, z2, doorAt, doorW = 1.3, opts = {}) {
  const alongX = Math.abs(x2 - x1) >= Math.abs(z2 - z1);
  const total = alongX ? Math.abs(x2 - x1) : Math.abs(z2 - z1);
  const start = alongX ? Math.min(x1, x2) : Math.min(z1, z2);
  const isX1First = alongX ? x1 <= x2 : z1 <= z2;

  // дверной проём вдоль стены: doorAt — координата центра проёма
  const a = doorAt - doorW / 2, c = doorAt + doorW / 2;
  const segs = [];
  if (a - start > 0.05) segs.push([start, a]);
  if (start + total - c > 0.05) segs.push([c, start + total]);

  const walls = [];
  for (const [s, e] of segs) {
    const p1 = alongX ? [s, z1] : [x1, s];
    const p2 = alongX ? [e, z2] : [x2, e];
    walls.push(b.wall(p1[0], p1[1], p2[0], p2[1], { h: WALL_H, t: 0.22, ...opts }));
  }
  // перемычка над проёмом
  const lintel = alongX
    ? b.wall(a, z1, c, z2, { h: WALL_H - 2.15, t: 0.22, y: 2.15, ...opts })
    : b.wall(x1, a, x2, c, { h: WALL_H - 2.15, t: 0.22, y: 2.15, ...opts });
  walls.push(lintel);
  return walls;
}

// Стена с несколькими дверными проёмами. gaps: [{at, w}] — координаты вдоль оси стены
export function wallWithGaps(b, x1, z1, x2, z2, gaps = [], opts = {}) {
  const alongX = Math.abs(x2 - x1) >= Math.abs(z2 - z1);
  const from = alongX ? Math.min(x1, x2) : Math.min(z1, z2);
  const to = alongX ? Math.max(x1, x2) : Math.max(z1, z2);
  const fx = x1, fz = z1; // фиксированная координата

  const seg = (a, c, extra = {}) => {
    if (c - a < 0.04) return null;
    const p1 = alongX ? [a, fz] : [fx, a];
    const p2 = alongX ? [c, fz] : [fx, c];
    return b.wall(p1[0], p1[1], p2[0], p2[1], { h: WALL_H, t: 0.22, ...opts, ...extra });
  };

  const sorted = [...gaps].sort((p, q) => p.at - q.at);
  let cursor = from;
  for (const g of sorted) {
    const a = g.at - g.w / 2, c = g.at + g.w / 2;
    if (a > to || c < from) continue;
    seg(cursor, a);
    seg(Math.max(a, from), Math.min(c, to), { h: WALL_H - 2.15, y: 2.15 });
    cursor = c;
  }
  seg(cursor, to);
}

// Комната, примыкающая к коридору. side: -1 лево, +1 право
export function sideRoom(b, { side, z, depth = 5.5, width = 6, doorZ = null, wallMat = null, floorMat = null }) {
  const innerX = side * CW;                       // стена коридора
  const outerX = side * (CW + depth);
  const z1 = z - width / 2, z2 = z + width / 2;

  // пол и потолок комнаты
  b.floorPlate(Math.min(innerX, outerX), z1, Math.max(innerX, outerX), z2, { mat: floorMat || undefined });
  b.ceilingPlate(Math.min(innerX, outerX), z1, Math.max(innerX, outerX), z2);

  // внешняя стена
  b.wall(outerX, z1, outerX, z2, { h: WALL_H, mat: wallMat || undefined });
  // боковые стены
  b.wall(innerX, z1, outerX, z1, { h: WALL_H, mat: wallMat || undefined });
  b.wall(innerX, z2, outerX, z2, { h: WALL_H, mat: wallMat || undefined });

  return { innerX, outerX, z1, z2, cx: (innerX + outerX) / 2, cz: (z1 + z2) / 2 };
}

// Свет вдоль коридора
export function corridorLights(b, zStart, zEnd, step = 6.5, { broken = false, flicker = true, intensity = 4.5, repairable = false } = {}) {
  const list = [];
  for (let z = zStart + 2; z < zEnd; z += step) {
    const opts = { flicker, broken, intensity };
    const L = repairable ? b.repairableLamp([0, WALL_H - 0.16, z], opts) : b.fluorescent([0, WALL_H - 0.16, z], opts);
    list.push(L);
  }
  return list;
}

export function roomLight(b, x, z, opts = {}) {
  return b.fluorescent([x, WALL_H - 0.16, z], opts);
}

// Случайный реквизит в комнате
export function furnishRoom(b, room, rng, style = 'residential') {
  const { innerX, outerX, z1, z2, cx, cz } = room;
  const depth = Math.abs(outerX - innerX);
  const width = Math.abs(z2 - z1);
  const px = () => innerX + Math.sign(outerX - innerX) * (0.9 + rng() * (depth - 1.8));
  const pz = () => z1 + 0.9 + rng() * (width - 1.8);

  const count = 2 + Math.floor(rng() * 4);
  for (let i = 0; i < count; i++) {
    const r = rng();
    const x = px(), z = pz();
    if (style === 'hospital') {
      if (r < 0.35) b.cabinet(x, z, rng() > 0.5 ? 0 : Math.PI / 2, { w: 1.6, h: 0.7, d: 0.9 });
      else if (r < 0.6) hospitalBed(b, x, z, rng() * Math.PI * 2);
      else if (r < 0.8) wheelchair(b, x, z, rng() * Math.PI * 2);
      else b.boxProp(x, z, 0.5, rng() * 3);
    } else if (style === 'kindergarten') {
      if (r < 0.4) toyBlock(b, x, z, 0.5 + rng() * 1.6, rng() * 3);
      else if (r < 0.7) b.table(x, z, { w: 1.0, d: 0.7, h: 0.6 });
      else b.chair(x, z, rng() * 3);
    } else if (style === 'office') {
      if (r < 0.4) b.table(x, z, { w: 1.4, d: 0.8 });
      else if (r < 0.6) b.chair(x, z, rng() * 3);
      else if (r < 0.85) b.shelf(x, z, rng() > 0.5 ? 0 : Math.PI / 2, { w: 1.3, h: 1.7 });
      else b.cabinet(x, z, 0, {});
    } else if (style === 'warehouse') {
      if (r < 0.35) b.boxProp(x, z, 0.5 + rng() * 0.7, rng() * 3);
      else if (r < 0.6) b.barrel(x, z, rng() > 0.5 ? 0x4a4238 : 0x3d4a3a);
      else if (r < 0.85) b.shelf(x, z, rng() > 0.5 ? 0 : Math.PI / 2, { w: 1.8, h: 2.0, d: 0.5 });
      else b.rubble(x, z, 5, 1.0);
    } else {
      // residential
      if (r < 0.28) b.cabinet(x, z, rng() > 0.5 ? 0 : Math.PI / 2, {});
      else if (r < 0.5) b.shelf(x, z, rng() > 0.5 ? 0 : Math.PI / 2, {});
      else if (r < 0.68) b.table(x, z, {});
      else if (r < 0.84) b.chair(x, z, rng() * 3);
      else b.rubble(x, z, 4, 0.9);
    }
  }

  // мусор на полу у стены
  if (rng() > 0.5) b.rubble(cx, cz, 4, 1.4);
}

export function hospitalBed(b, x, z, rotY) {
  const m = getMaterials();
  const g = new THREE.Group();
  g.position.set(x, 0, z); g.rotation.y = rotY;
  b.group.add(g);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.1, 2.0), m.metal);
  frame.position.y = 0.55; frame.castShadow = true; g.add(frame);
  const mattress = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.14, 1.9), new THREE.MeshStandardMaterial({ color: 0x8a8f7a, roughness: 1 }));
  mattress.position.y = 0.68; g.add(mattress);
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.55, 0.06), m.metalDark);
    leg.position.set(sx * 0.4, 0.27, sz * 0.9); g.add(leg);
  }
  b.addCollider(x, 0.6, z, rotY % Math.PI === 0 ? 0.9 : 2.0, 0.9, rotY % Math.PI === 0 ? 2.0 : 0.9, 0);
}

export function wheelchair(b, x, z, rotY) {
  const m = getMaterials();
  const g = new THREE.Group();
  g.position.set(x, 0, z); g.rotation.y = rotY;
  b.group.add(g);
  const wheelGeo = new THREE.TorusGeometry(0.3, 0.03, 6, 16);
  const wm = new THREE.MeshStandardMaterial({ color: 0x33352d, roughness: 0.6, metalness: 0.7 });
  for (const sx of [-0.28, 0.28]) {
    const w = new THREE.Mesh(wheelGeo, wm);
    w.position.set(sx, 0.32, 0);
    g.add(w);
  }
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.06, 0.5), m.cloth);
  seat.position.set(0, 0.5, 0); g.add(seat);
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.55, 0.06), m.cloth);
  back.position.set(0, 0.78, -0.24); g.add(back);
  b.addCollider(x, 0.5, z, 0.6, 1.0, 0.6, 0);
}

export function toyBlock(b, x, z, s, rotY) {
  const colors = [0x8a4a3a, 0x4a6a8a, 0x8a7a3a, 0x4a7a4a];
  const mat = new THREE.MeshStandardMaterial({ color: colors[Math.floor(Math.random() * colors.length)], roughness: 0.85 });
  return b.box({ size: [s, s, s], pos: [x, s / 2, z], mat, collide: s > 0.9, rotY });
}

// Игровой предмет на полу/мебели
export function spawnWorldItem(b, game, id, x, z, y = 0.25) {
  const def = game.itemDefs[id];
  if (!def) return null;
  const mesh = makeItemMesh(id, def);
  mesh.position.set(x, y, z);
  mesh.rotation.y = Math.random() * Math.PI * 2;
  b.group.add(mesh);

  const api = {
    type: 'item',
    itemId: id,
    getPrompt: () => `[E] Взять: ${def.name}`,
    interact(player, g) {
      const ok = player.addItem(id, 1);
      if (!ok) { g.toast('Инвентарь полон.', 'warn'); g.audio.hitMetal(); return; }
      g.audio.pickup();
      g.toast(`Взято: ${def.name}`, 'good');
      mesh.visible = false;
      b.removeInteract(mesh);
      g.onItemPicked?.(id);
    },
    update: () => {
      mesh.rotation.y += 0.4 * (1 / 60);
      mesh.position.y = y + Math.sin(performance.now() * 0.003) * 0.03;
    },
  };
  mesh.userData.interact = api;
  b.interactables.push(mesh);
  b.dynamic.push({ update: api.update });
  return api;
}

export function makeItemMesh(id, def) {
  const g = new THREE.Group();
  const type = id.startsWith('note') ? 'note' : id;
  let mesh;
  const mat = (c, opts = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7, ...opts });
  switch (type) {
    case 'battery':
      mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.16, 10), mat(0x4a5a3a));
      mesh.rotation.z = Math.PI / 2; break;
    case 'medkit':
      mesh = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.2, 0.24), mat(0x7d3a30)); break;
    case 'fuse':
      mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.2, 10), mat(0x8a7b34, { emissive: 0x2a2208, emissiveIntensity: 0.4 }));
      mesh.rotation.z = Math.PI / 2; break;
    case 'keys':
      mesh = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.015, 6, 12), mat(0xb8a15a, { metalness: 0.8, roughness: 0.4 })); break;
    case 'crowbar':
      mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.7, 8), mat(0x8a4034, { metalness: 0.6 }));
      mesh.rotation.z = Math.PI / 2.4; break;
    case 'pills':
      mesh = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, 0.06), mat(0xc9c2d8)); break;
    case 'candle':
      mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.18, 8), mat(0xd8d2b8)); break;
    case 'radio':
      mesh = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.24, 0.09), mat(0x4a4f42)); break;
    case 'energy':
      mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.2, 10), mat(0x3a5a3a)); break;
    case 'detector':
      mesh = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.28, 0.1), mat(0x4a4f42)); break;
    case 'lockpick':
      mesh = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.04, 0.08), mat(0x9aa08c, { metalness: 0.7 })); break;
    case 'emergency':
      mesh = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.2, 0.06), mat(0x7d3a30)); break;
    case 'note':
      mesh = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.02, 0.26), mat(0xd8d2b0)); break;
    case 'flashlight':
      mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.24, 10), mat(0x6a6f5e, { metalness: 0.5 }));
      mesh.rotation.z = Math.PI / 2; break;
    case 'token':
      mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.02, 14), mat(0xb8a15a, { metalness: 0.8, roughness: 0.35 }));
      mesh.rotation.x = Math.PI / 2; break;
    default:
      mesh = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.15, 0.15), mat(0x6a6f5e));
  }
  mesh.castShadow = true;
  g.add(mesh);
  // подложка-свечение, чтобы предмет был заметен
  const glow = new THREE.Mesh(
    new THREE.CircleGeometry(0.16, 12),
    new THREE.MeshBasicMaterial({ color: 0xb8a15a, transparent: true, opacity: 0.13, depthWrite: false }),
  );
  glow.rotation.x = -Math.PI / 2;
  glow.position.y = -0.18;
  g.add(glow);
  return g;
}

// Настенный светящийся указатель
export function wallSign(b, x, y, z, rotY, text) {
  const tex = TX.signTexture(text, 256, 96, '#31352b', '#c9c29a');
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 1, emissiveMap: tex, emissive: 0x555544, emissiveIntensity: 0.15 });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.375), mat);
  mesh.position.set(x, y, z);
  mesh.rotation.y = rotY;
  b.group.add(mesh);
  return mesh;
}
