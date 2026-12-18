// Монстры: модели, анимация, конечный автомат ИИ
import * as THREE from 'three';

const V = new THREE.Vector3();
const V2 = new THREE.Vector3();
const RAY = new THREE.Ray();

// ============================================================
// Базовый класс
// ============================================================
export class Monster {
  constructor(spec, game) {
    this.game = game;
    this.type = spec.type;
    this.opts = spec.opts || {};
    this.position = spec.pos.clone();
    this.spawnPos = spec.pos.clone();
    this.mesh = new THREE.Group();
    this.mesh.position.copy(this.position);
    this.state = 'patrol';       // patrol | investigate | search | chase | attack | idle | frozen | dead
    this.health = this.maxHealth();
    this.speed = this.baseSpeed();
    this.patrolSpeed = this.patrolSpeedValue();
    this.waypoints = [];
    this.wpIndex = 0;
    this.lastKnown = null;
    this.stateT = 0;
    this.attackCd = 0;
    this.noiseMemory = 0;
    this.dead = false;
    this.animT = Math.random() * 10;
    this.facing = spec.opts?.facing ?? Math.random() * Math.PI * 2;
    this.homePos = spec.pos.clone();
    this.aggro = false;
    this._legPhase = 0;
    this._target = new THREE.Vector3().copy(spec.pos);
    this._moveDir = new THREE.Vector3(0, 0, 1);

    this.buildMesh();
    game.scene.add(this.mesh);

    // слушаем шум
    this._noiseOff = game.bus.on('noise', (n) => this.onNoise(n));
  }

  maxHealth() { return 100; }
  baseSpeed() { return 3.0; }
  patrolSpeedValue() { return 1.4; }

  buildMesh() { /* переопределяется */ }

  // ---------- Восприятие ----------
  canSeePlayer(range = 24, halfAngle = 0.75) {
    return this.game.playerVisibleTo(this.position, range, halfAngle);
  }

  distToPlayer() {
    const p = this.game.player.position;
    return Math.hypot(p.x - this.position.x, p.z - this.position.z);
  }

  onNoise(n) {
    if (this.dead) return;
    const d = Math.hypot(n.pos.x - this.position.x, n.pos.z - this.position.z);
    if (d > (n.radius || 0)) return;
    this.hearNoise(n, d);
  }

  hearNoise(n, d) {
    this.lastKnown = n.pos.clone();
    this.noiseMemory = 4.5;
  }

  // ---------- Состояния ----------
  setState(s) { this.state = s; this.stateT = 0; }

  update(dt) {
    if (this.dead) { this.updateDead(dt); return; }
    this.animT += dt;
    this.stateT += dt;
    this.attackCd = Math.max(0, this.attackCd - dt);
    this.noiseMemory = Math.max(0, this.noiseMemory - dt);

    const dist = this.distToPlayer();

    this.perceive(dt, dist);

    switch (this.state) {
      case 'idle': this.updateIdle(dt); break;
      case 'frozen': break;
      case 'patrol': this.updatePatrol(dt); break;
      case 'investigate': this.updateInvestigate(dt); break;
      case 'search': this.updateSearch(dt); break;
      case 'chase': this.updateChase(dt, dist); break;
    }

    this.animate(dt);
    this.faceMotion(dt);
  }

  perceive() { /* переопределяется */ }

  updateIdle() {}

  updatePatrol(dt) {
    const wps = this.waypoints.length ? this.waypoints : [this.homePos];
    const t = wps[this.wpIndex % wps.length];
    if (this.moveToward(t, this.patrolSpeed, dt)) {
      // дошёл
      if (this.position.distanceTo(t) < 0.8) {
        this.wpIndex = (this.wpIndex + 1 + Math.floor(Math.random() * 2)) % wps.length;
        this.stateT = 0;
        // пауза-«осмотр»
        this.facing += (Math.random() - 0.5) * 2;
      }
    }
    if (this.stateT > 14) { this.wpIndex = (this.wpIndex + 1) % wps.length; this.stateT = 0; }
  }

  updateInvestigate(dt) {
    if (!this.lastKnown) { this.setState('patrol'); return; }
    const arrived = this.moveToward(this.lastKnown, this.speed * 0.9, dt);
    if (arrived || this.position.distanceTo(this.lastKnown) < 1.0 || this.stateT > 9) {
      this.setState('search');
    }
  }

