# Changelog

**[Русский](#русский) | [English](#english)**

## Русский

### [1.0.6] — 2026-12-24

#### Исправлено

- Автоматическая установка TAPNet больше не обращается к несуществующему пакету PyPI `tapnet==0.1.0`: используется зафиксированный архив официального репозитория Google DeepMind, Git не требуется.
- Установщик выбирает поддерживаемый 64-bit Python 3.10–3.12, отдавая предпочтение Python 3.12, вместо автоматического выбора новейшей несовместимой версии.
- Незавершённое окружение от неподдерживаемой версии Python сохраняется в `%LOCALAPPDATA%\AI_Point_Tracker\backups`, после чего создаётся новое окружение.
- Явно устанавливаются необходимые TAPNext++ зависимости `einops` и совместимая с PyTorch версия `torchvision`, отсутствующие в базовых метаданных TAPNet.

#### Изменено

- Панель и backend обновлены до версии **1.0.6**.
- Русская и английская инструкции уточняют поддерживаемые версии Python и поведение повторной установки.

#### Известные проблемы

- Суффикс после диапазона в имени секвенции, например `rgba_[00001-00376]_.png`, остаётся известной проблемой. Используйте имена без суффикса.
- Для автоматической установки нужен системный Python 3.10–3.12 x64; готовый `venv` в архив не включён.

### [1.0.5] — 2026-12-24

#### Добавлено

- Автоматический установщик `install.bat` и bootstrap на стандартной библиотеке Python.
- Постоянное окружение `%LOCALAPPDATA%\AI_Point_Tracker\venv`, которое сохраняется при обновлениях панели.
- Автоматическая установка NumPy, OpenCV, PyTorch, TAPNet и `imageio-ffmpeg` из `requirements.txt` и отдельного шага PyTorch.
- Автоматический выбор CPU-сборки PyTorch при отсутствии NVIDIA, параметры `--cpu` и `--torch-index`.
- Повторный запуск после прерванной установки без переустановки уже готового окружения.
- Проверка всех обязательных импортов и реального импорта TAPNext++; команда `install.bat --verify-only`.
- Автоматический поиск постоянного окружения в панели.
- Локализованное сообщение с инструкцией запустить `install.bat` при отсутствии зависимостей.
- Тесты чистого запуска установщика, сохранения пользовательских файлов и диагностики окружения.

#### Изменено

- Установочный архив теперь включает `install.bat`, `requirements.txt`, `installer/bootstrap.py` и папку `cep`.
- Панель и backend обновлены до версии **1.0.5**.
- Обновлены русская и английская инструкции по установке.

#### Исправлено

- `ModuleNotFoundError`, например отсутствие NumPy в системном Python, больше не показывается пользователю как необработанный traceback.

#### Известные проблемы

- Суффикс после диапазона в имени секвенции, например `rgba_[00001-00376]_.png`, остаётся известной проблемой. Используйте имена без суффикса.
- Для автоматической установки нужен системный Python 3.10+ x64; готовый `venv` в архив не включён.

### [1.0.4] — 2026-12-24

#### Добавлено

- FFmpeg-предпросмотр и декодирование исходных кадров для MOV, включая ProRes при поддержке кодека выбранной сборкой FFmpeg.
- Поддержка PNG- и EXR-секвенций, включая запись диапазона After Effects без суффикса после номера, например `frame_[00000-00032].exr`.
- Автоматический переход MP4/M4V на FFmpeg, если встроенный плеер CEP не поддерживает кодек, включая HEVC/H.265.
- После автоматического переключения трекинг также использует FFmpeg.
- Кеширование обрезанного H.264-превью с отображением прогресса конвертации.
- Пользовательский путь к FFmpeg в подменю **«Кастомные пути»**; автоматический поиск через `imageio-ffmpeg` или `PATH`.
- Базовое преобразование EXR Linear → BT.709 для предпросмотра и трекинга.
- Дополнительные автотесты для ProRes MOV, HEVC MP4, PNG/EXR, границ кадров и двустороннего трекинга.

#### Изменено

- Панель и backend обновлены до версии **1.0.4**.
- Документация на русском и английском дополнена сведениями о FFmpeg, кеше и поддерживаемых источниках.

#### Известные проблемы

- Имя диапазона с суффиксом после закрывающей скобки, например `rgba_[00001-00376]_.png`, может не открываться в реальной интеграции с After Effects. Временное решение — переименовать кадры без суффикса: `rgba_00001.png` / `rgba_[00001-00376].png`.
- Прекомпозиции пока не поддерживаются.
- EXR использует базовое преобразование Linear → BT.709, а не настройки ACES/OCIO проекта After Effects.

## English

### [1.0.6] — 2026-12-24

#### Fixed

- Automatic TAPNet installation no longer requests the nonexistent PyPI package `tapnet==0.1.0`: it uses a pinned archive of the official Google DeepMind repository and does not require Git.
- The installer selects a supported 64-bit Python 3.10–3.12, preferring Python 3.12, instead of automatically choosing the newest incompatible version.
- An incomplete runtime created by an unsupported Python version is preserved under `%LOCALAPPDATA%\AI_Point_Tracker\backups` before a new runtime is created.
- The `einops` dependency and a PyTorch-compatible `torchvision` build required by TAPNext++ are installed explicitly because they are omitted from TAPNet's base metadata.

#### Changed

- Panel and backend version updated to **1.0.6**.
- Russian and English instructions now specify supported Python versions and repeat-installation behavior.

#### Known issues

- A suffix after a sequence range, such as `rgba_[00001-00376]_.png`, remains a known issue. Use names without the suffix.
- Automatic installation requires system Python 3.10–3.12 x64; the archive does not include a prebuilt `venv`.

### [1.0.5] — 2026-12-24

#### Added

- Automatic `install.bat` and a standard-library Python bootstrap.
- Persistent runtime in `%LOCALAPPDATA%\AI_Point_Tracker\venv`, preserved across panel updates.
- Automatic installation of NumPy, OpenCV, PyTorch, TAPNet, and `imageio-ffmpeg` using `requirements.txt` and a separate PyTorch step.
- Automatic CPU PyTorch selection without NVIDIA, plus `--cpu` and `--torch-index` options.
- Resumable setup that skips package installation when the existing runtime is complete.
- Verification of every required import and the real TAPNext++ import; `install.bat --verify-only` diagnostics.
- Automatic persistent-runtime discovery in the panel.
- Localized `install.bat` instructions when dependencies are missing.
- Tests for clean installer launch, custom-file preservation, and runtime diagnostics.

#### Changed

- The installation archive now includes `install.bat`, `requirements.txt`, `installer/bootstrap.py`, and the `cep` folder.
- Panel and backend version updated to **1.0.5**.
- Russian and English installation documentation updated.

#### Fixed

- `ModuleNotFoundError`, such as missing NumPy in system Python, is no longer presented as an unhandled traceback.

#### Known issues

- A suffix after a sequence range, such as `rgba_[00001-00376]_.png`, remains a known issue. Use names without the suffix.
- Automatic installation requires system Python 3.10+ x64; the archive does not include a prebuilt `venv`.

### [1.0.4] — 2026-12-24

#### Added

- FFmpeg preview and original-frame decoding for MOV, including ProRes when supported by the selected FFmpeg build.
- PNG and EXR sequence support, including After Effects range notation without a trailing suffix, such as `frame_[00000-00032].exr`.
- Automatic MP4/M4V fallback to FFmpeg when the built-in CEP player cannot decode the codec, including HEVC/H.265.
- FFmpeg tracking after an automatic codec fallback.
- Cached, trimmed H.264 previews with conversion progress.
- Custom FFmpeg path under **Custom paths**, with automatic discovery through `imageio-ffmpeg` or `PATH`.
- Basic EXR Linear → BT.709 conversion for preview and tracking.
- Additional automated tests for ProRes MOV, HEVC MP4, PNG/EXR, frame boundaries, and bidirectional tracking.

#### Changed

- Panel and backend version updated to **1.0.4**.
- Russian and English documentation updated with FFmpeg, cache, and supported-source details.

#### Known issues

- Range names with a suffix after the closing bracket, such as `rgba_[00001-00376]_.png`, may not open correctly in the real After Effects integration. As a workaround, rename the frames without the suffix: `rgba_00001.png` / `rgba_[00001-00376].png`.
- Precompositions are not supported yet.
- EXR uses basic Linear → BT.709 conversion rather than the After Effects project's ACES/OCIO settings.

[1.0.6]: https://github.com/llriglana420/AI_Point_Tracker_AE/releases/tag/v1.0.6
[1.0.5]: https://github.com/llriglana420/AI_Point_Tracker_AE/releases/tag/v1.0.5
[1.0.4]: https://github.com/llriglana420/AI_Point_Tracker_AE/releases/tag/v1.0.4
