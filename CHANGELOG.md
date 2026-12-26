# Changelog

**[Русский](#русский) | [English](#english)**

## Русский

### [1.0.11] — 2026-12-26

Стабильный выпуск линейки `1.0.11` для канала **Main**: панель переименована в **OpenTrack (by anikmua)**, оформлены лицензии и источники модели, добавлен Блок A ежедневных функций трекинга.

#### Главное

- **OpenTrack by anikmua:** новое имя в шапке и в меню After Effects (`Window → Extensions → OpenTrack` — появляется после перезапуска AE; старый пункт до перезапуска открывает ту же панель). ID расширения `com.aipointtracker.panel`, настройки, пути Python и окружение сохранены.
- **Режим «Две точки (P1 + P2)»:** Position по P1 или P2, Rotation и Scale по вектору P1→P2 относительно опорного кадра с развёрткой угла за 180°, кнопки ролей P1/P2, галочки записи свойств и пакетный просчёт точек одного кадра. **«+ Точка»** ставит вторую независимую точку на тот же кадр (в цепочке — переносит опору).
- **Smooth Track:** окно сглаживания, галочки Position/Rotation/Scale, сглаживание первых кадров, защита ручных правок и опор, Undo. Результат виден на превью и записывается через «Создать Null».
- **«Если скрыта» и Opacity:** «Пропускать», «Держать позицию» или «Интерполировать» заполняют **Position, Rotation и Scale** (кратчайший путь по углу). Опция «Ключи Opacity» пишет покадровые 100/0 на Null для выражений и скриптов.
- **Смещение Null (Offset X/Y)** в пикселях композиции, быстрые пресеты **«Быстро · 256» / «Точно · 512»** и **ETA** в строке прогресса.
- **Лицензии:** `LICENSE` (MIT для кода панели), `THIRD_PARTY_NOTICES.md` и тексты лицензий `licenses/` в репозитории, внутри панели и в установочном архиве. Веса TAPNext++ и код `tapnet` скачиваются с официальных серверов Google DeepMind.
- Отличия от беты `1.0.11a`: стабильный выпуск в **Main**, обновлённое описание релиза и «Что нового». Мелкая полировка интерфейса по списку помарок планируется отдельным заходом.

#### Известные ограничения и экспериментальные функции

- Первые 1–2 кадра трека могут подрагивать («разогрев» модели); для контроля предусмотрен Smooth Track с опцией сглаживания начала.
- **«Маркеры 3+ (экспериментально)»** — экспериментальный режим с центроидной позицией и оценкой по группе маркеров; основной инструмент поворота/масштаба — «Две точки (P1 + P2)».
- Суффикс после диапазона (`rgba_[00001-00376]_.png`), прямой трек внутри прекомпозиций и EXR Linear → BT.709 без проектного ACES/OCIO — прежние ограничения.

### [1.0.11a] — 2026-12-26 (Beta)

Первая бета с новым именем **OpenTrack (by anikmua)**: блок ежедневного паритета (Блок A из плана развития), полное оформление лицензий и открытия модели.

#### Новое

- **Бренд OpenTrack by anikmua:** новое имя в шапке, меню After Effects (`Window → Extensions → OpenTrack`) и архивах установщика. Технический ID расширения `com.aipointtracker.panel`, папки установки/окружения и ключи настроек сохранены — обновления и настройки не сбрасываются. После перезапуска After Effects в меню отображается новое имя.
- **A1. Режим «Две точки (P1 + P2)»:** Position по P1 (или P2 — переключатель «Позиция Null от»), Rotation и Scale по вектору P1→P2 относительно опорного кадра с плавной развёрткой угла за 180°, кнопки ролей P1/P2 у точек и галочки записи свойств. Точки одного кадра считаются одним пакетом. Кнопка **«+ Точка»** в двухточечном объекте теперь ставит вторую независимую точку на том же кадре (в «Цепочке» она по-прежнему переносит опору кадра).
- **A2. Панель «Сгладить трек»:** окно сглаживания, галочки Position/Rotation/Scale, сглаживание первых кадров, защита ручных правок и опор и отмена сглаживания. Применяется к превью сразу и записывается через «Создать Null».
- **A3. Режимы «Если скрыта» и Opacity:** «Пропускать», «Держать позицию» или «Интерполировать» — заполняются **Position, Rotation и Scale** (углы интерполируются по кратчайшему пути). Галочка «Ключи Opacity» пишет покадровые ключи 100/0 на Null для выражений и скриптов (прозрачность дочерних слоёв сама не меняется).
- **A4. Смещение Null (Offset X/Y)** в пикселях композиции при создании Null.
- **A5. ETA в прогрессе:** оценка оставшегося времени рядом с процентом; во время инициализации модели показываются только понятные этапы.
- **A6. Профиль модели:** быстрые пресеты «Быстро · 256» / «Точно · 512» над направлением трека, сохраняются сразу и синхронизированы с настройками движка.
- **Лицензии и источники:** `LICENSE` (MIT для кода панели), `THIRD_PARTY_NOTICES.md` и полные тексты Apache-2.0, MIT, BSD в папке `licenses/` (в репозитории, внутри панели и в архиве установки). Веса TAPNext++ загружаются напрямую с официальных серверов Google DeepMind.

#### Известные проблемы и экспериментальные функции

- ⚠️ **Возможны баги интерфейса и поведения:** локально пройдены 19 JS smoke-тестов и 45 Python-тестов; полная ручная проверка всех функций на удалённой рабочей станции ещё не завершена. В канале Main доступен откат на 1.0.10.
- **Трек может подрагивать в первых 1–2 кадрах** («разогрев» модели) — для явного контроля есть Smooth Track с опцией сглаживания первых кадров; автоматический скрытый прогрев не включён.
- **«Маркеры 3+ (экспериментально)»:** экспериментальный режим с позицией по центру группы и оценкой по нескольким одновременным маркерам; чувствителен к перспективе и скольжению. Основной инструмент поворота/масштаба — «Две точки (P1 + P2)».
- Суффикс после диапазона (`rgba_[00001-00376]_.png`), прекомпозиции и EXR Linear → BT.709 без проектного ACES/OCIO — прежние ограничения.

### [1.0.10] — 2026-12-26

Первый стабильный выпуск ветки 1.0.10 для канала **Main**: объединяет все функции линейки 1.0.9c–1.0.10b с новой адаптивной двухколоночной раскладкой.

#### Главное для перехода с Main 1.0.8

- **Несколько точек и объектов:** трек нескольких точек с отдельным Null для каждого объекта, названия и цвета, пер-объектный повторный трек, удаление точки правой кнопкой мыши.
- **Режимы внутри объекта:** «Цепочка по времени» (точки на разных кадрах — опоры одного трека со склейкой участков, «+ Точка» добавляет опору в существующий объект) и «Маркеры: Position / Rotation / Scale» (экспериментально, с галочками записываемых свойств на Null).
- **Досчёт из ручной правки со склейкой:** пересчёт вперёд или назад от исправленной позиции сохраняет остальные участки и правки, с кнопкой «Отменить».
- **Цвета и диагностика:** персональные цвета точек, цветные сегменты цепочки по владельцу, свотч с мгновенным превью, бейджи «Оккл / Скач / Прав» у каждой точки с переходом к первому проблемному кадру; счётчики бейджей и сводки согласованы с итоговым треком после досчёта.
- **Форматы:** HEVC и 10-bit MP4 (включая Seedance) через автоматическое FFmpeg-превью и FFmpeg-трекинг.
- **Интерфейс и релизы:**
  - Новая **адаптивная двухколоночная раскладка** (от 900 px): превью во всю ширину левой колонки, транспорт и зелёная «Обновить футаж» в одну строку, объекты и кнопки трека справа, **внутренний скролл списка объектов**. На панелях < 900 px остаётся вертикальный режим с прежним порядком блоков.
  - Окно **«Что нового» с историей версий**, каналы **Main/Beta**, откаты и полный перезапуск панели после обновления/отката, автоматический установщик с собственным Python 3.12 и PyTorch CUDA 12.8.
  - Единые скругления карточек и контролов. Версия **1.0.10**.

#### Известные проблемы и экспериментальные функции

- ⚠️ **Возможны баги интерфейса:** новая двухколоночная раскладка и внутренний скролл списка объектов проверены локально и в браузерных рендерах, но не протестированы на всех удалённых рабочих станциях, разрешениях и ширинах доков After Effects. При проблемах пришлите скриншот и ширину окна панели — в блоке «Обновления» доступен откат на предыдущие версии.
- **Трек дрожит в начале:** первые 1–2 кадра могут подрагивать («разогрев» модели); сглаживание отложено.
- **Rotation / Scale — экспериментально:** поворот и масштаб оцениваются по взаимному положению маркеров и чувствительны к перспективе, скольжению и перекрытиям.
- Суффикс после диапазона (`rgba_[00001-00376]_.png`), прямой трек прекомпозиций и EXR Linear → BT.709 без проектного ACES/OCIO — известные ограничения.

### [1.0.10b] — 2026-12-26

Beta с адаптивной двухколоночной раскладкой панели (по макету пользователя), внутренним скроллом списка объектов и унифицированными скруглениями.

#### Добавлено и изменено

- **Адаптивная двухколоночная компоновка (при ширине панели от 900 px):**
  - **Шапка** на всю ширину; **левая колонка** — источник (метаданные и подсказка справа), крупное превью во всю ширину колонки, транспорт и зелёная «Обновить футаж» в одной строке, слайдер и диагностика сеткой 2×2; **нижний блок** — обновления с кнопкой «Проверить обновление» и переключателем `Main/Beta` слева, «Откатить версию» и «Настройки движка» справа.
  - **Правая колонка** — карточка «Объекты и точки» и **сразу под ней** направление, «Отследить…», «Создать Null» и статусное сообщение: действия трека больше не уезжают вниз при большом числе точек.
  - **Внутренний скролл списка объектов:** в широком режиме `#pointList` ограничен по высоте (380 px) и скроллится самостоятельно.
- **Узкая панель (< 900 px)** сохраняет прежний вертикальный порядок блоков: служебные контейнеры становятся прозрачными для раскладки (`display: contents`), порядок задан явно. Без вложенных `display: contents` на `<details>`.
- **Превью в широком режиме:** снят потолок 512 px по ширине (до ширины левой колонки, высота до 430 px с сохранением пропорций источника). В узком режиме поведение прежнее.
- **Единые скругления:** карточки 10 px, основные кнопки/поля/переключатели 8 px, внутренние кнопки 7 px; активные плашки `Main/Beta` и `RU/EN` больше не срезаются квадратными углами контейнера. Убрана дублирующая цветная полоска у координат (цвет показывает свотч).
- Логика `panel.js` не менялась (элементы по-прежнему находятся по `id`). Добавлен регрессионный тест `wide_layout_smoke.js`.
- Панель, backend, манифест, установщики и документация обновлены до версии **1.0.10b**.

#### Известные проблемы и экспериментальные функции

- ⚠️ **Возможны баги интерфейса:** новая раскладка и скролл списка проверены локально в браузерном рендере и в работе автора, но пока не обкатаны на удалённых рабочих станциях и разных размерах дока After Effects. Если блоки перекрываются или элементы недоступны на вашей ширине окна — пришлите скриншот и размер панели. При необходимости доступен откат в окне обновлений.
- **Трек дрожит в начале:** первые 1–2 кадра могут подрагивать («разогрев» модели); сглаживание отложено.
- **Rotation / Scale — экспериментально:** чувствительно к перспективным деформациям, скольжению, перекрытию и малому расстоянию между маркерами.
- Суффикс после диапазона (`rgba_[00001-00376]_.png`), прямой трек прекомпозиций и EXR Linear → BT.709 — прежние известные ограничения.

### [1.0.10a] — 2026-12-26

Beta: цепочки опор вместо центроида, досчёт с ручной правки и склейкой, персональные цвета сегментов и бейджи диагностики у каждой точки.

#### Главное

- **«Цепочка по времени» без центроида:** точки на разных кадрах — опоры одного объекта. Участок `[опора i, опора i+1)` берётся из трека своей опоры (хвост — из трека последней) и склеивается в одну непрерывную траекторию с точным попаданием в опорные позиции. Кнопка **«+ Точка»** добавляет новую опору сразу в существующую карточку объекта.
- **Досчёт из ручной правки со склейкой:** после ручного сдвига точки можно пересчитать трек только **вперёд** или только **назад**. Новый участок склеивается с прежним результатом, не затирая другие сегменты и ручные правки; для цепочек работает через итоговый трек группы. Доступна кнопка **«Отменить»** последнего досчёта.
- **Режим «Маркеры: Position / Rotation / Scale» (экспериментальный):** одновременные маркеры на одном жёстком объекте; галочки выбора свойств записывают Position, Rotation и/или Scale на Null линейными ключами (`AIPT_setLinearKeys` в ExtendScript), устойчивый расчёт отбрасывает сорвавшийся маркер при 3+ точках.

#### Добавлено и изменено в интерфейсе

- **Персональные цвета точек и сегментов:** свотч цвета в строке точки меняет цвет на лету (без закрытия палитры и перерисовки списка), обновляя и траекторию, и цветную полоску у координат. В режиме цепочки участок между опорами рисуется цветом точки-владельца этого участка, кольца опор — тоже.
- **Диагностика прямо в строке точки:** компактные бейджи **«Оккл N»** (красный), **«Скач N»** (оранжевый), **«Прав N»** (золотой) между координатами и числом кадров (либо «ОК», если проблем нет). **Клик по бейджу** переводит таймлайн и превью к первому проблемному кадру этой точки. Строка поджата и не разваливается на две линии при 1–2 бейджах (перенос только при ширине панели < 430 px).
- **Единая диагностика после досчёта:** бейджи точек, общая строка «Проблем / оккл. / скачки / правок» и навигация «← Раньше / Позже →» считаются из **одного итогового трека группы**, который реально рисуется на превью (включая `customTrack` после досчёта цепочки). Старые окклюзии, закрытые досчётом, больше не висят в счётчиках; сумма «Прав» по точкам совпадает с общим числом правок; досчитанный хвост за пределами исходной длины тоже учитывается.
- **Исправлены мелочи управления:** выпадающий список режима объекта больше не закрывается мгновенно при клике; кнопка «Готово» корректно выходит из режима правки; у каждой точки есть отдельная кнопка **«Правка»** между «Кадр» и «×» — понятно, какую именно точку группы правим. Чекбокс «В группу» объединяет выбранные точки в одну карточку объекта.
- **Расположение и история:** кнопка **«Обновить футаж»** стала зелёным акцентом прямо под окном превью; подсказка навигации («Колесико — zoom · средняя кнопка — сдвиг · клик — точка») перенесена в карточку источника. В окне «Что нового» появилась **история версий** с закреплённой текущей версией сверху и сворачиваемыми записями прошлых релизов (офлайн, RU/EN).
- Панель, backend, манифест, установщики и документация обновлены до версии **1.0.10a**.

#### Известные проблемы и экспериментальные функции

- **Трек дрожит в начале:** первые 1–2 кадра траектории могут заметно подрагивать («разогрев» модели), далее движение плавное и стабильное. Сглаживание старта протестировано отдельно, но сознательно отложено и в эту версию не входит.
- **Rotation / Scale — экспериментально:** поворот и масштаб оцениваются по взаимному положению маркеров (2+ точки). При перспективных деформациях объекта, скольжении текстуры, частичном перекрытии маркеров или малом расстоянии между ними углы и масштаб могут дрожать или давать выбросы. Проверяйте траекторию и кривые на превью перед созданием Null.
- Суффикс после диапазона в имени секвенции, например `rgba_[00001-00376]_.png`, может не открываться в реальной интеграции с After Effects; временное решение — имя без суффикса.
- Трекинг прекомпозиций напрямую пока не поддерживается (выделяйте исходный слой; Time Remap должен быть выключен).
- EXR использует базовое преобразование Linear → BT.709, а не настройки ACES/OCIO проекта After Effects.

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

### [1.0.11] — 2026-12-26

Stable `1.0.11` release on **Main**: renamed to **OpenTrack (by anikmua)**, complete licensing and model provenance, and Block A daily tracking features.

#### Highlights

- **OpenTrack by anikmua:** new header and After Effects menu label (`Window → Extensions → OpenTrack`, visible after restarting AE; old label opens the same panel before restart). Extension ID `com.aipointtracker.panel`, settings, Python paths, and runtime are preserved.
- **Two points (P1 + P2) mode:** Position from P1 or P2, Rotation and Scale from the P1→P2 vector with angle unwrapping past 180°, P1/P2 role buttons, write checkboxes, and single-batch same-frame tracking. **+ Point** adds a second independent point at the same frame (moves the anchor in Temporal chain).
- **Smooth Track:** window size, Position/Rotation/Scale toggles, leading-frame smoothing, manual-edit and anchor protection, and Undo. Live on preview, written via Create Nulls.
- **When Hidden and Opacity:** Skip, Hold, or Interpolate fill **Position, Rotation, and Scale** (shortest-path angles). Optional per-frame Opacity (100/0) keys on the Null for expressions and scripts.
- **Null offset (X/Y)** in comp pixels, **Fast · 256 / Accurate · 512** quick presets, and **ETA** in the progress bar.
- **Licensing:** MIT `LICENSE`, `THIRD_PARTY_NOTICES.md`, and `licenses/` texts in the repository, panel folder, and installer archive. TAPNext++ weights and `tapnet` code come directly from official Google DeepMind sources.

#### Known limitations and experimental features

- The first 1–2 frames can jitter (model warm-up) — use Smooth Track with leading-frame smoothing if needed.
- **Markers 3+ (experimental)** stays for centroid-based multi-marker estimation; Two points (P1 + P2) is the primary Rotation/Scale mode.
- Sequence range suffixes, precomps, and EXR Linear → BT.709 without project ACES/OCIO remain known limitations.

### [1.0.11a] — 2026-12-26 (Beta)

First beta under the new **OpenTrack (by anikmua)** brand: daily-workflow feature set (Block A of the roadmap) and complete license/provenance files.

#### New

- **OpenTrack by anikmua branding:** new name in the panel header, After Effects menu (`Window → Extensions → OpenTrack`), and installer archives. Technical extension ID `com.aipointtracker.panel`, runtime paths, and settings keys are unchanged so updates and settings keep working. Restart After Effects once to see the new menu label.
- **A1. Two points (P1 + P2) mode:** Position from P1 (or P2), Rotation and Scale from vector P1→P2 with angle unwrapping past 180°, P1/P2 role buttons, and property write checkboxes. Same-frame points run in one batch. **+ Point** adds an independent second point at the same frame in Two-point mode (Temporal chain still repositions its frame anchor).
- **A2. Smooth Track panel:** adjustable window, Position/Rotation/Scale checkboxes, optional leading-frame smoothing, manual-edit/anchor protection, and Undo. Visible immediately on preview; written via Create Nulls.
- **A3. When Hidden and Opacity:** Skip, Hold last position, or Interpolate fill **Position, Rotation, and Scale** (shortest-path angle interpolation). Optional per-frame Opacity keys (100/0) on the Null for expressions and scripts (child layer opacity itself is not changed).
- **A4. Null offset (X/Y)** in composition pixels when creating Nulls.
- **A5. ETA in progress:** estimated time remaining next to percent; clear initialization stages while the model warms up.
- **A6. Model profile presets:** Fast · 256 / Accurate · 512 quick switch above tracking direction, persisted immediately and synced with Engine settings.
- **Licensing and sources:** `LICENSE` (MIT for panel code), `THIRD_PARTY_NOTICES.md`, and full Apache-2.0/MIT/BSD texts in `licenses/`. TAPNext++ weights are downloaded directly from official Google DeepMind servers.

#### Known issues and experimental features

- ⚠️ **Possible UI and behavior bugs:** verified locally with 19 JS smoke suites and 45 Python tests; full manual verification on remote workstations is still pending. Rollback to 1.0.10 is available on Main.
- **First 1–2 frames may jitter** (model warm-up) — use Smooth Track with leading-frame smoothing; no hidden automatic pre-roll is enabled.
- **Markers 3+ (experimental)** remains available for redundancy with 3–4 markers; Two points (P1 + P2) is the recommended Rotation/Scale mode.
- Sequence range suffixes, precomps, and EXR Linear → BT.709 without project ACES/OCIO remain known limitations.

### [1.0.10] — 2026-12-26

First stable release of the 1.0.10 line on the **Main** channel, combining everything from 1.0.9c–1.0.10b with the new adaptive two-column layout.

#### Highlights when upgrading from Main 1.0.8

- **Multiple points and objects:** track several points with a separate Null per object, names and colors, per-object retrack, and right-click point deletion.
- **Object modes:** "Temporal chain" (points on different frames act as anchors stitched into one trajectory, "+ Point" adds anchors into an existing object) and "Markers: Position / Rotation / Scale" (experimental, with property checkboxes written to the Null).
- **Partial retrack from manual edits:** retrack forward or backward from a corrected position while preserving other segments and manual edits, with Undo.
- **Colors and diagnostics:** per-point colors, chain segments colored by owner anchor, instant swatch preview, clickable per-point "Occl / Jump / Edit" badges jumping to the first issue frame, and post-retrack counters consistent with the final track.
- **Formats:** HEVC and 10-bit MP4 (including Seedance) via automatic FFmpeg preview and FFmpeg-based tracking.
- **Interface and releases:**
  - New **adaptive two-column layout** (from 900 px width): full-width left preview, transport and green Refresh footage on one row, objects and tracking actions on the right, and an **internally scrolling object list**. Below 900 px the previous vertical layout and order remain.
  - **What's new version history**, **Main/Beta** channels, rollbacks, full panel restart after update/rollback, and the self-contained installer with its own Python 3.12 and PyTorch CUDA 12.8.
  - Unified card and control radii. Version **1.0.10**.

#### Known issues and experimental features

- ⚠️ **Possible UI bugs:** the new two-column layout and internal list scrolling were verified locally and in browser renders, but not tested on every remote workstation, display scaling, and After Effects dock width. If anything overlaps, please report a screenshot and panel width; rollback is available under Updates.
- **Track jitter at the start:** first 1–2 frames can jitter (model warm-up); smoothing is deferred.
- **Rotation / Scale is experimental:** estimated from relative marker positions and sensitive to perspective warping, sliding, and occlusion.
- Known limitations remain: sequence range suffixes (`rgba_[00001-00376]_.png`), direct precomp tracking, and EXR Linear → BT.709 without project ACES/OCIO.

### [1.0.10b] — 2026-12-26

Beta with an adaptive two-column panel layout (from a user-approved sketch), internal object-list scrolling, and unified corner radii.

#### Added and changed

- **Adaptive two-column layout (panel width 900 px and up):**
  - Full-width **header**; **left column** has the source card (metadata and hint on the right), a large column-width preview, transport and green Refresh footage on one row, slider, and a 2x2 diagnostics grid. The compact bottom block pairs Updates (with button and Main/Beta switch) on the left with Rollback and Engine settings rows on the right.
  - **Right column** holds the Objects and points card with direction, Track, Create Null, and status directly beneath it — tracking actions never get pushed far below a long point list.
  - **Internal object-list scroll:** in wide mode `#pointList` is capped at 380 px and scrolls independently.
- **Narrow panel (< 900 px)** keeps the exact previous vertical block order: wrapper containers dissolve via `display: contents` and explicit `order` rules (no `display: contents` on `<details>` elements).
- **Wide preview:** 512 px width cap removed (fits left column width, height up to 430 px preserving aspect ratio). Narrow preview behavior is unchanged.
- **Unified radii:** cards 10 px, primary buttons/inputs/switches 8 px, inner buttons 7 px; active Main/Beta and RU/EN pills no longer clip square corners. Redundant left border bar removed from coordinates (the color swatch already shows color).
- Tracking logic unchanged (elements still resolved by `id`). Added `wide_layout_smoke.js` regression test. Versions updated to **1.0.10b**.

#### Known issues and experimental features

- ⚠️ **Possible UI bugs:** the new layout and list scrolling were verified in browser renders and local use, but have not yet been tested across remote workstations and varied After Effects dock sizes. If blocks overlap or controls become hard to reach at your panel width, please send a screenshot and panel width. Rollback is available in the Updates block.
- **Track jitter at the start:** first 1–2 frames may jitter (model warm-up); smoothing is deferred.
- **Rotation / Scale is experimental:** sensitive to perspective warping, sliding, occlusion, and close marker spacing.
- Existing limitations remain: sequence names with a range suffix (`rgba_[00001-00376]_.png`), direct precomp tracking, and EXR Linear → BT.709.

### [1.0.10a] — 2026-12-26

Beta: temporal anchor chains instead of a centroid, partial retrack with manual-edit stitching, per-point segment colors, and per-point diagnostic badges.

#### Highlights

- **Temporal chain without a centroid:** points on different frames act as anchors of one object. Each segment `[anchor i, anchor i+1)` comes from its own anchor's track (the tail from the last anchor) and is stitched into one continuous trajectory that hits anchor positions exactly. **+ Point** adds a new anchor directly into an existing object card.
- **Partial retrack from a manual edit with stitching:** after manually moving a point you can retrack **forward only** or **backward only**. The new span is stitched into the existing result without overwriting other segments or manual edits (for chains, merged into the group's custom track). **Undo** reverts the last partial retrack.
- **Markers: Position / Rotation / Scale mode (experimental):** simultaneous markers on one rigid object; checkboxes choose which properties are written as linear keyframes on the Null (`AIPT_setLinearKeys` in ExtendScript), and robust fitting rejects a lost marker with 3+ points.

#### UI and diagnostics

- **Per-point colors and colored segments:** a color swatch in the point row updates colors live (without closing the palette or rebuilding the list) for both trajectories and the coordinate bar. In chain mode each segment is drawn in its owner point's color, matching the anchor rings.
- **Inline per-point diagnostics:** compact badges **Occl N** (red), **Jump N** (orange), **Edit N** (gold) sit between the coordinates and the frame count (or **OK** when clean). **Clicking a badge** jumps both the timeline and preview to the first matching frame of that point. The row is compacted to stay on one line with 1–2 badges (wrapping only below 430 px panel width).
- **Consistent diagnostics after partial retrack:** point badges, the overall "Problems / occl. / jumps / edits" summary, and "Previous / Next" navigation are all computed from **the same final group track** shown on preview (including `customTrack` after a chain partial retrack). Occlusions resolved by retracking no longer linger in counters; per-point manual counts sum to the overall manual count; extended tails beyond original track lengths are included.
- **Interaction fixes:** the object mode dropdown no longer closes immediately on click; **Done** properly exits adjust mode; each point row has its own **Edit** button between **Frame** and **×** so it is clear which group point you are adjusting. The group checkbox merges selected points into one object card.
- **Placement and release history:** **Refresh footage** is now a green accent button directly below the preview window; the navigation hint moved into the source card. **What's new** now includes an offline **version history** with the current version pinned on top and collapsible entries for previous releases (RU/EN).
- Panel, backend, manifest, installers, and documentation updated to **1.0.10a**.

#### Known issues and experimental features

- **Track shake at the start:** the first 1–2 frames can jitter noticeably (model warm-up) before the motion becomes smooth and stable. Start smoothing was prototyped separately but deliberately deferred from this release.
- **Rotation / Scale is experimental:** rotation and scale are estimated from relative marker positions (2+ points). Perspective warping, texture sliding, partial marker occlusion, or small inter-marker distances can cause angular/scale jitter or spikes. Inspect trajectories and curves on the preview before creating Nulls.
- Range names with a suffix after the closing bracket, such as `rgba_[00001-00376]_.png`, may not open correctly in the real After Effects integration. Workaround: rename without the suffix.
- Precompositions are not supported directly (select the source layer; Time Remap must be off).
- EXR uses basic Linear → BT.709 conversion rather than the After Effects project's ACES/OCIO settings.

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

[1.0.10]: https://github.com/llriglana420/AI_Point_Tracker_AE/releases/tag/v1.0.10
[1.0.10b]: https://github.com/llriglana420/AI_Point_Tracker_AE/releases/tag/v1.0.10b
[1.0.10a]: https://github.com/llriglana420/AI_Point_Tracker_AE/releases/tag/v1.0.10a
[1.0.9c]: https://github.com/llriglana420/AI_Point_Tracker_AE/releases/tag/v1.0.9c
[1.0.9b]: https://github.com/llriglana420/AI_Point_Tracker_AE/releases/tag/v1.0.9b
[1.0.9a]: https://github.com/llriglana420/AI_Point_Tracker_AE/releases/tag/v1.0.9a
[1.0.8]: https://github.com/llriglana420/AI_Point_Tracker_AE/releases/tag/v1.0.8
[1.0.8a]: https://github.com/llriglana420/AI_Point_Tracker_AE/releases/tag/v1.0.8a
[1.0.7]: https://github.com/llriglana420/AI_Point_Tracker_AE/releases/tag/v1.0.7
[1.0.6]: https://github.com/llriglana420/AI_Point_Tracker_AE/releases/tag/v1.0.6
[1.0.5]: https://github.com/llriglana420/AI_Point_Tracker_AE/releases/tag/v1.0.5
[1.0.4]: https://github.com/llriglana420/AI_Point_Tracker_AE/releases/tag/v1.0.4