  updateSearch(dt) {
    // осматривается на месте
    this.facing += dt * 2.2;
    if (this.stateT > 3.2) {
      this.lastKnown = null;
      this.setState('patrol');
    }
  }

  updateChase(dt, dist) {
    const target = this.lastKnown || this.game.player.position;
    this.moveToward(target, this.speed, dt);
    if (dist < 1.65 && this.attackCd <= 0) this.attack();
    // потеря цели
    const lostByTime = this.noiseMemory <= 0 && !this.canSeePlayer();
    if (lostByTime && this.stateT > 2.5) {
      this.setState(this.lastKnown ? 'investigate' : 'search');
    }
  }

  attack() {
    this.attackCd = this.attackCooldown();
    const dmg = this.attackDamage();
    this.game.player.damage(dmg, this.type);
    this.game.audio.growl(this.panOfPlayer());
    this.onAttack?.();
  }

  attackCooldown() { return 1.3; }
  attackDamage() { return 22; }

  panOfPlayer() {
    const p = this.game.player.position;
    const right = new THREE.Vector3(Math.cos(this.game.player.yaw), 0, -Math.sin(this.game.player.yaw));
    const to = V.set(p.x - this.position.x, 0, p.z - this.position.z).normalize();
    return THREE.MathUtils.clamp(to.dot(right), -1, 1);
  }

  // ---------- Движение с обходом препятствий ----------
  moveToward(target, speed, dt) {
    V.set(target.x - this.position.x, 0, target.z - this.position.z);
    const dist = V.length();
    if (dist < 0.05) return true;
    V.normalize();

    const step = speed * dt;
    // подбор направления, свободного от препятствий
    const angles = [0, 0.4, -0.4, 0.85, -0.85, 1.35, -1.35, 2.0, -2.0];
    let moved = false;
    for (const a of angles) {
      const dir = V2.copy(V).applyAxisAngle(new THREE.Vector3(0, 1, 0), a);
      if (this.isPathClear(dir, step + 0.55)) {
        this.position.x += dir.x * step;
        this.position.z += dir.z * step;
        this._moveDir.copy(dir);
        moved = true;
        break;
      }
    }
    if (!moved) {
      // упёрлись — немного отойти вбок
      const side = V2.set(-V.z, 0, V.x);
      this.position.x += side.x * step * 0.5;
      this.position.z += side.z * step * 0.5;
    }
    this.mesh.position.x = this.position.x;
    this.mesh.position.z = this.position.z;
    return this.position.distanceTo(target) < 0.9;
  }

  isPathClear(dir, len) {
    const colliders = this.game.getActiveColliders();
    const eyeY = this.position.y + 0.9;
    const org = V2.set(this.position.x, eyeY, this.position.z);
    RAY.set(org, dir);
    for (const bb of colliders) {
      const hit = RAY.intersectBox(bb, new THREE.Vector3());
      if (hit && hit.distanceTo(org) < len) return false;
    }
    // не выходим за пределы «пола» этажа
    return true;
  }

  faceMotion(dt) {
    if (this.state === 'chase' || this.state === 'investigate' || this.state === 'patrol') {
      const targetYaw = Math.atan2(this._moveDir.x, this._moveDir.z);
      let d = targetYaw - this.facing;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      this.facing += d * Math.min(1, dt * 7);
    }
    this.mesh.rotation.y = this.facing;
  }

  animate(dt) {
    const moving = this.state === 'chase' || this.state === 'investigate' || this.state === 'patrol';
    const spd = moving ? (this.state === 'chase' ? 9 : 5) : 0;
    this._legPhase += dt * spd;
    this.animateCustom(dt, moving);
  }

  animateCustom() {}

  // ---------- Урон ----------
  takeDamage(amount, fromDir = null) {
    if (this.dead) return;
    this.health -= amount;
    this.game.audio.hitMetal();
    // отбрасывание
    if (fromDir) {
      this.position.x += fromDir.x * 0.4;
      this.position.z += fromDir.z * 0.4;
      this.mesh.position.x = this.position.x;
      this.mesh.position.z = this.position.z;
    }
    if (this.health <= 0) this.die();
    else if (this.state !== 'chase') {
      this.lastKnown = this.game.player.position.clone();
      this.setState('chase');
      this.aggro = true;
    }
  }

