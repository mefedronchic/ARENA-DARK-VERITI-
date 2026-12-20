# Последний лифт {{VERSION}}

Психологический хоррор от первого лица: бесконечный советский дом, грузовой лифт —
единственное безопасное место, цель — добраться до 100-го этажа и выжить.

> *«Главное — не то, на каком этаже ты выйдешь. Главное — кто зайдёт вместе с тобой».*

## Что нового в {{VERSION}}

- Первый публичный кросс-платформенный релиз: браузер, Windows, Linux, Android.
- Полная игра: 12 особых этажей, 6+ монстров, 14 предметов, 5 слотов инвентаря,
  апгрейды, живой ИИ лифта, 11 событий, 5 концовок, co-op по коду лобби.
- Сенсорное управление для тач-экранов (джойстик, зона обзора, кнопки действий).
- Автоматическая сборка и тесты в GitHub Actions, подписанные SHA-256 чеклисты.

## Поддерживаемые операционные системы

| Платформа | Версии | Архитектуры |
|---|---|---|
| Windows | 10, 11 | x64, arm64 |
| Linux | Ubuntu 20.04+, Debian 11+, Fedora 38+, Mint 20+, openSUSE Leap 15.5+ | x86_64, arm64 |
| Android | 7.0+ (API 23) | arm64-v8a, armeabi-v7a, x86_64 |
| Браузер | Chrome/Edge/Firefox/Safari (WebGL2) | любые |

## Скачать

