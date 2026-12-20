# Участие в разработке (CONTRIBUTING)

Спасибо за интерес к «Последнему лифту»!

## Как начать

```bash
git clone https://github.com/mefedronchic/ARENA-DARK-VERITI-.git
cd ARENA-DARK-VERITI-
npm ci
npm run dev          # http://localhost:5173
```

Требования: Node.js 18+, современный браузер с WebGL2.

## Структура и правила кода

- Весь UI — **на русском языке**.
- Никаких «мёртвых» кнопок, пустых функций и заглушек: если кнопка есть —
  она работает; если функция объявлена — она реализована.
- Модели монстров/предметов — **процедурные** (никаких emoji вместо моделей),
  текстуры и звуки генерируются в runtime (лицензии свободны).
- Модульность: платформенный код живёт в отдельных модулях
  (`desktop/` — Electron, `android/` — Capacitor, `src/core/TouchControls.js` — тач),
  общий игровой код не дублируется.
- Сохраняйте существующий функционал: изменения не должны ломать
  пройденные автотесты.

## Проверка перед PR

```bash
npm run build && npm run single
npm run preview &                 # :4173
node test/smoke.mjs               # сквозной тест
node test/systems.mjs             # системы
node test/crouch-test.mjs         # присед (C, не Ctrl)
node test/stall-test.mjs          # застревание в шахте
```

Опционально: `node test/floors-tour.mjs` (все спецэтажи/монстры/концовки),
`node test/touch-test.mjs` (сенсорное управление).

CI (GitHub Actions) выполняет сборку и E2E smoke-тест на каждый push —
пул-реквест должен быть зелёным.

## Коммиты и PR

- Коммиты — по-русски или английски, в формате `суть: описание`.
- В PR опишите, что изменено и как проверялось.
- Новые фичи — с обновлением CHANGELOG.md (раздел Unreleased).

## Релизы

Релизы выпускаются тегами `vX.Y.Z` — см. [RELEASE.md](RELEASE.md).
Версию правьте через `node scripts/set-version.mjs vX.Y.Z`.