  die() {
    this.dead = true;
    this.state = 'dead';
    this._deathT = 0;
    this._noiseOff?.();
    this.game.audio.growl(this.panOfPlayer());
    this.game.onMonsterKilled(this);
  }

  updateDead(dt) {
    this._deathT += dt;
    const t = Math.min(1, this._deathT / 0.9);
    this.mesh.rotation.x = -t * Math.PI / 2 * 0.9;
    this.mesh.position.y = -t * 0.25;
    if (this._deathT > 3) {
      this.mesh.visible = false;
      if (this._deathT > 6) this.dispose();
    }
  }

  dispose() {
    this._noiseOff?.();
    this.game.scene.remove(this.mesh);
    this.mesh.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    this._disposed = true;
  }
}

// ============================================================
// СЛУШАТЕЛЬ — охотится на звук
// ============================================================
export class Listener extends Monster {
  maxHealth() { return 100; }
  baseSpeed() { return 4.7; }
  patrolSpeedValue() { return 1.2; }
  attackDamage() { return 26; }
  attackCooldown() { return 1.4; }

  buildMesh() {
    const g = this.mesh;
    const skin = new THREE.MeshStandardMaterial({ color: 0x1c1e1a, roughness: 0.95 });
    const bone = new THREE.MeshStandardMaterial({ color: 0x3a3c34, roughness: 0.9 });

    // ноги — длинные
    this.legL = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.04, 1.5, 6), skin);
    this.legL.position.set(-0.14, 0.75, 0);
    this.legR = this.legL.clone(); this.legR.position.x = 0.14;
    // корпус — худой, высокий
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.12, 0.85, 7), skin);
    torso.position.y = 1.85;
    // голова — вытянутая, без глаз
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 7), skin);
    head.scale.set(0.85, 1.35, 0.9);
    head.position.y = 2.5;
    // уши-чашелисты (реагируют на звук)
    this.earL = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.24, 5), bone);
    this.earL.position.set(-0.17, 2.52, 0);
    this.earL.rotation.z = 0.5;
    this.earR = this.earL.clone(); this.earR.position.x = 0.17; this.earR.rotation.z = -0.5;
    // руки — почти до пола
    this.armL = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.03, 1.3, 5), skin);
    this.armL.position.set(-0.22, 1.55, 0.05);
    this.armR = this.armL.clone(); this.armR.position.x = 0.22;

    g.add(this.legL, this.legR, torso, head, this.earL, this.earR, this.armL, this.armR);
    g.traverse((o) => { if (o.isMesh) { o.castShadow = true; } });
  }

  hearNoise(n, d) {
    const intensity = n.radius || 0;
    super.hearNoise(n, d);
    if (n.pos.distanceTo(this.game.player.position) < 0.5) {
      // шум игрока
      if (intensity >= 12 || (this.game.player.running && d < 14)) {
        this.setState('chase');
        this.aggro = true;
        this.game.audio.growl(this.panOfPlayer());
      } else if (this.state !== 'chase') {
        this.setState('investigate');
      }
    } else if (this.state !== 'chase' && intensity > 8) {
      this.setState('investigate');
    }
  }

  perceive(dt, dist) {
    // в погоне теряет цель по тишине
    if (this.state === 'chase') {
      const playerNoise = this.game.player.getNoise();
      if (playerNoise > 0 && dist < 20) this.noiseMemory = 1.5;
      if (this.canSeePlayer(6, 0.9) && dist < 6) this.noiseMemory = 2.0;
    }
    // очень близко — «чувствует» тепло
    if (dist < 3.2 && this.state !== 'chase') {
      this.lastKnown = this.game.player.position.clone();
      this.setState('chase');
    }
  }

  animateCustom(dt, moving) {
    const p = this._legPhase;
    if (moving) {
      this.legL.rotation.x = Math.sin(p) * 0.7;
      this.legR.rotation.x = Math.sin(p + Math.PI) * 0.7;
      this.armL.rotation.x = Math.sin(p + Math.PI) * 0.5;
      this.armR.rotation.x = Math.sin(p) * 0.5;
      this.mesh.position.y = Math.abs(Math.sin(p)) * 0.06;
    } else {
      this.legL.rotation.x *= 0.9;
      this.legR.rotation.x *= 0.9;
      // «слушает»: голова наклоняется, уши двигаются
      this.earL.rotation.x = Math.sin(this.animT * 6) * 0.3;
      this.earR.rotation.x = Math.sin(this.animT * 6 + 1) * 0.3;
    }
    // при погоне — вытягивается
    const stretch = this.state === 'chase' ? 1.12 : 1;
    this.mesh.scale.y += (stretch - this.mesh.scale.y) * Math.min(1, dt * 4);
  }
}

