// ЖИВОЙ ЛИФТ: скрытая шкала отношения, память о действиях игрока, события, улучшения
import { CONFIG, ANNOUNCEMENTS } from '../config.js';

// Каталог улучшений кабины
export const UPGRADES = [
  { id: 'slots', name: 'Дополнительные слоты инвентаря', desc: '+2 слота навсегда (макс. 8).', cost: 25, max: 1, apply: (ai) => { ai.flags.extraSlots += 2; } },
  { id: 'light', name: 'Улучшенное освещение', desc: 'Фонарик ярче и дальше (+30% силы).', cost: 30, max: 1, apply: (ai) => { ai.flags.betterLight = true; } },
  { id: 'time', name: 'Увеличение времени исследования', desc: '+30 секунд на каждый этаж.', cost: 35, max: 3, apply: (ai) => { ai.flags.extraTime += 30; } },
  { id: 'medcab', name: 'Аптечный шкаф', desc: 'В ящик лифта каждый этаж кладётся аптечка.', cost: 40, max: 1, apply: (ai) => { ai.flags.medCabinet = true; } },
  { id: 'charger', name: 'Зарядная станция', desc: 'Фонарик получает +30% заряда в начале этажа.', cost: 30, max: 1, apply: (ai) => { ai.flags.charger = true; } },
  { id: 'armor', name: 'Защитные двери', desc: 'Урон по вам снижен на 20%.', cost: 45, max: 1, apply: (ai) => { ai.flags.armor = true; } },
  { id: 'cameras', name: 'Камеры наблюдения', desc: 'Сигналы присутствия существ на HUD без детектора.', cost: 50, max: 1, apply: (ai) => { ai.flags.cameras = true; } },
  { id: 'detector', name: 'Детектор присутствия', desc: 'Предупреждение, когда существо ближе 14 м.', cost: 40, max: 1, apply: (ai) => { ai.flags.presenceDetector = true; } },
  { id: 'expand', name: 'Расширение кабины', desc: '+4 места в ящике вещей и щедрее награды.', cost: 60, max: 1, apply: (ai) => { ai.flags.expanded = true; } },
];

export class ElevatorAI {
  constructor() {
    this.relation = CONFIG.ELEVATOR.START;   // -100..100
    this.memory = {
      tasksDone: 0,
      deaths: 0,
      emergencyUses: 0,
      huntFailures: 0,
      stolenItems: 0,
      timeOnFloors: 0,
      floorsCompleted: 0,
      helpedByElevator: 0,
      fastReturns: 0,
      notesRead: 0,
      monstersKilled: 0,
      mirrorsStared: 0,
      companionLeft: 0,   // для коопа (этап 6)
    };
    this.flags = {
      extraSlots: 0,
      extraTime: 0,
      betterLight: false,
      medCabinet: false,
      charger: false,
      armor: false,
      cameras: false,
      presenceDetector: false,
      expanded: false,
    };
    this.purchased = {};   // id -> count
    this.lastEvent = null;
    this.announcementQueue = [];
    this._relLock = 0;
  }

  // ---------- Запись действий ----------
  record(event, value = 1) {
    switch (event) {
      case 'task_done':
        this.memory.tasksDone += value;
        this.changeRelation(+3 * value);
        break;
      case 'fast_return':
        this.memory.fastReturns += value;
        this.changeRelation(+2 * value);
        break;
      case 'death':
        this.memory.deaths += value;
        this.changeRelation(CONFIG.PROGRESS.DEATH_PENALTY_RELATION * value);
        break;
      case 'hunt_fail':
        this.memory.huntFailures += value;
        this.changeRelation(-8 * value);
        break;
      case 'emergency':
        this.memory.emergencyUses += value;
        this.changeRelation(-4 * value);
        break;
      case 'stolen':
        this.memory.stolenItems += value;
        this.changeRelation(-6 * value);
        break;
      case 'helped':
        this.memory.helpedByElevator += value;
        this.changeRelation(+4 * value);
        break;
      case 'monster_kill':
        this.memory.monstersKilled += value;
        this.changeRelation(+1 * value);
        break;
      case 'note':
        this.memory.notesRead += value;
        this.changeRelation(+2 * value);
        break;
      case 'floor_time':
        this.memory.timeOnFloors += value;
        break;
      default: break;
    }
  }

  changeRelation(d) {
    this.relation = Math.max(CONFIG.ELEVATOR.MIN, Math.min(CONFIG.ELEVATOR.MAX, this.relation + d));
  }

