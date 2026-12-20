# Сборка (BUILD)

Инструкции по сборке всех платформенных артефактов «Последнего лифта».

## Общие требования

| Инструмент | Версия | Зачем |
|---|---|---|
| Node.js | 18+ (в CI — 22) | сборка Vite, скрипты |
| npm | с Node.js | установка зависимостей |
| Современный браузер | WebGL2 | запуск и автотесты |
| Git | любая | клонирование |

Дополнительно для конкретных платформ:

| Платформа | Дополнительно |
|---|---|
| Windows (сборка) | запуск `electron-builder` на Windows или кросс-сборка; NSIS скачивается автоматически |
| Linux (сборка) | `xvfb` для headless smoke-теста; `libfuse2` для запуска AppImage |
| Android | JDK 17+, Android SDK (compileSdk 35), Gradle 8.11.1 (wrapper скачивается сам) |

## Шаг 1 — базовая сборка (все платформы)

```bash
npm ci            # или npm install
npm run build     # production-сборка в dist/
npm run single    # однофайловая версия → Последний-лифт.html
```

## Шаг 2 — десктопная оболочка (Windows/Linux)

```bash
cp "Последний-лифт.html" "desktop/Последний-лифт.html"   # игра кладётся в оболочку
cd desktop
npm ci
npx electron-builder --linux --publish never   # на Linux
npx electron-builder --win  --publish never    # на Windows
```

Результат — в `desktop/dist/`:

- **Linux**: `*.AppImage`, `*.deb`, `linux-unpacked/`, `linux-arm64-unpacked/`;
- **Windows**: `*-Setup.exe`, `*.zip`, `win-unpacked/`, `win-arm64-unpacked/`.

Цели и имена файлов заданы в `desktop/electron-builder.yml`.

Smoke-тест оболочки (проверка, что игра запускается в Electron и показывает меню):

```bash
cd desktop
npm run smoke            # на Linux: xvfb-run -a npm run smoke
```

## Шаг 3 — Android

```bash
npm ci && npm run build
npx cap sync android     # копирование dist/ в android/app/src/main/assets
cd android
./gradlew assembleRelease bundleRelease
```

Артефакты: `app/build/outputs/apk/release/*.apk` (по ABI + universal),
`app/build/outputs/bundle/release/app-release.aab`.

Подпись: задайте переменные окружения `ANDROID_KEYSTORE_PATH`,
`ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`
(см. RELEASE.md). Без них используется debug-ключ — APK устанавливается,
но не предназначен для Play.

Локальная отладка на устройстве/эмуляторе:

```bash
npx cap run android      # или открыть android/ в Android Studio
```

## Шаг 4 — приведение имён к релизным

```bash
node scripts/package-artifacts.mjs --platform linux   --version v1.0.0 --out release-assets
node scripts/package-artifacts.mjs --platform windows --version v1.0.0 --out release-assets
```

## Версии

```bash
node scripts/set-version.mjs v1.2.3   # package.json + desktop/package.json + android build.gradle
```

## CI/CD

- `.github/workflows/ci.yml` — сборка + E2E smoke на каждый push/PR.
- `.github/workflows/release.yml` — по тегу `vX.Y.Z`: параллельная сборка
  Linux/Windows/Android → тесты → проверка полноты артефактов →
  `SHA256SUMS.txt` → публикация GitHub Release.
- Ручной запуск: Actions → **Release** → **Run workflow** (соберёт артефакты
  без публикации).

Подробности выпуска — в [RELEASE.md](RELEASE.md).