// ============================================================
// НАБЛЮДЕТЕЛЬ — неподвижен в поле зрения
// ============================================================
export class Observer extends Monster {
  baseSpeed() { return 2.6; }
  patrolSpeedValue() { return 0; } // не патрулирует
  attackDamage() { return 30; }
  attackCooldown() { return 1.6; }

  buildMesh() {
    const skin = new THREE.MeshStandardMaterial({ color: 0x2a2620, roughness: 0.9 });
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.95, 0.26), skin);
    torso.position.y = 1.35;
    const hips = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.4, 0.22), skin);
    hips.position.y = 0.7;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 8, 7), skin);
    head.position.y = 2.0;
    head.scale.set(1, 1.15, 1);
    // огромные глаза
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x0a0a08, roughness: 0.3, emissive: 0x111108, emissiveIntensity: 0.5 });
    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), eyeMat);
    eyeL.position.set(-0.07, 2.03, 0.15);
    const eyeR = eyeL.clone(); eyeR.position.x = 0.07;
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.7, 0.16), skin);
    legL.position.set(-0.11, 0.35, 0);
    const legR = legL.clone(); legR.position.x = 0.11;
    const armL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.85, 0.12), skin);
    armL.position.set(-0.28, 1.3, 0);
    const armR = armL.clone(); armR.position.x = 0.28;
    this.head = head; this.eyeL = eyeL; this.eyeR = eyeR;
    this.mesh.add(torso, hips, head, eyeL, eyeR, legL, legR, armL, armR);
    this.mesh.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  }

  perceive(dt, dist) {
    const watched = this.canSeePlayer(26, 0.8);
    if (watched) {
      this.setState('frozen');
      // следит глазами
      const p = this.game.player.position;
      const yaw = Math.atan2(p.x - this.position.x, p.z - this.position.z) - this.facing;
      this.head.rotation.y = THREE.MathUtils.clamp(yaw, -1.1, 1.1);
    } else {
      if (this.state === 'frozen') this.setState('chase');
      if (this.state !== 'chase') { this.lastKnown = this.game.player.position.clone(); this.setState('chase'); }
    }
  }

  updateChase(dt, dist) {
    if (this.canSeePlayer(26, 0.8)) { this.setState('frozen'); return; }
    super.updateChase(dt, dist);
    if (dist < 1.65 && this.attackCd <= 0) this.attack();
  }

  updatePatrol() { /* не патрулирует */ }

  animateCustom(dt, moving) {
    // дрожь при движении
    if (moving) {
      this.mesh.position.y = Math.abs(Math.sin(this.animT * 12)) * 0.05;
      this.mesh.rotation.z = Math.sin(this.animT * 20) * 0.03;
    } else {
      this.mesh.rotation.z = 0;
    }
  }
}

// ============================================================
// МАНЕКЕН (этаж 24) — двигается, когда не смотрят
// ============================================================
export class Mannequin extends Observer {
  buildMesh() {
    const wood = new THREE.MeshStandardMaterial({ color: 0x9a7a4e, roughness: 0.85 });
    const joint = new THREE.MeshStandardMaterial({ color: 0x6a5a3a, roughness: 0.8 });
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.14, 0.7, 7), wood);
    torso.position.y = 1.25;
    const hips = new THREE.Mesh(new THREE.SphereGeometry(0.15, 7, 6), joint);
    hips.position.y = 0.85;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 7), wood);
    head.position.y = 1.85;
    head.scale.set(0.9, 1.1, 0.95);
    // безликий «лицевой» шов
    const seam = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.2, 0.05), joint);
    seam.position.set(0, 1.87, 0.14);
    const legL = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.05, 0.8, 6), wood);
    legL.position.set(-0.09, 0.42, 0);
    const legR = legL.clone(); legR.position.x = 0.09;
    const armL = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.04, 0.75, 6), wood);
    armL.position.set(-0.24, 1.2, 0.02);
    armL.rotation.z = 0.18;
    const armR = armL.clone(); armR.position.x = 0.24; armR.rotation.z = -0.18;
    // шарниры на плечах
    const shL = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 5), joint);
    shL.position.set(-0.23, 1.55, 0);
    const shR = shL.clone(); shR.position.x = 0.23;
    this.head = head;
    this.mesh.add(torso, hips, head, seam, legL, legR, armL, armR, shL, shR);
    this.mesh.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  }

  animateCustom(dt, moving) {
    if (moving) {
      // жёсткая, «рваная» походка
      const s = Math.sign(Math.sin(this.animT * 7));
      this.mesh.rotation.z = s * 0.05;
      this.mesh.position.y = Math.abs(Math.sin(this.animT * 7)) * 0.04;
      this.head.rotation.z = Math.sin(this.animT * 3) * 0.2;
    } else {
      this.mesh.rotation.z = 0;
      this.head.rotation.z = 0;
      // слегка поворачивает голову, когда игрок отворачивается — уже в perceive
    }
  }
}