  get attitude() {
    if (this.relation >= 35) return 'friendly';
    if (this.relation >= 10) return 'neutral';
    if (this.relation > -25) return 'cold';
    if (this.relation > -60) return 'hostile';
    return 'vengeful';
  }

  // ---------- Случайное событие во время поездки ----------
  decideTravelEvent(floorNumber) {
    const rel = this.relation;
    const roll = Math.random();
    const events = [];

    // нейтральные атмосферные события — всегда
    events.push({ key: 'knock', w: 0.14 });
    events.push({ key: 'announce', w: 0.12 });
    events.push({ key: 'cable', w: 0.12 });
    events.push({ key: 'mirror', w: 0.06 });
    events.push({ key: 'blood', w: 0.05 });
    events.push({ key: 'phone', w: 0.05 });
    events.push({ key: 'passenger', w: 0.05 });
    events.push({ key: 'drop', w: 0.06 });

    if (rel <= -15) {
      events.push({ key: 'stuck', w: 0.14 });
      events.push({ key: 'wrong_floor', w: 0.13 });
      events.push({ key: 'power_cut', w: 0.12 });
      events.push({ key: 'symbols', w: 0.10 });
      events.push({ key: 'void_doors', w: 0.09 });
      events.push({ key: 'negative_floor', w: 0.08 });
    }
    if (rel >= 25) {
      events.push({ key: 'help_light', w: 0.16 });
      events.push({ key: 'early_open', w: 0.12 });
      events.push({ key: 'secret_hint', w: 0.08 });
    }
    if (floorNumber >= 30 && Math.random() < 0.1) events.push({ key: 'drop', w: 0.5 });

    const total = events.reduce((s, e) => s + e.w, 0);
    let r = roll * total;
    for (const e of events) {
      r -= e.w;
      if (r <= 0) { this.lastEvent = e.key; return e.key; }
    }
    this.lastEvent = 'knock';
    return 'knock';
  }

  // ---------- Объявления ----------
  pickAnnouncement(context = 'travel') {
    const rel = this.relation;
    let pool = ANNOUNCEMENTS;
    if (rel <= -30) {
      pool = [...ANNOUNCEMENTS, 'Лифт напоминает: двери закрываются по расписанию. Ваше расписание — наше.', 'Вы снова опоздали. Мы это запомним.'];
    } else if (rel >= 30) {
      pool = [...ANNOUNCEMENTS, 'Спасибо, что ездите аккуратно. На этаже вас ждёт небольшой подарок.', 'Кабина благоволит вам. Пока.'];
    }
    return pool[Math.floor(Math.random() * pool.length)];
  }

  // ---------- Улучшения ----------
  canBuy(id) {
    const u = UPGRADES.find((x) => x.id === id);
    if (!u) return false;
    const owned = this.purchased[id] || 0;
    return owned < u.max && this.tokens >= u.cost;
  }

  buy(id, tokens) {
    const u = UPGRADES.find((x) => x.id === id);
    if (!u) return { ok: false, reason: 'нет такого улучшения' };
    const owned = this.purchased[id] || 0;
    if (owned >= u.max) return { ok: false, reason: 'уже куплено' };
    if (tokens < u.cost) return { ok: false, reason: 'не хватает жетонов' };
    this.purchased[id] = owned + 1;
    u.apply(this);
    this.changeRelation(+1); // лифт любит, когда о нём заботятся
    return { ok: true, cost: u.cost };
  }

  // ---------- Сериализация ----------
  toJSON() {
    return { relation: this.relation, memory: { ...this.memory }, flags: { ...this.flags }, purchased: { ...this.purchased } };
  }

  fromJSON(data) {
    if (!data) return;
    this.relation = data.relation ?? 0;
    Object.assign(this.memory, data.memory || {});
    Object.assign(this.flags, data.flags || {});
    Object.assign(this.purchased, data.purchased || {});
  }

  // ---------- Секретные реакции ----------
  // вызывается при редких порогах
  checkThresholds(game) {
    const r = this.relation;
    if (r <= -80 && !this._warnedHell) {
      this._warnedHell = true;
      game.toast('Лифт улыбается. Табло показывает ваше имя.', 'warn');
      game.audio.glitch();
    }
    if (r >= 80 && !this._warnedAngel) {
      this._warnedAngel = true;
      game.toast('Лифт открывает двери раньше, чем вы попросили.', 'good');
      game.audio.powerOn();
    }
  }
}
