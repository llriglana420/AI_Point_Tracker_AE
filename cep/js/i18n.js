(function (global) {
  "use strict";

  var messages = {
    ru: {
      refreshTitle: "Получить выбранный видеослой",
      refreshFootage: "Обновить футаж",
      whatsNew: "Что нового",
      whatsNewTitle: "Что нового в версии {version}",
      whatsNewSubtitle: "Главные изменения этой версии панели",
      whatsNewClose: "Закрыть окно изменений",
      whatsNewDone: "Понятно",
      whatsNewEmpty: "Краткое описание для этой версии пока не добавлено. Полные заметки доступны на GitHub Releases.",
      whatsNewHistoryTitle: "История версий",
      whatsNewCurrentBadge: "Текущая версия",
      partialTrackCaption: "Досчёт из текущей позиции точки со склейкой",
      partialBackward: "← Назад",
      partialForward: "Вперёд →",
      partialBackwardHint: "Досчитать назад от текущего кадра, сохранив правую часть трека",
      partialForwardHint: "Досчитать вперёд от текущего кадра, сохранив левую часть трека",
      partialUndo: "Отменить",
      partialTrackComplete: "Досчёт объединён с треком. Все ручные правки сохранены.",
      partialUndoDone: "Последний досчёт отменён — прежний трек возвращён.",
      noLayer: "Видеослой не выбран",
      selectLayer: "Выделите слой в активной композиции",
      sourceMetaEmpty: "Размер и частота кадров появятся здесь",
      zoomTitle: "Колесико мыши — масштаб. Нажмите, чтобы сбросить.",
      emptyPrompt: "Откройте композицию<br>и выделите видеослой",
      previousFrame: "Предыдущий кадр",
      nextFrame: "Следующий кадр",
      playPause: "Воспроизведение / пауза",
      frameTimeline: "Кадры видео",
      frame: "Кадр",
      navigationHint: "Колесико — zoom · средняя кнопка — сдвиг · клик — точка",
      trackingPoint: "Точка отслеживания",
      pointNotSet: "Не задана",
      clear: "Очистить",
      trackingDirection: "Направление трекинга",
      backward: "Назад",
      both: "В обе стороны",
      forward: "Вперёд",
      trackBackward: "Отследить назад",
      trackForward: "Отследить вперёд",
      trackBoth: "Отследить в обе стороны",
      cancelTracking: "Отменить трекинг",
      apply: "Создать Null с ключами Position",
      ready: "Готов к работе",
      engineSettings: "Настройки движка",
      modelResolution: "Разрешение модели",
      resolutionAccurate: "512 — точнее",
      resolutionFast: "256 — быстрее",
      device: "Устройство",
      auto: "Авто",
      customPaths: "Кастомные пути",
      pythonAuto: "Python (пусто — автоматически)",
      checkpointAuto: "Чекпоинт (пусто — автоматически)",
      ffmpegAuto: "FFmpeg (пусто — автоматически)",
      saveSettings: "Сохранить настройки",
      updateCheck: "Проверить обновление",
      updateStub: "Проверка обновлений появится после подключения GitHub Releases.",
      updateCheckingButton: "Проверка…",
      updateInstallingButton: "Установка…",
      updateRestartButton: "Перезапустите After Effects",
      updateInstall: "Обновить до {version}",
      updateChecking: "Проверяю обновления на GitHub…",
      updateLatest: "Для текущей версии {version} обновлений в выбранном канале не найдено.",
      updates: "Обновления",
      updateChannel: "Канал обновлений",
      mainChannelHint: "Только стабильные номерные версии",
      betaChannelHint: "Beta-сборки с буквами и новые стабильные версии",
      updateChannelChanged: "Выбран канал {channel}. Проверьте обновления заново.",
      rollbackTitle: "Откатить версию",
      rollbackVersion: "Доступные предыдущие версии",
      rollbackEmpty: "Сначала проверьте обновления",
      rollbackInstall: "Установить выбранную версию",
      rollbackInstallingButton: "Откат…",
      rollbackDownloading: "Загружаю и восстанавливаю версию {version}…",
      rollbackConfirm: "Установить предыдущую версию {version}? Текущие файлы панели будут заменены с резервным копированием. После завершения панель перезагрузится автоматически.",
      rollbackInstalled: "Выполнен откат до версии {version}.",
      rollbackFailed: "Не удалось выполнить откат: {error}",
      updateFound: "Доступна версия {version}. Нажмите зелёную кнопку, чтобы установить.",
      updateDownloading: "Загружаю и устанавливаю версию {version}…",
      updateInstalled: "Версия {version} установлена.",
      panelRestarting: "Готово: версия {version}. Перезапускаю панель…",
      updateCheckFailed: "Не удалось проверить обновления: {error}",
      updateFailed: "Не удалось установить обновление: {error}",
      updateUpdaterMissing: "Модуль обновления не найден. Переустановите панель через install-dev.bat.",
      updateError_network: "Не удалось связаться с GitHub. Проверьте сеть и повторите позже.",
      updateError_rate_limited: "GitHub временно ограничил проверки обновлений. Повторите позже.",
      updateError_invalid_response: "GitHub вернул некорректный ответ.",
      updateError_invalid_package: "Пакет обновления не прошёл проверку.",
      updateError_no_releases: "В выбранном канале пока нет доступных релизов.",
      updateError_install_failed: "Ошибка установки. Изменённые файлы восстановлены из резервной копии.",
      updateError_unknown: "{detail}",
      localTracking: "Локальный трекинг",
      openInAE: "Откройте панель через Window → Extensions → AI Point Tracker в After Effects.",
      hostUnavailable: "Панель должна быть открыта в After Effects.",
      hostUnexpected: "After Effects вернул неожиданный ответ: {response}",
      refreshing: "Получаю выбранный слой из After Effects…",
      sourceMeta: "{width}×{height} · {fps} fps · диапазон {min}–{max} · {count} кадров",
      videoLoaded: "Видео загружено. Перейдите к нужному кадру и кликните по объекту.",
      previewPreparing: "Подготавливаю предпросмотр через FFmpeg…",
      previewFallback: "Кодек не поддерживается плеером CEP. Автоматически подготавливаю превью через FFmpeg…",
      previewProgress: "Конвертация предпросмотра: {percent}%",
      mediaBackendMissing: "Не найден backend/media.py. Переустановите панель.",
      mediaError_ffmpeg_not_found: "FFmpeg не найден. Укажите путь в кастомных путях или установите imageio-ffmpeg.",
      mediaError_source_missing: "Первый кадр секвенции или файл исходника недоступен.",
      mediaError_invalid_source: "Некорректные размеры, частота кадров или диапазон исходника.",
      mediaError_decode_failed: "FFmpeg не смог декодировать исходник. Проверьте кодек и целостность секвенции.",
      mediaError_preview_failed: "Не удалось подготовить предпросмотр через FFmpeg.",
      dependenciesMissing: "Не установлено окружение или его зависимости. Запустите install.bat из установочного архива AI Point Tracker. После установки перезапустите After Effects.",
      pointCoordinates: "x {x} · y {y} · кадр исходника {frame}",
      pointSet: "Точка задана. Можно запустить трекинг.",
      objectsTitle: "Объекты и точки",
      noPointsYet: "Добавьте точки на видео",
      deleteObject: "Удалить объект",
      addPointMode: "Добавить точку",
      adjustMode: "Править трек",
      mergeObjects: "Объединить",
      mergeHint: "Отметьте объекты через «В группу»",
      addModeHint: "Клик по видео добавляет новую точку.",
      adjustModeHint: "Правка «{name}»: клик по видео на кадре {frame} меняет позицию точки.",
      objectName: "Объект {number}",
      anchorAdded: "Опора добавлена в «{name}» на кадре {frame}. Перейдите на другой кадр и кликните, чтобы добавить следующую.",
      addTargetHint: "Клик добавляет опору в «{name}» (кадр {frame}). Можно кликать на разных кадрах. Сброс — «Добавить точку».",
      objectModeTitle: "Как точки внутри этого объекта работают вместе",
      modeChain: "Цепочка по времени",
      modeTransform: "Маркеры: Position / Rotation / Scale",
      modeChainHint: "Точки на разных кадрах — опоры одного объекта. Участки между опорами считаются по очереди.",
      modeTransformHint: "Маркеры одновременно на одном жёстком объекте — можно посчитать поворот и масштаб.",
      addPointToObject: "+ Точка",
      addPointToObjectTitle: "Добавлять точки кликом по видео сразу в этот объект (опорный кадр)",
      chainSegmentProgress: "Цепочка: считаю участок {current} из {total}",
      adjustPointAction: "Правка",
      adjustPointActionTitle: "Редактировать именно эту точку / опору",
      adjustPointHint: "Правка «{name}» · выбрана точка с кадром {anchorFrame}. Клик на кадре {frame} ставит ручную правку трека.",
      pointColorTitle: "Цвет траектории этой точки / сегмента — нажмите для выбора цвета",
      diagOccShort: "Оккл {count}",
      diagOccTitle: "Окклюзий: {count}. Нажмите, чтобы перейти к первому кадру ({frame})",
      diagJumpShort: "Скач {count}",
      diagJumpTitle: "Скачков: {count}. Нажмите, чтобы перейти к первому скачку (кадр {frame})",
      diagManualShort: "Прав {count}",
      diagManualTitle: "Ручных правок: {count}. Нажмите, чтобы перейти к первой (кадр {frame})",
      diagOkShort: "ОК",
      pointAdded: "Точка добавлена на кадре {frame}. Можно добавить ещё или начать трекинг.",
      pointRemoved: "Точка удалена правой кнопкой.",
      codecChecking: "Проверяю кодек видео…",
      codecAutoFallback: "Кодек {codec} не читается плеером CEP напрямую. Автоматически готовлю совместимое превью через FFmpeg…",
      videoLoading: "Загружаю видео и проверяю первый кадр…",
      decodingPrompt: "Проверяю декодирование первого кадра…<br>Если кодек не поддерживается, превью включится автоматически.",
      pointsSummary: "Точек: {points} · объектов: {groups}",
      groupEnabled: "Включить или отключить объект",
      pointEnabled: "Включить или отключить точку",
      colorTitle: "Изменить цвет объекта",
      groupNameTitle: "Название объекта",
      deleteGroup: "Удалить объект и его точки",
      deletePoint: "Удалить точку",
      pointsCount: "Точек: {count}",
      memberCoordinates: "F {frame} · {x}, {y}",
      resultFrames: "Трек: {count} кадров",
      noResultShort: "Нет трека",
      jumpShort: "Кадр",
      jumpToQuery: "Перейти к опорному кадру точки",
      retrackObject: "Трек объекта",
      adjustObject: "Правка",
      finishAdjust: "Готово",
      mergeSelected: "Выбрать объект для объединения",
      mergeShort: "В группу",
      groupsMerged: "Объединено объектов: {count}. Точек в общем объекте: {points}.",
      manualPointAdjusted: "Позиция скорректирована на кадре {frame}. Кадр отмечен как ручная правка.",
      showTrajectories: "Траектории",
      prevProblem: "← Раньше",
      nextProblem: "Позже →",
      problemLegendOccluded: "Оккл.",
      problemLegendJump: "Скачок",
      manualLegend: "Правка",
      noProblems: "Проблемных кадров нет",
      problemSummary: "Проблем: {count} · оккл.: {occluded} · скачки: {jumps} · правок: {manual}",
      applyObjects: "Создать Null ({count})",
      noTrackablePoints: "Добавьте или включите хотя бы одну точку.",
      trackingGroup: "Запуск пакета {current} из {total} ({count} точек)…",
      trackingMultipleComplete: "Готово: объектов — {objects}, точек — {points}. Проверьте траектории на предпросмотре.",
      applyNoResults: "Нет готовых траекторий для создания Null.",
      nullsComplete: "Создано Null: {count}. Всего ключей Position: {keyframes}.",
      nullsCompleteOccluded: "Создано Null: {count}. Всего ключей Position: {keyframes}. Пропущено окклюзированных кадров: {occluded}.",
      stopping: "Останавливаю Python-процесс…",
      nodeUnavailable: "Node.js недоступен в CEP. Проверьте --enable-nodejs в manifest.xml.",
      cepPathMissing: "путь CEP не получен",
      backendMissing: "Backend не найден. Переустановите панель через install-dev.bat. Проверено: {paths}",
      initializing: "Инициализация модели… Первый запуск может занять 20–60 секунд.",
      pythonLaunchError: "Не удалось запустить Python: {error}",
      videoPrepared: "Видео подготовлено. Инициализация модели…",
      directionBackward: "назад",
      directionForward: "вперёд",
      progress: "Трекинг {direction}: кадр исходника {frame} · {current} / {total}",
      pythonNotStarted: "Python не запущен: {error}. Проверьте путь в кастомных путях или запустите install.bat.",
      cancelled: "Трекинг отменён.",
      pythonExitCode: "Python завершился с кодом {code}",
      emptyResult: "Пустой результат трекинга",
      trackingComplete: "Готово: {count} кадров. Теперь создайте Null.",
      resultReadError: "Не удалось прочитать результат: {error}",
      applying: "Создаю Null и ключи Position в After Effects…",
      nullComplete: "Null «{name}»: {count} ключей Position.",
      nullCompleteWithOccluded: "Null «{name}»: {count} ключей Position. Пропущено скрытых кадров: {occluded}.",
      occludedSuffix: " Пропущено скрытых кадров: {count}.",
      settingsSaved: "Настройки сохранены.",
      decodeErrorPrompt: "Не удалось подготовить предпросмотр.<br>Проверьте FFmpeg и исходный файл.",
      decodeError: "Формат исходника не поддерживается видеопредпросмотром CEP."
    },
    en: {
      refreshTitle: "Load the selected video layer",
      refreshFootage: "Refresh footage",
      whatsNew: "What's new",
      whatsNewTitle: "What's new in version {version}",
      whatsNewSubtitle: "The main changes in this panel release",
      whatsNewClose: "Close release notes",
      whatsNewDone: "Got it",
      whatsNewEmpty: "A short summary for this version is not available yet. Full release notes are available on GitHub Releases.",
      whatsNewHistoryTitle: "Version history",
      whatsNewCurrentBadge: "Current version",
      partialTrackCaption: "Retrack from current point position with merge",
      partialBackward: "← Backward",
      partialForward: "Forward →",
      partialBackwardHint: "Retrack backward from current frame while keeping the right half of the track",
      partialForwardHint: "Retrack forward from current frame while keeping the left half of the track",
      partialUndo: "Undo",
      partialTrackComplete: "Partial track merged with the existing track. All manual edits preserved.",
      partialUndoDone: "Last partial retrack undone — previous track restored.",
      noLayer: "No video layer selected",
      selectLayer: "Select a layer in the active composition",
      sourceMetaEmpty: "Source dimensions and frame rate will appear here",
      zoomTitle: "Mouse wheel — zoom. Click to reset.",
      emptyPrompt: "Open a composition<br>and select a video layer",
      previousFrame: "Previous frame",
      nextFrame: "Next frame",
      playPause: "Play / pause",
      frameTimeline: "Video frames",
      frame: "Frame",
      navigationHint: "Wheel — zoom · middle button — pan · click — set point",
      trackingPoint: "Tracking point",
      pointNotSet: "Not set",
      clear: "Clear",
      trackingDirection: "Tracking direction",
      backward: "Backward",
      both: "Both ways",
      forward: "Forward",
      trackBackward: "Track backward",
      trackForward: "Track forward",
      trackBoth: "Track both ways",
      cancelTracking: "Cancel tracking",
      apply: "Create Null with Position keyframes",
      ready: "Ready",
      engineSettings: "Engine settings",
      modelResolution: "Model resolution",
      resolutionAccurate: "512 — more accurate",
      resolutionFast: "256 — faster",
      device: "Device",
      auto: "Auto",
      customPaths: "Custom paths",
      pythonAuto: "Python (empty — auto-detect)",
      checkpointAuto: "Checkpoint (empty — auto-detect)",
      ffmpegAuto: "FFmpeg (empty — auto-detect)",
      saveSettings: "Save settings",
      updateCheck: "Check for updates",
      updateStub: "Update checks will be available after GitHub Releases integration.",
      updateCheckingButton: "Checking…",
      updateInstallingButton: "Installing…",
      updateRestartButton: "Restart After Effects",
      updateInstall: "Update to {version}",
      updateChecking: "Checking GitHub for updates…",
      updateLatest: "No updates for the current version {version} were found in the selected channel.",
      updates: "Updates",
      updateChannel: "Update channel",
      mainChannelHint: "Stable numbered releases only",
      betaChannelHint: "Lettered beta builds and new stable releases",
      updateChannelChanged: "The {channel} channel is selected. Check for updates again.",
      rollbackTitle: "Roll back version",
      rollbackVersion: "Available previous releases",
      rollbackEmpty: "Check for updates first",
      rollbackInstall: "Install selected version",
      rollbackInstallingButton: "Rolling back…",
      rollbackDownloading: "Downloading and restoring version {version}…",
      rollbackConfirm: "Install previous version {version}? Current panel files will be replaced with a backup safeguard. The panel reloads automatically afterwards.",
      rollbackInstalled: "Rolled back to version {version}.",
      rollbackFailed: "Could not roll back: {error}",
      updateFound: "Version {version} is available. Click the green button to install it.",
      updateDownloading: "Downloading and installing version {version}…",
      updateInstalled: "Version {version} is installed.",
      panelRestarting: "Ready: version {version}. Reloading the panel…",
      updateCheckFailed: "Could not check for updates: {error}",
      updateFailed: "Could not install the update: {error}",
      updateUpdaterMissing: "Updater module not found. Reinstall the panel with install-dev.bat.",
      updateError_network: "Could not reach GitHub. Check your connection and try again later.",
      updateError_rate_limited: "GitHub has temporarily limited update checks. Try again later.",
      updateError_invalid_response: "GitHub returned an invalid response.",
      updateError_invalid_package: "The update package failed validation.",
      updateError_no_releases: "No releases are available in the selected channel yet.",
      updateError_install_failed: "Installation failed. Changed files were restored from the backup.",
      updateError_unknown: "{detail}",
      localTracking: "Local tracking",
      openInAE: "Open the panel via Window → Extensions → AI Point Tracker in After Effects.",
      hostUnavailable: "The panel must be opened in After Effects.",
      hostUnexpected: "After Effects returned an unexpected response: {response}",
      refreshing: "Loading the selected layer from After Effects…",
      sourceMeta: "{width}×{height} · {fps} fps · range {min}–{max} · {count} frames",
      videoLoaded: "Video loaded. Move to the desired frame and click the object.",
      previewPreparing: "Preparing the preview with FFmpeg…",
      previewFallback: "The CEP player cannot decode this codec. Automatically preparing an FFmpeg preview…",
      previewProgress: "Preview conversion: {percent}%",
      mediaBackendMissing: "backend/media.py was not found. Reinstall the panel.",
      mediaError_ffmpeg_not_found: "FFmpeg was not found. Set its path under Custom paths or install imageio-ffmpeg.",
      mediaError_source_missing: "The first sequence frame or source file is unavailable.",
      mediaError_invalid_source: "Invalid source dimensions, frame rate, or range.",
      mediaError_decode_failed: "FFmpeg could not decode the source. Check the codec and sequence integrity.",
      mediaError_preview_failed: "Could not prepare the preview with FFmpeg.",
      dependenciesMissing: "The runtime or its dependencies are missing. Run install.bat from the AI Point Tracker installation package, then restart After Effects.",
      pointCoordinates: "x {x} · y {y} · source frame {frame}",
      pointSet: "Point set. You can start tracking.",
      objectsTitle: "Objects and points",
      noPointsYet: "Add points on the video",
      deleteObject: "Delete object",
      addPointMode: "Add point",
      adjustMode: "Adjust track",
      mergeObjects: "Merge",
      mergeHint: "Select objects with “In group”",
      addModeHint: "Click the video to add a new point.",
      adjustModeHint: "Adjusting “{name}”: click the video at frame {frame} to move the point.",
      objectName: "Object {number}",
      anchorAdded: "Anchor added to “{name}” at frame {frame}. Jump to another frame and click to add the next one.",
      addTargetHint: "Click adds an anchor to “{name}” (frame {frame}). Click across different frames. Reset via Add point.",
      objectModeTitle: "How points inside this object work together",
      modeChain: "Temporal chain",
      modeTransform: "Markers: Position / Rotation / Scale",
      modeChainHint: "Points at different frames are anchors of one object. Segments between anchors are computed in order.",
      modeTransformHint: "Markers tracked simultaneously on one rigid object — rotation and scale can be computed.",
      addPointToObject: "+ Point",
      addPointToObjectTitle: "Add points by clicking video directly into this object as anchor frames",
      chainSegmentProgress: "Chain: computing segment {current} of {total}",
      adjustPointAction: "Edit",
      adjustPointActionTitle: "Edit this specific point / anchor",
      adjustPointHint: "Editing “{name}” · selected point anchor frame {anchorFrame}. Click at frame {frame} to set a manual correction.",
      pointColorTitle: "Trajectory color of this point / segment — click to choose a color",
      diagOccShort: "Occ {count}",
      diagOccTitle: "Occluded frames: {count}. Click to jump to the first one (frame {frame})",
      diagJumpShort: "Jump {count}",
      diagJumpTitle: "Jumps: {count}. Click to jump to the first jump (frame {frame})",
      diagManualShort: "Edit {count}",
      diagManualTitle: "Manual edits: {count}. Click to jump to the first one (frame {frame})",
      diagOkShort: "OK",
      pointAdded: "Point added at frame {frame}. Add more or start tracking.",
      pointRemoved: "Point removed with the right mouse button.",
      codecChecking: "Checking the video codec…",
      codecAutoFallback: "{codec} cannot be decoded directly by the CEP player. Automatically preparing a compatible FFmpeg preview…",
      videoLoading: "Loading video and checking the first frame…",
      decodingPrompt: "Checking first-frame decoding…<br>If the codec is unsupported, the FFmpeg preview will start automatically.",
      pointsSummary: "Points: {points} · objects: {groups}",
      groupEnabled: "Enable or disable object",
      pointEnabled: "Enable or disable point",
      colorTitle: "Change object color",
      groupNameTitle: "Object name",
      deleteGroup: "Delete object and its points",
      deletePoint: "Delete point",
      pointsCount: "Points: {count}",
      memberCoordinates: "F {frame} · {x}, {y}",
      resultFrames: "Track: {count} frames",
      noResultShort: "Not tracked",
      jumpShort: "Frame",
      jumpToQuery: "Jump to point query frame",
      retrackObject: "Track object",
      adjustObject: "Adjust",
      finishAdjust: "Done",
      mergeSelected: "Select object for merging",
      mergeShort: "In group",
      groupsMerged: "Merged {count} objects. Points in the combined object: {points}.",
      manualPointAdjusted: "Position adjusted at frame {frame}. The frame is marked as a manual edit.",
      showTrajectories: "Trajectories",
      prevProblem: "← Earlier",
      nextProblem: "Later →",
      problemLegendOccluded: "Occl.",
      problemLegendJump: "Jump",
      manualLegend: "Edit",
      noProblems: "No problem frames",
      problemSummary: "Issues: {count} · occl.: {occluded} · jumps: {jumps} · edits: {manual}",
      applyObjects: "Create Nulls ({count})",
      noTrackablePoints: "Add or enable at least one point.",
      trackingGroup: "Starting batch {current} of {total} ({count} points)…",
      trackingMultipleComplete: "Done: {objects} objects, {points} points. Review the trajectories in the preview.",
      applyNoResults: "No tracked trajectories are available for Null creation.",
      nullsComplete: "Nulls created: {count}. Total Position keys: {keyframes}.",
      nullsCompleteOccluded: "Nulls created: {count}. Total Position keys: {keyframes}. Occluded frames skipped: {occluded}.",
      stopping: "Stopping the Python process…",
      nodeUnavailable: "Node.js is unavailable in CEP. Check --enable-nodejs in manifest.xml.",
      cepPathMissing: "CEP path unavailable",
      backendMissing: "Backend not found. Reinstall the panel with install-dev.bat. Checked: {paths}",
      initializing: "Initializing the model… The first run may take 20–60 seconds.",
      pythonLaunchError: "Could not start Python: {error}",
      videoPrepared: "Video ready. Initializing the model…",
      directionBackward: "backward",
      directionForward: "forward",
      progress: "Tracking {direction}: source frame {frame} · {current} / {total}",
      pythonNotStarted: "Python did not start: {error}. Check Custom paths or run install.bat.",
      cancelled: "Tracking cancelled.",
      pythonExitCode: "Python exited with code {code}",
      emptyResult: "Empty tracking result",
      trackingComplete: "Done: {count} frames. You can now create the Null.",
      resultReadError: "Could not read the result: {error}",
      applying: "Creating a Null and Position keyframes in After Effects…",
      nullComplete: "Null “{name}”: {count} Position keyframes.",
      nullCompleteWithOccluded: "Null “{name}”: {count} Position keyframes. Skipped occluded frames: {occluded}.",
      occludedSuffix: " Skipped occluded frames: {count}.",
      settingsSaved: "Settings saved.",
      decodeErrorPrompt: "Could not prepare the preview.<br>Check FFmpeg and the source file.",
      decodeError: "The source format is not supported by the CEP video preview."
    }
  };

  var releaseNotes = {
    "1.0.10": {
      ru: [
        "Стабильный выпуск 1.0.10: адаптивная двухколоночная раскладка — слева превью и сервисные блоки, справа объекты и кнопки трека; список объектов скроллится внутри карточки.",
        "Точки и объекты: цепочка опор на разных кадрах без центроида, «+ Точка» внутри объекта, несколько объектов с отдельными Null и удаление точки правым кликом.",
        "Ручная правка и досчёт со склейкой вперёд или назад без перезаписи остального трека, отмена досчёта и цветные сегменты с выбором цвета точки на лету.",
        "Диагностика и форматы: бейджи «Оккл / Скач / Прав» с переходом к кадру по клику, история в окне «Что нового», поддержка HEVC и 10-bit MP4 (Seedance) через FFmpeg.",
        "Возможны баги интерфейса новой раскладки на отдельных рабочих станциях; Rotation / Scale пока экспериментальный режим. Первые 1–2 кадра трека могут слегка дрожать."
      ],
      en: [
        "Stable 1.0.10 release: adaptive two-column layout — preview and service blocks on the left, objects and tracking buttons on the right, with an internally scrolling object list.",
        "Points and objects: temporal anchor chains without a centroid, '+ Point' inside an object, multiple objects with separate Nulls, and right-click point deletion.",
        "Manual edits and stitched partial retrack forward or backward without overwriting the rest of the track, retrack undo, and colored segments with live point color swatches.",
        "Diagnostics and formats: clickable 'Occl / Jump / Edit' badges jumping to the issue frame, What's new history, and HEVC / 10-bit MP4 (Seedance) support via FFmpeg.",
        "The new layout may have UI bugs on some workstations; Rotation / Scale remains experimental. The first 1–2 track frames can slightly jitter."
      ]
    },
    "1.0.10b": {
      ru: [
        "Новая адаптивная раскладка панели: при ширине окна от 900 px превью и настройки слева, а объекты и кнопки трека всегда на виду справа.",
        "Список объектов скроллится внутри своей карточки, поэтому при большом числе точек панель больше не растягивается бесконечно вниз.",
        "Превью в широком режиме стало крупнее; кнопка «Обновить футаж» стоит в одной строке с транспортом; в нижнем блоке обновления, откат и настройки собраны компактно.",
        "Единые скругления карточек, кнопок и переключателей; на узкой панели (<900 px) сохраняется прежний вертикальный порядок блоков.",
        "Возможны баги интерфейса: новая раскладка проверена локально, но ещё не обкатана на удалённых рабочих станциях — пишите о любых странностях."
      ],
      en: [
        "New adaptive panel layout: from 900 px window width, preview and settings stay on the left while objects and tracking buttons stay in reach on the right.",
        "The object list scrolls inside its card, so many points no longer stretch the panel endlessly downward.",
        "Larger preview in wide mode; the green Refresh footage button sits on the same row as transport; updates, rollback, and settings are grouped compactly at the bottom.",
        "Unified corner radii for cards, buttons, and switches; narrow panels (<900 px) keep the previous vertical block order.",
        "Possible UI bugs: the new layout was tested locally but not yet across remote workstations — please report any quirks."
      ]
    },
    "1.0.10a": {
      ru: [
        "Цепочка точек: опоры на разных кадрах склеиваются в один трек без центроида; «+ Точка» добавляет опору прямо в существующий объект.",
        "Досчёт со склейкой: ручная правка позиции и пересчёт вперёд или назад сохраняют остальной трек и все правки; есть кнопка «Отменить».",
        "Цвета и диагностика: участки цепочки и маркеры окрашены в цвет своих точек, свотч меняет цвет на лету, а бейджи «Оккл / Скач / Прав» ведут к первому проблемному кадру.",
        "Исправлены подсчёты после досчёта: бейджи и строка «Проблем…» считаются по тому же итоговому треку, что виден на превью.",
        "Известные моменты беты: возможно подрагивание первых 1–2 кадров трека; Rotation / Scale — экспериментальный режим."
      ],
      en: [
        "Temporal chain: anchors on different frames stitch into one trajectory without a centroid; '+ Point' adds an anchor directly into an existing object.",
        "Partial retrack with stitching: adjust a position manually and retrack forward or backward while keeping the rest of the track and manual edits, with an Undo button.",
        "Colors and diagnostics: chain segments and marker paths take their owning point's color with instant swatch preview, and 'Occl / Jump / Edit' badges jump to the first issue frame.",
        "Fixed post-retrack counters: badges and the problem summary are computed from the same final track shown in the preview.",
        "Beta caveats: the first 1–2 track frames may jitter; Rotation / Scale is experimental."
      ]
    },
    "1.0.9c": {
      ru: [
        "Несколько точек и объектов за один раз: отслеживайте несколько точек вместе и получайте отдельный Null для каждого объекта.",
        "У объектов есть цвета, названия, отключение, повторный трек и объединение; правый клик по маркеру удаляет точку.",
        "Предпросмотр трека: траектории, маркеры окклюзий и скачков, навигация по проблемам и ручная правка позиции на кадре.",
        "Поддержаны HEVC и 10-bit MP4 (в том числе Seedance) через автоматическое FFmpeg-превью; нумерация объектов исправлена.",
        "После обновления или отката панель полностью закрывается и открывается заново — перезагружаются и интерфейс, и JSX."
      ],
      en: [
        "Multiple points and objects at once: track several points together and get a separate Null for each object.",
        "Objects have colors, names, toggles, retracking, and merging; right-click a marker to delete its point.",
        "Track preview: trajectories, occlusion and jump markers, problem navigation, and manual position edits per frame.",
        "HEVC and 10-bit MP4 (including Seedance) supported via automatic FFmpeg preview; object numbering fixed.",
        "After update or rollback the panel fully closes and reopens, reloading both the UI and JSX."
      ]
    },
    "1.0.9b": {
      ru: [
        "После установки обновления панель автоматически перезагружает сама себя — перезапуск After Effects больше не нужен.",
        "После перезагрузки окно «Что нового» открывается один раз уже в новой версии и показывает её изменения.",
        "Откат также автоматически перезагружает панель, но не открывает окно изменений принудительно.",
        "Сохранены перенесённая кнопка «Обновить футаж», каналы Main/Beta и отдельная кнопка «Что нового»."
      ],
      en: [
        "After an update is installed, the panel reloads itself automatically — restarting After Effects is no longer needed.",
        "After reload, What's new opens once inside the new version and shows its changes.",
        "Rollback also reloads the panel automatically, without forcing the What's new dialog.",
        "The moved Refresh footage button, Main/Beta channels, and manual What's new button remain included."
      ]
    },
    "1.0.9a": {
      ru: [
        "Кнопка «Обновить футаж» перенесена из шапки под точку отслеживания — прямо над выбором направления.",
        "После обновления панель один раз открывает окно с описанием новой версии.",
        "Рядом с блоком обновлений добавлена отдельная кнопка «Что нового» для повторного просмотра изменений.",
        "Описания версий доступны на русском и английском языках и работают локально, без обращения к GitHub."
      ],
      en: [
        "The Refresh footage button has moved from the header below the tracking point, right above direction selection.",
        "After an update, the panel opens the new version's release notes once.",
        "A separate What's new button next to Updates lets you review the changes again at any time.",
        "Version summaries are available in Russian and English and work locally without contacting GitHub."
      ]
    },
    "1.0.8": {
      ru: [
        "Стабильный выпуск обновлённого интерфейса на React + Motion с плавными анимациями и поддержкой reduced motion.",
        "Каналы обновлений Main и Beta с раздельными стабильными и бета-версиями.",
        "Подтверждённый откат на предыдущие версии и проверка обновлений через GitHub Releases."
      ],
      en: [
        "Stable release of the redesigned React + Motion interface with subtle motion and reduced-motion support.",
        "Separate Main and Beta update channels for stable and pre-release versions.",
        "Confirmed rollback to earlier versions and update checks via GitHub Releases."
      ]
    },
    "1.0.7": {
      ru: [
        "Полный автоматический установщик с собственным Python 3.12 и venv — пользователю не нужно настраивать Python вручную.",
        "Установка и проверка PyTorch с CUDA 12.8 (install-cuda.bat) для работы на NVIDIA GPU.",
        "Сохранение пользовательских настроек и кастомных путей; стабильный запуск на удалённых машинах."
      ],
      en: [
        "Complete automatic installer with its own Python 3.12 and venv — no manual Python setup required.",
        "Install and verification of PyTorch with CUDA 12.8 (install-cuda.bat) for NVIDIA GPUs.",
        "Panel settings and custom paths survive updates; reliable remote-machine setup."
      ]
    },
    "1.0.6": {
      ru: [
        "Улучшенный поиск Python и автоматическое восстановление неполного окружения.",
        "Структурированные ошибки проверки зависимостей и понятные подсказки для install.bat.",
        "Исправлена проверка Python при установке через venv."
      ],
      en: [
        "Improved Python discovery and automatic repair of incomplete environments.",
        "Structured dependency-check errors with clear install.bat guidance.",
        "Fixed Python detection for venv-based installations."
      ]
    },
    "1.0.5": {
      ru: [
        "Первый автоматический установщик окружения: создание venv и установка зависимостей одной кнопкой/скриптом.",
        "Проверка полноты runtime внутри панели и понятное сообщение при отсутствии зависимостей."
      ],
      en: [
        "First automatic environment installer: creates venv and installs dependencies automatically.",
        "Runtime completeness check inside the panel and clear messaging when dependencies are missing."
      ]
    },
    "1.0.4": {
      ru: [
        "Поддержка EXR/PNG/TIFF-секвенций и видеофайлов через FFmpeg-превью: панель больше не ограничена форматами Chromium.",
        "HEVC-fallback для MP4/MOV с неподдерживаемыми профилями H.264 и HEVC.",
        "Распознавание диапазонов кадров в именах секвенций вида frame_[00000-00032].exr."
      ],
      en: [
        "EXR/PNG/TIFF sequence and FFmpeg-backed preview support for formats Chromium cannot play natively.",
        "Automatic HEVC fallback for MP4/MOV clips with unsupported H.264/HEVC profiles.",
        "Frame-range recognition in sequence names such as frame_[00000-00032].exr."
      ]
    }
  };

  var releaseDates = {
    "1.0.10": "2026-12-26",
    "1.0.10b": "2026-12-26",
    "1.0.10a": "2026-12-26",
    "1.0.9c": "2026-12-25",
    "1.0.9b": "2026-12-25",
    "1.0.9a": "2026-12-25",
    "1.0.8": "2026-12-25",
    "1.0.7": "2026-12-24",
    "1.0.6": "2026-12-24",
    "1.0.5": "2026-12-24",
    "1.0.4": "2026-12-24"
  };

  function versionOrder(version) {
    var match = String(version).match(/^(\d+)\.(\d+)\.(\d+)([a-z]?)$/);
    if (!match) return [0, 0, 0, 0];
    return [Number(match[1]), Number(match[2]), Number(match[3]), match[4] ? match[4].charCodeAt(0) - 96 : 1000];
  }

  function compareVersionsDesc(a, b) {
    var left = versionOrder(a);
    var right = versionOrder(b);
    for (var i = 0; i < left.length; i++) {
      if (left[i] !== right[i]) return right[i] - left[i];
    }
    return 0;
  }

  function t(language, key, params) {
    var table = messages[language] || messages.ru;
    var template = table[key] || messages.en[key] || key;
    params = params || {};
    return template.replace(/\{([A-Za-z0-9_]+)\}/g, function (match, name) {
      return params[name] !== undefined ? String(params[name]) : match;
    });
  }

  global.AIPT_I18N = {
    t: t,
    notes: function (language, version) {
      var entry = releaseNotes[version];
      if (!entry) return [];
      return (entry[language] || entry.ru || []).slice();
    },
    history: function (language, currentVersion) {
      var versions = Object.keys(releaseNotes).filter(function (version) {
        return version !== currentVersion;
      }).sort(compareVersionsDesc);
      return versions.map(function (version) {
        var entry = releaseNotes[version];
        return {
          version: version,
          date: releaseDates[version] || "",
          items: (entry[language] || entry.ru || []).slice()
        };
      });
    },
    has: function (language, key) {
      return !!messages[language] && Object.prototype.hasOwnProperty.call(messages[language], key);
    }
  };
}(window));