// ============================================================
// ПОДРАЖАТЕЛЬ / КОПИЯ (этажи 13 и 66)
// ============================================================
export class Copier extends Monster {
  baseSpeed() { return this.opts.aggressive ? 4.4 : 3.4; }
  patrolSpeedValue() { return 2.2; }
  attackDamage() { return this.opts.aggressive ? 30 : 20; }

  buildMesh() {
    // силуэт игрока
    const mat = new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: 0.85 });
    const cloth = new THREE.MeshStandardMaterial({ color: 0x1d2026, roughness: 0.95 });
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.62, 0.24), cloth);
    torso.position.y = 1.18;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.25, 0.22), mat);
    head.position.y = 1.64;
    // «лицо» — плоское пятно
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.18), new THREE.MeshStandardMaterial({ color: 0x0a0a0c, roughness: 0.4 }));
    face.position.set(0, 1.65, 0.115);
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.8, 0.18), cloth);
    legL.position.set(-0.11, 0.4, 0);
    const legR = legL.clone(); legR.position.x = 0.11;
    this.legL = legL; this.legR = legR;
    const armL = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.6, 0.13), cloth);
    armL.position.set(-0.3, 1.16, 0);
    const armR = armL.clone(); armR.position.x = 0.3;
    this.armL = armL; this.armR = armR;
    this.head = head;
    this.mesh.add(torso, head, face, legL, legR, armL, armR);
    this.mesh.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  }

  hearNoise(n, d) {
    super.hearNoise(n, d);
    if (this.opts.aggressive && n.pos.distanceTo(this.game.player.position) < 0.5) {
      this.setState('chase');
      this.aggro = true;
    }
  }

  perceive(dt, dist) {
    if (this.opts.mirror) {
      // повторяет позицию игрока с задержкой
      const hist = this.game.playerHistory;
      const idx = Math.max(0, hist.length - 1 - Math.floor((this.opts.copyDelay || 2.4) * 60));
      const past = hist[idx];
      if (past) this.lastKnown = new THREE.Vector3(past.x, 0, past.z);
      if (dist < 1.7) { this.setState('attack'); }
      else if (this.state !== 'chase') this.setState('chase');
      return;
    }
    // агрессивный двойник: видит и преследует
    if (this.canSeePlayer(30, 1.0) || this.noiseMemory > 0 || dist < 6) {
      this.lastKnown = this.game.player.position.clone();
      if (this.state !== 'chase') { this.setState('chase'); this.game.audio.growl(this.panOfPlayer()); }
    }
  }

  updateChase(dt, dist) {
    if (this.opts.mirror) {
      const target = this.lastKnown || this.game.player.position;
      this.moveToward(target, this.speed, dt);
      if (dist < 1.65 && this.attackCd <= 0) this.attack();
      if (dist > 30) this.setState('patrol');
      return;
    }
    super.updateChase(dt, dist);
  }

  animateCustom(dt, moving) {
    const p = this._legPhase;
    if (moving) {
      this.legL.rotation.x = Math.sin(p) * 0.65;
      this.legR.rotation.x = Math.sin(p + Math.PI) * 0.65;
      this.armL.rotation.x = Math.sin(p + Math.PI) * 0.5;
      this.armR.rotation.x = Math.sin(p) * 0.5;
      this.mesh.position.y = Math.abs(Math.sin(p)) * 0.05;
    } else {
      this.legL.rotation.x *= 0.85;
      this.legR.rotation.x *= 0.85;
    }
    // голова всегда смотрит на игрока — жутко
    const p2 = this.game.player.position;
    const yaw = Math.atan2(p2.x - this.position.x, p2.z - this.position.z) - this.facing;
    this.head.rotation.y = THREE.MathUtils.clamp(yaw, -1.3, 1.3);
  }
}

