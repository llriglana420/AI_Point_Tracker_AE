# Changelog

**[Русский](#русский) | [English](#english)**

## Русский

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

[1.0.4]: https://github.com/llriglana420/AI_Point_Tracker_AE/releases/tag/v1.0.4
