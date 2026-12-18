// Предметы игры: описание, иконка, применение
import { itemIcon } from '../gfx/Textures.js';

// Каждый предмет: id, name, desc, type, stack, icon, use(player, game) -> bool
export const ITEMS = {
  flashlight: {
    id: 'flashlight', name: 'Фонарик', type: 'tool', stack: 1,
    desc: 'Старый советский фонарик. Нажми ЛКМ, чтобы включить. Заряд тратится, когда горит.',
    icon: itemIcon('flashlight'),
    use(player, game) {
      player.flashlight.toggle();
      return false; // не расходуется
    },
  },
  battery: {
    id: 'battery', name: 'Батарейки', type: 'usable', stack: 5,
    desc: 'Пальчиковые батарейки. Восстанавливают 50% заряда фонарика.',
    icon: itemIcon('battery'),
    use(player, game) {
      if (player.battery >= 100) { game.toast('Заряд и так полный.', ''); return false; }
      player.battery = Math.min(100, player.battery + 50);
      game.audio.pickup();
      game.toast('Батарейки заменены. Заряд +50%.', 'good');
      return true;
    },
  },
  medkit: {
    id: 'medkit', name: 'Аптечка', type: 'usable', stack: 3,
    desc: 'Аптечка советского образца. Восстанавливает 40 здоровья.',
    icon: itemIcon('medkit'),
    use(player, game) {
      if (player.health >= 100) { game.toast('Здоровье и так в норме.', ''); return false; }
      player.health = Math.min(100, player.health + 40);
      game.audio.pickup();
      game.toast('Раны перевязаны. Здоровье +40.', 'good');
      return true;
    },
  },
  lockpick: {
    id: 'lockpick', name: 'Отмычка', type: 'usable', stack: 3,
    desc: 'Набор отмычек. Позволяет открывать запертые двери (может сломаться).',
    icon: itemIcon('lockpick'),
    use() { return false; }, // используется при взаимодействии с дверью
  },
  fuse: {
    id: 'fuse', name: 'Предохранитель', type: 'quest', stack: 1,
    desc: 'Керамический предохранитель для щитка. Нужен, чтобы восстановить электричество.',
    icon: itemIcon('fuse'),
    use() { gameToastNoop(); return false; },
  },
  keys: {
    id: 'keys', name: 'Связка ключей', type: 'key', stack: 1,
    desc: 'Ржавые ключи от служебных дверей. Открывают запертые двери автоматически.',
    icon: itemIcon('keys'),
    use() { return false; },
  },
  radio: {
    id: 'radio', name: 'Рация', type: 'usable', stack: 3,
    desc: 'Рация с батарейкой на последнем вздохе. Брось (Q), чтобы создать шум в месте броска — монстры уйдут на звук.',
    icon: itemIcon('radio'),
    use(player, game) {
      // активное использование: ставит «шумовую приманку» перед игроком
      const dir = player.getLookDir();
      const pos = player.position.clone().add(dir.multiplyScalar(3));
      pos.y = 0.1;
      game.spawnNoiseDecoy(pos, 9);
      game.audio.glitch();
      game.toast('Рация зашипела. Монстры услышали её.', 'good');
      return true;
    },
  },
  candle: {
    id: 'candle', name: 'Свеча', type: 'usable', stack: 3,
    desc: 'Восковая свеча. Даёт свет на 90 секунд и немного восстанавливает рассудок рядом с пламенем.',
    icon: itemIcon('candle'),
    use(player, game) {
      const dir = player.getLookDir();
      const pos = player.position.clone().add(dir.multiplyScalar(1.6));
      pos.y = 0.02;
      game.spawnCandle(pos);
      game.audio.flashlightClick();
      game.toast('Свеча зажжена.', 'good');
      return true;
    },
  },
  energy: {
    id: 'energy', name: 'Энергетик', type: 'usable', stack: 3,
    desc: 'Банка «Тонус-старый». Восстанавливает выносливость, но немного повышает шум (дрожат руки).',
    icon: itemIcon('energy'),
    use(player, game) {
      player.stamina = Math.min(100, player.stamina + 60);
      player.noiseBoost = Math.min(6, player.noiseBoost + 3);
      game.audio.powerOn();
      game.toast('Выносливость +60. Руки дрожат...', 'good');
      return true;
    },
  },
  pills: {
    id: 'pills', name: 'Таблетки «Сновидение»', type: 'usable', stack: 4,
    desc: 'Седативные таблетки. Восстанавливают 30 рассудка. Не пей слишком часто.',
    icon: itemIcon('pills'),
    use(player, game) {
      if (player.sanity >= 100) { game.toast('Рассудок и так в норме.', ''); return false; }
      player.sanity = Math.min(100, player.sanity + 30);
      game.audio.pickup();
      game.toast('Мысли становятся яснее. Рассудок +30.', 'good');
      return true;
    },
  },
  detector: {
    id: 'detector', name: 'Детектор движения', type: 'tool', stack: 1,
    desc: 'Датчик с экраном. Показывает направление на монстров в радиусе 20 метров, пока предмет выбран в руке.',
    icon: itemIcon('detector'),
    use(player, game) {
      game.toast('Детектор активирован в руке. Смотри на экран справа.', 'good');
      game.audio.switchClack();
      return false;
    },
  },
  crowbar: {
    id: 'crowbar', name: 'Лом', type: 'weapon', stack: 1,
    desc: 'Тяжёлый лом. ЛКМ — удар (урон 35). Может открыть запертую дверь с разбега... шутка. Просто бей.',
    icon: itemIcon('crowbar'),
    use(player, game) {
      player.meleeAttack();
      return false;
    },
  },
  emergency: {
    id: 'emergency', name: 'Аварийный ключ от лифта', type: 'key', stack: 1,
    desc: 'Мастер-ключ лифта. Позволяет вызвать кабину в любой момент и открывает аварийный люк.',
    icon: itemIcon('emergency'),
    use(player, game) {
      game.callElevatorAnywhere();
      return false;
    },
  },
  note1: {
    id: 'note1', name: 'Записка №1', type: 'note', stack: 1, note: 1,
    desc: 'Желтоватая записка с обрывками текста.',
    icon: itemIcon('note'),
    use(player, game) { game.showNote(1); return false; },
  },
  note2: {
    id: 'note2', name: 'Записка №2', type: 'note', stack: 1, note: 2,
    desc: 'Записка, исписанная по краям блокнота.',
    icon: itemIcon('note'),
    use(player, game) { game.showNote(2); return false; },
  },
  note3: {
    id: 'note3', name: 'Записка №3', type: 'note', stack: 1, note: 3,
    desc: 'Записка, сложенная вчетверо.',
    icon: itemIcon('note'),
    use(player, game) { game.showNote(3); return false; },
  },
  note4: {
    id: 'note4', name: 'Записка №4', type: 'note', stack: 1, note: 4,
    desc: 'Почти обгоревшая записка.',
    icon: itemIcon('note'),
    use(player, game) { game.showNote(4); return false; },
  },
  note5: {
    id: 'note5', name: 'Записка №5', type: 'note', stack: 1, note: 5,
    desc: 'Записка, написанная чьей-то дрожащей рукой.',
    icon: itemIcon('note'),
    use(player, game) { game.showNote(5); return false; },
  },
  token: {
    id: 'token', name: 'Жетон лифта', type: 'currency', stack: 99,
    desc: 'Металлический жетон с буквой «Л». Валюта Живого лифта. Обычно сразу уходит в кабину.',
    icon: itemIcon('token'),
    use(player, game) {
      game.addTokens(1);
      game.audio.coin();
      return true;
    },
  },
};

