import React, { useEffect, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { AnimatePresence, MotionConfig, motion } from "motion/react";

const icons = {
  refresh: "M19 7v4h-4M5 17v-4h4M6.1 8.1A7 7 0 0 1 18.7 9M5.3 15A7 7 0 0 0 17.9 15.9",
  play: "M8 5l11 7-11 7z",
  pause: "M8 5v14M16 5v14",
  target: "M12 2v4M12 18v4M2 12h4M18 12h4M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z",
  backward: "M15 6l-6 6 6 6",
  both: "M9 6l-6 6 6 6M15 6l6 6-6 6M3 12h18",
  forward: "M9 6l6 6-6 6",
  track: "M12 2v3M12 19v3M2 12h3M19 12h3M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10z",
  null: "M4 4h16v16H4zM4 4l16 16M20 4L4 20",
  update: "M12 3v12M7 10l5 5 5-5M5 20h14",
  rollback: "M9 7H4v5M4.5 12a8 8 0 1 0 2-5.5M12 8v5l3 2",
  settings: "M4 7h16M4 17h16M8 4v6M16 14v6",
  check: "M5 12l4 4L19 6",
  error: "M12 8v5M12 17h.01M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z",
  info: "M12 11v6M12 7h.01M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z",
  close: "M6 6l12 12M18 6L6 18"
};

function Icon({ name, className = "" }) {
  return (
    <svg className={`icon ${className}`} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={icons[name]} />
    </svg>
  );
}

function createUIStore() {
  let state = {
    message: { text: "", type: "", revision: 0 },
    progress: { percent: 0, visible: false, indeterminate: false, eta: "", revision: 0 },
    whatsNew: { visible: false, version: "", title: "", subtitle: "", closeLabel: "", doneLabel: "", items: [], history: [], historyTitle: "", currentLabel: "", revision: 0 }
  };
  const listeners = new Set();
  function notify() { listeners.forEach((listener) => listener()); }
  return {
    getState: () => state,
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    setMessage(text, type) {
      state = { ...state, message: {
        text: String(text || ""), type: type || "", revision: state.message.revision + 1
      }};
      notify();
    },
    setProgress(percent, visible, indeterminate, etaText) {
      const value = Math.max(0, Math.min(100, Number(percent) || 0));
      state = { ...state, progress: {
        percent: value, visible: visible !== false, indeterminate: !!indeterminate,
        eta: visible !== false && typeof etaText === "string" ? etaText : "",
        revision: state.progress.revision + 1
      }};
      notify();
    },
    showWhatsNew(content) {
      state = { ...state, whatsNew: {
        ...content, visible: true, revision: state.whatsNew.revision + 1
      }};
      notify();
    },
    hideWhatsNew() {
      state = { ...state, whatsNew: { ...state.whatsNew, visible: false } };
      notify();
    }
  };
}

function useUIState() {
  const store = window.AIPT_UI;
  return useSyncExternalStore(store.subscribe, store.getState, store.getState);
}

function StatusMessage() {
  const { message } = useUIState();
  const iconName = message.type === "success" ? "check" : message.type === "error" ? "error" : "info";
  return (
    <div id="message" className={`message${message.type ? ` is-${message.type}` : ""}`}
      role="status" aria-live="polite" aria-atomic="true">
      <AnimatePresence mode="wait" initial={false}>
        <motion.span className="message-icon" key={message.type || "neutral"}
          initial={{ opacity: 0, scale: 0.75 }} animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.85 }} transition={{ duration: 0.16 }}>
          <Icon name={iconName} />
        </motion.span>
      </AnimatePresence>
      <span className="message-text">{message.text}</span>
    </div>
  );
}

