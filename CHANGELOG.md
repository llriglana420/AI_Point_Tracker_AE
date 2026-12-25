# Changelog

**[Русский](#русский) | [English](#english)**

## Русский

### [1.0.9c] — 2026-12-25

Beta с мультиобъектным трекингом, предпросмотром траекторий и поддержкой HEVC/10-bit MP4.

#### Главное

- **Несколько точек и несколько объектов за один запуск:** можно ставить несколько точек на одном или разных кадрах и трекать их вместе, получая **отдельный Null для каждого объекта**.
- Точки с общим опорным кадром выполняются одной задачей модели; точки с разными опорными кадрами — последовательными пакетами, результаты одного объекта не затирают чужие.
- Для каждого объекта доступны название, цвет, включение/отключение, удаление, повторный трек только этого объекта и объединение выбранных объектов в один Null (по центроиду видимых точек). Все создаваемые Null пишутся в одну операцию Undo.

#### Добавлено

- **Диагностический предпросмотр результата:** цветные траектории по объектам, разрывы и красные маркеры окклюзий, оранжевые маркеры резких скачков, навигация по проблемным кадрам и золотая подсветка ручных правок позиции с записью их в итоговые ключи.
- **Автоопределение кодека через FFmpeg probe:** HEVC (в том числе Main 10 от Seedance) и другие форматы, которые Chromium CEP не декодирует напрямую, автоматически получают кэшированное H.264-превью и трекаются через FFmpeg; исходник не изменяется. Для H.264 `yuv420p` сохранён прямой предпросмотр со сторожевым таймаутом.
- **Удаление точки правой кнопкой мыши:** правый клик рядом с маркером удаляет ближайшую точку (или сам объект, если это была последняя его точка), не затрагивая соседние.

#### Изменено и исправлено

- **Полный перезапуск CEP-панели после обновления и отката:** отложенная задача хоста (`app.scheduleTask`) открывает панель через меню After Effects после её закрытия штатным `closeExtension()`, поэтому заново загружаются и UI, и `hostscript.jsx`. Предусмотрена резервная перезагрузка с защитой от кэша.
- Исправлена нумерация объектов: номер на маркере видео совпадает с названием объекта; после удаления всех точек новая точка снова становится «Объект 1».
- Панель, backend, манифест, установщики и документация обновлены до версии **1.0.9c**.

#### Известные проблемы

- Суффикс после диапазона в имени секвенции, например `rgba_[00001-00376]_.png`, может не открываться в реальной интеграции с After Effects; временное решение — имя без суффикса.
- Трекинг прекомпозиций напрямую пока не поддерживается (выделяйте исходный слой; Time Remap должен быть выключен).
- EXR использует базовое преобразование Linear → BT.709, а не настройки ACES/OCIO проекта After Effects.

### [1.0.9b] — 2026-12-25

Beta с автоматическим перезапуском CEP-панели после обновления или отката.

#### Изменено

- После успешной установки или отката панель автоматически перезагружает свою страницу через короткую паузу — перезапуск After Effects не нужен.
- Окно «Что нового» больше не показывается до перезагрузки при установке; оно открывается один раз уже в новой загруженной версии.
- При откате окно изменений не навязывается, но страница панели также автоматически перезагружается.
- Статусы и подтверждение отката обновлены под автоматическую перезагрузку; добавлены соответствующие RU/EN-строки.
- Панель, backend, манифест и установщики обновлены до версии **1.0.9b**.

#### Известные проблемы

- Суффикс после диапазона в имени секвенции, например `rgba_[00001-00376]_.png`, остаётся известной проблемой. Используйте имена без суффикса.

### [1.0.9a] — 2026-12-25

Бета-выпуск с улучшенным расположением управления футажом и встроенными заметками о версиях.

#### Добавлено

- Окно **«Что нового»** на React + Motion: показывается один раз для новой версии после обновления или первого запуска сборки; для установок из новой панели открывается сразу после установки целевой версии.
- Отдельная кнопка **«Что нового»** в строке блока обновлений для повторного открытия описания.
- Локальные RU/EN-описания версий без запросов к GitHub, с поддержкой крестика, кнопки подтверждения, клика по фону, Esc, focus trap и reduced motion.
- Тесты присутствия диалога, локальных описаний, хранения просмотренной версии и корректного места кнопки обновления футажа.

#### Изменено

- Кнопка **«Обновить футаж»** перенесена из правого верхнего угла под точку отслеживания, прямо над выбором направления трекинга; в шапке остались RU/EN.
- Панель, backend, манифест и установщики обновлены до версии **1.0.9a**.

#### Известные проблемы

- Суффикс после диапазона в имени секвенции, например `rgba_[00001-00376]_.png`, остаётся известной проблемой. Используйте имена без суффикса.

### [1.0.8] — 2026-12-25

Стабильный выпуск обновлённого интерфейса и каналов доставки. Позволяет пользователям **1.0.7** перейти на новые функции через прежнее автоматическое обновление по номерным тегам, без ручной установки.

#### Добавлено

- Все функции интерфейса и обновлений из предварительного выпуска 1.0.8a: React + Motion, Main/Beta, подтверждённый откат и проверка GitHub Releases.
- Прямой путь обновления **1.0.7 → 1.0.8**: тег `v1.0.8` и номерной манифест совместимы с updater версии 1.0.7.

#### Изменено

- Панель, backend, CEP-манифест, установщики и документация переведены на стабильную версию **1.0.8**.
- Публикация выполнена как обычный GitHub Release, а не prerelease; для Main 1.0.8 является стабильным релизом, а для Beta — стабильным продолжением линейки после 1.0.8a.

#### Известные проблемы

- Суффикс после диапазона в имени секвенции, например `rgba_[00001-00376]_.png`, остаётся известной проблемой. Используйте имена без суффикса.

### [1.0.8a] — 2026-12-25

Первый предварительный релиз обновлённого интерфейса и новой системы доставки версий.

#### Добавлено

- Презентационный слой на React 18 и Motion 11: анимации нажатий, смены статусов и появления прогресса с учётом системной настройки reduced motion.
- Локальный `cep/js/ui.js`, собираемый через esbuild для CEP/Chromium 61; внешние CDN не используются.
- Каналы обновлений **Main** и **Beta** на основе GitHub Releases: Main принимает только стабильные `X.Y.Z`, Beta — буквенные предварительные версии и стабильные релизы.
- Список доступных предыдущих версий и откат с подтверждением; Main исключает beta-версии, Beta допускает предыдущие beta и stable.
- Проверка соответствия буквенного суффикса флагу GitHub Prerelease, фильтрация черновиков и корректный порядок `X.Y.Za < X.Y.Zb < X.Y.Z`.
- Автотесты каналов, отката, несовместимых пакетов, восстановления после ошибки записи и отката на интерфейс без React-бандла.

#### Изменено

- Переработаны визуальная иерархия, адаптивность, контраст, размеры целей нажатия, фокус и состояния элементов без изменения алгоритмов трекинга и создания Null.
- Обновлены русский и английский интерфейс, документация и правила публикации релизов.
- Установка и откат используют единую проверку ZIP/манифеста и восстановление из резервной копии; пользовательские веса, настройки и `venv` сохраняются.
- Vite обновлён до 6.4.6; аудит npm-зависимостей не выявляет известных уязвимостей.

#### Известные проблемы

- Суффикс после диапазона в имени секвенции, например `rgba_[00001-00376]_.png`, остаётся известной проблемой. Используйте имена без суффикса.
- Реальные обновление и откат требуют проверки в After Effects; автоматические тесты используют имитацию файловых операций и ответов GitHub.

### [1.0.7] — 2026-12-24

#### Добавлено

- Автоматическая загрузка переносимого CPython 3.12.16 x64 при отсутствии поддерживаемого системного Python.
- Отдельный интерпретатор в `%LOCALAPPDATA%\AI_Point_Tracker\python`: системный Python, PATH, ассоциации файлов и записи Python в реестре не изменяются, права администратора не нужны.
- Проверка SHA-256 архива Python перед распаковкой и кеширование проверенного архива для повторной установки.
- Подробный журнал `%LOCALAPPDATA%\AI_Point_Tracker\install.log` и отдельный `install-python.log`.
- Окно установщика остаётся открытым после интерактивного запуска, включая ошибки.
- `install-cuda.bat` для принудительной установки или восстановления NVIDIA CUDA 12.8 PyTorch без зависимости от автоопределения `nvidia-smi`.
- Автоматическая замена уже готовой CPU-сборки PyTorch на согласованные `torch 2.11.0+cu128` и `torchvision 0.26.0+cu128` при обнаружении NVIDIA или запуске CUDA-установщика.
- Проверка сохранённого пользовательского Python: при несовместимой версии или отсутствии зависимостей панель автоматически выбирает постоянное окружение вместо ошибки запуска.

#### Изменено

- Панель и backend обновлены до версии **1.0.7**.
- Поддерживаемый системный Python 3.10–3.12 по-прежнему используется при наличии; переносимый Python загружается только при необходимости.
- Русская и английская инструкции больше не требуют ручной установки Python.

#### Известные проблемы

- Суффикс после диапазона в имени секвенции, например `rgba_[00001-00376]_.png`, остаётся известной проблемой. Используйте имена без суффикса.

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

### [1.0.9c] — 2026-12-25

A beta with multi-object tracking, track preview, and HEVC/10-bit MP4 support.

#### Highlights

- **Multiple points and objects in one run:** place several points on the same or different frames and track them together, getting a **separate Null per object**.
- Points sharing a query frame run as a single model batch; points with different query frames run sequentially without overwriting other objects' results.
- Each object supports a custom name, color, enable/disable, deletion, per-object retracking, and merging selected objects into a single Null (centroid of visible points). All created Nulls are written in one Undo group.

#### Added

- **Diagnostic result preview:** per-object colored trajectories, occlusion breaks and red occlusion markers, orange jump markers, problem-frame navigation, and gold manual-edit markers with edits written into final Position keys.
- **Automatic codec probe via FFmpeg:** HEVC (including Seedance Main 10) and other formats Chromium CEP cannot decode directly automatically get a cached H.264 preview and track via FFmpeg without modifying the source. Direct H.264 `yuv420p` preview stays with a watchdog timeout.
- **Right-click point deletion:** right-click near a marker to delete the closest point (or remove the object if it was its last point) without affecting other markers.

#### Changed and fixed

- **Full CEP panel restart after update and rollback:** a scheduled host task (`app.scheduleTask`) reopens the panel via the After Effects menu command after it closes through `closeExtension()`, reloading both the UI and `hostscript.jsx`. A cache-busted reload fallback is included.
- Fixed object numbering: the marker label matches the object name, and after deleting all points a new point starts again at Object 1.
- Panel, backend, manifest, installers, and docs updated to **1.0.9c**.

#### Known issues

- A suffix after a sequence range, such as `rgba_[00001-00376]_.png`, may still fail in the real After Effects integration; use names without the suffix as a workaround.
- Direct tracking of precompositions is not supported yet.
- EXR uses basic Linear → BT.709 conversion rather than the After Effects project's ACES/OCIO settings.

### [1.0.9b] — 2026-12-25

A beta with automatic CEP-panel reload after updates and rollback.

#### Changed

- After a successful update or rollback the panel reloads its page automatically after a short delay; restarting After Effects is no longer required.
- During installation, What's new no longer appears before reload; it opens once inside the newly loaded version.
- Rollback also reloads the panel without forcing What's new.
- Status and rollback-confirmation messages now describe automatic reload; corresponding RU/EN strings were added.
- Panel, backend, manifest, and installers updated to **1.0.9b**.

#### Known issues

- A suffix after a sequence range, such as `rgba_[00001-00376]_.png`, remains a known issue. Use names without the suffix.

### [1.0.9a] — 2026-12-25

A beta with improved footage control placement and built-in version summaries.

#### Added

- A React + Motion **What's new** dialog: shown once for a new version after an update or first launch; updates from the new panel open it immediately after installing the target version.
- A separate **What's new** button in the Updates heading for reopening the summary.
- Local RU/EN version summaries with no GitHub requests, close button, confirmation button, backdrop dismissal, Escape, focus trap, and reduced-motion support.
- Tests for dialog structure, local notes, stored seen-version state, and footage-refresh button placement.

#### Changed

- The **Refresh footage** button moved from the top-right header below the tracking point, directly above direction selection; only RU/EN remain in the header.
- Panel, backend, manifest, and installers updated to **1.0.9a**.

#### Known issues

- A suffix after a sequence range, such as `rgba_[00001-00376]_.png`, remains a known issue. Use names without the suffix.

### [1.0.8] — 2026-12-25

Stable release of the refined interface and channel-based updates. It lets **1.0.7** users move to the new features through the existing numbered-tag updater without manual installation.

#### Added

- All interface and update features from prerelease 1.0.8a: React + Motion, Main/Beta, confirmed rollback, and GitHub Releases validation.
- Direct **1.0.7 → 1.0.8** update path: the `v1.0.8` tag and numbered manifest are compatible with the version 1.0.7 updater.

#### Changed

- Panel, backend, CEP manifest, installers, and documentation now use stable version **1.0.8**.
- Published as a regular GitHub Release rather than a prerelease. It is stable for Main and the stable continuation after 1.0.8a for Beta.

#### Known issues

- A suffix after a sequence range, such as `rgba_[00001-00376]_.png`, remains a known issue. Use names without the suffix.

### [1.0.8a] — 2026-12-25

The first prerelease of the refined interface and channel-based release delivery.

#### Added

- React 18 and Motion 11 presentation layer with tap, status-change, and progress transitions that respect the system's reduced-motion preference.
- Local `cep/js/ui.js` bundled by esbuild for CEP/Chromium 61; no external UI CDN is used.
- **Main** and **Beta** update channels backed by GitHub Releases: Main accepts stable `X.Y.Z` releases only, while Beta accepts lettered prereleases and stable releases.
- A list of eligible earlier versions and confirmed rollback; Main excludes betas, while Beta can roll back to earlier beta or stable versions.
- Validation that lettered version suffixes match the GitHub Prerelease flag, draft filtering, and correct `X.Y.Za < X.Y.Zb < X.Y.Z` ordering.
- Automated coverage for channels, rollback, incompatible packages, write-failure restoration, and rollback to a legacy interface without a React bundle.

#### Changed

- Refined visual hierarchy, responsiveness, contrast, pointer targets, focus, and control states without changing tracking or Null-creation algorithms.
- Updated Russian and English UI, documentation, and release-publishing rules.
- Updates and rollbacks share ZIP/manifest validation and backup restoration; custom checkpoints, settings, and `venv` are preserved.
- Vite updated to 6.4.6; npm audit reports no known dependency vulnerabilities.

#### Known issues

- A suffix after a sequence range, such as `rgba_[00001-00376]_.png`, remains a known issue. Use names without the suffix.
- Real updates and rollback still require verification inside After Effects; automated tests mock file operations and GitHub responses.

### [1.0.7] — 2026-12-24

#### Added

- Automatic download of portable CPython 3.12.16 x64 when no supported system Python is available.
- A private interpreter in `%LOCALAPPDATA%\AI_Point_Tracker\python`: the system Python, PATH, file associations, and Python registry entries are not changed, and administrator rights are not required.
- SHA-256 verification of the Python archive before extraction and caching of the verified archive for repeat installations.
- Detailed `%LOCALAPPDATA%\AI_Point_Tracker\install.log` plus a separate `install-python.log`.
- The installer window remains open after interactive runs, including failures.
- `install-cuda.bat` to force installation or repair of NVIDIA CUDA 12.8 PyTorch without relying on `nvidia-smi` auto-detection.
- Automatic replacement of an existing CPU PyTorch build with the matching `torch 2.11.0+cu128` and `torchvision 0.26.0+cu128` pair when NVIDIA is detected or the CUDA installer is used.
- Validation of the saved custom Python path: unsupported versions and missing dependencies now trigger an automatic fallback to the persistent runtime instead of a launch error.

#### Changed

- Panel and backend version updated to **1.0.7**.
- A supported system Python 3.10–3.12 is still reused when available; portable Python is downloaded only when needed.
- Russian and English instructions no longer require manual Python installation.

#### Known issues

- A suffix after a sequence range, such as `rgba_[00001-00376]_.png`, remains a known issue. Use names without the suffix.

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

[1.0.9c]: https://github.com/llriglana420/AI_Point_Tracker_AE/releases/tag/v1.0.9c
[1.0.9b]: https://github.com/llriglana420/AI_Point_Tracker_AE/releases/tag/v1.0.9b
[1.0.9a]: https://github.com/llriglana420/AI_Point_Tracker_AE/releases/tag/v1.0.9a
[1.0.8]: https://github.com/llriglana420/AI_Point_Tracker_AE/releases/tag/v1.0.8
[1.0.8a]: https://github.com/llriglana420/AI_Point_Tracker_AE/releases/tag/v1.0.8a
[1.0.7]: https://github.com/llriglana420/AI_Point_Tracker_AE/releases/tag/v1.0.7
[1.0.6]: https://github.com/llriglana420/AI_Point_Tracker_AE/releases/tag/v1.0.6
[1.0.5]: https://github.com/llriglana420/AI_Point_Tracker_AE/releases/tag/v1.0.5
[1.0.4]: https://github.com/llriglana420/AI_Point_Tracker_AE/releases/tag/v1.0.4