// ============================================================
// ПОЛЗУН — быстро, реагирует на свет фонарика
// ============================================================
export class Crawler extends Monster {
  baseSpeed() { return 5.1; }
  patrolSpeedValue() { return 2.6; }
  attackDamage() { return 18; }
  attackCooldown() { return 0.9; }

  buildMesh() {
    const skin = new THREE.MeshStandardMaterial({ color: 0x25221c, roughness: 0.9 });
    const belly = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.3, 1.0), skin);
    belly.position.y = 0.42;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.3, 0.4), skin);
    head.position.set(0, 0.5, 0.72);
    // светящиеся точки-глаза
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xd8c060 });
    const eL = new THREE.Mesh(new THREE.SphereGeometry(0.04, 6, 5), eyeMat);
    eL.position.set(-0.09, 0.56, 0.92);
    const eR = eL.clone(); eR.position.x = 0.09;
    // 4 лапы
    this.legs = [];
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.03, 0.5, 5), skin);
      leg.position.set(sx * 0.3, 0.25, sz * 0.42);
      leg.rotation.z = sx * 0.5;
      this.legs.push(leg);
      this.mesh.add(leg);
    }
    const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.015, 0.7, 5), skin);
    tail.rotation.x = Math.PI / 2.3;
    tail.position.set(0, 0.42, -0.75);
    this.mesh.add(belly, head, eL, eR, tail);
    this.mesh.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  }

  perceive(dt, dist) {
    // реагирует на свет: если в него светят — замирает/притормаживает
    const lit = this.game.isMonsterLit(this);
    this._lit = lit;
    const sees = this.canSeePlayer(22, 1.1);
    if (sees || this.noiseMemory > 0) {
      this.lastKnown = this.game.player.position.clone();
      if (this.state !== 'chase') { this.setState('chase'); this.game.audio.growl(this.panOfPlayer()); }
    } else if (this.state === 'chase' && this.noiseMemory <= 0 && this.stateT > 4) {
      this.setState('search');
    }
  }

  updateChase(dt, dist) {
    const spd = this._lit ? this.speed * 0.25 : this.speed; // свет слепит/тормозит
    this.moveToward(this.lastKnown || this.game.player.position, spd, dt);
    if (dist < 1.5 && this.attackCd <= 0) this.attack();
    if (!this.canSeePlayer(22, 1.1) && this.noiseMemory <= 0 && this.stateT > 5) this.setState('search');
  }

  animateCustom(dt, moving) {
    const p = this._legPhase;
    this.legs.forEach((leg, i) => {
      leg.rotation.x = Math.sin(p + i * 1.6) * (moving ? 0.7 : 0.05);
    });
    if (moving) {
      this.mesh.position.y = Math.abs(Math.sin(p * 1.4)) * 0.07;
      this.mesh.rotation.x = Math.sin(p) * 0.05;
    }
    // в свете фонарика — шипит, прижимается
    if (this._lit) this.mesh.scale.y = 0.8;
    else this.mesh.scale.y = 1;
  }
}

// ============================================================
// СУЩЕСТВО В МАСКЕ (больница)
// ============================================================
export class MaskMan extends Monster {
  baseSpeed() { return 4.9; }
  patrolSpeedValue() { return 1.7; }
  attackDamage() { return 34; }
  attackCooldown() { return 1.5; }