| Файл | Платформа | Архитектура | Формат |
|---|---|---|---|
| [The-Last-Elevator-{{VERSION}}-Windows-x64-Setup.exe](https://github.com/mefedronchic/ARENA-DARK-VERITI-/releases/download/{{VERSION}}/The-Last-Elevator-{{VERSION}}-Windows-x64-Setup.exe) | Windows 10/11 | x64 | Установщик |
| [The-Last-Elevator-{{VERSION}}-Windows-x64-Portable.zip](https://github.com/mefedronchic/ARENA-DARK-VERITI-/releases/download/{{VERSION}}/The-Last-Elevator-{{VERSION}}-Windows-x64-Portable.zip) | Windows 10/11 | x64 | Портативный |
| [The-Last-Elevator-{{VERSION}}-Windows-arm64-Setup.exe](https://github.com/mefedronchic/ARENA-DARK-VERITI-/releases/download/{{VERSION}}/The-Last-Elevator-{{VERSION}}-Windows-arm64-Setup.exe) | Windows 11 на ARM | arm64 | Установщик |
| [The-Last-Elevator-{{VERSION}}-Linux-x86_64.AppImage](https://github.com/mefedronchic/ARENA-DARK-VERITI-/releases/download/{{VERSION}}/The-Last-Elevator-{{VERSION}}-Linux-x86_64.AppImage) | Linux (любой дистрибутив) | x86_64 | AppImage |
| [The-Last-Elevator-{{VERSION}}-Linux-amd64.deb](https://github.com/mefedronchic/ARENA-DARK-VERITI-/releases/download/{{VERSION}}/The-Last-Elevator-{{VERSION}}-Linux-amd64.deb) | Debian/Ubuntu/Mint | amd64 | deb |
| [The-Last-Elevator-{{VERSION}}-Linux-x86_64.tar.gz](https://github.com/mefedronchic/ARENA-DARK-VERITI-/releases/download/{{VERSION}}/The-Last-Elevator-{{VERSION}}-Linux-x86_64.tar.gz) | Linux (любой дистрибутив) | x86_64 | tar.gz |
| [The-Last-Elevator-{{VERSION}}-Linux-arm64.AppImage](https://github.com/mefedronchic/ARENA-DARK-VERITI-/releases/download/{{VERSION}}/The-Last-Elevator-{{VERSION}}-Linux-arm64.AppImage) | Linux на ARM | arm64 | AppImage |
| [The-Last-Elevator-{{VERSION}}-Android-Universal.apk](https://github.com/mefedronchic/ARENA-DARK-VERITI-/releases/download/{{VERSION}}/The-Last-Elevator-{{VERSION}}-Android-Universal.apk) | Android 7.0+ | все | APK |
| [The-Last-Elevator-{{VERSION}}-Android-arm64-v8a.apk](https://github.com/mefedronchic/ARENA-DARK-VERITI-/releases/download/{{VERSION}}/The-Last-Elevator-{{VERSION}}-Android-arm64-v8a.apk) | Android 7.0+ | arm64-v8a | APK |
| [The-Last-Elevator-{{VERSION}}-Android-armeabi-v7a.apk](https://github.com/mefedronchic/ARENA-DARK-VERITI-/releases/download/{{VERSION}}/The-Last-Elevator-{{VERSION}}-Android-armeabi-v7a.apk) | Android 7.0+ | 32-бит ARM | APK |
| [The-Last-Elevator-{{VERSION}}-Android.aab](https://github.com/mefedronchic/ARENA-DARK-VERITI-/releases/download/{{VERSION}}/The-Last-Elevator-{{VERSION}}-Android.aab) | Google Play | все | AAB |
| [The-Last-Elevator-{{VERSION}}.html](https://github.com/mefedronchic/ARENA-DARK-VERITI-/releases/download/{{VERSION}}/The-Last-Elevator-{{VERSION}}.html) | Браузер / ОС без установки | любые | один HTML-файл |
| SHA256SUMS.txt | все | — | контрольные суммы |

## Установка

### Windows
1. Скачайте `…-Windows-x64-Setup.exe` и запустите (администратор не требуется).
2. Или распакуйте `…-Windows-x64-Portable.zip` и запустите `Последний лифт.exe`.
3. При первом запуске SmartScreen может спросить подтверждение — нажмите
   «Сведения» → «Всё равно запустить» (приложение не подписано сертификатом).

### Linux
- **AppImage**: `chmod +x The-Last-Elevator-*.AppImage && ./The-Last-Elevator-*.AppImage`
  (для GNOME/KDE включите интеграцию FUSE: `sudo apt install libfuse2-64` или `libfuse2`).
- **deb**: `sudo dpkg -i The-Last-Elevator-*-amd64.deb` (при недостатке зависимостей —
  `sudo apt -f install`).
- **tar.gz**: распакуйте и запустите `./Последний лифт` из каталога.

### Android
1. Скачайте APK под свою архитектуру (или Universal) и установите,
   разрешив установку из неизвестных источников.
2. Для Google Play используйте AAB.

### Браузер
Откройте `The-Last-Elevator-{{VERSION}}.html` двойным кликом — компиляция не нужна.

## Системные требования

| | Минимальные | Рекомендуемые |
|---|---|---|
| ОС | Windows 10 / Ubuntu 20.04 / Android 7.0 | Windows 11 / Ubuntu 22.04 / Android 12 |
| CPU | 2 ядра, 1.5 ГГц | 4+ ядра, 2.5 ГГц |
| ОЗУ | 2 ГБ (4 ГБ на Android) | 4+ ГБ |
| GPU | WebGL2 / Vulkan-совместимый, 512 МБ | 2+ ГБ, поддержка WebGL2 |
| Диск | ~300 МБ | ~500 МБ |
| Прочее | мышь и клавиатура (браузер/ПК); тач-экран (Android) | — |

## Известные ограничения

- Подпись APK — временным ключом CI, если в Secrets проекта не заданы
  `ANDROID_KEYSTORE_*` (для Google Play нужен свой ключ — см. RELEASE.md).
- Сборка для Windows arm64 кросс-платформенная: приложение запускается на
  ARM-устройствах, но проверялось только в среде эмуляции CI.
- Десктопные сборки используют локальные (файловые) сохранения через localStorage
  внутри контейнера приложения.
- Игра не использует сеть: мультиплеер работает по локальной схеме кодов лобби
  без выделенного сервера (реализация браузерная, co-op — см. README).

## Проверка подлинности (SHA-256)

Скачайте `SHA256SUMS.txt` из этого релиза и проверьте файлы:

```bash
# Linux / macOS
sha256sum -c SHA256SUMS.txt --ignore-missing

# Windows (PowerShell)
Get-FileHash .\The-Last-Elevator-{{VERSION}}-Windows-x64-Setup.exe -Algorithm SHA256
```

Сравните вывод с соответствующей строкой в `SHA256SUMS.txt`.
