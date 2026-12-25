(function () {
  "use strict";

  var CURRENT_VERSION = "1.0.9b";
  var UPDATE_REPO = "llriglana420/AI_Point_Tracker_AE";
  var WHATS_NEW_STORAGE_KEY = "aipt.whatsNewSeenVersion";

  var csInterface = window.CSInterface ? new CSInterface() : null;
  var isCEP = !!window.__adobe_cep__;
  var node = null;

  var state = {
    context: null,
    point: null,
    result: null,
    resultPath: null,
    process: null,
    previewProcess: null,
    previewRequestId: 0,
    previewStartFrame: 0,
    previewError: false,
    updateProcess: null,
    updatePhase: "idle",
    updateInfo: null,
    updateAction: "check",
    updateChannel: localStorage.getItem("aipt.updateChannel") === "beta" ? "beta" : "main",
    rollbackInfo: [],
    cancelRequested: false,
    currentFrame: 0,
    extensionPath: "",
    zoom: 1,
    panX: 0,
    panY: 0,
    isPanning: false,
    panStartX: 0,
    panStartY: 0,
    panOriginX: 0,
    panOriginY: 0,
    direction: "both",
    language: localStorage.getItem("aipt.language") === "en" ? "en" : "ru",
    messageKey: "ready",
    messageType: "",
    messageParams: {},
    whatsNewVersion: CURRENT_VERSION
  };

  var elements = {};

  function byId(id) {
    return document.getElementById(id);
  }

  function clamp(value, minimum, maximum) {
    return Math.max(minimum, Math.min(maximum, value));
  }

  function t(key, params) {
    return window.AIPT_I18N.t(state.language, key, params);
  }

  function presentMessage(text, type) {
    if (window.AIPT_UI) {
      window.AIPT_UI.setMessage(text, type || "");
      return;
    }
    if (!elements.message) return;
    elements.message.textContent = text;
    elements.message.className = "message" + (type ? " is-" + type : "");
  }

  function setMessage(key, type, params) {
    state.messageKey = key;
    state.messageType = type || "";
    state.messageParams = params || {};
    presentMessage(t(key, params), type);
  }

  function setRawMessage(text, type) {
    state.messageKey = null;
    state.messageType = type || "";
    state.messageParams = {};
    presentMessage(text, type);
  }

  function openWhatsNew(version, markSeen) {
    var targetVersion = version || CURRENT_VERSION;
    state.whatsNewVersion = targetVersion;
    if (markSeen !== false) localStorage.setItem(WHATS_NEW_STORAGE_KEY, targetVersion);
    if (!window.AIPT_UI || !window.AIPT_UI.showWhatsNew) return;
    var items = window.AIPT_I18N.notes ? window.AIPT_I18N.notes(state.language, targetVersion) : [];
    if (!items.length) items = [t("whatsNewEmpty")];
    window.AIPT_UI.showWhatsNew({
      version: targetVersion,
      title: t("whatsNewTitle", {version: targetVersion}),
      subtitle: t("whatsNewSubtitle"),
      closeLabel: t("whatsNewClose"),
      doneLabel: t("whatsNewDone"),
      items: items
    });
  }

  function applyLanguage(language) {
    state.language = language === "en" ? "en" : "ru";
    localStorage.setItem("aipt.language", state.language);
    document.documentElement.lang = state.language;
    document.querySelectorAll("[data-i18n]").forEach(function (element) {
      element.textContent = t(element.getAttribute("data-i18n"));
    });
    document.querySelectorAll("[data-i18n-html]").forEach(function (element) {
      element.innerHTML = t(element.getAttribute("data-i18n-html"));
    });
    document.querySelectorAll("[data-i18n-title]").forEach(function (element) {
      element.title = t(element.getAttribute("data-i18n-title"));
    });
    document.querySelectorAll("[data-i18n-aria]").forEach(function (element) {
      element.setAttribute("aria-label", t(element.getAttribute("data-i18n-aria")));
    });
    elements.languageButtons.forEach(function (button) {
      button.classList.toggle("is-active", button.getAttribute("data-language") === state.language);
    });
    updateSourceDisplay();
    updatePointDisplay();
    updateEmptyPrompt();
    updateButtons();
    if (state.messageKey) setMessage(state.messageKey, state.messageType, state.messageParams);
    if (window.AIPT_UI && window.AIPT_UI.getState().whatsNew.visible) {
      openWhatsNew(state.whatsNewVersion, false);
    }
  }

  function setProgress(percent, visible, indeterminate) {
    var value = clamp(Number(percent) || 0, 0, 100);
    if (window.AIPT_UI) {
      window.AIPT_UI.setProgress(value, visible !== false, !!indeterminate);
      return;
    }
    if (!elements.progressWrap) return;
    elements.progressWrap.classList.toggle("is-visible", visible !== false);
    elements.progressWrap.classList.toggle("is-indeterminate", !!indeterminate);
    elements.progressBar.style.transform = "scaleX(" + (indeterminate ? 0.35 : value / 100) + ")";
    elements.progressLabel.textContent = indeterminate ? "…" : Math.round(value) + "%";
  }

  function getNode() {
    if (node) return node;
    var nodeRequire = null;
    if (window.cep_node && typeof window.cep_node.require === "function") {
      nodeRequire = window.cep_node.require;
    } else if (typeof window.require === "function") {
      nodeRequire = window.require;
    }
    if (!nodeRequire) return null;
    var childProcess = nodeRequire("child_process");
    node = {
      fs: nodeRequire("fs"),
      os: nodeRequire("os"),
      path: nodeRequire("path"),
      process: nodeRequire("process"),
      spawn: childProcess.spawn,
      spawnSync: childProcess.spawnSync
    };
    return node;
  }

  function evalHost(call) {
    return new Promise(function (resolve, reject) {
      if (!csInterface || !isCEP) {
        reject(new Error(t("hostUnavailable")));
        return;
      }
      csInterface.evalScript(call, function (response) {
        try {
          var result = JSON.parse(response);
          resolve(result);
        } catch (error) {
          reject(new Error(t("hostUnexpected", {response: response})));
        }
      });
    });
  }

  function pathToFileURL(filePath) {
    var normalized = String(filePath).replace(/\\/g, "/");
    var prefix = "file:///";
    if (normalized.indexOf("//") === 0) {
      prefix = "file://";
      normalized = normalized.slice(2);
    }
    return prefix + normalized.split("/").map(function (part) {
      return encodeURIComponent(part).replace(/%3A/gi, ":");
    }).join("/");
  }

  function formatTime(seconds, fps) {
    var safeSeconds = Math.max(0, seconds || 0);
    var whole = Math.floor(safeSeconds);
    var minutes = Math.floor(whole / 60);
    var secs = whole % 60;
    var frames = Math.floor((safeSeconds - whole) * fps + 0.0001);
    function pad(value) { return value < 10 ? "0" + value : String(value); }
    return pad(minutes) + ":" + pad(secs) + ":" + pad(frames);
  }

  function minFrame() {
    if (!state.context) return 0;
    return typeof state.context.sourceTrimInFrame === "number" ? state.context.sourceTrimInFrame : 0;
  }

  function maxFrame() {
    if (!state.context) return 0;
    var lastFrame = typeof state.context.sourceTrimOutFrameExclusive === "number" ?
      state.context.sourceTrimOutFrameExclusive : state.context.sourceFrameCount;
    return Math.max(minFrame(), lastFrame - 1);
  }

  function updateSourceDisplay() {
    if (state.context) {
      var context = state.context;
      elements.layerName.textContent = context.layerName;
      elements.compName.textContent = context.compName + " · " + context.sourceName;
      elements.sourceMeta.textContent = t("sourceMeta", {
        width: context.sourceWidth,
        height: context.sourceHeight,
        fps: Number(context.sourceFrameRate.toFixed(3)),
        min: minFrame(),
        max: maxFrame(),
        count: maxFrame() - minFrame() + 1
      });
    } else {
      elements.layerName.textContent = t("noLayer");
      elements.compName.textContent = t("selectLayer");
      elements.sourceMeta.textContent = t("sourceMetaEmpty");
    }
  }

  function updatePointDisplay() {
    if (state.point) {
      elements.pointLabel.textContent = t("pointCoordinates", {
        x: state.point.x.toFixed(1),
        y: state.point.y.toFixed(1),
        frame: state.point.frame
      });
    } else {
      elements.pointLabel.textContent = t("pointNotSet");
    }
  }

  function updateEmptyPrompt() {
    var hasDecodeError = state.previewError || (state.context && elements.video.getAttribute("src") &&
      elements.videoStage.classList.contains("is-empty"));
    var iconPath = hasDecodeError ? "M12 8v5M12 17h.01M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z" :
      "M12 2v4M12 18v4M2 12h4M18 12h4M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z";
    elements.emptyState.innerHTML = '<span class="empty-icon"><svg class="icon" viewBox="0 0 24 24" fill="none" ' +
      'stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="' + iconPath + '" /></svg></span><span>' +
      t(hasDecodeError ? "decodeErrorPrompt" : "emptyPrompt") + "</span>";
  }

  function updateRollbackUI() {
    if (!elements.rollbackVersion) return;
    var selected = elements.rollbackVersion.value;
    var options = state.rollbackInfo || [];
    elements.rollbackVersion.innerHTML = "";
    if (!options.length) {
      var empty = document.createElement("option");
      empty.value = "";
      empty.textContent = t("rollbackEmpty");
      elements.rollbackVersion.appendChild(empty);
    } else {
      options.forEach(function (release) {
        var option = document.createElement("option");
        option.value = release.version;
        option.textContent = "v" + release.version + (release.prerelease ? " · Beta" : " · Main");
        elements.rollbackVersion.appendChild(option);
      });
      elements.rollbackVersion.value = options.some(function (release) {
        return release.version === selected;
      }) ? selected : options[0].version;
    }
    var busy = !!state.process || !!state.updateProcess || state.updatePhase === "installed";
    elements.rollbackVersion.disabled = busy || !options.length;
    elements.rollbackButton.disabled = busy || !options.length || !elements.rollbackVersion.value;
  }

  function updateButtons() {
    var ready = !!state.context && !state.previewProcess;
    var running = !!state.process;
    elements.playButton.disabled = !ready || running;
    elements.previousButton.disabled = !ready || running;
    elements.nextButton.disabled = !ready || running;
    elements.frameSlider.disabled = !ready || running;
    elements.clearPointButton.disabled = !state.point || running;
    var updating = !!state.updateProcess;
    elements.trackButton.disabled = !state.point || !ready || updating;
    var directionKeys = {
      backward: "trackBackward",
      forward: "trackForward",
      both: "trackBoth"
    };
    var trackLabel = running ? t("cancelTracking") : t(directionKeys[state.direction]);
    if (elements.trackButtonLabel) {
      elements.trackButtonLabel.textContent = trackLabel;
    } else {
      elements.trackButton.textContent = trackLabel;
    }
    elements.trackButton.classList.toggle("is-running", running);
    elements.directionButtons.forEach(function (button) {
      var active = button.getAttribute("data-direction") === state.direction;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", active ? "true" : "false");
      button.disabled = running;
    });
    elements.applyButton.disabled = !state.result || running || updating;
    elements.refreshButton.disabled = running || updating;
    elements.updateButton.disabled = running || updating || !!state.previewProcess || state.updatePhase === "installed";
    elements.updateButton.classList.toggle("is-update-available", state.updatePhase === "available");
    var updateLabel;
    if (state.updatePhase === "checking") {
      updateLabel = t("updateCheckingButton");
    } else if (state.updatePhase === "installing") {
      updateLabel = state.updateAction === "rollback" ? t("rollbackInstallingButton") : t("updateInstallingButton");
    } else if (state.updatePhase === "installed") {
      updateLabel = t("updateRestartButton");
    } else if (state.updatePhase === "available" && state.updateInfo) {
      updateLabel = t("updateInstall", {version: state.updateInfo.version});
    } else {
      updateLabel = t("updateCheck");
    }
    if (elements.updateButtonLabel) {
      elements.updateButtonLabel.textContent = updateLabel;
    } else {
      elements.updateButton.textContent = updateLabel;
    }
    elements.updateChannelHint.textContent = t(state.updateChannel === "beta" ? "betaChannelHint" : "mainChannelHint");
    elements.updateChannelButtons.forEach(function (button) {
      var active = button.getAttribute("data-update-channel") === state.updateChannel;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", active ? "true" : "false");
      button.disabled = running || updating;
    });
    updateRollbackUI();
  }

  function updateTimeUI() {
    var fps = state.context ? state.context.sourceFrameRate : 25;
    var time = (state.currentFrame - minFrame()) / fps;
    elements.frameLabel.textContent = state.context ? String(state.currentFrame - minFrame()) : "—";
    elements.timeLabel.textContent = formatTime(time, fps);
    elements.frameSlider.value = String(state.currentFrame);
    drawOverlay();
  }

  function setCurrentFrame(frame, pause) {
    if (!state.context) return;
    if (pause !== false && !elements.video.paused) elements.video.pause();
    state.currentFrame = clamp(Math.round(frame), minFrame(), maxFrame());
    var targetTime = (state.currentFrame - state.previewStartFrame) / state.context.sourceFrameRate + 0.00001;
    if (Math.abs(elements.video.currentTime - targetTime) > 0.00002) {
      elements.video.currentTime = targetTime;
    }
    updateTimeUI();
  }

  function resizeVideoStage() {
    var availableWidth = Math.min(elements.viewerSection.clientWidth || 512, 512);
    if (!state.context) {
      elements.videoStage.style.width = availableWidth + "px";
      elements.videoStage.style.height = Math.min(220, availableWidth) + "px";
      applyZoom();
      return;
    }
    var scale = Math.min(
      availableWidth / state.context.sourceWidth,
      512 / state.context.sourceHeight
    );
    var width = Math.max(1, Math.round(state.context.sourceWidth * scale));
    var height = Math.max(1, Math.round(state.context.sourceHeight * scale));
    elements.videoStage.style.width = width + "px";
    elements.videoStage.style.height = height + "px";
    applyZoom();
  }

  function applyZoom() {
    var rect = elements.videoStage.getBoundingClientRect();
    var minimumPanX = Math.min(0, rect.width - rect.width * state.zoom);
    var minimumPanY = Math.min(0, rect.height - rect.height * state.zoom);
    state.panX = clamp(state.panX, minimumPanX, 0);
    state.panY = clamp(state.panY, minimumPanY, 0);
    var transform = "translate(" + state.panX + "px," + state.panY + "px) scale(" + state.zoom + ")";
    elements.video.style.transform = transform;
    elements.overlay.style.transform = transform;
    elements.resetZoomButton.textContent = Math.round(state.zoom * 100) + "%";
  }

  function resetZoom() {
    state.zoom = 1;
    state.panX = 0;
    state.panY = 0;
    applyZoom();
  }

  function handleVideoWheel(event) {
    if (!state.context || elements.videoStage.classList.contains("is-empty")) return;
    if (event.target === elements.resetZoomButton) return;
    event.preventDefault();
    var rect = elements.videoStage.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    var delta = event.deltaY;
    if (event.deltaMode === 1) delta *= 16;
    if (event.deltaMode === 2) delta *= rect.height;
    var nextZoom = clamp(state.zoom * Math.exp(-delta * 0.0015), 1, 8);
    if (Math.abs(nextZoom - state.zoom) < 0.0001) return;

    var pointerX = event.clientX - rect.left;
    var pointerY = event.clientY - rect.top;
    var sourceDisplayX = (pointerX - state.panX) / state.zoom;
    var sourceDisplayY = (pointerY - state.panY) / state.zoom;
    state.panX = pointerX - sourceDisplayX * nextZoom;
    state.panY = pointerY - sourceDisplayY * nextZoom;
    state.zoom = nextZoom;
    applyZoom();
  }

  function handlePanStart(event) {
    if (event.button !== 1 || !state.context || state.process) return;
    if (elements.videoStage.classList.contains("is-empty")) return;
    event.preventDefault();
    event.stopPropagation();
    state.isPanning = true;
    state.panStartX = event.clientX;
    state.panStartY = event.clientY;
    state.panOriginX = state.panX;
    state.panOriginY = state.panY;
    elements.videoStage.classList.add("is-panning");
  }

  function handlePanMove(event) {
    if (!state.isPanning) return;
    event.preventDefault();
    state.panX = state.panOriginX + event.clientX - state.panStartX;
    state.panY = state.panOriginY + event.clientY - state.panStartY;
    applyZoom();
  }

  function handlePanEnd(event) {
    if (!state.isPanning) return;
    if (event && event.type === "mouseup" && event.button !== 1) return;
    state.isPanning = false;
    elements.videoStage.classList.remove("is-panning");
  }

  function drawCircle(x, y, color, radius) {
    var canvas = elements.overlay;
    var context = canvas.getContext("2d");
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.fillStyle = color;
    context.fill();
    context.lineWidth = Math.max(1.5, canvas.width / 480);
    context.strokeStyle = "rgba(255,255,255,0.95)";
    context.stroke();
  }

  function drawOverlay() {
    if (!state.context) return;
    var canvas = elements.overlay;
    var width = state.context.sourceWidth;
    var height = state.context.sourceHeight;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    var context = canvas.getContext("2d");
    context.clearRect(0, 0, width, height);

    if (state.result) {
      var track = state.result.tracks[0];
      var positions = track.positions;
      var occluded = track.occluded || [];
      var relativeFrame = state.currentFrame - state.result.start_frame;
      var i;
      context.beginPath();
      var penDown = false;
      for (i = 0; i < positions.length; i++) {
        if (occluded[i]) {
          penDown = false;
          continue;
        }
        if (!penDown) {
          context.moveTo(positions[i][0], positions[i][1]);
          penDown = true;
        } else {
          context.lineTo(positions[i][0], positions[i][1]);
        }
      }
      context.lineWidth = Math.max(2, width / 320);
      context.lineCap = "round";
      context.lineJoin = "round";
      context.strokeStyle = "rgba(29,98,219,0.82)";
      context.stroke();

      if (relativeFrame >= 0 && relativeFrame < positions.length && !occluded[relativeFrame]) {
        drawCircle(
          positions[relativeFrame][0],
          positions[relativeFrame][1],
          "#59d6a3",
          Math.max(5, width / 150)
        );
      }
    } else if (state.point) {
      drawCircle(state.point.x, state.point.y, "#1d62db", Math.max(5, width / 150));
      context.beginPath();
      var cross = Math.max(10, width / 80);
      context.moveTo(state.point.x - cross, state.point.y);
      context.lineTo(state.point.x + cross, state.point.y);
      context.moveTo(state.point.x, state.point.y - cross);
      context.lineTo(state.point.x, state.point.y + cross);
      context.lineWidth = Math.max(1.5, width / 500);
      context.strokeStyle = "rgba(255,255,255,0.85)";
      context.stroke();
    }
  }

  function setDirection(direction) {
    if (state.process || ["backward", "forward", "both"].indexOf(direction) === -1) return;
    if (state.direction === direction) return;
    state.direction = direction;
    clearResult();
    updateButtons();
  }

  function clearResult() {
    state.result = null;
    state.resultPath = null;
    setProgress(0, false);
    updateButtons();
    drawOverlay();
  }

  function clearPoint() {
    state.point = null;
    elements.pointLabel.textContent = t("pointNotSet");
    clearResult();
    updateButtons();
    drawOverlay();
  }

  function cancelPreview() {
    state.previewRequestId++;
    if (state.previewProcess) {
      var process = state.previewProcess;
      state.previewProcess = null;
      process.kill();
    }
    setProgress(0, false);
  }

  function mediaErrorText(payload) {
    var code = payload && payload.code;
    if (code === "ffmpeg_not_found") return t("mediaError_ffmpeg_not_found");
    if (code === "dependencies_missing") return t("dependenciesMissing");
    if (code === "source_missing") return t("mediaError_source_missing");
    if (code === "invalid_source") return t("mediaError_invalid_source");
    if (code === "decode_failed") return t("mediaError_decode_failed");
    return payload && payload.message ? payload.message : t("mediaError_preview_failed");
  }

  function attachPreview(filePath, previewStartFrame) {
    state.previewStartFrame = Number(previewStartFrame) || 0;
    state.previewError = false;
    elements.video.src = pathToFileURL(filePath);
    elements.video.load();
    elements.videoStage.classList.remove("is-empty");
    setCurrentFrame(state.currentFrame, true);
    setMessage("videoLoaded");
  }

  function preparePreview(context, automaticFallback) {
    var api = getNode();
    if (!api) {
      setMessage("nodeUnavailable", "error");
      return;
    }
    var backend = resolveBackend(api);
    var mediaPath = api.path.join(backend.root, "backend", "media.py");
    if (!backend.root || !api.fs.existsSync(mediaPath)) {
      setMessage("mediaBackendMissing", "error");
      return;
    }
    state.extensionPath = backend.root;
    var args = [
      mediaPath,
      "preview",
      "--input", context.sourceInputPath || context.sourcePath,
      "--cache-source", context.sourceMediaPath || context.sourcePath,
      "--source-kind", context.sourceKind || "movie",
      "--color-space", context.sourceColorSpace || "srgb",
      "--sequence-start", String(context.sourceSequenceStart || 0),
      "--fps", String(context.sourceFrameRate),
      "--width", String(context.sourceWidth),
      "--height", String(context.sourceHeight),
      "--trim-start", String(minFrame()),
      "--trim-end", String(maxFrame() + 1)
    ];
    if (elements.ffmpegPath.value.trim()) args.push("--ffmpeg", elements.ffmpegPath.value.trim());

    var requestId = ++state.previewRequestId;
    state.previewError = false;
    elements.video.pause();
    elements.video.removeAttribute("src");
    elements.video.load();
    elements.videoStage.classList.add("is-empty");
    updateEmptyPrompt();
    setProgress(0, true, true);
    setMessage(automaticFallback ? "previewFallback" : "previewPreparing");

    var child;
    try {
      child = api.spawn(resolvePython(api), args, {
        cwd: api.path.dirname(mediaPath),
        windowsHide: true,
        env: (function () {
          var environment = {};
          var key;
          for (key in api.process.env) environment[key] = api.process.env[key];
          environment.PYTHONUNBUFFERED = "1";
          environment.PYTHONIOENCODING = "utf-8";
          environment.PYTHONUTF8 = "1";
          return environment;
        }())
      });
    } catch (error) {
      setMessage("pythonLaunchError", "error", {error: error.message});
      setProgress(0, false);
      return;
    }
    state.previewProcess = child;
    updateButtons();

    var stdoutBuffer = "";
    var stderr = "";
    var mediaError = null;
    var attached = false;
    var settled = false;
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", function (chunk) {
      stdoutBuffer += chunk;
      var lines = stdoutBuffer.split(/\r?\n/);
      stdoutBuffer = lines.pop();
      lines.forEach(function (line) {
        if (!line.trim()) return;
        var event;
        try { event = JSON.parse(line); } catch (error) { return; }
        if (requestId !== state.previewRequestId) return;
        if (event.type === "progress") {
          setProgress(event.percent, true);
          setMessage("previewProgress", "", {percent: Math.round(event.percent)});
        } else if (event.type === "preview") {
          attached = true;
          attachPreview(event.path, event.previewStartFrame);
        } else if (event.type === "error") {
          mediaError = event;
        }
      });
    });
    child.stderr.on("data", function (chunk) { stderr = (stderr + chunk).slice(-8000); });
    child.on("error", function (error) {
      if (settled || requestId !== state.previewRequestId) return;
      settled = true;
      state.previewProcess = null;
      state.previewError = true;
      setProgress(0, false);
      setMessage("pythonNotStarted", "error", {error: error.message});
      updateEmptyPrompt();
      updateButtons();
    });
    child.on("close", function (code) {
      if (settled || requestId !== state.previewRequestId) return;
      settled = true;
      state.previewProcess = null;
      if (code !== 0 || !attached) {
        state.previewError = true;
        elements.videoStage.classList.add("is-empty");
        setProgress(0, false);
        setRawMessage(mediaError ? mediaErrorText(mediaError) :
          (compactStderr(stderr) || t("mediaError_preview_failed")), "error");
        updateEmptyPrompt();
      }
      updateButtons();
    });
  }

  function refreshFootage() {
    if (state.process || state.updateProcess) return;
    cancelPreview();
    setMessage("refreshing");
    evalHost("AIPT_getFootageContext(" + JSON.stringify(state.language) + ");").then(function (context) {
      if (!context.ok) throw new Error(context.error);
      state.context = context;
      state.point = null;
      state.result = null;
      state.resultPath = null;
      state.previewError = false;
      state.previewStartFrame = 0;
      state.currentFrame = clamp(context.currentSourceFrame, minFrame(), maxFrame());
      resizeVideoStage();
      resetZoom();

      updateSourceDisplay();
      elements.sourceStatus.classList.add("is-ready");
      updatePointDisplay();
      elements.frameSlider.min = String(minFrame());
      elements.frameSlider.max = String(maxFrame());
      elements.frameSlider.value = String(state.currentFrame);
      if (context.requiresFFmpegPreview) {
        preparePreview(context);
      } else {
        setProgress(0, false);
        attachPreview(context.sourcePath, 0);
      }
      updateButtons();
      updateTimeUI();
    }).catch(function (error) {
      cancelPreview();
      state.context = null;
      state.point = null;
      state.result = null;
      state.previewError = false;
      resizeVideoStage();
      resetZoom();
      updateSourceDisplay();
      elements.sourceStatus.classList.remove("is-ready");
      elements.video.pause();
      elements.video.removeAttribute("src");
      elements.video.load();
      elements.videoStage.classList.add("is-empty");
      updateEmptyPrompt();
      setRawMessage(error.message, "error");
      updateButtons();
      updateTimeUI();
    });
  }

  function handleVideoClick(event) {
    if (!state.context || state.process || state.previewProcess || elements.videoStage.classList.contains("is-empty")) return;
    if (!elements.video.paused) elements.video.pause();
    /* The transformed canvas rect includes both pan and zoom, so this still
       converts the click directly to original source pixels. */
    var rect = elements.overlay.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    var x = (event.clientX - rect.left) * state.context.sourceWidth / rect.width;
    var y = (event.clientY - rect.top) * state.context.sourceHeight / rect.height;
    state.point = {
      x: clamp(x, 0, state.context.sourceWidth - 1),
      y: clamp(y, 0, state.context.sourceHeight - 1),
      frame: state.currentFrame
    };
    clearResult();
    updatePointDisplay();
    setMessage("pointSet");
    updateButtons();
    drawOverlay();
  }

  function filePathFromURL(api, value) {
    if (!value) return "";
    var result = String(value);
    try {
      if (result.indexOf("file://") === 0) {
        result = decodeURIComponent(result.replace(/^file:\/\/\/?/, ""));
      } else if (result.charAt(0) === "/") {
        result = decodeURIComponent(result);
      }
    } catch (error) {
      return "";
    }
    if (api.process.platform === "win32") {
      if (/^\/[A-Za-z]:\//.test(result)) result = result.slice(1);
      result = result.replace(/\//g, "\\");
    }
    return result;
  }

  function locationExtensionPath(api) {
    if (!window.location || !window.location.pathname) return "";
    return api.path.dirname(filePathFromURL(api, window.location.pathname));
  }

  function resolveBackend(api) {
    var roots = [];
    var attempts = [];
    var locationRoot = locationExtensionPath(api);
    var systemRoot = "";
    if (csInterface) {
      systemRoot = filePathFromURL(
        api,
        csInterface.getSystemPath(CSInterface.SystemPath.EXTENSION)
      );
    }
    [locationRoot, systemRoot, state.extensionPath].forEach(function (root) {
      if (root && roots.indexOf(root) === -1) roots.push(root);
    });

    for (var i = 0; i < roots.length; i++) {
      var candidate = api.path.join(roots[i], "backend", "tracker.py");
      attempts.push(candidate);
      if (api.fs.existsSync(candidate)) {
        return {root: roots[i], scriptPath: candidate, attempts: attempts};
      }
    }
    return {root: roots[0] || "", scriptPath: "", attempts: attempts};
  }

  function pythonHasRuntime(api, candidate) {
    if (!candidate || typeof api.spawnSync !== "function") return false;
    var probe = [
      "import importlib.util,sys",
      "names=('numpy','cv2','torch','torchvision','imageio_ffmpeg','einops','tapnet')",
      "ok=(3,10)<=sys.version_info[:2]<(3,13) and sys.maxsize>2**32",
      "ok=ok and all(importlib.util.find_spec(name) is not None for name in names)",
      "raise SystemExit(0 if ok else 1)"
    ].join(";");
    try {
      var result = api.spawnSync(candidate, ["-c", probe], {
        windowsHide: true,
        stdio: "ignore",
        timeout: 10000
      });
      return !!result && !result.error && result.status === 0;
    } catch (error) {
      return false;
    }
  }

  function resolvePython(api) {
    var configured = elements.pythonPath.value.trim();
    var candidates = [];
    if (configured) candidates.push(configured);
    candidates = candidates.concat([
      api.path.join(state.extensionPath, "venv", "Scripts", "python.exe"),
      api.path.join(state.extensionPath, "venv", "bin", "python"),
      api.path.join(state.extensionPath, "..", "venv", "Scripts", "python.exe"),
      api.path.join(state.extensionPath, "..", "venv", "bin", "python")
    ]);
    var environment = api.process.env || {};
    var localAppData = environment.LOCALAPPDATA;
    if (!localAppData && environment.USERPROFILE) {
      localAppData = api.path.join(environment.USERPROFILE, "AppData", "Local");
    }
    if (localAppData) {
      candidates.push(api.path.join(
        localAppData, "AI_Point_Tracker", "venv", "Scripts", "python.exe"
      ));
    }

    var checked = [];
    var existingFallback = "";
    for (var i = 0; i < candidates.length; i++) {
      var candidate = candidates[i];
      if (!candidate || checked.indexOf(candidate) !== -1) continue;
      checked.push(candidate);
      if (pythonHasRuntime(api, candidate)) return candidate;
      if (!existingFallback && api.fs.existsSync(candidate)) existingFallback = candidate;
    }
    if (configured) return configured;
    if (existingFallback) return existingFallback;
    return api.process.platform === "win32" ? "python" : "python3";
  }

  function compactStderr(text) {
    var lines = String(text || "").trim().split(/\r?\n/).filter(function (line) {
      return line.trim() && line.indexOf("Traceback") === -1;
    });
    return lines.slice(-3).join(" ").slice(-900);
  }

  function runTracking() {
    if (state.updateProcess || state.previewProcess) return;
    if (state.process) {
      state.cancelRequested = true;
      state.process.kill();
      setMessage("stopping");
      return;
    }
    if (!state.point || !state.context) return;
    var api = getNode();
    if (!api) {
      setMessage("nodeUnavailable", "error");
      return;
    }
    var backend = resolveBackend(api);
    if (!backend.scriptPath) {
      var checked = backend.attempts.length ? backend.attempts.join(" | ") : t("cepPathMissing");
      setMessage("backendMissing", "error", {paths: checked});
      return;
    }
    state.extensionPath = backend.root;
    var scriptPath = backend.scriptPath;

    var outputDir = api.path.join(api.os.tmpdir(), "ai-point-tracker");
    if (!api.fs.existsSync(outputDir)) api.fs.mkdirSync(outputDir);
    var outputPath = api.path.join(outputDir, "track-" + Date.now() + ".json");
    var pythonPath = resolvePython(api);
    var args = [
      scriptPath,
      "--video", state.context.sourceMediaPath || state.context.sourcePath,
      "--points", state.point.x + "," + state.point.y,
      "--start-frame", String(state.point.frame),
      "--direction", state.direction,
      "--trim-start", String(minFrame()),
      "--trim-end", String(maxFrame() + 1),
      "--json-out", outputPath,
      "--no-video",
      "--res", elements.resolution.value,
      "--device", elements.device.value,
      "--lang", state.language
    ];
    if (state.context.requiresFFmpegPreview || state.context.sourceKind === "sequence") {
      args.push(
        "--use-ffmpeg",
        "--input", state.context.sourceInputPath || state.context.sourcePath,
        "--source-kind", state.context.sourceKind || "movie",
        "--source-color-space", state.context.sourceColorSpace || "srgb",
        "--source-sequence-start", String(state.context.sourceSequenceStart || 0),
        "--source-width", String(state.context.sourceWidth),
        "--source-height", String(state.context.sourceHeight),
        "--fps", String(state.context.sourceFrameRate),
        "--source-frame-count", String(state.context.sourceFrameCount)
      );
      if (elements.ffmpegPath.value.trim()) args.push("--ffmpeg", elements.ffmpegPath.value.trim());
    }
    if (elements.checkpointPath.value.trim()) {
      args.push("--checkpoint", elements.checkpointPath.value.trim());
    }

    if (!elements.video.paused) elements.video.pause();
    clearResult();
    state.cancelRequested = false;
    setProgress(0, true, true);
    setMessage("initializing");
    updateButtons();

    var child;
    try {
      child = api.spawn(pythonPath, args, {
        cwd: api.path.dirname(scriptPath),
        windowsHide: true,
        env: (function () {
          var environment = {};
          var key;
          for (key in api.process.env) environment[key] = api.process.env[key];
          environment.PYTHONUNBUFFERED = "1";
          environment.PYTHONIOENCODING = "utf-8";
          environment.PYTHONUTF8 = "1";
          return environment;
        }())
      });
    } catch (error) {
      setMessage("pythonLaunchError", "error", {error: error.message});
      setProgress(0, false);
      updateButtons();
      return;
    }
    state.process = child;
    updateButtons();

    var stdoutBuffer = "";
    var stderr = "";
    var backendError = "";
    var backendErrorCode = "";
    var settled = false;
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", function (chunk) {
      stdoutBuffer += chunk;
      var lines = stdoutBuffer.split(/\r?\n/);
      stdoutBuffer = lines.pop();
      lines.forEach(function (line) {
        if (!line.trim()) return;
        var event;
        try { event = JSON.parse(line); } catch (error) { return; }
        if (event.type === "video") {
          setProgress(0, true, true);
          setMessage("videoPrepared");
        } else if (event.type === "stage") {
          setProgress(0, true, event.stage === "initializing");
          setRawMessage(event.message);
        } else if (event.type === "progress") {
          setProgress(event.percent, true);
          var directionKey = event.direction === "backward" ? "directionBackward" : "directionForward";
          setMessage("progress", "", {
            direction: t(directionKey),
            frame: event.frame,
            current: event.current,
            total: event.total
          });
        } else if (event.type === "log") {
          setRawMessage(event.message);
        } else if (event.type === "error") {
          backendError = event.message;
          backendErrorCode = event.code || "";
        }
      });
    });
    child.stderr.on("data", function (chunk) {
      stderr = (stderr + chunk).slice(-12000);
    });
    child.on("error", function (error) {
      if (settled) return;
      settled = true;
      state.process = null;
      setProgress(0, false);
      setMessage("pythonNotStarted", "error", {error: error.message});
      updateButtons();
    });
    child.on("close", function (code) {
      if (settled) return;
      settled = true;
      state.process = null;
      updateButtons();
      if (state.cancelRequested) {
        state.cancelRequested = false;
        setProgress(0, false);
        setMessage("cancelled");
        return;
      }
      if (code !== 0) {
        setProgress(0, false);
        if (backendErrorCode === "dependencies_missing") {
          setMessage("dependenciesMissing", "error");
          return;
        }
        var errorDetails = backendError || compactStderr(stderr);
        if (errorDetails) {
          setRawMessage(errorDetails, "error");
        } else {
          setMessage("pythonExitCode", "error", {code: code});
        }
        return;
      }
      try {
        var payload = JSON.parse(api.fs.readFileSync(outputPath, "utf8"));
        if (!payload.tracks || !payload.tracks.length || !payload.tracks[0].positions.length) {
          throw new Error(t("emptyResult"));
        }
        state.result = payload;
        state.resultPath = outputPath;
        setProgress(100, true);
        setMessage("trackingComplete", "success", {count: payload.tracks[0].positions.length});
        updateButtons();
        drawOverlay();
      } catch (error) {
        setProgress(0, false);
        setMessage("resultReadError", "error", {error: error.message});
      }
    });
  }

  function applyToNull() {
    if (!state.result || !state.resultPath || !state.context || state.process || state.updateProcess) return;
    elements.applyButton.disabled = true;
    setMessage("applying");
    var contextText = JSON.stringify(state.context);
    var call = "AIPT_applyTrackToNull(" + JSON.stringify(contextText) + "," +
      JSON.stringify(state.resultPath) + "," + JSON.stringify(state.language) + ");";
    evalHost(call).then(function (response) {
      if (!response.ok) throw new Error(response.error);
      var messageKey = response.occludedFrames ? "nullCompleteWithOccluded" : "nullComplete";
      setMessage(messageKey, "success", {
        name: response.nullName,
        count: response.keyframes,
        occluded: response.occludedFrames
      });
      updateButtons();
    }).catch(function (error) {
      setRawMessage(error.message, "error");
      updateButtons();
    });
  }

  function loadSettings() {
    elements.pythonPath.value = localStorage.getItem("aipt.pythonPath") || "";
    elements.checkpointPath.value = localStorage.getItem("aipt.checkpointPath") || "";
    elements.ffmpegPath.value = localStorage.getItem("aipt.ffmpegPath") || "";
    elements.resolution.value = localStorage.getItem("aipt.resolution") || "512";
    elements.device.value = localStorage.getItem("aipt.device") || "auto";
  }

  function saveSettings() {
    localStorage.setItem("aipt.pythonPath", elements.pythonPath.value.trim());
    localStorage.setItem("aipt.checkpointPath", elements.checkpointPath.value.trim());
    localStorage.setItem("aipt.ffmpegPath", elements.ffmpegPath.value.trim());
    localStorage.setItem("aipt.resolution", elements.resolution.value);
    localStorage.setItem("aipt.device", elements.device.value);
    setMessage("settingsSaved", "success");
  }

  function parseUpdaterPayload(stdout) {
    var lines = String(stdout || "").trim().split(/\r?\n/).reverse();
    for (var i = 0; i < lines.length; i++) {
      if (!lines[i].trim()) continue;
      try { return JSON.parse(lines[i]); } catch (error) { return null; }
    }
    return null;
  }

  function updateErrorText(payload) {
    var code = payload && payload.code;
    if (code === "network") return t("updateError_network");
    if (code === "rate_limited") return t("updateError_rate_limited");
    if (code === "invalid_response") return t("updateError_invalid_response");
    if (code === "invalid_package") return t("updateError_invalid_package");
    if (code === "no_releases") return t("updateError_no_releases");
    if (code === "install_failed") return t("updateError_install_failed");
    return t("updateError_unknown", {
      detail: payload && payload.detail ? payload.detail : t("updateError_invalid_response")
    });
  }

  function runUpdate(mode, rollbackRelease) {
    if (state.process || state.updateProcess) return;
    if (mode === "install" && (!state.updateInfo || state.updatePhase !== "available")) return;
    if (mode === "rollback" && !rollbackRelease) return;
    var releaseInfo = mode === "rollback" ? rollbackRelease : state.updateInfo;
    var api = getNode();
    if (!api) {
      setMessage("nodeUnavailable", "error");
      return;
    }
    var backend = resolveBackend(api);
    if (!backend.scriptPath) {
      var checked = backend.attempts.length ? backend.attempts.join(" | ") : t("cepPathMissing");
      setMessage("backendMissing", "error", {paths: checked});
      return;
    }
    state.extensionPath = backend.root;
    var updaterPath = api.path.join(backend.root, "backend", "updater.py");
    if (!api.fs.existsSync(updaterPath)) {
      setMessage("updateUpdaterMissing", "error");
      return;
    }

    var args = [
      updaterPath,
      mode,
      "--repo", UPDATE_REPO,
      "--current", CURRENT_VERSION,
      "--channel", state.updateChannel
    ];
    if (mode === "install" || mode === "rollback") {
      args.push(
        "--target", backend.root,
        "--url", releaseInfo.zipball_url,
        "--expected-version", releaseInfo.version
      );
    }

    var child;
    try {
      child = api.spawn(resolvePython(api), args, {
        cwd: api.path.dirname(updaterPath),
        windowsHide: true,
        env: (function () {
          var environment = {};
          var key;
          for (key in api.process.env) environment[key] = api.process.env[key];
          environment.PYTHONUNBUFFERED = "1";
          environment.PYTHONIOENCODING = "utf-8";
          environment.PYTHONUTF8 = "1";
          return environment;
        }())
      });
    } catch (error) {
      state.updatePhase = state.updateInfo ? "available" : "idle";
      setMessage("pythonNotStarted", "error", {error: error.message});
      updateButtons();
      return;
    }

    state.updateProcess = child;
    state.updateAction = mode;
    state.updatePhase = mode === "check" ? "checking" : "installing";
    if (mode === "check") {
      setMessage("updateChecking");
    } else if (mode === "rollback") {
      setMessage("rollbackDownloading", "", {version: releaseInfo.version});
    } else {
      setMessage("updateDownloading", "", {version: releaseInfo.version});
    }
    updateButtons();

    var stdout = "";
    var stderr = "";
    var settled = false;
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", function (chunk) { stdout += chunk; });
    child.stderr.on("data", function (chunk) { stderr = (stderr + chunk).slice(-8000); });

    child.on("error", function (error) {
      if (settled) return;
      settled = true;
      state.updateProcess = null;
      state.updatePhase = state.updateInfo ? "available" : "idle";
      setMessage("pythonNotStarted", "error", {error: error.message});
      updateButtons();
    });
    child.on("close", function () {
      if (settled) return;
      settled = true;
      state.updateProcess = null;
      var payload = parseUpdaterPayload(stdout);
      if (!payload) {
        state.updatePhase = state.updateInfo ? "available" : "idle";
        setMessage("updateFailed", "error", {error: compactStderr(stderr) || t("updateError_invalid_response")});
        updateButtons();
        return;
      }
      if (!payload.ok) {
        state.updatePhase = state.updateInfo ? "available" : "idle";
        var failureKey = mode === "check" ? "updateCheckFailed" : mode === "rollback" ? "rollbackFailed" : "updateFailed";
        setMessage(failureKey, "error", {error: updateErrorText(payload)});
        updateButtons();
        return;
      }

      if (mode === "check") {
        state.rollbackInfo = Array.isArray(payload.rollbacks) ? payload.rollbacks : [];
        if (payload.update_available) {
          state.updateInfo = payload;
          state.updatePhase = "available";
          setMessage("updateFound", "success", {version: payload.version});
        } else {
          state.updateInfo = null;
          state.updatePhase = "idle";
          setMessage("updateLatest", "success", {version: CURRENT_VERSION});
        }
      } else {
        state.updateInfo = null;
        state.updatePhase = "installed";
        if (mode === "rollback") localStorage.setItem(WHATS_NEW_STORAGE_KEY, payload.version);
        setMessage("panelRestarting", "success", {version: payload.version});
        updateButtons();
        setTimeout(function () { window.location.reload(); }, 900);
        return;
      }
      updateButtons();
    });
  }

  function handleUpdateClick() {
    runUpdate(state.updatePhase === "available" ? "install" : "check");
  }

  function setUpdateChannel(channel) {
    if (state.process || state.updateProcess || ["main", "beta"].indexOf(channel) === -1) return;
    if (state.updateChannel === channel) return;
    state.updateChannel = channel;
    state.updateInfo = null;
    state.rollbackInfo = [];
    state.updatePhase = "idle";
    localStorage.setItem("aipt.updateChannel", channel);
    setMessage("updateChannelChanged", "", {channel: channel === "beta" ? "Beta" : "Main"});
    updateButtons();
  }

  function handleRollbackClick() {
    var version = elements.rollbackVersion.value;
    var release = state.rollbackInfo.filter(function (candidate) {
      return candidate.version === version;
    })[0];
    if (!release || state.process || state.updateProcess) return;
    if (!window.confirm(t("rollbackConfirm", {version: release.version}))) return;
    runUpdate("rollback", release);
  }

  function bindEvents() {
    elements.refreshButton.addEventListener("click", refreshFootage);
    elements.updateButton.addEventListener("click", handleUpdateClick);
    elements.whatsNewButton.addEventListener("click", function () { openWhatsNew(CURRENT_VERSION, true); });
    elements.rollbackButton.addEventListener("click", handleRollbackClick);
    elements.updateChannelButtons.forEach(function (button) {
      button.addEventListener("click", function () {
        setUpdateChannel(button.getAttribute("data-update-channel"));
      });
    });
    elements.languageButtons.forEach(function (button) {
      button.addEventListener("click", function () {
        applyLanguage(button.getAttribute("data-language"));
      });
    });
    elements.resetZoomButton.addEventListener("click", resetZoom);
    elements.videoStage.addEventListener("wheel", handleVideoWheel, {passive: false});
    elements.videoStage.addEventListener("mousedown", handlePanStart);
    elements.videoStage.addEventListener("auxclick", function (event) {
      if (event.button === 1) event.preventDefault();
    });
    document.addEventListener("mousemove", handlePanMove);
    document.addEventListener("mouseup", handlePanEnd);
    window.addEventListener("blur", handlePanEnd);
    elements.overlay.addEventListener("click", handleVideoClick);
    elements.clearPointButton.addEventListener("click", clearPoint);
    elements.trackButton.addEventListener("click", runTracking);
    elements.directionButtons.forEach(function (button) {
      button.addEventListener("click", function () {
        setDirection(button.getAttribute("data-direction"));
      });
    });
    elements.applyButton.addEventListener("click", applyToNull);
    elements.saveSettingsButton.addEventListener("click", saveSettings);

    elements.playButton.addEventListener("click", function () {
      if (elements.video.paused) {
        if (state.currentFrame >= maxFrame()) setCurrentFrame(minFrame());
        elements.video.play();
      } else {
        elements.video.pause();
      }
    });
    elements.previousButton.addEventListener("click", function () {
      setCurrentFrame(state.currentFrame - 1);
    });
    elements.nextButton.addEventListener("click", function () {
      setCurrentFrame(state.currentFrame + 1);
    });
    elements.frameSlider.addEventListener("input", function () {
      setCurrentFrame(Number(elements.frameSlider.value));
    });

    elements.video.addEventListener("loadedmetadata", function () {
      if (!state.context) return;
      state.previewError = false;
      elements.videoStage.classList.remove("is-empty");
      resizeVideoStage();
      setCurrentFrame(state.currentFrame, true);
      updateButtons();
    });
    elements.video.addEventListener("timeupdate", function () {
      if (!state.context || state.process) return;
      var trimOutTime = (maxFrame() + 1 - state.previewStartFrame) / state.context.sourceFrameRate;
      if (elements.video.currentTime >= trimOutTime - 0.00001) {
        setCurrentFrame(maxFrame(), true);
        return;
      }
      state.currentFrame = clamp(
        state.previewStartFrame + Math.floor(elements.video.currentTime * state.context.sourceFrameRate + 0.0001),
        minFrame(),
        maxFrame()
      );
      updateTimeUI();
    });
    elements.video.addEventListener("play", function () {
      elements.playButton.classList.add("is-playing");
      elements.playButton.setAttribute("aria-pressed", "true");
    });
    elements.video.addEventListener("pause", function () {
      elements.playButton.classList.remove("is-playing");
      elements.playButton.setAttribute("aria-pressed", "false");
    });
    elements.video.addEventListener("ended", function () {
      elements.playButton.classList.remove("is-playing");
      elements.playButton.setAttribute("aria-pressed", "false");
    });
    elements.video.addEventListener("error", function () {
      if (!state.context || !elements.video.getAttribute("src") || state.previewProcess) return;
      if (!state.context.requiresFFmpegPreview) {
        /* MP4 is only a container: CEP may reject HEVC and other codecs.
           Reuse the cached FFmpeg path for both preview and tracking. */
        state.context.requiresFFmpegPreview = true;
        state.previewError = false;
        preparePreview(state.context, true);
        return;
      }
      state.previewError = true;
      elements.videoStage.classList.add("is-empty");
      updateEmptyPrompt();
      setMessage("decodeError", "error");
    });
    window.addEventListener("resize", function () {
      resizeVideoStage();
      drawOverlay();
    });
  }

  function init() {
    [
      "refreshButton", "updateButton", "sourceStatus", "layerName", "compName", "sourceMeta",
      "viewerSection", "videoStage", "video", "overlay", "emptyState", "resetZoomButton", "playButton",
      "previousButton", "nextButton", "timeLabel", "frameSlider", "frameLabel",
      "pointLabel", "clearPointButton", "trackButton", "trackButtonLabel", "applyButton", "message",
      "progressBar", "progressLabel", "pythonPath", "checkpointPath", "ffmpegPath", "resolution",
      "device", "saveSettingsButton", "versionLabel", "updateButtonLabel", "updateChannelHint",
      "rollbackDetails", "rollbackVersion", "rollbackButton", "whatsNewButton"
    ].forEach(function (id) { elements[id] = byId(id); });
    elements.progressWrap = document.querySelector(".progress-wrap");
    elements.updateChannelButtons = Array.prototype.slice.call(
      document.querySelectorAll("[data-update-channel]")
    );
    elements.directionButtons = Array.prototype.slice.call(
      document.querySelectorAll(".direction-control button")
    );
    elements.languageButtons = Array.prototype.slice.call(
      document.querySelectorAll(".language-switch button")
    );

    loadSettings();
    elements.versionLabel.textContent = "v" + CURRENT_VERSION;
    bindEvents();
    applyLanguage(state.language);
    if (localStorage.getItem(WHATS_NEW_STORAGE_KEY) !== CURRENT_VERSION) {
      openWhatsNew(CURRENT_VERSION, true);
    }
    resizeVideoStage();
    if (isCEP) {
      state.extensionPath = csInterface.getSystemPath(CSInterface.SystemPath.EXTENSION);
      refreshFootage();
    } else {
      setMessage("openInAE", "error");
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
}());
