import React, { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { createPortal, flushSync } from "react-dom";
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
  close: "M6 6l12 12M18 6L6 18",
  gear: "M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM19.4 15a1.7 1.7 0 0 0 .34 1.88l.06.06-2.83 2.83-.06-.06a1.7 1.7 0 0 0-1.88-.34 1.7 1.7 0 0 0-1.03 1.56V21h-4v-.09a1.7 1.7 0 0 0-1.11-1.56 1.7 1.7 0 0 0-1.88.34l-.06.06-2.83-2.83.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.55-1.03H3v-4h.05A1.7 1.7 0 0 0 4.6 8.95a1.7 1.7 0 0 0-.34-1.88l-.06-.06 2.83-2.83.06.06A1.7 1.7 0 0 0 8.97 4.6a1.7 1.7 0 0 0 1.03-1.55V3h4v.05a1.7 1.7 0 0 0 1.03 1.55 1.7 1.7 0 0 0 1.88-.34l.06-.06 2.83 2.83-.06.06a1.7 1.7 0 0 0-.34 1.88 1.7 1.7 0 0 0 1.55 1.03H21v4h-.05A1.7 1.7 0 0 0 19.4 15z",
  heart: "M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1L12 21l7.8-7.6 1-1a5.5 5.5 0 0 0 0-7.8z",
  lock: "M7 11V7a5 5 0 0 1 10 0v4M5 11h14v10H5z",
  overlay: "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
  expand: "M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7",
  back: "M19 12H5M12 19l-7-7 7-7",
  external: "M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14L21 3"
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
    updateStatus: { text: "", type: "", canRetry: false, retryLabel: "", busy: false, revision: 0 },
    progress: { percent: 0, visible: false, indeterminate: false, eta: "", overlay: false, title: "", detail: "", cancelLabel: "", revision: 0 },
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
    setUpdateStatus(text, type, canRetry, retryLabel, busy) {
      state = { ...state, updateStatus: {
        text: String(text || ""), type: type || "", canRetry: !!canRetry,
        retryLabel: String(retryLabel || "Повторить"), busy: !!busy,
        revision: state.updateStatus.revision + 1
      }};
      notify();
    },
    setProgress(percent, visible, indeterminate, etaText, extra) {
      const value = Math.max(0, Math.min(100, Number(percent) || 0));
      const show = visible !== false;
      state = { ...state, progress: {
        percent: value, visible: show, indeterminate: !!indeterminate,
        eta: show && typeof etaText === "string" ? etaText : "",
        overlay: show && !!(extra && extra.overlay !== false),
        title: show && extra && typeof extra.title === "string" ? extra.title : "",
        detail: show && extra && typeof extra.detail === "string" ? extra.detail : "",
        cancelLabel: show && extra && typeof extra.cancelLabel === "string" ? extra.cancelLabel : "",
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
    <div id="message" className={`message${message.type ? ` is-${message.type}` : ""}${message.text ? "" : " is-empty"}`}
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

function retryUpdateAction() {
  try {
    window.dispatchEvent(new Event("aipt:retry-update"));
  } catch (error) {
    const button = document.getElementById("updateButton");
    if (button && !button.disabled) button.click();
  }
}

function UpdateStatusBlock() {
  const { updateStatus } = useUIState();
  const iconName = updateStatus.type === "success" ? "check" : updateStatus.type === "error" ? "error" : "info";
  return (
    <AnimatePresence initial={false}>
      {updateStatus.text && (
        <motion.div id="updateStatusBox" key="update-status-box"
          className={`update-status-box${updateStatus.type ? ` is-${updateStatus.type}` : ""}`}
          initial={{ opacity: 0, height: 0, marginTop: 0 }} animate={{ opacity: 1, height: "auto", marginTop: 10 }}
          exit={{ opacity: 0, height: 0, marginTop: 0 }} transition={{ duration: 0.16 }}
          role="status" aria-live="polite" aria-atomic="true">
          <div className="update-status-body">
            <span className="message-icon update-status-icon"><Icon name={iconName} /></span>
            <span className="message-text update-status-text">{updateStatus.text}</span>
            {updateStatus.canRetry && !updateStatus.busy && (
              <button id="updateRetryButton" className="update-retry-button" type="button" onClick={retryUpdateAction}>
                <Icon name="refresh" /><span>{updateStatus.retryLabel}</span>
              </button>
            )}
          </div>
          {updateStatus.busy && <div className="update-status-busy-bar" aria-hidden="true"><span /></div>}
        </motion.div>
      )}
    </AnimatePresence>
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

function requestTrackingCancel() {
  try {
    window.dispatchEvent(new Event("aipt:cancel-tracking"));
  } catch (error) {
    const button = document.getElementById("trackButton");
    if (button && !button.disabled) button.click();
  }
}

function TrackingOverlay() {
  const { progress } = useUIState();
  const show = progress.visible && progress.overlay && (progress.indeterminate || progress.percent < 100);
  if (!show) return null;
  return (
    <div id="trackingOverlay" className="tracking-overlay" role="status" aria-live="assertive">
      <div className="tracking-overlay-card">
        <div className="tracking-overlay-spinner" aria-hidden="true"></div>
        <div className="tracking-overlay-title">{progress.title || "…"}</div>
        <div className="tracking-overlay-percent">{progress.indeterminate ? "…" : `${Math.round(progress.percent)}%`}</div>
        <div className="tracking-overlay-track" role="progressbar" aria-valuemin={0} aria-valuemax={100}
          aria-valuenow={progress.indeterminate ? undefined : Math.round(progress.percent)}>
          <div className={`tracking-overlay-bar${progress.indeterminate ? " is-indeterminate" : ""}`}
            style={progress.indeterminate ? undefined : { transform: `scaleX(${Math.max(0, Math.min(1, progress.percent / 100))})` }}></div>
        </div>
        {progress.detail ? <div className="tracking-overlay-detail">{progress.detail}</div> : null}
        {progress.eta ? <div className="tracking-overlay-eta">{progress.eta}</div> : null}
        {progress.cancelLabel ? (
          <button id="overlayCancelButton" type="button" className="tracking-overlay-cancel" onClick={requestTrackingCancel}>
            {progress.cancelLabel}
          </button>
        ) : null}
      </div>
    </div>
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

function SettingsModal() {
  return (
    <div id="settingsModal" className="modal-backdrop settings-modal-backdrop">
      <div className="modal-dialog settings-modal-dialog" role="dialog" aria-modal="true" aria-labelledby="settingsModalTitle">
        <div className="modal-header">
          <h2 id="settingsModalTitle" data-i18n="settingsModalTitle">Настройки</h2>
          <button id="settingsModalClose" className="modal-close" type="button"
            data-i18n-title="settingsModalClose" data-i18n-aria="settingsModalClose" title="Закрыть настройки" aria-label="Закрыть настройки">
            <Icon name="close" />
          </button>
        </div>
        <div className="modal-body">
          <section className="settings-display-section" aria-label="Отображение на превью" data-i18n-aria="overlaySettingsTitle">
            <h3 className="settings-section-title" data-i18n="overlaySettingsTitle">Отображение на превью</h3>
            <div className="overlay-style-row">
              <label className="overlay-style-control" data-i18n-title="overlayOpacityTitle" title="Прозрачность линий траекторий, точек и маркеров на превью">
                <span data-i18n="overlayOpacityLabel">Прозрачность</span>
                <input id="overlayOpacitySlider" type="range" min="15" max="100" step="5" defaultValue="100" />
                <span id="overlayOpacityValue" className="overlay-style-value">100%</span>
              </label>
              <label className="overlay-style-control" data-i18n-title="overlayThicknessTitle" title="Толщина линий траектории и размер маркеров точек">
                <span data-i18n="overlayThicknessLabel">Размер точек и толщина</span>
                <input id="overlayThicknessSlider" type="range" min="0" max="100" step="1" defaultValue="50" />
                <span id="overlayThicknessValue" className="overlay-style-value">1×</span>
              </label>
            </div>
          </section>
          <section className="session-file-section">
            <h3 className="settings-section-title" data-i18n="sessionFileSectionTitle">Сессия и диагностика</h3>
            <p className="session-file-hint" data-i18n="sessionFileHint">Сохраните точки, правки и параметры в JSON-файл вместе с диагностическим отчётом — или загрузите такой файл обратно.</p>
            <div className="session-file-buttons">
              <button id="exportSessionFileButton" className="session-file-btn" type="button" data-i18n="exportSessionFile">Экспорт в JSON</button>
              <button id="importSessionFileButton" className="session-file-btn" type="button" data-i18n="importSessionFile">Импорт из JSON</button>
            </div>
            <div id="sessionFileStatus" className="session-file-status" role="status" aria-live="polite"></div>
          </section>
          <div className="service-area">
            <div className="service-right">
              <details className="settings" open={true}>
                <summary data-i18n="engineSettings">Настройки движка</summary>
      <div className="settings-grid">
                          <label data-i18n-title="resolutionTitle" title="512 — выше точность на мелких объектах, но медленнее; 256 — быстрее и легче для GPU, подходит для крупных чётких объектов">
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
                                <UpdateStatusBlock />
                              </section>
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
            </div>
          </div>
          <button id="creditsButton" className="settings-credits-trigger" type="button"
            aria-haspopup="dialog" aria-controls="creditsModal"
            data-i18n-title="creditsButtonTitle" title="Благодарности тестерам">
            <span className="credits-trigger-main"><span className="credits-badge"><Icon name="heart" /></span><span data-i18n="creditsModalTitle">Благодарности</span></span>
            <span className="credits-trigger-open" data-i18n="creditsOpenAction">Открыть</span>
          </button>
        </div>
      </div>
    </div>
  );
}

function PatchLargeModal() {
  return (
    <div id="patchLargeModal" className="modal-backdrop patch-large-backdrop">
      <div className="modal-dialog patch-large-dialog" role="dialog" aria-modal="true" aria-labelledby="patchLargeTitle">
        <div className="modal-header patch-large-header">
          <div className="patch-large-titles">
            <h2 id="patchLargeTitle" data-i18n="patchLargeTitle">Точная правка</h2>
            <span id="patchLargeGroupLabel"></span>
          </div>
          <div className="patch-large-header-actions">
            <button id="patchBackButton" className="patch-back-button" type="button"
              data-i18n-title="patchBackButton" data-i18n-aria="patchBackButton" title="Вернуться" aria-label="Вернуться">
              <Icon name="back" /><span data-i18n="patchBackButton">Вернуться</span>
            </button>
          </div>
        </div>
        <div id="patchLargeBody" className="patch-large-body"></div>
        <div id="refineActionsBar" className="refine-actions-bar">
          <div className="refine-apply-channels">
            <span className="refine-apply-channels-label" data-i18n="refineApplyChannelsLabel">Переносить на слой:</span>
            <label title="Перенести вручную исправленные ключи Position" data-i18n-title="refineChanPosTitle">
              <input type="checkbox" id="applyChannelPosition" defaultChecked /><span data-i18n="patchChanPos">Позиция</span>
            </label>
            <label title="Перенести Rotation только на кадрах ручной правки поворота" data-i18n-title="refineChanRotTitle">
              <input type="checkbox" id="applyChannelRotation" defaultChecked /><span data-i18n="patchChanRot">Поворот</span>
            </label>
            <label title="Перенести Scale только на кадрах ручной правки масштаба" data-i18n-title="refineChanScaleTitle">
              <input type="checkbox" id="applyChannelScale" defaultChecked /><span data-i18n="patchChanScale">Масштаб</span>
            </label>
          </div>
          <div className="refine-apply-actions">
            <button id="refineApplyLayerButton" className="refine-apply-button" type="button"
              data-i18n-title="refineApplyLayerTitle"
              title="Перенести только исправленные вручную ключи на слой, выделенный в композиции">
              <span data-i18n="refineApplyLayerButton">Применить к слою</span>
            </button>
            <button id="refineCreateNullButton" className="refine-create-null-button" type="button"
              data-i18n-title="refineCreateNullTitle"
              title="Создать новый Null для текущего объекта со всеми ключами трека">
              <span data-i18n="refineCreateNullButton">Создать Null</span>
            </button>
          </div>
          <div id="refineApplyStatus" className="refine-apply-status" role="status" aria-live="polite"></div>
        </div>
      </div>
    </div>
  );
}

function StartupOverlay() {
  return (
    <div id="startupOverlay" className="startup-overlay" role="status" aria-live="polite">
      <div className="startup-card">
        <div className="startup-brand">
          <span className="startup-spinner" aria-hidden="true"></span>
          <strong>OpenTrack</strong>
        </div>
        <h2 data-i18n="startupTitle">Запуск OpenTrack</h2>
        <p id="startupDetail" className="startup-detail" data-i18n="startupSubtitle">Подключаюсь к After Effects и загружаю мост панели…</p>
        <div className="startup-steps">
          <span id="startupStepLayer" className="footage-loading-step is-active" data-i18n="bootStepLayer">Слой AE</span>
          <span id="startupStepCodec" className="footage-loading-step" data-i18n="bootStepCodec">Кодек</span>
          <span id="startupStepPreview" className="footage-loading-step" data-i18n="bootStepPreview">Превью</span>
          <span id="startupStepVideo" className="footage-loading-step" data-i18n="bootStepVideo">Видео</span>
        </div>
        <button id="startupSkipButton" type="button" className="startup-skip-button" data-i18n="startupSkipButton">Открыть панель сразу</button>
      </div>
    </div>
  );
}

function CreditsModal() {
  return (
    <div id="creditsModal" className="modal-backdrop credits-modal-backdrop">
      <div className="modal-dialog credits-modal-dialog" role="dialog" aria-modal="true" aria-labelledby="creditsModalTitle">
        <div className="modal-header credits-modal-header">
          <span className="credits-badge"><Icon name="heart" /></span>
          <div className="credits-title-group">
            <h2 id="creditsModalTitle" data-i18n="creditsModalTitle">Благодарности</h2>
            <p data-i18n="creditsModalSubtitle">Спасибо всем, кто помогает делать OpenTrack лучше. Имена указаны в алфавитном порядке (А–Я)</p>
          </div>
          <button id="creditsModalClose" className="modal-close" type="button"
            data-i18n-title="creditsModalClose" data-i18n-aria="creditsModalClose" title="Закрыть благодарности" aria-label="Закрыть благодарности">
            <Icon name="close" />
          </button>
        </div>
        <div className="modal-body">
          <div id="creditsList" className="credits-list"></div>
        </div>
      </div>
    </div>
  );
}

function ViewerOverlaySettings() {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ top: 0, right: 8 });
  const buttonRef = useRef(null);
  const popoverRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    function handlePointerDown(event) {
      if (popoverRef.current && popoverRef.current.contains(event.target)) return;
      if (buttonRef.current && buttonRef.current.contains(event.target)) return;
      setOpen(false);
    }
    function handleKeyDown(event) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setOpen(false);
      if (buttonRef.current) buttonRef.current.focus();
    }
    function handleViewportChange() { setOpen(false); }
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", handleViewportChange);
    window.addEventListener("scroll", handleViewportChange, true);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", handleViewportChange);
      window.removeEventListener("scroll", handleViewportChange, true);
    };
  }, [open]);

  function toggle() {
    if (!open && buttonRef.current) {
      const rect = buttonRef.current.getBoundingClientRect();
      const below = rect.bottom + 6;
      const estimatedHeight = 290;
      setPosition({
        top: below + estimatedHeight <= window.innerHeight ? below : Math.max(8, rect.top - estimatedHeight - 6),
        right: Math.max(8, window.innerWidth - rect.right)
      });
    }
    setOpen(!open);
  }

  return (
    <div className="viewer-overlay-settings">
      <button id="overlaySettingsButton" ref={buttonRef} className={`viewer-tool-button${open ? " is-active" : ""}`}
        type="button" aria-haspopup="dialog" aria-expanded={open} aria-controls="overlaySettingsPopover"
        data-i18n-title="overlaySettingsTitle" data-i18n-aria="overlaySettingsTitle"
        title="Отображение на превью" aria-label="Отображение на превью" onClick={toggle}>
        <Icon name="overlay" />
      </button>
      {createPortal(
        <div id="overlaySettingsPopover" ref={popoverRef} className="overlay-settings-popover" hidden={!open}
          role="dialog" aria-modal="false" data-i18n-aria="overlaySettingsTitle" aria-label="Отображение на превью"
          style={{ top: position.top, right: position.right }}>
          <div className="overlay-settings-title" data-i18n="showTrajectories">Траектории</div>
          <label className="path-toggle overlay-master-toggle">
            <input id="showPathsCheckbox" type="checkbox" defaultChecked />
            <span data-i18n="showAllTrajectories">Показать все</span>
          </label>
          <p className="overlay-lines-hint" data-i18n="trajectoryLinesOnlyHint">Скрываются только линии — точки и маркеры остаются.</p>
          <div className="overlay-path-divider"></div>
          <div id="overlayObjectPathsList" className="overlay-path-object-list"></div>
          <div id="overlayPathsEmpty" className="overlay-paths-empty" data-i18n="noTrajectoriesYet">Добавьте точки на видео</div>
        </div>, document.body
      )}
    </div>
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
            <button id="settingsGearButton" className="header-icon-button" type="button"
              data-i18n-title="gearPanelTitle" title="Настройки движка, обновления и откат версии"
              data-i18n-aria="gearPanelTitle" aria-label="Настройки">
              <Icon name="gear" /><span id="gearUpdateDot" className="gear-update-dot" hidden></span>
            </button>
            <button id="updateBadgeButton" className="update-badge-pill" type="button" hidden
              data-i18n-title="updateBadgeTitle" title="Доступно обновление — открыть установку">
              <Icon name="update" /><span data-i18n="updateBadge">Доступно обновление</span>
            </button>
            <div className="language-switch" role="group" aria-label="Language / Язык">
              <motion.button whileTap={{ scale: 0.92 }} type="button" data-language="ru" className="is-active">RU</motion.button>
              <motion.button whileTap={{ scale: 0.92 }} type="button" data-language="en">EN</motion.button>
            </div>
          </div>
        </header>

        <div className="workspace-grid">
          <div className="layout-col layout-col-left">
            <section className="source-card" aria-label="Source">
              <div className="source-heading" data-i18n-title="navigationHint" title="Колесико — zoom · средняя кнопка — сдвиг · клик — точка">
                <span id="sourceStatus" className="status-dot" aria-hidden="true"></span>
                <div className="source-text">
                  <strong id="layerName" data-i18n="noLayer">Видеослой не выбран</strong>
                  <span id="compName" data-i18n="selectLayer">Выделите слой в активной композиции</span>
                </div>
              </div>
              <div id="sourceMeta" className="source-meta">
                <span id="sourceMetaFormat" data-i18n="sourceMetaEmpty">Размер и частота кадров появятся здесь</span>
                <span id="sourceMetaRange" className="source-meta-range" hidden></span>
              </div>
              <motion.button whileTap={{ scale: 0.96 }} id="refreshButton" className="refresh-footage-button" type="button"
                data-i18n-title="refreshTitle" data-i18n-aria="refreshTitle" title="Получить выбранный видеослой" aria-label="Получить выбранный видеослой">
                <Icon name="refresh" /><span data-i18n="refreshFootage">Обновить футаж</span>
              </motion.button>
            </section>

            <section id="footageLoadingPanel" className="footage-loading-panel" hidden role="status" aria-live="polite">
              <div className="footage-loading-main">
                <span className="footage-loading-spinner" aria-hidden="true"></span>
                <div className="footage-loading-text">
                  <strong data-i18n="bootLoadingTitle">Подготовка видео</strong>
                  <p id="footageLoadingDetail">Проверяю текущую композицию и выбранный слой…</p>
                </div>
              </div>
              <div className="footage-loading-steps">
                <span id="footageStepLayer" className="footage-loading-step" data-i18n="bootStepLayer">Слой AE</span>
                <span id="footageStepCodec" className="footage-loading-step" data-i18n="bootStepCodec">Кодек</span>
                <span id="footageStepPreview" className="footage-loading-step" data-i18n="bootStepPreview">Превью</span>
                <span id="footageStepVideo" className="footage-loading-step" data-i18n="bootStepVideo">Видео</span>
              </div>
              <p className="footage-loading-hint" data-i18n="bootLoadingManualHint">Можно выбрать другой слой и нажать «Обновить футаж» — загрузка перезапустится сразу.</p>
            </section>

            <section id="sessionBanner" className="session-banner" hidden aria-live="polite">
              <div className="session-banner-info">
                <strong data-i18n="sessionBannerTitle">Сохранённая работа</strong>
                <span id="sessionBannerText"></span>
                <span id="sessionBannerSub" className="session-banner-sub"></span>
              </div>
              <div className="session-banner-actions">
                <button id="sessionRestoreButton" className="session-restore-button" type="button"
                  data-i18n="sessionRestoreButton" data-i18n-title="sessionRestoreTitle"
                  title="Восстановить объекты, точки и правки из сохранённой сессии">Восстановить</button>
                <button id="sessionDismissButton" className="session-banner-close-button" type="button"
                  aria-label="Скрыть" data-i18n-aria="sessionDismissLabel" data-i18n-title="sessionDismissTitle"
                  title="Скрыть предложение до следующего открытия панели">✕</button>
                <button id="sessionDeleteButton" className="session-banner-delete-button" type="button"
                  data-i18n="sessionDeleteButton" data-i18n-title="sessionDeleteTitle"
                  title="Удалить файл сохранённой сессии с диска">Удалить</button>
              </div>
            </section>

            <section id="viewerSection" className="viewer-section" aria-label="Preview">
              <div className="viewer-toolbar">
                <span className="navigation-hint" data-i18n="navigationHint">Колесико — zoom · средняя кнопка — сдвиг · клик — точка</span>
                <div className="viewer-toolbar-tools">
                  <button id="lockViewButton" className="viewer-tool-button" type="button" aria-pressed="false" disabled
                    data-i18n-title="lockViewTitle" data-i18n-aria="lockViewTitle"
                    title="Закрепить выбранный объект на превью (Lock View)" aria-label="Закрепить выбранный объект на превью (Lock View)">
                    <Icon name="lock" />
                  </button>
                  <ViewerOverlaySettings />
                </div>
              </div>
              <div id="videoStage" className="video-stage is-empty">
                <video id="video" preload="auto" playsInline></video>
                <canvas id="exactVideoCanvas" className="exact-video-canvas" hidden></canvas>
                <canvas id="overlay"></canvas>
                <button id="resetZoomButton" className="zoom-reset" type="button" data-i18n-title="zoomTitle"
                  title="Колесико мыши — масштаб. Нажмите, чтобы сбросить.">100%</button>
                <div id="emptyState" className="empty-state">
                  <span className="empty-icon"><Icon name="target" /></span>
                  <span data-i18n-html="emptyPrompt">Откройте композицию<br />и выделите видеослой</span>
                </div>
                <TrackingOverlay />
              </div>
              <div className="transport-and-refresh">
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
                  <div id="rawModelSwitch" className="raw-model-switch transport-raw-switch" role="group" data-i18n-aria="rawModelSwitchLabel" aria-label="Режим отображения трека">
                    <button id="viewModelButton" className="raw-model-btn" type="button" aria-pressed="false"
                      data-i18n="viewModelButton" data-i18n-title="viewModelTitle" title="Показать сырую позицию модели без правок, сглаживания и сдвига">Модель</button>
                    <button id="viewFinalButton" className="raw-model-btn is-active" type="button" aria-pressed="true"
                      data-i18n="viewFinalButton" data-i18n-title="viewFinalTitle" title="Показать итоговый трек с правками, сглаживанием и сдвигом">Итог</button>
                  </div>
                </div>
              </div>
              <div className="track-range-bar" data-i18n-title="trackRangeBarTitle" title="Локальная подрезка диапазона трека без перезагрузки видео">
                <span className="track-range-caption" data-i18n="trackRangeLabel">Трек</span>
                <label className="track-range-field" data-i18n-title="trackRangeInTitle" title="Начало диапазона (0 — первый кадр подрезанного слоя)">
                  <span>I</span><input id="trackRangeIn" type="number" min="0" step="1" defaultValue="0" />
                </label>
                <label className="track-range-field" data-i18n-title="trackRangeOutTitle" title="Конец диапазона включительно (отсчёт от начала подрезанного слоя)">
                  <span>O</span><input id="trackRangeOut" type="number" min="0" step="1" defaultValue="0" />
                </label>
                <button id="setRangeInButton" className="range-step-button" type="button" data-i18n-title="setRangeInTitle" title="Начало диапазона = текущий кадр на превью">I←</button>
                <button id="setRangeOutButton" className="range-step-button" type="button" data-i18n-title="setRangeOutTitle" title="Конец диапазона = текущий кадр на превью">O←</button>
                <button id="resetRangeButton" className="range-reset-button" type="button" data-i18n-title="trackRangeResetTitle" title="Вернуть полный диапазон подрезанного слоя">↺</button>
                <span id="trackRangeCount" className="track-range-count"></span>
              </div>
              <input id="frameSlider" className="frame-slider" type="range" min="0" max="0" defaultValue="0" step="1" disabled
                data-i18n-aria="frameTimeline" aria-label="Кадры видео" />
              <div id="diagnosticTimeline" className="diagnostic-timeline">
                <div className="diagnostic-timeline-header">
                  <div className="diag-timeline-title-group">
                    <button id="diagnosticTimelineToggle" className="diag-timeline-toggle" type="button" aria-expanded="true"
                      data-i18n-title="diagTimelineToggleTitle" title="Свернуть или развернуть ленту диагностики">
                      <span id="diagTimelineCaret" className="diag-timeline-caret" aria-hidden="true">▾</span>
                      <span data-i18n="diagTimelineTitle">Диагностика</span>
                    </button>
                    <span className="diag-timeline-frame"><span data-i18n="frame">Кадр</span> <strong id="frameLabel">—</strong></span>
                  </div>
                  <div className="diag-timeline-legend">
                    <span className="diag-key diag-key-anchor" data-i18n-title="diagLaneAnchorTitle" title="Опорные точки объектов на ленте"><span data-i18n="diagLaneAnchorShort">Опоры</span> <b id="diagAnchorCount" className="diag-key-count">0</b></span>
                    <button id="legendOccludedButton" className="diag-key diag-key-occluded diag-key-btn" type="button" disabled
                      data-i18n-title="diagLaneOccTitle" title="Скрытие — нажмите, чтобы перейти к следующему такому кадру"><span data-i18n="diagLaneOccShort">Скрытие</span> <b className="diag-key-count">0</b></button>
                    <button id="legendJumpButton" className="diag-key diag-key-jump diag-key-btn" type="button" disabled
                      data-i18n-title="diagLaneJumpTitle" title="Скачок — нажмите, чтобы перейти к следующему такому кадру"><span data-i18n="diagLaneJumpShort">Скачок</span> <b className="diag-key-count">0</b></button>
                    <button id="legendManualButton" className="diag-key diag-key-manual diag-key-btn" type="button" disabled
                      data-i18n-title="diagLaneManualTitle" title="Правка — нажмите, чтобы перейти к следующей правке"><span data-i18n="diagLaneManualShort">Правка</span> <b className="diag-key-count">0</b></button>
                    <span id="problemSummary" className="diag-timeline-total">Проблем: 0</span>
                  </div>
                </div>
                <div id="diagnosticTimelineBody" className="diagnostic-timeline-body">
                  <canvas id="diagnosticTimelineCanvas" className="diagnostic-timeline-canvas" height="52"></canvas>
                </div>
                <div className="diag-timeline-footer">
                  <div className="diag-object-tools">
                    <select id="diagObjectSelect" className="diag-object-select" aria-label="Объект диагностики"
                      data-i18n-aria="diagObjectSelectLabel" data-i18n-title="diagObjectSelectTitle"
                      title="Объект, для которого показывается лента и счётчики диагностики"></select>
                    <button id="diagEditObjectButton" className="diag-edit-object-btn" type="button" disabled
                      data-i18n="adjustPointAction" data-i18n-title="diagEditObjectButtonTitle"
                      title="Быстрая правка точки выбранного объекта на превью">Правка</button>
                  </div>
                  <div className="problem-navigation">
                    <button id="previousProblemButton" type="button" data-i18n-title="prevProblem" data-i18n-aria="prevProblem"
                      title="← Раньше" aria-label="Раньше" disabled>←</button>
                    <button id="nextProblemButton" type="button" data-i18n-title="nextProblem" data-i18n-aria="nextProblem"
                      title="Позже →" aria-label="Позже" disabled>→</button>
                  </div>
                </div>
              </div>
            </section>

          </div>

          <div className="layout-col layout-col-right">
            <section className="point-card multi-point-card">
              <div className="points-header">
                <div className="point-icon"><Icon name="target" /></div>
                <div className="point-data">
                  <span className="field-caption"><span data-i18n="objectsTitle">Объекты и точки</span>{" "}
                    <span className="info-badge" data-i18n-title="objectsInfoTip" title="Один клик по строке раскрывает настройки. Режимы и пояснения — в подсказках при наведении.">i</span>
                  </span>
                  <strong id="pointLabel" data-i18n="noPointsYet">Добавьте точки на видео</strong>
                </div>
                <button id="clearPointButton" className="text-button" type="button" data-i18n="deleteObject" disabled>Удалить объект</button>
              </div>
              <div className="point-mode-actions">
                <button id="addPointModeButton" className="mode-button is-active" type="button" data-i18n="addPointMode">Добавить точку</button>
                <button id="importTrackButton" className="mode-button" type="button"
                  data-i18n="importTrackButton" data-i18n-title="importTrackTitle"
                  title="Импортировать ключи Position с выделенных в композиции слоёв">Импорт track</button>
                <button id="adjustModeButton" className="mode-button" type="button" data-i18n="adjustMode"
                  data-i18n-title="refineEntryTitle" data-i18n-aria="refineEntryTitle"
                  title="Открыть окно точной правки трека с эталоном">Править track</button>
              </div>
              <div id="pointModeHint" className="point-mode-hint" data-i18n="refineEntryHint">Клик по видео — точка. «Импорт track» — Position-ключи с выделенных слоёв. «Править track» — окно правки с эталоном.</div>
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
                <div id="scenePauseReason" className="scene-pause-reason" hidden></div>
                <p className="scene-pause-hint" data-i18n="scenePauseHint">Кликните по объекту на новом плане, чтобы задать опору (или продолжите без клика).</p>
                <div className="scene-pause-actions">
                  <button id="scenePauseContinue" className="scene-pause-button is-continue" type="button" data-i18n="scenePauseContinue">Продолжить</button>
                  <button id="scenePauseSkip" className="scene-pause-button" type="button" data-i18n="scenePauseSkip">Без новых опор</button>
                  <button id="scenePauseCancel" className="scene-pause-button is-cancel" type="button" data-i18n="scenePauseCancel">Отменить</button>
                </div>
              </div>
              <div className="point-view-tabs" role="tablist" data-i18n-aria="pointViewTabsLabel" aria-label="Точки или график">
                <button id="tabPointsButton" type="button" role="tab" aria-selected="true" className="is-active" data-i18n="tabPoints">Точки</button>
                <button id="tabGraphButton" type="button" role="tab" aria-selected="false" data-i18n="tabGraph">График</button>
              </div>
              <div id="pointList" className="point-list"></div>
              <div id="trajectoryGraphPanel" className="trajectory-graph-panel" hidden>
                <div className="graph-toolbar">
                  <div id="graphPointChips" className="graph-point-chips"></div>
                  <button id="graphEditButton" className="graph-edit-button" type="button" data-i18n="graphEditPoint" disabled>Правка точки</button>
                </div>
                <canvas id="trajectoryCanvas" className="trajectory-canvas" width="640" height="210"></canvas>
                <div className="graph-legend">
                  <span><i className="legend-swatch swatch-x"></i>X</span>
                  <span><i className="legend-swatch swatch-y"></i>Y</span>
                  <span><i className="legend-swatch swatch-occ"></i><span data-i18n="graphLegendOcc">Оккл.</span></span>
                  <span><i className="legend-swatch swatch-jump"></i><span data-i18n="graphLegendJump">Скачок</span></span>
                  <span><i className="legend-swatch swatch-manual"></i><span data-i18n="graphLegendManual">Правка</span></span>
                  <span><i className="legend-swatch swatch-cut"></i><span data-i18n="graphLegendCut">Склейка</span></span>
                </div>
                <div className="graph-hint" data-i18n="graphHint">Клик по графику — перейти к кадру. Двойной клик — править выбранную точку на этом кадре.</div>
              </div>
              <div className="merge-row">
                <button id="mergeGroupsButton" className="merge-button" type="button" data-i18n="mergeObjects" disabled>Объединить</button>
                <span data-i18n="mergeHint">Отметьте объекты для объединения</span>
              </div>
              <details className="smooth-panel" id="smoothPanel">
                <summary data-i18n="smoothTitle">Сгладить (Smooth Track)</summary>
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
                    <span data-i18n="smoothIncludeStart">Сгладить начало track</span>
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
                    <span data-i18n="patchScoreLabel">Мин. совпадение патча (0.2–0.95)</span>
                    <input id="patchMinScore" type="number" min="0.2" max="0.95" step="0.01" defaultValue="0.85" />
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

            <section className="track-options" data-i18n-aria="trackOptionsTitle" aria-label="Параметры трека и Null">
              <div className="track-options-heading" data-i18n="trackOptionsTitle">Параметры трека и Null</div>
              <label className="model-preset-row" data-i18n-title="modelPresetTitle" title="Готовый набор параметров модели под типичную задачу">
                <span data-i18n="modelPresetLabel">Пресет модели</span>
                <select id="modelPresetSelect" defaultValue="standard">
                  <option value="standard" data-i18n="presetStandard">Стандарт</option>
                  <option value="smallObject" data-i18n="presetSmallObject">Мелкий объект</option>
                  <option value="fastPreview" data-i18n="presetFastPreview">Быстрое превью</option>
                  <option value="complexScene" data-i18n="presetComplexScene">Сложная сцена</option>
                  <option value="custom" disabled data-i18n="presetCustom">Свои настройки</option>
                </select>
              </label>
              <div id="modelPresetHint" className="model-preset-hint"></div>
              <div className="null-offset-row" data-i18n-title="nullOffsetTitle" title="Смещение точки крепления Null в пикселях композиции">
                <span className="null-offset-caption" data-i18n="nullOffsetLabel">Смещение Null</span>
                <label className="null-offset-field"><span>X</span>
                  <input id="nullOffsetX" type="number" step="1" defaultValue="0" />
                </label>
                <label className="null-offset-field"><span>Y</span>
                  <input id="nullOffsetY" type="number" step="1" defaultValue="0" />
                </label>
              </div>
              <div className="null-offset-row track-offset-row" data-i18n-title="trackOffsetTitle" title="Сдвигает весь маршрут выбранного объекта в панели, на превью и при экспорте на Null или слой">
                <span className="null-offset-caption" data-i18n="trackOffsetLabel">Сдвиг трека</span>
                <label className="null-offset-field"><span>X</span>
                  <input id="trackOffsetX" type="number" step="1" defaultValue="0" />
                </label>
                <label className="null-offset-field"><span>Y</span>
                  <input id="trackOffsetY" type="number" step="1" defaultValue="0" />
                </label>
                <button id="trackOffsetResetButton" className="range-step-button track-offset-reset" type="button"
                  data-i18n-title="trackOffsetResetTitle" title="Сбросить сдвиг трека в 0">↺</button>
              </div>
              <label className="drift-control-row" data-i18n-title="driftSensitivityTitle" title="Ищет плавное сползание точки с объекта по совпадению патча и подсвечивает такие кадры в существующих «Скачках»">
                <span className="drift-control-caption" data-i18n="driftSensitivityLabel">Контроль сползания</span>
                <select id="driftSensitivity" defaultValue="medium">
                  <option value="off" data-i18n="driftOff">Выключен</option>
                  <option value="low" data-i18n="driftLow">Низкая чувствительность</option>
                  <option value="medium" data-i18n="driftMedium">Средняя</option>
                  <option value="high" data-i18n="driftHigh">Высокая</option>
                </select>
              </label>
              <div className="track-options-checks">
                <label className="crop-refine-row" data-i18n-title="cropRefineTitle" title="Второй проход модели по кропам вокруг точки в полном разрешении: точнее на мелких объектах, но примерно в 2 раза дольше">
                  <input id="cropRefineCheckbox" type="checkbox" />
                  <span data-i18n="cropRefineLabel">Уточнение кропом (2-й проход)</span>
                </label>
                <label className="track-smooth-start-row" data-i18n-title="smoothStartTitle" title="Мягко выравнивает первые кадры после опорной точки, пока модель набирает память движения">
                  <input id="smoothStartCheckbox" type="checkbox" defaultChecked />
                  <span data-i18n="smoothStart">Сглаживать старт трека</span>
                </label>
              </div>
            </section>
          </div>
        </div>

        <section className="actions action-dock" aria-label="Tracking">
          <StatusMessage />
          <div className="action-dock-main">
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
            <div className="action-buttons">
              <motion.button whileTap={{ scale: 0.99 }} id="trackButton" className="primary-button" type="button" disabled>
                <Icon name="track" /><span id="trackButtonLabel">Отследить в обе стороны</span>
              </motion.button>
              <motion.button whileTap={{ scale: 0.99 }} id="applyButton" className="secondary-button" type="button" disabled>
                <span id="applyButtonLabel">Создать Null</span>
              </motion.button>
            </div>
          </div>
          <TrackingProgress />
        </section>

        <footer><span data-i18n="localTracking">Локальный трекинг</span> · TAPNext++ · <span id="versionLabel">v1.0.20a</span></footer>
      </main>
      <WhatsNewDialog />
      <SettingsModal />
      <CreditsModal />
      <PatchLargeModal />
      <StartupOverlay />
    </MotionConfig>
  );
}

window.AIPT_UI = createUIStore();
const root = createRoot(document.getElementById("root"));
flushSync(() => root.render(<App />));