  buildMesh() {
    const gown = new THREE.MeshStandardMaterial({ color: 0x8a9080, roughness: 0.95 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x1a1a18, roughness: 0.85 });
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.85, 0.3), gown);
    torso.position.y = 1.3;
    // халат-юбка
    const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.36, 0.7, 8), gown);
    skirt.position.y = 0.65;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 8, 7), dark);
    head.position.y = 1.95;
    // медицинская маска — белая
    const mask = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.1), new THREE.MeshStandardMaterial({ color: 0xd8dcd4, roughness: 0.8 }));
    mask.position.set(0, 1.9, 0.14);
    // пустые глаза
    const socket = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.06, 0.06), new THREE.MeshBasicMaterial({ color: 0x050505 }));
    socket.position.set(0, 2.0, 0.13);
    // хирургические инструменты вместо кисти
    const tool = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.4, 0.05), new THREE.MeshStandardMaterial({ color: 0xaab0a8, metalness: 0.9, roughness: 0.3 }));
    tool.position.set(0.32, 1.0, 0.1);
    tool.rotation.x = 0.6;
    const armL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.7, 0.14), gown);
    armL.position.set(-0.32, 1.3, 0);
    const armR = armL.clone(); armR.position.x = 0.32;
    this.legL = null;
    this.mesh.add(torso, skirt, head, mask, socket, tool, armL, armR);
    this.mesh.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  }

  perceive(dt, dist) {
    if (this.canSeePlayer(30, 1.0) || dist < 10 || this.noiseMemory > 0) {
      this.lastKnown = this.game.player.position.clone();
      if (this.state !== 'chase') { this.setState('chase'); this.game.audio.scream(); }
    }
  }

  animateCustom(dt, moving) {
    if (moving) {
      this.mesh.position.y = Math.abs(Math.sin(this.animT * 8)) * 0.06;
      this.mesh.rotation.z = Math.sin(this.animT * 8) * 0.04;
    }
  }
}

// ============================================================
// ОГРОМНАЯ ИГРУШКА (детский сад)
// ============================================================
export class Toy extends Monster {
  baseSpeed() { return 3.6; }
  patrolSpeedValue() { return 1.5; }
  attackDamage() { return 30; }
  attackCooldown() { return 1.4; }

  buildMesh() {
    const fur = new THREE.MeshStandardMaterial({ color: 0x8a6a3a, roughness: 1 });
    const patch = new THREE.MeshStandardMaterial({ color: 0x5a4a2a, roughness: 1 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.0, 0.6), fur);
    body.position.y = 1.0;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.6, 0.6), fur);
    head.position.y = 1.85;
    const earL = new THREE.Mesh(new THREE.SphereGeometry(0.18, 7, 6), patch);
    earL.position.set(-0.26, 2.2, 0);
    const earR = earL.clone(); earR.position.x = 0.26;
    // пуговичные глаза
    const btnMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.4 });
    const bL = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.03, 10), btnMat);
    bL.rotation.x = Math.PI / 2;
    bL.position.set(-0.14, 1.92, 0.31);
    const bR = bL.clone(); bR.position.x = 0.14;
    // крестообразные стежки на глазах
    const armL = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.75, 0.26), fur);
    armL.position.set(-0.6, 1.1, 0);
    const armR = armL.clone(); armR.position.x = 0.6;
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.55, 0.32), fur);
    legL.position.set(-0.24, 0.28, 0);
    const legR = legL.clone(); legR.position.x = 0.24;
    this.legL = legL; this.legR = legR; this.armL = armL; this.armR = armR;
    this.mesh.add(body, head, earL, earR, bL, bR, armL, armR, legL, legR);
    this.mesh.scale.setScalar(1.6);
    this.mesh.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  }

  perceive(dt, dist) {
    if (dist < 20 || this.canSeePlayer(24, 1.0)) {
      this.lastKnown = this.game.player.position.clone();
      if (this.state !== 'chase') { this.setState('chase'); this.game.audio.growl(this.panOfPlayer()); }
    }
  }

  animateCustom(dt, moving) {
    const p = this._legPhase;
    if (moving) {
      this.legL.rotation.x = Math.sin(p) * 0.55;
      this.legR.rotation.x = Math.sin(p + Math.PI) * 0.55;
      this.armL.rotation.x = Math.sin(p + Math.PI) * 0.4;
      this.armR.rotation.x = Math.sin(p) * 0.4;
      this.mesh.position.y = Math.abs(Math.sin(p)) * 0.08;
      // тяжёлый наклон вперёд при погоне
      this.mesh.rotation.x = this.state === 'chase' ? 0.16 : 0;
    } else {
      this.mesh.rotation.x = 0;
    }
  }
}

// ============================================================
// ПАССАЖИР — в лифте, тихо стоит в углу
// ============================================================
export class Passenger extends Monster {
  baseSpeed() { return 3.4; }
  patrolSpeedValue() { return 0; }
  attackDamage() { return 40; }
  attackCooldown() { return 1.8; }

