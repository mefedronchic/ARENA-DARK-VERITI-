// ============================================================
// Глобальная конфигурация игры «Последний лифт»
// ============================================================

export const CONFIG = {
  // Игрок
  PLAYER: {
    HEIGHT: 1.72,
    CROUCH_HEIGHT: 1.05,
    RADIUS: 0.34,
    EYE: 1.58,
    EYE_CROUCH: 0.92,
    WALK_SPEED: 3.1,
    RUN_SPEED: 5.4,
    CROUCH_SPEED: 1.55,
    ACCEL: 11,
    FRICTION: 9,
    JUMP_POWER: 5.4,
    GRAVITY: 14.5,
    MAX_HEALTH: 100,
    MAX_STAMINA: 100,
    MAX_SANITY: 100,
    STAMINA_RUN_DRAIN: 14,
    STAMINA_REGEN: 11,
    STAMINA_JUMP_COST: 8,
    SANITY_DRAIN_DARK: 1.4,      // в темноте без фонарика
    SANITY_REGEN_LIGHT: 0.55,    // при освещении
    FOV: 74,
    BOB_AMOUNT: 0.035,
  },

  // Фонарик
  FLASHLIGHT: {
    DRAIN_PER_SEC: 0.85,
    LOW_THRESHOLD: 20,
    INTENSITY: 16,
    RANGE: 22,
    ANGLE: 0.46,
  },

  // Задания
  TASK: {
    TIME: 180,               // секунд на исследование этажа
    TIME_BONUS_PER_LEVEL: 0, // может увеличиваться улучшением лифта
    RETURN_WARNING: 25,
  },

  // Инвентарь
  INVENTORY: {
    BASE_SLOTS: 5,
    MAX_SLOTS: 8,
  },

  // Прогрессия
  PROGRESS: {
    TOKENS_PER_FLOOR: 12,
    TOKENS_BONUS_PERFECT: 6,   // вернуться до истечения половины таймера
    DEATH_PENALTY_RELATION: -8,
  },

  // Стартовые значения
  START: {
    FLOOR: 1,
    HEALTH: 100,
    STAMINA: 100,
    SANITY: 100,
    BATTERY: 100,
    TOKENS: 10,
  },

  // Этажи с уникальными правилами (номер -> ключ)
  SPECIAL_FLOORS: {
    1: 'tutorial',
    7: 'silence',
    13: 'copies',
    24: 'mannequins',
    33: 'infinity',
    39: 'kindergarten',
    50: 'hospital',
    66: 'traitor',
    77: 'darkness',
    88: 'flood',
    99: 'home',
    100: 'exit',
  },

  // Скрытая шкала отношения лифта
  ELEVATOR: {
    MIN: -100,
    MAX: 100,
    START: 0,
  },

  SAVE_KEY: 'last-elevator-save-v1',
  SETTINGS_KEY: 'last-elevator-settings-v1',
};

export const FLOOR_NAMES = {
  1: 'ЗНАКОМСТВО',
  7: 'ТИШИНА',
  13: 'КОПИИ',
  24: 'НЕ МОРГАЙ',
  33: 'БЕСКОНЕЧНОСТЬ',
  39: 'ДЕТСКИЙ САД',
  50: 'БОЛЬНИЦА',
  66: 'ПРЕДАТЕЛЬ',
  77: 'ТЕМНОТА',
  88: 'ЗАТЛОПЛЕНИЕ',
  99: 'ДОМ',
  100: 'ВЫХОД',
};

// Объявления диктора (чёрный юмор)
export const ANNOUNCEMENTS = [
  'Уважаемые пассажиры, не смотрите в зеркало.',
  'Количество пассажиров не соответствует норме.',
  'На следующем этаже вас уже ждут.',
  'Пожалуйста, не пытайтесь покинуть здание.',
  'В кабине обнаружен лишний пассажир.',
  'Вы уверены, что вошли сюда один?',
  'Лифт напоминает: страховка на жизнь не распространяется на этажи сверху девяностого.',
  'Объявление: собрание жильцов отменено. Все уже здесь.',
  'Просьба не кормить консьержа после полуночи.',
  'Внимание: зеркало в кабине чистое. Это не точно.',
  'Этаж с отрицательным номером временно недоступен. Или нет.',
  'Если вы слышите шаги — это не этаж.',
];

export function rng(seed) {
  // mulberry32
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function randomSeed() {
  return (Math.random() * 0xffffffff) >>> 0;
}