function gameToastNoop() { /* квестовый предмет — применяется через взаимодействие */ }

export function getItem(id) { return ITEMS[id]; }

// Тексты записок (сюжет, концовки)
export const NOTES = {
  1: `Этаж 3. Соседи больше не отвечают.
Лифт приходит сам, если долго стоять у двери.
Он слышит, когда ты зовёшь. Он слышит, когда ты врёшь.

— записка из кармана куртки`,
  2: `Правила дома:
1. Не смотри в зеркало дольше трёх секунд.
2. Если в кабине стало на одного пассажира больше — не считай их.
3. Сто сорок первого этажа не существует. Как и нулевого.

— выцветшая наклейка в шахте`,
  3: `Я думал, лифт — это механизм.
Потом он закрыл двери, когда я вёл товарища.
Потом он открыл их на этаже, которого не было в плане.
Он запоминает. Он всегда запоминает.

— обрывок письма`,
  4: `Консьерж торгует не вещами.
Он торгует временем. И этажами.
Не бери у него то, что он предлагает первым.
Второе — честнее. Третье — никогда не бери.

— карандашь на стене подсобки`,
  5: `Я понял, кто пилотирует эту шахту.
Это не машина. Это существо, которое ест этажи.
Если слышишь гул — это оно дышит.
Если табло врёт — это оно улыбается.

— последняя записка жильца 99`,
};

export const ENDING_TEXTS = {
  good: {
    title: 'ВЫХОД',
    type: 'Хорошая концовка',
    text: 'Двери на сотом этаже открываются в белый морозный воздух. Ты выходишь на кровлю, где ветер пахнет реальностью. Зад за спиной медленно закрывается — без грохота, почти нежно. Лифт больше не зовёт. Иногда, проходя мимо старых домов, ты слышишь гул шахты и на секунду останавливаешься. Но ты ушёл. Правда? Кажется, да.',
  },
  bad: {
    title: 'НОВЫЙ КОНСЬЕРЖ',
    type: 'Плохая концовка',
    text: 'Ты слишком долго спорил с лифтом. На сотом этаже тебя ждала форма, вежливая улыбка и поднос с жетонами. Теперь ты открываешь двери другим. Ты объявляешь: «Количество пассажиров не соответствует норме». И ты знаешь, что это правда. Всегда.',
  },
  secret: {
    title: 'ЖИВОЙ ЛИФТ',
    type: 'Секретная концовка',
    text: 'Ты кладёшь руку на стену кабины и чувствуешь пульс. Табло гаснет, и в темноте загорается новое: «СПАСИБО, ЧТО СЛУШАЛ». Лифт — живой. Он не везёт — он думает. Он запомнил каждую твою ложь, каждый брошенный товарищ, каждую аварийную кнопку. И теперь он делится с тобой тем, что умеет только он: вечным движением вверх, где-то между этажами.',
  },
  cyclic: {
    title: 'КРУГ',
    type: 'Циклическая концовка',
    text: 'Двери открываются. Впереди — тот же подъезд, та же лампа, тот же скрип. Табло показывает: 1. Ты стоишь перед щитком и предохранителем в кармане, как в первый раз. Стрелка бегущая вниз, и ты уже знаешь, что в следующий раз будешь осторожнее. Или нет.',
  },
  true: {
    title: 'ОСВОБОЖДЕНИЕ',
    type: 'Истинная концовка',
    text: 'Жетоны в кабине тают, превращаясь в лица — десятки, сотни пассажиров, застрявших между этажами. Ты тянешь руку к аварийному люку и ломаешь проклятие. Шахта даёт длинный, томный вздох, и дом наконец отпускает своих жильцов. Утром подъезд пуст. Лифт стоит с открытыми дверями и молчит. Впервые за долгие годы — по-настоящему молчит.',
  },
};