function TrackingProgress() {
  const { progress } = useUIState();
  return (
    <AnimatePresence initial={false}>
      {progress.visible && (
        <motion.div className={`progress-wrap is-visible${progress.indeterminate ? " is-indeterminate" : ""}`}
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }} role="progressbar" aria-valuemin={0} aria-valuemax={100}
          aria-valuenow={progress.indeterminate ? undefined : Math.round(progress.percent)}>
          <div className="progress-track">
            <motion.div id="progressBar" className="progress-bar"
              initial={false}
              animate={progress.indeterminate ? { scaleX: [0.3, 0.8, 0.3], opacity: [0.45, 1, 0.45] } :
                { scaleX: progress.percent / 100, opacity: 1 }}
              transition={progress.indeterminate ? { duration: 1.4, repeat: Infinity, ease: "easeInOut" } :
                { duration: 0.18, ease: "easeOut" }} />
          </div>
          <span id="progressLabel">{progress.indeterminate ? "…" : `${Math.round(progress.percent)}%`}</span>
          <span id="etaLabel" className="eta-label">{progress.eta || ""}</span>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function WhatsNewDialog() {
  const { whatsNew } = useUIState();
  const close = () => window.AIPT_UI.hideWhatsNew();

  useEffect(() => {
    if (!whatsNew.visible) return undefined;
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const dialog = document.getElementById("whatsNewDialog");
    const initialButton = document.getElementById("whatsNewDoneButton");
    if (initialButton) initialButton.focus();

    function handleKeyDown(event) {
      if (event.key === "Escape") {
        event.preventDefault();
        close();
        return;
      }
      if (event.key !== "Tab" || !dialog) return;
      const focusable = Array.prototype.slice.call(dialog.querySelectorAll("button"));
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
      if (previousFocus && typeof previousFocus.focus === "function") previousFocus.focus();
    };
  }, [whatsNew.visible]);

  return (
    <AnimatePresence initial={false}>
      {whatsNew.visible && (
        <motion.div className="whats-new-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }}
          exit={{ opacity: 0 }} transition={{ duration: 0.16 }}
          onClick={(event) => { if (event.target === event.currentTarget) close(); }}>
          <motion.div id="whatsNewDialog" className="whats-new-dialog" role="dialog" aria-modal="true"
            aria-labelledby="whatsNewTitle" aria-describedby="whatsNewSubtitle"
            initial={{ opacity: 0, y: 10, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.985 }} transition={{ duration: 0.2, ease: "easeOut" }}>
            <div className="whats-new-header">
              <span className="whats-new-badge"><Icon name="info" /></span>
              <div>
                <h2 id="whatsNewTitle">{whatsNew.title}</h2>
                <p id="whatsNewSubtitle">{whatsNew.subtitle}</p>
              </div>
              <button id="whatsNewCloseButton" className="whats-new-close" type="button"
                aria-label={whatsNew.closeLabel} title={whatsNew.closeLabel} onClick={close}>
                <Icon name="close" />
              </button>
            </div>
            <div className="whats-new-body">
              <section className="whats-new-current" aria-label={whatsNew.currentLabel || whatsNew.version}>
                <div className="whats-new-version-row">
                  <span className="whats-new-version-pill">v{whatsNew.version}</span>
                  {whatsNew.currentLabel && <span className="whats-new-current-tag">{whatsNew.currentLabel}</span>}
                </div>
                <ul className="whats-new-list">
                  {whatsNew.items.map((item, index) => <li key={index}>{item}</li>)}
                </ul>
              </section>
              {whatsNew.history && whatsNew.history.length > 0 && (
                <div className="whats-new-history">
                  {whatsNew.historyTitle && <h3 className="whats-new-history-title">{whatsNew.historyTitle}</h3>}
                  {whatsNew.history.map((entry) => (
                    <details key={entry.version} className="whats-new-release">
                      <summary>
                        <span className="whats-new-release-version">v{entry.version}</span>
                        {entry.date && <span className="whats-new-release-date">{entry.date}</span>}
                      </summary>
                      <ul className="whats-new-list">
                        {entry.items.map((item, index) => <li key={index}>{item}</li>)}
                      </ul>
                    </details>
                  ))}
                </div>
              )}
            </div>
            <button id="whatsNewDoneButton" className="whats-new-done" type="button" onClick={close}>
              {whatsNew.doneLabel}
            </button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function App() {
  return (
    <MotionConfig reducedMotion="user">
      <main className="panel">
        <header className="app-header">
          <div className="brand">
            <span className="brand-mark"><Icon name="target" /></span>
            <div>
              <div className="brand-title-row">
                <h1>OpenTrack</h1>
                <a href="https://t.me/amisarik" target="_blank" rel="noopener noreferrer" className="brand-author is-link" id="brandAuthorLink" title="Telegram — amisarik">by anikmua</a>
              </div>
              <div className="product-meta">TAPNext++ · AFTER EFFECTS</div>
            </div>
          </div>
          <div className="header-actions">
            <div className="language-switch" role="group" aria-label="Language / Язык">
              <motion.button whileTap={{ scale: 0.92 }} type="button" data-language="ru" className="is-active">RU</motion.button>
              <motion.button whileTap={{ scale: 0.92 }} type="button" data-language="en">EN</motion.button>
            </div>
          </div>
        </header>

        <div className="workspace-grid">
          <div className="layout-col layout-col-left">
            <section className="source-card" aria-label="Source">
              <div className="source-heading">
                <span id="sourceStatus" className="status-dot" aria-hidden="true"></span>
                <div className="source-text">
                  <strong id="layerName" data-i18n="noLayer">Видеослой не выбран</strong>
                  <span id="compName" data-i18n="selectLayer">Выделите слой в активной композиции</span>
                </div>
              </div>
              <div id="sourceMeta" className="source-meta" data-i18n="sourceMetaEmpty">Размер и частота кадров появятся здесь</div>
              <div className="navigation-hint" data-i18n="navigationHint">Колесико — zoom · средняя кнопка — сдвиг · клик — точка</div>
            </section>

            <section id="viewerSection" className="viewer-section" aria-label="Preview">
              <div id="videoStage" className="video-stage is-empty">
                <video id="video" preload="auto" playsInline></video>
                <canvas id="overlay"></canvas>
                <button id="resetZoomButton" className="zoom-reset" type="button" data-i18n-title="zoomTitle"
                  title="Колесико мыши — масштаб. Нажмите, чтобы сбросить.">100%</button>
                <div id="emptyState" className="empty-state">
                  <span className="empty-icon"><Icon name="target" /></span>
                  <span data-i18n-html="emptyPrompt">Откройте композицию<br />и выделите видеослой</span>
                </div>
              </div>
              <div className="transport-and-refresh">
                <motion.button whileTap={{ scale: 0.985 }} id="refreshButton" className="refresh-footage-button" type="button"
                  data-i18n-title="refreshTitle" data-i18n-aria="refreshTitle" title="Получить выбранный видеослой" aria-label="Получить выбранный видеослой">
                  <Icon name="refresh" /><span data-i18n="refreshFootage">Обновить футаж</span>
                </motion.button>
                <div className="transport">
                  <button id="playButton" className="transport-button play-button" type="button"
                    data-i18n-title="playPause" data-i18n-aria="playPause" title="Воспроизведение / пауза" aria-label="Воспроизведение / пауза" aria-pressed="false" disabled>
                    <Icon name="play" className="play-icon" /><Icon name="pause" className="pause-icon" />
                  </button>
                  <button id="previousButton" className="transport-button" type="button" data-i18n-title="previousFrame"
                    data-i18n-aria="previousFrame" title="Предыдущий кадр" aria-label="Предыдущий кадр" disabled>−1</button>
                  <button id="nextButton" className="transport-button" type="button" data-i18n-title="nextFrame"
                    data-i18n-aria="nextFrame" title="Следующий кадр" aria-label="Следующий кадр" disabled>+1</button>
                  <span id="timeLabel" className="time-label">00:00:00</span>
                </div>
              </div>
              <input id="frameSlider" className="frame-slider" type="range" min="0" max="0" defaultValue="0" step="1" disabled
                data-i18n-aria="frameTimeline" aria-label="Кадры видео" />
              <div className="frame-row">
                <span><span data-i18n="frame">Кадр</span> <strong id="frameLabel">—</strong></span>
              </div>
              <div className="viewer-diagnostics">
                <div className="preview-diagnostics">
                  <label className="path-toggle"><input id="showPathsCheckbox" type="checkbox" defaultChecked /><span data-i18n="showTrajectories">Траектории</span></label>
                  <div className="problem-navigation">
                    <button id="previousProblemButton" type="button" data-i18n="prevProblem" disabled>Предыдущая</button>
                    <button id="nextProblemButton" type="button" data-i18n="nextProblem" disabled>Следующая</button>
                  </div>
                </div>
                <div className="diagnostic-meta">
                  <span id="problemSummary">Проблемных кадров нет</span>
                  <div className="diagnostic-legend">
                    <button id="legendOccludedButton" className="legend-chip legend-occluded" type="button" disabled>Оккл 0</button>
                    <button id="legendJumpButton" className="legend-chip legend-jump" type="button" disabled>Скач 0</button>
                    <button id="legendManualButton" className="legend-chip legend-manual" type="button" disabled>Прав 0</button>
                  </div>
                </div>
              </div>
            </section>

            <div className="service-area">
              <div className="service-left">
                <section className="update-section" aria-label="Updates">
                  <div className="update-heading">
                    <div className="update-title-group">
                      <span className="section-label" data-i18n="updates">Обновления</span>
                      <motion.button whileTap={{ scale: 0.96 }} id="whatsNewButton" className="whats-new-button" type="button"
                        data-i18n="whatsNew">Что нового</motion.button>
                    </div>
                  </div>
                  <div id="updateChannelHint" className="channel-hint" data-i18n="mainChannelHint">Только стабильные номерные версии</div>
                  <div className="update-controls-row">
                    <motion.button whileTap={{ scale: 0.99 }} id="updateButton" className="update-button" type="button">
                      <Icon name="update" /><span id="updateButtonLabel" data-i18n="updateCheck">Проверить обновление</span>
                    </motion.button>
                    <div className="channel-switch" role="group" data-i18n-aria="updateChannel" aria-label="Канал обновлений">
                      <motion.button whileTap={{ scale: 0.94 }} type="button" data-update-channel="main" className="is-active" aria-pressed="true">Main</motion.button>
                      <motion.button whileTap={{ scale: 0.94 }} type="button" data-update-channel="beta" aria-pressed="false">Beta</motion.button>
                    </div>
                  </div>
                </section>
              </div>
              <div className="service-right">
                <details id="rollbackDetails" className="rollback-panel">
                  <summary data-i18n="rollbackTitle">Откатить версию</summary>
                  <div className="rollback-content">
                    <label>
                      <span data-i18n="rollbackVersion">Доступные предыдущие версии</span>
                      <select id="rollbackVersion" disabled>
                        <option data-i18n="rollbackEmpty">Сначала проверьте обновления</option>
                      </select>
                    </label>
                    <button id="rollbackButton" className="rollback-button" type="button" data-i18n="rollbackInstall" disabled>
                      Установить выбранную версию
                    </button>
                  </div>
                </details>

                <details className="settings">
                  <summary><Icon name="settings" /><span data-i18n="engineSettings">Настройки движка</span></summary>
                  <div className="settings-grid">
                    <label>
                      <span data-i18n="modelResolution">Разрешение модели</span>
                      <select id="resolution" defaultValue="512">
                        <option value="512" data-i18n="resolutionAccurate">512 — точнее</option>
                        <option value="256" data-i18n="resolutionFast">256 — быстрее</option>
                      </select>
                    </label>
                    <label>
                      <span data-i18n="device">Устройство</span>
                      <select id="device" defaultValue="auto">
                        <option value="auto" data-i18n="auto">Авто</option>
                        <option value="cuda">CUDA</option>
                        <option value="cpu">CPU</option>
                      </select>
                    </label>
                    <label className="frame-engine-field" data-i18n-title="frameEngineTitle" title="Источник кадров для модели: FFmpeg быстро читает видео, After Effects рендерит кадры в PNG с проектным цветом EXR и любыми кодеками AE">
                      <span data-i18n="frameEngine">Источник кадров</span>
                      <select id="frameEngine" defaultValue="ffmpeg">
                        <option value="ffmpeg" data-i18n="frameEngineFfmpeg">FFmpeg — быстро</option>
                        <option value="ae" data-i18n="frameEngineAe">After Effects — точный цвет</option>
                      </select>
                    </label>
                  </div>
                  <details className="custom-paths">
                    <summary data-i18n="customPaths">Кастомные пути</summary>
                    <label>
                      <span data-i18n="pythonAuto">Python (пусто — автоматически)</span>
                      <input id="pythonPath" type="text" spellCheck="false" placeholder="...\venv\Scripts\python.exe" />
                    </label>
                    <label>
                      <span data-i18n="checkpointAuto">Чекпоинт (пусто — автоматически)</span>
                      <input id="checkpointPath" type="text" spellCheck="false" placeholder="...\tapnextpp_512.ckpt" />
                    </label>
                    <label>
                      <span data-i18n="ffmpegAuto">FFmpeg (пусто — автоматически)</span>
                      <input id="ffmpegPath" type="text" spellCheck="false" placeholder="...\ffmpeg.exe" />
                    </label>
                  </details>
                  <button id="saveSettingsButton" className="text-button save-settings" type="button" data-i18n="saveSettings">Сохранить настройки</button>
                </details>
              </div>
            </div>
          </div>

          <div className="layout-col layout-col-right">
            <section className="point-card multi-point-card">
              <div className="points-header">
                <div className="point-icon"><Icon name="target" /></div>
                <div className="point-data">
                  <span className="field-caption" data-i18n="objectsTitle">Объекты и точки</span>
                  <strong id="pointLabel" data-i18n="noPointsYet">Добавьте точки на видео</strong>
                </div>
                <button id="clearPointButton" className="text-button" type="button" data-i18n="deleteObject" disabled>Удалить объект</button>
              </div>
              <div className="point-mode-actions">
                <button id="addPointModeButton" className="mode-button is-active" type="button" data-i18n="addPointMode">Добавить точку</button>
                <button id="adjustModeButton" className="mode-button" type="button" data-i18n="adjustMode">Править трек</button>
              </div>
              <div id="pointModeHint" className="point-mode-hint" data-i18n="addModeHint">Клик по видео добавляет новую точку.</div>
              <div id="partialTrackPanel" className="partial-track-panel" hidden>
                <div className="partial-track-caption" data-i18n="partialTrackCaption">Досчёт из текущей позиции точки со склейкой</div>
                <div className="partial-track-actions">
                  <button id="partialBackwardButton" className="partial-track-button" type="button" data-i18n="partialBackward" data-i18n-title="partialBackwardHint" disabled>← Назад</button>
                  <button id="partialForwardButton" className="partial-track-button" type="button" data-i18n="partialForward" data-i18n-title="partialForwardHint" disabled>Вперёд →</button>
                  <button id="undoPartialButton" className="partial-track-button is-undo" type="button" data-i18n="partialUndo" disabled>Отменить</button>
                </div>
              </div>
              <div id="scenePausePanel" className="scene-pause-panel" hidden>
                <div id="scenePauseCaption" className="scene-pause-caption"></div>
                <p className="scene-pause-hint" data-i18n="scenePauseHint">Кликните по объекту на новом плане, чтобы задать опору (или продолжите без клика).</p>
                <div className="scene-pause-actions">
                  <button id="scenePauseContinue" className="scene-pause-button is-continue" type="button" data-i18n="scenePauseContinue">Продолжить</button>
                  <button id="scenePauseSkip" className="scene-pause-button" type="button" data-i18n="scenePauseSkip">Без новых опор</button>
                  <button id="scenePauseCancel" className="scene-pause-button is-cancel" type="button" data-i18n="scenePauseCancel">Отменить</button>
                </div>
              </div>
              <div id="pointList" className="point-list"></div>
              <div className="merge-row">
                <button id="mergeGroupsButton" className="merge-button" type="button" data-i18n="mergeObjects" disabled>Объединить</button>
                <span data-i18n="mergeHint">Отметьте объекты для объединения</span>
              </div>
            </section>

            <section className="actions" aria-label="Tracking">
              <div className="quality-block">
                <div className="quality-caption" data-i18n="qualityPreset">Качество трека</div>
                <div className="quality-control" role="group" data-i18n-aria="qualityPreset" aria-label="Качество трека">
                  <button type="button" data-quality="256" aria-pressed="false" data-i18n-title="qualityFastTitle"
                    title="Модель 256: быстрее считает и меньше нагружает GPU"><span data-i18n="qualityFast">Быстро · 256</span></button>
                  <button type="button" data-quality="512" aria-pressed="true" className="is-active" data-i18n-title="qualityAccurateTitle"
                    title="Модель 512: максимальная точность, дольше считает"><span data-i18n="qualityAccurate">Точно · 512</span></button>
                </div>
              </div>
              <div className="direction-control" role="group" data-i18n-aria="trackingDirection" aria-label="Направление трекинга">
                <motion.button whileTap={{ scale: 0.97 }} type="button" data-direction="backward" aria-pressed="false">
                  <Icon name="backward" /><span data-i18n="backward">Назад</span>
                </motion.button>
                <motion.button whileTap={{ scale: 0.97 }} type="button" data-direction="both" className="is-active" aria-pressed="true">
                  <Icon name="both" /><span data-i18n="both">В обе стороны</span>
                </motion.button>
                <motion.button whileTap={{ scale: 0.97 }} type="button" data-direction="forward" aria-pressed="false">
                  <Icon name="forward" /><span data-i18n="forward">Вперёд</span>
                </motion.button>
              </div>
              <motion.button whileTap={{ scale: 0.99 }} id="trackButton" className="primary-button" type="button" disabled>
                <Icon name="track" /><span id="trackButtonLabel">Отследить в обе стороны</span>
              </motion.button>
              <TrackingProgress />
              <div className="null-offset-row" data-i18n-title="nullOffsetTitle" title="Смещение точки крепления Null в пикселях композиции">
                <span className="null-offset-caption" data-i18n="nullOffsetLabel">Смещение Null</span>
                <label className="null-offset-field"><span>X</span>
                  <input id="nullOffsetX" type="number" step="1" defaultValue="0" />
                </label>
                <label className="null-offset-field"><span>Y</span>
                  <input id="nullOffsetY" type="number" step="1" defaultValue="0" />
                </label>
              </div>
              <motion.button whileTap={{ scale: 0.99 }} id="applyButton" className="secondary-button" type="button" disabled>
                <span id="applyButtonLabel">Создать Null</span>
              </motion.button>
              <details className="smooth-panel" id="smoothPanel">
                <summary data-i18n="smoothTitle">Сгладить трек</summary>
                <div className="smooth-content">
                  <label className="smooth-radius-row">
                    <span data-i18n="smoothRadius">Окно сглаживания</span>
                    <input id="smoothRadius" type="range" min="1" max="30" step="1" defaultValue="5" />
                    <strong id="smoothRadiusLabel">5</strong>
                  </label>
                  <div className="smooth-props">
                    <label><input id="smoothPosition" type="checkbox" defaultChecked /><span>Position</span></label>
                    <label><input id="smoothRotation" type="checkbox" /><span>Rotation</span></label>
                    <label><input id="smoothScale" type="checkbox" /><span>Scale</span></label>
                  </div>
                  <label className="smooth-start-row">
                    <input id="smoothIncludeStart" type="checkbox" />
                    <span data-i18n="smoothIncludeStart">Сглаживать первые кадры</span>
                  </label>
                  <p className="smooth-hint" data-i18n="smoothHint">Ручные правки и опоры не сдвигаются. Результат сразу виден на превью и записывается через «Создать Null».</p>
                  <div className="smooth-actions">
                    <button id="smoothApplyButton" className="smooth-apply-button" type="button" data-i18n="smoothApply" disabled>Сгладить</button>
                    <button id="smoothUndoButton" className="smooth-undo-button" type="button" data-i18n="smoothUndo" disabled>Отменить</button>
                  </div>
                </div>
              </details>
              <details className="scene-panel" id="scenePanel">
                <summary data-i18n="sceneTitle">Монтажные склейки</summary>
                <div className="scene-content">
                  <label className="scene-field">
                    <span data-i18n="sceneModeLabel">Режим на склейке</span>
                    <select id="sceneMode" defaultValue="off">
                      <option value="off" data-i18n="sceneModeOff">Выключено — трек сквозным</option>
                      <option value="pause" data-i18n="sceneModePause">Пауза на склейке (ручная опора)</option>
                      <option value="auto" data-i18n="sceneModeAuto">Автопоиск по патчу</option>
                    </select>
                  </label>
                  <label className="scene-field">
                    <span data-i18n="sceneThresholdLabel">Чувствительность к склейкам</span>
                    <select id="sceneThreshold" defaultValue="normal">
                      <option value="normal" data-i18n="sceneThreshNormal">Обычная</option>
                      <option value="sensitive" data-i18n="sceneThreshSensitive">Высокая (ловит мягкие переходы)</option>
                      <option value="strict" data-i18n="sceneThreshStrict">Строгая (только явные склейки)</option>
                    </select>
                  </label>
                  <label className="scene-field scene-score-field">
                    <span data-i18n="patchScoreLabel">Мин. совпадение патча (0.2–0.9)</span>
                    <input id="patchMinScore" type="number" min="0.3" max="0.9" step="0.05" defaultValue="0.55" />
                  </label>
                  <div className="scene-scan-row">
                    <button id="sceneScanButton" className="scene-scan-button" type="button" data-i18n="sceneScanOnly" disabled>Найти склейки</button>
                    <span id="sceneScanSummary" className="scene-scan-summary"></span>
                  </div>
                  <div id="sceneCutChips" className="scene-cut-chips"></div>
                  <p className="scene-hint" data-i18n="sceneHint">Режимы склеек работают для объектов в режиме «Цепочка». При «Паузе» трек остановится перед каждым новым планом: поставьте опору кликом и нажмите «Продолжить». При «Автопоиске» опора ищется по патчу автоматически, а сомнительные места передаются вам.</p>
                </div>
              </details>
            </section>

            <StatusMessage />
          </div>
        </div>

        <footer><span data-i18n="localTracking">Локальный трекинг</span> · TAPNext++ · <span id="versionLabel">v1.0.13</span></footer>
      </main>
      <WhatsNewDialog />
    </MotionConfig>
  );
}

window.AIPT_UI = createUIStore();
const root = createRoot(document.getElementById("root"));
flushSync(() => root.render(<App />));