  buildMesh() {
    const coat = new THREE.MeshStandardMaterial({ color: 0x16181a, roughness: 0.95 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.3, 1.6, 8), coat);
    body.position.y = 0.9;
    const shoulders = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.2, 0.3), coat);
    shoulders.position.y = 1.62;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 7), new THREE.MeshStandardMaterial({ color: 0x2a2622, roughness: 0.9 }));
    head.position.y = 1.86;
    // лицо — гладкое, без черт
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.04, 10), coat);
    brim.position.y = 2.0;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.17, 0.14, 8), coat);
    cap.position.y = 2.06;
    this.head = head;
    this.mesh.add(body, shoulders, head, brim, cap);
    this.mesh.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  }

  perceive(dt, dist) {
    // стоит молча; агрессия включается по таймеру или когда игрок отворачивается
    const watched = this.canSeePlayer(8, 1.2);
    if (!this.aggro) {
      this.aggroT = (this.aggroT || 0) + dt;
      if (this.aggroT > 40 || (!watched && this.aggroT > 12)) {
        this.aggro = true;
        this.setState('chase');
        this.game.audio.scream();
        this.game.toast('«Пассажир» пошёл к вам.', 'warn');
      }
    }
  }

  updateChase(dt, dist) {
    this.moveToward(this.game.player.position, this.speed, dt);
    if (dist < 1.6 && this.attackCd <= 0) this.attack();
  }

  updateIdle(dt) {
    // молча стоит, слегка покачиваясь
    this.mesh.rotation.z = Math.sin(this.animT * 0.7) * 0.02;
  }

  animateCustom() {}
}

// ============================================================
// КОНСЬЕРЖ — торговец (нейтрален)
// ============================================================
export class Concierge extends Monster {
  baseSpeed() { return 0; }
  patrolSpeedValue() { return 0; }
  attackDamage() { return 35; }

  buildMesh() {
    const uniform = new THREE.MeshStandardMaterial({ color: 0x2e3528, roughness: 0.9 });
    const skin = new THREE.MeshStandardMaterial({ color: 0x7a6a52, roughness: 0.85 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.3, 1.5, 8), uniform);
    body.position.y = 0.95;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.3, 0.26), skin);
    head.position.y = 1.9;
    // фуражка
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.1, 0.3), uniform);
    cap.position.y = 2.08;
    const brim = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.03, 0.14), uniform);
    brim.position.set(0, 2.03, 0.2);
    // поднос с жетонами
    const tray = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.05, 0.32), new THREE.MeshStandardMaterial({ color: 0x5a5240, roughness: 0.7 }));
    tray.position.set(0, 1.1, 0.36);
    for (let i = 0; i < 5; i++) {
      const coin = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.015, 10), new THREE.MeshStandardMaterial({ color: 0xb8a15a, metalness: 0.8, roughness: 0.35 }));
      coin.position.set(-0.16 + i * 0.08, 1.14, 0.36);
      this.mesh.add(coin);
    }
    // длинные руки
    const armL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.9, 0.12), uniform);
    armL.position.set(-0.32, 1.2, 0.1);
    const armR = armL.clone(); armR.position.x = 0.32;
    this.head = head;
    this.mesh.add(body, head, cap, brim, tray, armL, armR);
    this.mesh.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  }

  perceive(dt, dist) {
    this.state = 'idle';
  }

  updateIdle() {
    // слегка покачивается, поворачивает голову к игроку
    const p = this.game.player.position;
    const yaw = Math.atan2(p.x - this.position.x, p.z - this.position.z) - this.facing;
    if (this.head) this.head.rotation.y = THREE.MathUtils.clamp(yaw, -0.9, 0.9);
    this.mesh.position.y = Math.sin(this.animT * 1.2) * 0.015;
  }

  takeDamage(amount, dir) {
    // консьерж не любит, когда его бьют
    super.takeDamage(amount, dir);
    if (!this.dead) { this.aggro = true; this.setState('chase'); }
  }
}

// ============================================================
// Фабрика
// ============================================================
const MONSTER_CLASSES = {
  listener: Listener,
  observer: Observer,
  mannequin: Mannequin,
  copier: Copier,
  crawler: Crawler,
  mask: MaskMan,
  toy: Toy,
  passenger: Passenger,
  concierge: Concierge,
};

export function createMonster(spec, game) {
  const Cls = MONSTER_CLASSES[spec.type];
  if (!Cls) { console.warn('unknown monster', spec.type); return null; }
  const m = new Cls(spec, game);
  m.waypoints = spec.waypoints || game.currentFloor?.waypoints || [];
  return m;
}
