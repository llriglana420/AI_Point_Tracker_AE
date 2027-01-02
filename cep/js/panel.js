(function () {
  "use strict";

  var CURRENT_VERSION = "1.0.20a";
  var UPDATE_REPO = "llriglana420/Open_tracker_AE";
  var WHATS_NEW_STORAGE_KEY = "aipt.whatsNewSeenVersion";
  var TRACK_COLORS = ["#3b8bff", "#59d6a3", "#f59e0b", "#e879f9", "#22d3ee", "#fb7185", "#a3e635"];
  /* AE label palette (verified in AE 26.x prefs): 1 Red, 2 Yellow, 3 Aqua, 4 Pink, 5 Lavender, 6 Peach, 7 Sea Foam,
     8 Blue, 9 Green, 10 Purple, 11 Orange, 12 Brown, 13 Fuchsia, 14 Cyan, 15 Sandstone, 16 Dark Green */
  var TRACK_AE_LABELS = {"#3b8bff": 8, "#59d6a3": 9, "#f59e0b": 11, "#e879f9": 13, "#22d3ee": 14, "#fb7185": 1, "#a3e635": 2};
  var MANUAL_COLOR = "#ffd166";
  var OCCLUDED_COLOR = "#ff5964";
  var JUMP_COLOR = "#ff9f43";

  var csInterface = window.CSInterface ? new CSInterface() : null;
  var isCEP = !!window.__adobe_cep__;
  var node = null;

  var state = {
    context: null,
    points: [],
    groups: [],
    activeGroupId: null,
    groupSelection: [],
    addTargetGroupId: null,
    adjustPointId: null,
    nextPointId: 1,
    nextGroupId: 1,
    showTrajectories: true,
    lockView: false,
    footageLoadingStage: "",
    footageLoadingDetail: "",
    patchReferencePointId: null,
    patchMode: "side",
    patchEditChannel: (localStorage.getItem("aipt.patchEditChannel") || "pos"),
    patchOpacity: 0.5,
    patchRefSource: localStorage.getItem("aipt.patchRefSource") === "anchor" ? "anchor" : "model",
    patchDiffGain: 3,
    patchDiffMeanPercent: null,
    patchLargeOpen: false,
    diagTimelineCollapsed: (function () { try { return localStorage.getItem("aipt.diagTimelineCollapsed") === "1"; } catch (e) { return false; } })(),
    diagTimelineDragging: false,
    sessionSaveTimer: null,
    sessionDirty: false,
    lastSessionCoreJson: "",
    sessionCandidate: null,
    sessionBannerDismissed: false,
    sessionRestoring: false,
    importTrackBusy: false,
    refineApplyBusy: false,
    refineApplyFeedback: null,
    patchEditMode: false,
    patchEditDragging: false,
    startupActive: false,
    patchRequestedReferenceKey: "",
    patchCache: {},
    patchSelectSignature: "",
    patchCurrentTimer: null,
    patchCurrentScheduled: false,
    process: null,
    previewProcess: null,
    probeProcess: null,
    directPreviewTimer: null,
    usingConvertedPreview: false,
    directDecoding: false,
    previewRequestId: 0,
    previewStartFrame: 0,
    previewError: false,
    updateProcess: null,
    updatePhase: "idle",
    updateFeedback: null,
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
    whatsNewVersion: CURRENT_VERSION,
    sceneMode: localStorage.getItem("aipt.sceneMode") || "off",
    frameEngine: localStorage.getItem("aipt.frameEngine") || "ffmpeg",
    detectedCuts: [],
    overlayOpacity: 1,
    overlayLineScale: 1,
    sceneScanDoneOnce: false,
    sceneScanning: false,
    scenePause: null,
    sceneSessionActive: false,
    aeRenderBusy: false
  };

  var elements = {};
  var patchVideo = null;
  var patchReferenceRequestId = 0;
  var patchManualUndoStack = [];
  var patchLargeView = null;
  var patchCurrentScratch = null;
  var patchDiffRefScratch = null;
  var startupTimer = null;
  var playbackSyncRaf = null;
  var patchFrameCache = {};
  var patchRenderGeneration = 0;
  var patchRenderActive = false;
  var patchRenderProgress = {done: 0, total: 0};
  var patchCachePlayer = null;
  var patchScrubState = null;
  var patchScrubRaf = null;
  var pendingScrubFrame = null;
  var PATCH_CACHE_RES = 384;
  var PATCH_CACHE_LIMIT = 220;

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
      historyTitle: t("whatsNewHistoryTitle"),
      currentLabel: t("whatsNewCurrentBadge"),
      items: items,
      history: window.AIPT_I18N.history ? window.AIPT_I18N.history(state.language, targetVersion) : []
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
    overlayPathListSignature = "";
    updatePointDisplay();
    updateEmptyPrompt();
    updateButtons();
    if (state.messageKey) setMessage(state.messageKey, state.messageType, state.messageParams);
    if (state.updateFeedback) syncUpdateFeedback();
    if (window.AIPT_UI && window.AIPT_UI.getState().whatsNew.visible) {
      openWhatsNew(state.whatsNewVersion, false);
    }
    renderCreditsList();
    if (typeof updatePatchControls === "function") updatePatchControls();
    if (typeof syncRefineApplyFeedback === "function") syncRefineApplyFeedback();
    if (typeof renderSessionBanner === "function") renderSessionBanner();
    if (typeof drawDiagnosticTimeline === "function") drawDiagnosticTimeline();
    if (typeof syncModelPresetUI === "function") syncModelPresetUI();
    if (typeof syncRawModelSwitchUI === "function") syncRawModelSwitchUI();
    if (typeof syncSessionFileFeedback === "function") syncSessionFileFeedback();
  }

  function setFootageLoading(stage, detail) {
    var validStages = ["layer", "codec", "preview", "video"];
    state.footageLoadingStage = validStages.indexOf(stage) !== -1 ? stage : "";
    state.footageLoadingDetail = detail || "";
    if (!elements.footageLoadingPanel) return;
    var active = !!state.footageLoadingStage;
    elements.footageLoadingPanel.hidden = !active;
    if (typeof syncStartupOverlay === "function") syncStartupOverlay();
    if (!active) return;
    var defaults = {
      layer: t("bootLoadingLayerDetail"),
      codec: t("bootLoadingCodecDetail"),
      preview: t("bootLoadingPreviewDetail"),
      video: t("bootLoadingVideoDetail")
    };
    if (elements.footageLoadingDetail) elements.footageLoadingDetail.textContent = state.footageLoadingDetail || defaults[state.footageLoadingStage];
    var currentIndex = validStages.indexOf(state.footageLoadingStage);
    var stepElements = [elements.footageStepLayer, elements.footageStepCodec, elements.footageStepPreview, elements.footageStepVideo];
    stepElements.forEach(function (step, index) {
      if (!step || !step.classList) return;
      step.classList.toggle("is-done", index < currentIndex);
      step.classList.toggle("is-active", index === currentIndex);
    });
  }

  function setProgress(percent, visible, indeterminate, etaText, extra) {
    var value = clamp(Number(percent) || 0, 0, 100);
    var showOverlay = !!(extra && extra.overlay !== false && visible !== false);
    if (window.AIPT_UI) {
      window.AIPT_UI.setProgress(value, visible !== false, !!indeterminate,
        visible !== false ? (etaText || "") : "",
        visible !== false && extra ? {
          overlay: showOverlay,
          title: extra.title || "",
          detail: extra.detail || "",
          cancelLabel: extra.cancelLabel || ""
        } : null);
      return;
    }
    if (!elements.progressWrap) return;
    elements.progressWrap.classList.toggle("is-visible", visible !== false);
    elements.progressWrap.classList.toggle("is-indeterminate", !!indeterminate);
    elements.progressBar.style.transform = "scaleX(" + (indeterminate ? 0.35 : value / 100) + ")";
    elements.progressLabel.textContent = indeterminate ? "…" : Math.round(value) + "%";
    if (elements.etaLabel) elements.etaLabel.textContent = visible !== false && etaText ? etaText : "";
  }

  function handleCheckpointProgressEvent(event) {
    var doneMb = Math.round(Number(event.downloadedMb) || 0);
    var totalRaw = Number(event.totalMb) || 0;
    var totalText = totalRaw > 0 ? String(Math.round(totalRaw)) : "…";
    var speed = (Number(event.speedMbps) || 0).toFixed(1);
    var etaSeconds = Number(event.etaSeconds) || 0;
    var etaText = etaSeconds > 0 ? t("etaRemaining", {time: formatEtaTime(etaSeconds)}) : t("etaEstimating");
    setProgress(Number(event.percent) || 0, true, false, etaText, {
      title: t("overlayCheckpointTitle"),
      detail: t("overlayCheckpointDetail", {done: doneMb, total: totalText, speed: speed}),
      cancelLabel: t("cancelTracking")
    });
    if (event.message && typeof setRawMessage === "function") setRawMessage(event.message);
  }

  function cancelActiveTrackingFromOverlay() {
    if (state.process) {
      state.cancelRequested = true;
      try { state.process.kill(); } catch (killError) {}
      setMessage("stopping");
      return;
    }
    if (state.scenePause) {
      if (typeof resolveScenePause === "function") resolveScenePause("cancel");
      return;
    }
    if (state.sceneSessionActive || state.sceneScanning) {
      state.cancelRequested = true;
      setMessage("stopping");
    }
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
    var baseIn = typeof state.context.sourceTrimInFrame === "number" ? state.context.sourceTrimInFrame : 0;
    if (typeof state.customTrimIn === "number") return clamp(state.customTrimIn, baseIn, baseIn + 1000000);
    return baseIn;
  }

  function maxFrame() {
    if (!state.context) return 0;
    var baseIn = typeof state.context.sourceTrimInFrame === "number" ? state.context.sourceTrimInFrame : 0;
    var lastFrame = typeof state.context.sourceTrimOutFrameExclusive === "number" ?
      state.context.sourceTrimOutFrameExclusive : (typeof state.context.sourceFrameCount === "number" ? state.context.sourceFrameCount : baseIn + 1);
    var baseOut = Math.max(baseIn, lastFrame - 1);
    if (typeof state.customTrimOut === "number") return Math.max(minFrame(), clamp(state.customTrimOut, baseIn, baseOut));
    return Math.max(minFrame(), baseOut);
  }

  function syncTrackRangeUI() {
    if (!elements || !elements.trackRangeIn || !elements.trackRangeOut) return;
    if (!state.context) {
      elements.trackRangeIn.disabled = true;
      elements.trackRangeOut.disabled = true;
      if (elements.trackRangeCount) elements.trackRangeCount.textContent = "";
      return;
    }
    var baseIn = typeof state.context.sourceTrimInFrame === "number" ? state.context.sourceTrimInFrame : 0;
    var baseOutEx = typeof state.context.sourceTrimOutFrameExclusive === "number" ?
      state.context.sourceTrimOutFrameExclusive : (state.context.sourceFrameCount || baseIn + 1);
    var maxRel = Math.max(0, (baseOutEx - 1) - baseIn);
    var inRel = minFrame() - baseIn;
    var outRel = maxFrame() - baseIn;
    var busy = !!(state.process || state.updateProcess || state.sceneSessionActive);
    elements.trackRangeIn.disabled = busy;
    elements.trackRangeOut.disabled = busy;
    elements.trackRangeIn.max = String(maxRel);
    elements.trackRangeOut.max = String(maxRel);
    elements.trackRangeIn.value = String(inRel);
    elements.trackRangeOut.value = String(outRel);
    if (elements.trackRangeCount) {
      var count = maxFrame() - minFrame() + 1;
      elements.trackRangeCount.textContent = t("trackRangeCountText", {count: count});
      elements.trackRangeCount.classList.toggle("is-warn", count < 2);
    }
    if (elements.trackRangeCount && elements.trackRangeCount.classList) {
      elements.trackRangeCount.title = t("trackRangeCountTitle");
    }
    if (elements.frameSlider) {
      elements.frameSlider.min = String(minFrame());
      elements.frameSlider.max = String(maxFrame());
    }
  }

  function commitTrackRange(inRel, outRel, changedSide) {
    if (!state.context) return;
    var baseIn = typeof state.context.sourceTrimInFrame === "number" ? state.context.sourceTrimInFrame : 0;
    var baseOutEx = typeof state.context.sourceTrimOutFrameExclusive === "number" ?
      state.context.sourceTrimOutFrameExclusive : (state.context.sourceFrameCount || baseIn + 1);
    var maxRel = Math.max(0, (baseOutEx - 1) - baseIn);
    inRel = clamp(Math.round(Number(inRel) || 0), 0, maxRel);
    outRel = clamp(Math.round(Number(outRel) || 0), 0, maxRel);
    if (inRel > outRel) {
      if (changedSide === "in") outRel = inRel; else inRel = outRel;
    }
    state.customTrimIn = baseIn + inRel;
    state.customTrimOut = baseIn + outRel;
    var cf = clamp(state.currentFrame, minFrame(), maxFrame());
    setCurrentFrame(cf, true);
    syncTrackRangeUI();
    updateSourceDisplay();
    updateButtons();
    drawOverlay();
  }

  function updateSourceDisplay() {
    if (state.context) {
      var context = state.context;
      elements.layerName.textContent = context.layerName;
      elements.compName.textContent = context.compName + " · " + context.sourceName;
      elements.sourceMetaFormat.textContent = t("sourceMetaFormat", {
        width: context.sourceWidth,
        height: context.sourceHeight,
        fps: Number(context.sourceFrameRate.toFixed(3))
      });
      elements.sourceMetaRange.textContent = t("sourceMetaRange", {
        min: minFrame(),
        max: maxFrame(),
        count: maxFrame() - minFrame() + 1
      });
      elements.sourceMetaRange.hidden = false;
    } else {
      elements.layerName.textContent = t("noLayer");
      elements.compName.textContent = t("selectLayer");
      elements.sourceMetaFormat.textContent = t("sourceMetaEmpty");
      elements.sourceMetaRange.textContent = "";
      elements.sourceMetaRange.hidden = true;
    }
  }

  function findGroup(id) {
    for (var i = 0; i < state.groups.length; i++) if (state.groups[i].id === id) return state.groups[i];
    return null;
  }

  function findPoint(id) {
    for (var i = 0; i < state.points.length; i++) if (state.points[i].id === id) return state.points[i];
    return null;
  }

  function pointsForGroup(groupId) {
    return state.points.filter(function (point) { return point.groupId === groupId; });
  }

  function trackablePoints(pointIds) {
    return state.points.filter(function (point) {
      var group = findGroup(point.groupId);
      return point.enabled && group && group.enabled &&
        (!pointIds || pointIds.indexOf(point.id) !== -1);
    });
  }

  function activeGroup() {
    return findGroup(state.activeGroupId) || state.groups[0] || null;
  }

  function nextColor() {
    var used = {};
    state.groups.forEach(function (group) { used[group.color] = true; });
    for (var i = 0; i < TRACK_COLORS.length; i++) if (!used[TRACK_COLORS[i]]) return TRACK_COLORS[i];
    return TRACK_COLORS[(state.nextGroupId - 1) % TRACK_COLORS.length];
  }

  function colorForAELabel(labelIndex) {
    var idx = Number(labelIndex);
    if (idx > 0) {
      for (var key in TRACK_AE_LABELS) {
        if (Object.prototype.hasOwnProperty.call(TRACK_AE_LABELS, key) && TRACK_AE_LABELS[key] === idx) return key;
      }
    }
    return null;
  }

  function colorLabel(color) {
    var key = String(color || "").toLowerCase();
    if (TRACK_AE_LABELS[key]) return TRACK_AE_LABELS[key];
    var refs = {1: [181, 56, 56], 2: [228, 216, 76], 3: [169, 203, 199], 4: [229, 188, 201], 5: [169, 169, 202],
      6: [231, 193, 158], 7: [179, 199, 179], 8: [103, 125, 224], 9: [74, 164, 76], 10: [142, 44, 154],
      11: [232, 146, 13], 12: [127, 69, 42], 13: [244, 109, 214], 14: [61, 162, 165], 15: [168, 150, 119], 16: [30, 64, 30]};
    var m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/.exec(key);
    if (!m) return 8;
    var rgb = [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)];
    var best = 8, bestDist = Infinity;
    Object.keys(refs).forEach(function (k) {
      var r = refs[k];
      var d = Math.pow(rgb[0] - r[0], 2) + Math.pow(rgb[1] - r[1], 2) + Math.pow(rgb[2] - r[2], 2);
      if (d < bestDist) { bestDist = d; best = Number(k); }
    });
    return best;
  }

  function nextPointColor(groupId) {
    var used = {};
    pointsForGroup(groupId).forEach(function (point) { if (point.color) used[point.color] = true; });
    for (var i = 0; i < TRACK_COLORS.length; i++) if (!used[TRACK_COLORS[i]]) return TRACK_COLORS[i];
    var group = findGroup(groupId);
    if (group && group.color && !used[group.color]) return group.color;
    return TRACK_COLORS[pointsForGroup(groupId).length % TRACK_COLORS.length];
  }

  function pointColor(point, group) {
    return (point && point.color) || (group && group.color) || "#3b8bff";
  }

  function createElement(tag, className, text) {
    var element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  }

  function createActionButton(text, className, handler, title) {
    var button = createElement("button", className, text);
    button.type = "button";
    if (title) button.title = title;
    button.addEventListener("click", function (event) {
      event.stopPropagation();
      handler();
    });
    return button;
  }

  function resetAllPoints() {
    state.lockView = false;
    state.patchReferencePointId = null;
    state.patchRequestedReferenceKey = "";
    state.patchSelectSignature = "";
    state.patchCurrentScheduled = false;
    state.points = [];
    state.groups = [];
    state.activeGroupId = null;
    state.groupSelection = [];
    state.addTargetGroupId = null;
    state.adjustPointId = null;
    setProgress(0, false);
  }

  function nextObjectNumber() {
    var used = {};
    state.groups.forEach(function (group) {
      if (group.number > 0) used[group.number] = true;
    });
    var number = 1;
    while (used[number]) number++;
    return number;
  }

  function addPointAt(x, y, frame) {
    var groupId = "g" + (state.nextGroupId++);
    var pointId = "p" + (state.nextPointId++);
    var objectNumber = nextObjectNumber();
    var color = nextColor();
    var group = {
      id: groupId,
      number: objectNumber,
      name: t("objectName", {number: objectNumber}),
      color: color,
      label: colorLabel(color),
      enabled: true,
      pathVisible: true,
      mode: "chain",
      referenceFrame: frame,
      transform: {position: true, rotation: false, scale: false}
    };
    var point = {
      id: pointId,
      groupId: groupId,
      color: color,
      x: x,
      y: y,
      frame: frame,
      enabled: true,
      result: null,
      manualFrames: {}
    };
    state.groups.push(group);
    state.points.push(point);
    state.activeGroupId = groupId;
    state.groupSelection = [groupId];
    setMessage("pointAdded", "", {frame: frame - minFrame()});
    updatePointDisplay();
    updateButtons();
    drawOverlay();
  }

  function addPointToGroup(groupId, x, y, frame) {
    var group = findGroup(groupId);
    if (!group) { addPointAt(x, y, frame); return; }
    if (!group.mode) group.mode = "chain";
    var existing = null;
    var members = pointsForGroup(groupId);
    var isTemporalChain = !group.mode || group.mode === "chain";
    if (isTemporalChain) {
      for (var i = 0; i < members.length; i++) {
        if (members[i].frame === frame) { existing = members[i]; break; }
      }
    }
    if (existing) {
      existing.x = x;
      existing.y = y;
      existing.result = null;
      existing.manualFrames = {};
    } else {
      state.points.push({
        id: "p" + (state.nextPointId++),
        groupId: groupId,
        color: nextPointColor(groupId),
        x: x, y: y, frame: frame, enabled: true, result: null, manualFrames: {}
      });
    }
    group.customTrack = null;
    group.partialBackup = null;
    group.smoothedResult = null;
    group.smoothHistory = [];
    state.activeGroupId = groupId;
    state.adjustPointId = null;
    setMessage("anchorAdded", "", {name: group.name, frame: frame});
    updatePointDisplay();
    updateButtons();
    drawOverlay();
  }

  function deleteGroup(groupId) {
    if (state.addTargetGroupId === groupId) state.addTargetGroupId = null;
    state.points = state.points.filter(function (point) { return point.groupId !== groupId; });
    state.groups = state.groups.filter(function (group) { return group.id !== groupId; });
    state.groupSelection = state.groupSelection.filter(function (id) { return id !== groupId; });
    if (state.adjustPointId && !findPoint(state.adjustPointId)) state.adjustPointId = null;
    if (!findGroup(state.activeGroupId)) state.activeGroupId = state.groups.length ? state.groups[0].id : null;
    updatePointDisplay();
    updateButtons();
    drawOverlay();
  }

  function deletePoint(pointId) {
    var point = findPoint(pointId);
    if (!point) return;
    var groupId = point.groupId;
    var pointOwner = findGroup(groupId);
    if (pointOwner) { pointOwner.customTrack = null; pointOwner.partialBackup = null; pointOwner.smoothedResult = null; pointOwner.smoothHistory = []; }
    state.points = state.points.filter(function (item) { return item.id !== pointId; });
    if (!pointsForGroup(groupId).length) {
      deleteGroup(groupId);
      return;
    }
    if (state.adjustPointId === pointId) state.adjustPointId = pointsForGroup(groupId)[0].id;
    updatePointDisplay();
    updateButtons();
    drawOverlay();
  }

  function clearPoint() {
    var group = activeGroup();
    if (group) deleteGroup(group.id);
  }

  function setAddMode() {
    if (state.lockView && typeof setLockView === "function") setLockView(false);
    state.adjustPointId = null;
    state.addTargetGroupId = null;
    updatePointDisplay();
    updateButtons();
    drawOverlay();
  }

  function toggleAddTargetGroup(groupId) {
    if (state.process) return;
    state.adjustPointId = null;
    state.activeGroupId = groupId;
    state.addTargetGroupId = state.addTargetGroupId === groupId ? null : groupId;
    updatePointDisplay();
    updateButtons();
    drawOverlay();
  }

  function toggleAdjustMode(groupId, pointId) {
    if (state.process || !state.points.length) return;
    state.addTargetGroupId = null;
    if (state.adjustPointId && !groupId) {
      state.adjustPointId = null;
    } else {
      var group = findGroup(groupId) || activeGroup();
      if (!group) return;
      var candidates = pointsForGroup(group.id);
      var selected = pointId && findPoint(pointId) ? findPoint(pointId) : null;
      if (!selected) {
        selected = candidates.filter(function (point) { return point.enabled; })[0] || candidates[0];
      }
      if (!selected) return;
      state.activeGroupId = group.id;
      state.adjustPointId = selected.id;
    }
    if (state.lockView && state.adjustPointId && typeof setLockView === "function") setLockView(false);
    updatePointDisplay();
    updateButtons();
    drawOverlay();
  }

  function adjustPointAt(x, y) {
    if (typeof shouldDeferEditForExactFrame === "function" && shouldDeferEditForExactFrame()) {
      if (typeof queueExactFrameEdit === "function") {
        var deferAdjustX = x, deferAdjustY = y, deferAdjustFrame = state.currentFrame;
        queueExactFrameEdit(deferAdjustFrame, function () { adjustPointAt(deferAdjustX, deferAdjustY); });
      }
      return;
    }
    if (state.lockView && typeof setLockView === "function") setLockView(false);
    var point = findPoint(state.adjustPointId);
    if (!point) return;
    if (typeof pushManualEditHistory === "function") pushManualEditHistory(0);
    var pointGroup = findGroup(point.groupId);
    if (pointGroup) {
      pointGroup.smoothedResult = null;
      pointGroup.smoothHistory = [];
      if (!pointGroup.mode || pointGroup.mode === "chain") {
        /* Chain tracks may live in customTrack (scene cuts, group partial retrack) with null point.result.
           Group manualPositions override both customTrack and assembled chain results. */
        var chainEffective = window.AIPT_Multi.buildGroupResult(pointGroup, state.points);
        if (chainEffective) {
          if (!pointGroup.manualPositions) pointGroup.manualPositions = {};
          var chainOff = (pointGroup.trackOffset && typeof pointGroup.trackOffset === "object") ? [Number(pointGroup.trackOffset.x) || 0, Number(pointGroup.trackOffset.y) || 0] : [0, 0];
          pointGroup.manualPositions[state.currentFrame] = [Math.round((x - chainOff[0]) * 10) / 10, Math.round((y - chainOff[1]) * 10) / 10];
          if (point.frame === state.currentFrame) {
            point.x = x;
            point.y = y;
          }
          state.activeGroupId = pointGroup.id;
          setMessage("manualPointAdjusted", "success", {frame: state.currentFrame - minFrame()});
          updatePointDisplay();
          updateButtons();
          drawOverlay();
          return;
        }
        /* No tracked result yet: clicking just moves the query anchor before tracking. */
        point.x = x;
        point.y = y;
        point.frame = state.currentFrame;
        point.result = null;
        point.manualFrames = {};
        state.activeGroupId = pointGroup.id;
        setMessage("manualPointAdjusted", "success", {frame: state.currentFrame - minFrame()});
        updatePointDisplay();
        updateButtons();
        drawOverlay();
        return;
      }
    }
    if (!point.manualFrames) point.manualFrames = {};
    var track = point.result && point.result.tracks ? point.result.tracks[0] : null;
    var index = window.AIPT_Multi.positionIndex(point.result, state.currentFrame);
    if (track && index >= 0) {
      var adjOff = (pointGroup && pointGroup.trackOffset && typeof pointGroup.trackOffset === "object") ? [Number(pointGroup.trackOffset.x) || 0, Number(pointGroup.trackOffset.y) || 0] : [0, 0];
      track.positions[index] = [Math.round((x - adjOff[0]) * 10) / 10, Math.round((y - adjOff[1]) * 10) / 10];
      track.occluded[index] = false;
      if (track.drift) track.drift[index] = false;
      point.manualFrames[state.currentFrame] = true;
      if (point.frame === state.currentFrame) {
        point.x = x;
        point.y = y;
      }
    } else {
      point.x = x;
      point.y = y;
      point.frame = state.currentFrame;
      point.result = null;
      point.manualFrames = {};
    }
    var group = findGroup(point.groupId);
    if (group) state.activeGroupId = group.id;
    setMessage("manualPointAdjusted", "success", {frame: state.currentFrame - minFrame()});
    updatePointDisplay();
    updateButtons();
    drawOverlay();
  }

  function mergeSelectedGroups() {
    var selected = state.groupSelection.filter(function (id) { return !!findGroup(id); });
    if (selected.length < 2 || state.process) return;
    if (typeof pushStructureUndoSnapshot === "function") pushStructureUndoSnapshot();
    var target = null;
    for (var i = 0; i < state.groups.length; i++) {
      if (selected.indexOf(state.groups[i].id) !== -1) { target = state.groups[i]; break; }
    }
    if (!target) return;
    state.points.forEach(function (point) {
      if (selected.indexOf(point.groupId) !== -1) point.groupId = target.id;
    });
    state.groups = state.groups.filter(function (group) {
      return group.id === target.id || selected.indexOf(group.id) === -1;
    });
    state.activeGroupId = target.id;
    state.groupSelection = [target.id];
    state.adjustPointId = null;
    setMessage("groupsMerged", "success", {count: selected.length, points: pointsForGroup(target.id).length});
    updatePointDisplay();
    updateButtons();
    drawOverlay();
  }

  function effectiveTwoPointIds(group, members) {
    members = members || pointsForGroup(group.id);
    var enabled = members.filter(function (point) { return point.enabled; });
    var pool = enabled.length ? enabled : members;
    var p1Id = group.point1Id && pool.some(function (p) { return p.id === group.point1Id; }) ? group.point1Id : (pool[0] ? pool[0].id : null);
    var p2Id = group.point2Id && group.point2Id !== p1Id && pool.some(function (p) { return p.id === group.point2Id; }) ? group.point2Id : null;
    if (!p2Id) {
      for (var i = 0; i < pool.length; i++) if (pool[i].id !== p1Id) { p2Id = pool[i].id; break; }
    }
    return {p1Id: p1Id || null, p2Id: p2Id || null};
  }

  function ensureTwoPointRoles(group, members, force) {
    var ids = effectiveTwoPointIds(group, members);
    if (force || !group.point1Id) group.point1Id = ids.p1Id;
    if (force || !group.point2Id || group.point2Id === group.point1Id) group.point2Id = ids.p2Id;
  }

  function renderPointList() {
    if (!elements.pointList) return;
    var busy = !!state.process || !!state.updateProcess || !!state.sceneSessionActive;
    var validSelection = state.groupSelection.filter(function (id) { return !!findGroup(id); });
    state.groupSelection = validSelection;
    elements.pointLabel.textContent = state.points.length ? t("pointsSummary", {
      points: state.points.length, groups: state.groups.length
    }) : t("noPointsYet");
    elements.clearPointButton.disabled = busy || !activeGroup();
    elements.mergeGroupsButton.disabled = busy || validSelection.length < 2;
    var renderedCards = [];
    if (!state.expandedGroups) state.expandedGroups = {};
    var adjustPoint = findPoint(state.adjustPointId);
    var adjustGroup = adjustPoint ? findGroup(adjustPoint.groupId) : null;
    updatePointModeHint();

    state.groups.forEach(function (group, groupIndex) {
      if (!group.mode) group.mode = "chain";
      if (!group.transform) group.transform = {position: true, rotation: false, scale: false};
      var members = pointsForGroup(group.id);
      if (group.mode === "twoPoint") ensureTwoPointRoles(group, members, false);
      var cardClass = "object-card" + (group.id === state.activeGroupId ? " is-active" : "") +
        (group.id === state.addTargetGroupId ? " is-add-target" : "") +
        (state.expandedGroups[group.id] ? " is-expanded" : "");
      var card = createElement("div", cardClass);
      card.setAttribute("data-group-id", group.id);
      card.style.setProperty("--object-color", group.color);
      card.addEventListener("click", function (event) {
        var target = event.target;
        var tag = target && target.tagName;
        if (tag === "BUTTON" || tag === "INPUT" || tag === "SELECT" || tag === "OPTION" || tag === "LABEL" || tag === "TEXTAREA") return;
        if (target && target.closest && target.closest(".object-mode-select, .transform-props, .hidden-mode-row, .two-point-options")) return;
        state.activeGroupId = group.id;
        syncCardSelectionClasses();
        drawOverlay();
      });

      var header = createElement("div", "object-header");
      var enabledLabel = createElement("label", "object-enabled");
      var enabledCheckbox = createElement("input");
      enabledCheckbox.type = "checkbox";
      enabledCheckbox.checked = group.enabled;
      enabledCheckbox.title = t("groupEnabled");
      enabledCheckbox.setAttribute("aria-label", t("groupEnabled"));
      enabledCheckbox.disabled = busy;
      enabledCheckbox.addEventListener("change", function () {
        group.enabled = enabledCheckbox.checked;
        updateButtons();
        drawOverlay();
      });
      enabledLabel.appendChild(enabledCheckbox);

      var colorButton = createActionButton("", "object-color", function () {
        var index = TRACK_COLORS.indexOf(group.color);
        group.color = TRACK_COLORS[(index + 1) % TRACK_COLORS.length];
        group.label = colorLabel(group.color);
        updatePointDisplay();
        drawOverlay();
      }, t("colorTitle"));
      colorButton.style.backgroundColor = group.color;
      colorButton.disabled = busy;

      var nameInput = createElement("input", "object-name-input");
      nameInput.type = "text";
      nameInput.value = group.name;
      nameInput.title = t("groupNameTitle");
      nameInput.setAttribute("aria-label", t("groupNameTitle"));
      nameInput.disabled = busy;
      nameInput.addEventListener("change", function () {
        group.name = nameInput.value.trim() || t("objectName", {number: group.number || (groupIndex + 1)});
        nameInput.value = group.name;
        updatePointDisplay();
        drawOverlay();
      });

      var expandButton = createActionButton(state.expandedGroups[group.id] ? "▾" : "▸", "object-expand-toggle", function () {
        state.expandedGroups[group.id] = !state.expandedGroups[group.id];
        renderPointList();
      }, t("objectExpandHint"));
      expandButton.disabled = false;
      var deleteButton = createActionButton("×", "object-delete", function () { deleteGroup(group.id); }, t("deleteGroup"));
      deleteButton.disabled = busy;
      header.appendChild(enabledLabel);
      header.appendChild(colorButton);
      header.appendChild(nameInput);
      header.appendChild(expandButton);
      header.appendChild(deleteButton);
      card.appendChild(header);

      var meta = createElement("div", "object-meta", t("pointsCount", {count: members.length}) + " · " + group.name);
      card.appendChild(meta);

      var modeRow = createElement("div", "object-mode-row");
      var modeSelect = createElement("select", "object-mode-select");
      modeSelect.title = t("objectModeTitle");
      modeSelect.setAttribute("aria-label", t("objectModeTitle"));
      var chainOption = createElement("option", "", t("modeChain"));
      chainOption.value = "chain";
      var twoPointOption = createElement("option", "", t("modeTwoPoint"));
      twoPointOption.value = "twoPoint";
      var transformOption = createElement("option", "", t("modeTransform"));
      transformOption.value = "transform";
      modeSelect.appendChild(chainOption);
      modeSelect.appendChild(twoPointOption);
      modeSelect.appendChild(transformOption);
      modeSelect.value = group.mode;
      modeSelect.disabled = busy;
      modeSelect.addEventListener("click", function (event) { event.stopPropagation(); });
      modeSelect.addEventListener("change", function () {
        group.mode = modeSelect.value === "transform" ? "transform" : (modeSelect.value === "twoPoint" ? "twoPoint" : "chain");
        group.smoothedResult = null;
        group.smoothHistory = [];
        if (group.mode === "transform" || group.mode === "twoPoint") {
          if (typeof group.referenceFrame !== "number") group.referenceFrame = group.frame || (members[0] && members[0].frame) || 0;
        }
        if (group.mode === "twoPoint") {
          group.transform = {position: true, rotation: true, scale: true};
          ensureTwoPointRoles(group, members, true);
        }
        updatePointDisplay();
        updateButtons();
        drawOverlay();
      });
      modeRow.appendChild(modeSelect);
      card.appendChild(modeRow);

      var modeHintText = group.mode === "transform" ? t("modeTransformHint") : (group.mode === "twoPoint" ? t("modeTwoPointHint") : t("modeChainHint"));
      modeSelect.title = modeHintText;
      var modeHint = createElement("div", "object-mode-hint", modeHintText);
      card.appendChild(modeHint);

      if (group.cutAnchors && group.cutAnchors.length) {
        var manualCutsCount = group.cutAnchors.filter(function (ca) { return !ca.auto; }).length;
        card.appendChild(createElement("div", "object-mode-hint is-cut-summary", t("cutAnchorsSummary", {
          count: group.cutAnchors.length, manual: manualCutsCount
        })));
      }

      if (group.mode === "transform" || group.mode === "twoPoint") {
        var propsRow = createElement("div", "transform-props");
        [["position", "Position"], ["rotation", "Rotation"], ["scale", "Scale"]].forEach(function (pair) {
          var label = createElement("label", "transform-prop");
          var box = createElement("input");
          box.type = "checkbox";
          box.checked = pair[0] === "position" ? group.transform.position !== false : !!group.transform[pair[0]];
          box.disabled = busy || (pair[0] !== "position" && trackablePoints(null).length < 1);
          box.addEventListener("change", function () {
            group.transform[pair[0]] = box.checked;
            if (pair[0] === "position" && !box.checked && !group.transform.rotation && !group.transform.scale) {
              box.checked = true;
              group.transform.position = true;
            }
            updatePointDisplay();
            updateButtons();
            drawOverlay();
          });
          label.appendChild(box);
          label.appendChild(createElement("span", "", pair[1]));
          propsRow.appendChild(label);
        });
        card.appendChild(propsRow);
      }

      if (group.mode === "twoPoint") {
        var anchorRow = createElement("div", "two-point-options");
        anchorRow.appendChild(createElement("span", "", t("twoPointNullAnchor")));
        var anchorSelect = createElement("select");
        [["p1", "P1"], ["p2", "P2"]].forEach(function (pair) {
          var option = createElement("option", "", pair[1]);
          option.value = pair[0];
          anchorSelect.appendChild(option);
        });
        anchorSelect.value = group.nullAnchor === "p2" ? "p2" : "p1";
        anchorSelect.disabled = busy;
        anchorSelect.addEventListener("click", function (event) { event.stopPropagation(); });
        anchorSelect.addEventListener("change", function () {
          group.nullAnchor = anchorSelect.value === "p2" ? "p2" : "p1";
          drawOverlay();
        });
        anchorRow.appendChild(anchorSelect);
        card.appendChild(anchorRow);
      }

      var hiddenRow = createElement("div", "hidden-mode-row");
      var hiddenLabel = createElement("label", "hidden-mode-label");
      hiddenLabel.appendChild(createElement("span", "", t("whenHiddenLabel")));
      var hiddenSelect = createElement("select", "when-hidden-select");
      [["skip", t("hiddenSkip")], ["interpolate", t("hiddenInterpolate")], ["model", t("hiddenModel")]].forEach(function (pair) {
        var option = createElement("option", "", pair[1]);
        option.value = pair[0];
        hiddenSelect.appendChild(option);
      });
      var currentHiddenMode = (group.whenHidden === "skip" || group.whenHidden === "interpolate" || group.whenHidden === "model") ? group.whenHidden : "model";
      group.whenHidden = currentHiddenMode;
      hiddenSelect.value = currentHiddenMode;
      hiddenSelect.disabled = busy;
      hiddenSelect.addEventListener("click", function (event) { event.stopPropagation(); });
      hiddenSelect.addEventListener("change", function () {
        group.whenHidden = hiddenSelect.value;
        updatePointDisplay();
        updateButtons();
        drawOverlay();
      });
      hiddenLabel.appendChild(hiddenSelect);
      hiddenRow.appendChild(hiddenLabel);
      card.appendChild(hiddenRow);
      var hiddenHintKey = currentHiddenMode === "skip" ? "hiddenHintSkip" : (currentHiddenMode === "interpolate" ? "hiddenHintInterpolate" : "hiddenHintModel");
      card.appendChild(createElement("div", "object-mode-hint is-hidden-mode-hint", t(hiddenHintKey)));

      var twoPointIds = group.mode === "twoPoint" ? effectiveTwoPointIds(group, members) : null;

      var diagMap = window.AIPT_Multi.collectMemberDiagnostics ? window.AIPT_Multi.collectMemberDiagnostics(
        group, state.points,
        state.context ? state.context.sourceWidth : 1920,
        state.context ? state.context.sourceHeight : 1080
      ) : {};

      var isChainGroup = !group.mode || group.mode === "chain";
      var chainGroupResult = isChainGroup && window.AIPT_Multi.buildGroupResult ?
        window.AIPT_Multi.buildGroupResult(group, state.points) : null;

      var membersList = createElement("div", "object-members");
      members.forEach(function (point) {
        var memberRow = createElement("div", "object-member" + (point.id === state.adjustPointId ? " is-adjusting" : ""));
        var pointToggle = createElement("input");
        pointToggle.type = "checkbox";
        pointToggle.checked = point.enabled;
        pointToggle.title = t("pointEnabled");
        pointToggle.setAttribute("aria-label", t("pointEnabled"));
        pointToggle.disabled = busy;
        pointToggle.addEventListener("change", function () {
          point.enabled = pointToggle.checked;
          updateButtons();
          drawOverlay();
        });
        var memberColorInput = createElement("input", "member-color");
        memberColorInput.type = "color";
        memberColorInput.value = pointColor(point, group);
        memberColorInput.title = t("pointColorTitle");
        memberColorInput.setAttribute("aria-label", t("pointColorTitle"));
        memberColorInput.disabled = busy;
        memberColorInput.addEventListener("click", function (event) { event.stopPropagation(); });
        memberColorInput.addEventListener("input", function () {
          point.color = memberColorInput.value;
          drawOverlay();
        });

        var info = createElement("span", "member-coordinates", t("memberCoordinates", {
          frame: point.frame - minFrame(), x: point.x.toFixed(0), y: point.y.toFixed(0)
        }));

        var effectiveResult = point.result || (isChainGroup ? chainGroupResult : null);
        var diag = diagMap[point.id] || {occludedCount: 0, jumpCount: 0, manualCount: 0};
        var diagWrap = createElement("span", "member-diag");
        function addDiagBadge(cssClass, text, title, frameList) {
          if (!frameList || !frameList.length || !effectiveResult) return;
          var b = createActionButton(text, "diag-badge " + cssClass, function () {
            var target = frameList[0];
            for (var bi = 0; bi < frameList.length; bi++) {
              if (frameList[bi] > state.currentFrame) { target = frameList[bi]; break; }
            }
            setCurrentFrame(clamp(target, minFrame(), maxFrame()), true);
          }, title);
          b.disabled = busy;
          diagWrap.appendChild(b);
        }
        addDiagBadge("is-occluded", t("diagOccShort", {count: diag.occludedCount}), t("diagOccTitle", {count: diag.occludedCount, frame: diag.firstOccludedFrame}), diag.occludedFrames || (diag.occludedCount ? [diag.firstOccludedFrame] : []));
        addDiagBadge("is-jump", t("diagJumpShort", {count: diag.jumpCount}), t("diagJumpTitle", {count: diag.jumpCount, frame: diag.firstJumpFrame}), diag.jumpFrames || (diag.jumpCount ? [diag.firstJumpFrame] : []));
        addDiagBadge("is-manual", t("diagManualShort", {count: diag.manualCount}), t("diagManualTitle", {count: diag.manualCount, frame: diag.firstManualFrame}), diag.manualFrameList || (diag.manualCount ? [diag.firstManualFrame] : []));
        if (!diag.occludedCount && !diag.jumpCount && !diag.manualCount && effectiveResult) {
          diagWrap.appendChild(createElement("span", "diag-ok", t("diagOkShort")));
        }
        var resultFrameCount = 0;
        if (point.result && point.result.tracks[0]) {
          resultFrameCount = point.result.tracks[0].positions.length;
        } else if (chainGroupResult && chainGroupResult.tracks[0]) {
          var cTotalStart = Number(chainGroupResult.start_frame) || 0;
          var cTotalEnd = cTotalStart + chainGroupResult.tracks[0].positions.length;
          window.AIPT_Multi.chainOwnerIntervals(group, state.points).forEach(function (iv) {
            if (iv.pointId === point.id) {
              resultFrameCount += Math.max(0, Math.min(iv.end, cTotalEnd) - Math.max(iv.start, cTotalStart));
            }
          });
          if (!resultFrameCount) resultFrameCount = chainGroupResult.tracks[0].positions.length;
        }
        var resultLabel = createElement("span", "member-state", effectiveResult ? t("resultFrames", {
          count: resultFrameCount
        }) : t("noResultShort"));
        var rowAdjustButton = createActionButton(point.id === state.adjustPointId ? t("finishAdjust") : t("adjustPointAction"), "member-action" + (point.id === state.adjustPointId ? " is-active" : ""), function () {
          state.activeGroupId = group.id;
          if (state.adjustPointId === point.id) {
            state.adjustPointId = null;
            updatePointDisplay();
            updateButtons();
            drawOverlay();
          } else {
            if (state.currentFrame !== point.frame) setCurrentFrame(point.frame, true);
            toggleAdjustMode(group.id, point.id);
          }
        }, point.id === state.adjustPointId ? t("adjustPointActiveExitTitle") : t("adjustPointActionTitle"));
        rowAdjustButton.disabled = busy;
        var removeButton = createActionButton("×", "member-action", function () { deletePoint(point.id); }, t("deletePoint"));
        removeButton.disabled = busy;
        memberRow.appendChild(pointToggle);
        memberRow.appendChild(memberColorInput);
        memberRow.appendChild(info);
        memberRow.appendChild(diagWrap);
        if (group.mode === "twoPoint" && twoPointIds) {
          var roleWrap = createElement("span", "member-roles");
          roleWrap.addEventListener("click", function (event) { event.stopPropagation(); });
          var role1 = createActionButton("P1", "member-role" + (twoPointIds.p1Id === point.id ? " is-active" : ""), function () {
            if (point.id === group.point1Id) return;
            if (point.id === group.point2Id) group.point2Id = group.point1Id;
            group.point1Id = point.id;
            updatePointDisplay();
            drawOverlay();
          }, t("setPoint1Title"));
          role1.disabled = busy;
          var role2 = createActionButton("P2", "member-role" + (twoPointIds.p2Id === point.id ? " is-active" : ""), function () {
            if (point.id === group.point2Id) return;
            if (point.id === group.point1Id) group.point1Id = group.point2Id;
            group.point2Id = point.id;
            updatePointDisplay();
            drawOverlay();
          }, t("setPoint2Title"));
          role2.disabled = busy;
          roleWrap.appendChild(role1);
          roleWrap.appendChild(role2);
          memberRow.appendChild(roleWrap);
        }
        memberRow.appendChild(resultLabel);
        var memberActionsGroup = createElement("span", "member-actions-group");
        if (!group.mode || group.mode === "chain") {
          var hasEarlierAnchor = pointsForGroup(group.id).some(function (pt) {
            return pt.enabled !== false && Number(pt.frame) < Number(point.frame);
          });
          if (hasEarlierAnchor) {
            var reanchorToggleBtn = createActionButton("↪", "member-action member-reanchor" + (point.reanchorOffset ? " is-active" : ""), function () {
              if (typeof pushStructureUndoSnapshot === "function") pushStructureUndoSnapshot();
              point.reanchorOffset = !point.reanchorOffset;
              updatePointDisplay();
              updateButtons();
              drawOverlay();
              if (typeof refreshPatchDiagGraph === "function") refreshPatchDiagGraph();
              if (typeof scheduleSessionSave === "function") scheduleSessionSave();
              setMessage(point.reanchorOffset ? "reanchorEnabledMsg" : "reanchorDisabledMsg", "success", {frame: point.frame - minFrame()});
            }, t("reanchorPointTitle"));
            reanchorToggleBtn.disabled = busy;
            reanchorToggleBtn.setAttribute("data-reanchor-point", point.id);
            memberActionsGroup.appendChild(reanchorToggleBtn);
          }
        }
        memberActionsGroup.appendChild(rowAdjustButton);
        memberActionsGroup.appendChild(removeButton);
        memberRow.appendChild(memberActionsGroup);
        membersList.appendChild(memberRow);
      });

      var groupToolsBar = createElement("div", "object-group-tools");
      var addHereButton = createActionButton(t("addPointToObject"), "group-add-point" + (group.id === state.addTargetGroupId ? " is-active" : ""), function () {
        toggleAddTargetGroup(group.id);
      }, t("addPointToObjectTitle"));
      addHereButton.disabled = busy || !group.enabled;
      groupToolsBar.appendChild(addHereButton);

      var mergeLabel = createElement("label", "group-merge-check");
      mergeLabel.title = t("mergeHint");
      var mergeBox = createElement("input");
      mergeBox.type = "checkbox";
      mergeBox.checked = state.groupSelection.indexOf(group.id) !== -1;
      mergeBox.disabled = busy;
      mergeBox.setAttribute("aria-label", t("mergeSelected"));
      mergeBox.addEventListener("change", function () {
        if (mergeBox.checked && state.groupSelection.indexOf(group.id) === -1) state.groupSelection.push(group.id);
        if (!mergeBox.checked) state.groupSelection = state.groupSelection.filter(function (id) { return id !== group.id; });
        updateButtons();
      });
      mergeLabel.appendChild(mergeBox);
      mergeLabel.appendChild(createElement("span", "", t("mergeShort")));
      groupToolsBar.appendChild(mergeLabel);

      card.appendChild(groupToolsBar);
      card.appendChild(membersList);

      renderedCards.push(card);
    });
    elements.pointList.innerHTML = "";
    renderedCards.forEach(function (card) { elements.pointList.appendChild(card); });
    elements.addPointModeButton.classList.toggle("is-active", !state.adjustPointId && !state.addTargetGroupId);
    elements.adjustModeButton.classList.toggle("is-active", !!state.patchLargeOpen);
    elements.addPointModeButton.disabled = busy;
    elements.adjustModeButton.disabled = busy || !state.points.length;
    if (typeof updatePartialButtons === "function") updatePartialButtons();
    if (typeof updateSmoothButtons === "function") updateSmoothButtons();
  }

  function updatePartialButtons() {
    if (!elements.partialTrackPanel) return;
    var point = state.adjustPointId ? findPoint(state.adjustPointId) : null;
    var group = point ? findGroup(point.groupId) : null;
    elements.partialTrackPanel.hidden = !point || !group;
    if (!point || !group) {
      elements.partialBackwardButton.disabled = true;
      elements.partialForwardButton.disabled = true;
      elements.undoPartialButton.disabled = true;
      return;
    }
    var busy = !!(state.process || state.updateProcess || state.previewProcess || state.probeProcess);
    var enabledPoint = !!(point.enabled && group.enabled);
    var hasBackup = !!(point.partialBackup || group.partialBackup);
    elements.partialBackwardButton.disabled = busy || !enabledPoint || state.currentFrame <= minFrame();
    elements.partialForwardButton.disabled = busy || !enabledPoint || state.currentFrame >= maxFrame();
    elements.undoPartialButton.disabled = busy || !hasBackup;
  }

  var overlayPathListSignature = "";

  function syncOverlayPathControls() {
    var groups = state.groups || [];
    var visibleCount = 0;
    groups.forEach(function (group) {
      if (typeof group.pathVisible !== "boolean") group.pathVisible = true;
      if (group.pathVisible) visibleCount++;
    });
    var allVisible = groups.length === 0 || visibleCount === groups.length;
    state.showTrajectories = allVisible;
    if (elements.showPathsCheckbox) {
      elements.showPathsCheckbox.disabled = groups.length === 0;
      elements.showPathsCheckbox.checked = allVisible;
      elements.showPathsCheckbox.indeterminate = visibleCount > 0 && visibleCount < groups.length;
    }
    var list = elements.overlayObjectPathsList;
    if (list && list.querySelectorAll) {
      list.querySelectorAll("input[data-path-group-id]").forEach(function (input) {
        var group = findGroup(input.getAttribute("data-path-group-id"));
        if (group) input.checked = group.pathVisible !== false;
      });
    }
    if (elements.overlayPathsEmpty) elements.overlayPathsEmpty.hidden = groups.length > 0;
    if (elements.overlaySettingsButton && elements.overlaySettingsButton.classList) {
      elements.overlaySettingsButton.classList.toggle("has-visible-paths", visibleCount > 0);
    }
  }

  function renderOverlayObjectPathToggles() {
    var container = elements.overlayObjectPathsList;
    if (!container) return;
    var signature = (state.groups || []).map(function (group, index) {
      return [group.id, group.number || (index + 1), group.name || "", group.color || ""].join("|");
    }).join(";");
    if (signature !== overlayPathListSignature) {
      container.innerHTML = "";
      (state.groups || []).forEach(function (group, index) {
        if (typeof group.pathVisible !== "boolean") group.pathVisible = true;
        var row = createElement("label", "overlay-path-object-row");
        row.title = t("objectTrajectoryLineTitle");
        var checkbox = createElement("input", "overlay-path-object-checkbox");
        checkbox.type = "checkbox";
        checkbox.checked = group.pathVisible;
        checkbox.setAttribute("data-path-group-id", group.id);
        checkbox.setAttribute("aria-label", (group.name || t("objectName", {number: group.number || (index + 1)})) + " — " + t("showTrajectories"));
        var swatch = createElement("span", "overlay-path-swatch");
        swatch.style.backgroundColor = group.color || TRACK_COLORS[0];
        var labelText = createElement("span", "overlay-path-object-name",
          (group.number || (index + 1)) + " · " + (group.name || t("objectName", {number: index + 1})));
        row.appendChild(checkbox);
        row.appendChild(swatch);
        row.appendChild(labelText);
        container.appendChild(row);
      });
      overlayPathListSignature = signature;
    }
    syncOverlayPathControls();
  }

  function setAllTrajectoryLinesVisible(visible) {
    state.groups.forEach(function (group) { group.pathVisible = !!visible; });
    syncOverlayPathControls();
    drawOverlay();
    if (typeof scheduleSessionSave === "function") scheduleSessionSave();
  }

  function setGroupTrajectoryLineVisible(groupId, visible) {
    var group = findGroup(groupId);
    if (!group) return;
    group.pathVisible = !!visible;
    syncOverlayPathControls();
    drawOverlay();
    if (typeof scheduleSessionSave === "function") scheduleSessionSave();
  }

  function updatePointDisplay() {
    renderPointList();
    renderOverlayObjectPathToggles();
    if (typeof updatePatchControls === "function") updatePatchControls();
    if (typeof updateDiagnosticsUI === "function") updateDiagnosticsUI();
    if (typeof scheduleSessionSave === "function") scheduleSessionSave();
    if (typeof drawDiagnosticTimeline === "function") drawDiagnosticTimeline();
  }

  function syncCardSelectionClasses() {
    if (!elements.pointList || !elements.pointList.children) return;
    var cards = elements.pointList.children;
    for (var i = 0; i < cards.length; i++) {
      var id = cards[i].getAttribute("data-group-id");
      cards[i].classList.toggle("is-active", id === state.activeGroupId);
      cards[i].classList.toggle("is-add-target", id === state.addTargetGroupId);
    }
  }

  function updateScenePausePanel() {
    if (!elements.scenePausePanel) return;
    var pause = state.scenePause;
    elements.scenePausePanel.hidden = !pause;
    if (!pause) {
      if (elements.scenePauseContinue) elements.scenePauseContinue.disabled = true;
      if (elements.scenePauseSkip) elements.scenePauseSkip.disabled = true;
      if (elements.scenePauseCancel) elements.scenePauseCancel.disabled = true;
      return;
    }
    if (elements.scenePauseCaption) {
      var params = {frame: pause.cutFrame - minFrame(), name: pause.groupName || ""};
      if (pause.manualAnchor) {
        params.anchorFrame = pause.manualAnchor.frame - minFrame();
        params.x = Math.round(pause.manualAnchor.x);
        params.y = Math.round(pause.manualAnchor.y);
        elements.scenePauseCaption.textContent = t("scenePauseCaptionManual", params);
      } else {
        elements.scenePauseCaption.textContent = t("scenePauseCaptionEmpty", params);
      }
    }
    if (elements.scenePauseReason) {
      if (pause.autoFailed) {
        elements.scenePauseReason.hidden = false;
        elements.scenePauseReason.textContent = t("scenePauseAutoReason", {
          pct: Math.round((Number(pause.score) || 0) * 100),
          threshold: Math.round((Number(pause.matchThreshold) || 0.85) * 100)
        });
      } else {
        elements.scenePauseReason.hidden = true;
        elements.scenePauseReason.textContent = "";
      }
    }
    var buttonsEnabled = !state.process;
    if (elements.scenePauseContinue) elements.scenePauseContinue.disabled = !buttonsEnabled;
    if (elements.scenePauseSkip) elements.scenePauseSkip.disabled = !buttonsEnabled;
    if (elements.scenePauseCancel) elements.scenePauseCancel.disabled = !buttonsEnabled;
  }

  function renderSceneCutChips() {
    if (!elements.sceneCutChips) return;
    elements.sceneCutChips.innerHTML = "";
    var chipMode = (elements.sceneMode && elements.sceneMode.value) || state.sceneMode || "off";
    if (chipMode === "off") {
      if (elements.sceneScanSummary) elements.sceneScanSummary.textContent = "";
      return;
    }
    var cuts = state.detectedCuts || [];
    if (elements.sceneScanSummary) {
      elements.sceneScanSummary.textContent = state.sceneScanning ? t("sceneScanningShort") :
        (state.sceneScanDoneOnce ? t("sceneCutsFoundShort", {count: cuts.length}) : "");
    }
    cuts.forEach(function (cutFrame) {
      var chip = createElement("button", "scene-cut-chip" + (state.currentFrame === cutFrame ? " is-active" : ""), String(cutFrame - minFrame()));
      chip.type = "button";
      chip.title = t("cutOverlayBadge") + " · " + String(cutFrame - minFrame());
      chip.addEventListener("click", function () {
        if (state.process) return;
        setCurrentFrame(cutFrame, true);
        renderSceneCutChips();
      });
      elements.sceneCutChips.appendChild(chip);
    });
  }

  function updatePointModeHint() {
    if (!elements.pointModeHint) return;
    if (state.patchLargeOpen) {
      elements.pointModeHint.textContent = t("refineOpenHint");
      elements.pointModeHint.classList.toggle("is-adjusting", false);
      return;
    }
    if (state.scenePause) {
      elements.pointModeHint.textContent = t("scenePauseHint");
      elements.pointModeHint.classList.toggle("is-adjusting", true);
      return;
    }
    var adjustPoint = findPoint(state.adjustPointId);
    var adjustGroup = adjustPoint ? findGroup(adjustPoint.groupId) : null;
    var targetGroup = state.addTargetGroupId ? findGroup(state.addTargetGroupId) : null;
    if (adjustPoint && adjustGroup) {
      elements.pointModeHint.textContent = t("adjustPointHint", {name: adjustGroup.name, anchorFrame: adjustPoint.frame - minFrame(), frame: state.currentFrame - minFrame()});
      elements.pointModeHint.classList.toggle("is-adjusting", true);
    } else if (targetGroup) {
      var targetKey = (!targetGroup.mode || targetGroup.mode === "chain") ? "addTargetHint" : "addTargetMultiHint";
      elements.pointModeHint.textContent = t(targetKey, {name: targetGroup.name, frame: state.currentFrame});
      elements.pointModeHint.classList.toggle("is-adjusting", false);
    } else {
      elements.pointModeHint.textContent = t("refineEntryHint");
      elements.pointModeHint.classList.toggle("is-adjusting", false);
    }
  }

  function firstProblemFrame(map) {
    var keys = Object.keys(map || {}).map(Number).sort(function (a, b) { return a - b; });
    return keys.length ? keys[0] : null;
  }

  function diagScopeGroupsFallback() {
    if (typeof diagnosticScopeGroups === "function") return diagnosticScopeGroups();
    return state.groups || [];
  }

  function diagSelectedGroupForTools() {
    var all = state.groups || [];
    if (!all.length) return null;
    var wantId = state.diagGroupId || state.activeGroupId || null;
    var i;
    if (wantId) {
      for (i = 0; i < all.length; i++) if (all[i].id === wantId) return all[i];
    }
    if (state.activeGroupId) {
      for (i = 0; i < all.length; i++) if (all[i].id === state.activeGroupId) return all[i];
    }
    return all[0];
  }

  function updateDiagEditObjectButton() {
    var btn = elements.diagEditObjectButton;
    if (!btn) return;
    var group = diagSelectedGroupForTools();
    var members = [];
    if (group) {
      members = (typeof pointsForGroup === "function") ? pointsForGroup(group.id) : (state.points || []).filter(function (p) { return p.groupId === group.id; });
    }
    btn.disabled = !group || !members.length || !!state.process || !!state.updateProcess;
    var ap = (typeof findPoint === "function") ? findPoint(state.adjustPointId) : null;
    var activeOnGroup = !!(ap && group && ap.groupId === group.id);
    btn.classList.toggle("is-active", activeOnGroup);
    btn.setAttribute("aria-pressed", activeOnGroup ? "true" : "false");
    var labelKey = activeOnGroup ? "finishQuickEditLabel" : "adjustPointAction";
    btn.setAttribute("data-i18n", labelKey);
    if (typeof t === "function") {
      btn.textContent = t(labelKey);
      btn.title = activeOnGroup ? t("finishQuickEditLabel") : t("diagEditObjectButtonTitle");
    }
  }

  function syncDiagObjectSelect() {
    var sel = elements.diagObjectSelect;
    if (sel) {
      var groups = state.groups || [];
      var sig = groups.map(function (g) { return g.id + ":" + (g.name || ""); }).join("|");
      if (typeof document !== "undefined" && document.createElement && sel.__otSig !== sig) {
        sel.innerHTML = "";
        groups.forEach(function (g) {
          var opt = document.createElement("option");
          opt.value = g.id;
          opt.textContent = g.name || t("objectName", {number: g.number || 1});
          sel.appendChild(opt);
        });
        sel.__otSig = sig;
      }
      var activeChanged = state.activeGroupId !== state._diagLastActiveGroupId;
      if (activeChanged) {
        state.diagGroupId = state.activeGroupId || null;
        state._diagLastActiveGroupId = state.activeGroupId || null;
      }
      var targetGroup = diagSelectedGroupForTools();
      if (targetGroup) {
        if (sel.value !== targetGroup.id) sel.value = targetGroup.id;
        state.diagGroupId = targetGroup.id;
      }
      sel.disabled = !groups.length || !!state.process;
    }
    updateDiagEditObjectButton();
  }

  function editDiagScopeObject() {
    if (state.process || state.updateProcess) return;
    var group = diagSelectedGroupForTools();
    if (!group) return;
    var members = (typeof pointsForGroup === "function") ? pointsForGroup(group.id) : (state.points || []).filter(function (p) { return p.groupId === group.id; });
    if (!members.length) return;
    state.activeGroupId = group.id;
    state.diagGroupId = group.id;
    state._diagLastActiveGroupId = group.id;
    var best = members[0];
    for (var i = 1; i < members.length; i++) {
      if (Math.abs(Number(members[i].frame) - state.currentFrame) < Math.abs(Number(best.frame) - state.currentFrame)) best = members[i];
    }
    var ap = (typeof findPoint === "function") ? findPoint(state.adjustPointId) : null;
    if (ap && ap.groupId === group.id) {
      state.adjustPointId = null;
      updatePointDisplay();
      if (typeof updateButtons === "function") updateButtons();
      drawOverlay();
      updateDiagEditObjectButton();
    } else if (typeof toggleAdjustMode === "function") {
      toggleAdjustMode(group.id, best.id);
      updateDiagEditObjectButton();
    }
  }

  function updateDiagnosticsUI() {
    if (!elements.problemSummary || !state.context) {
      if (typeof clearDiagnosticTimeline === "function") clearDiagnosticTimeline();
      return;
    }
    var scopeGroups = diagScopeGroupsFallback();
    var problems = window.AIPT_Multi.collectProblems(state.points, scopeGroups, state.context.sourceWidth, state.context.sourceHeight);
    var totalCount = problems.problemCount || problems.manualCount || 0;
    elements.problemSummary.textContent = t("problemSummaryTotal", {count: totalCount});
    if (elements.diagAnchorCount) {
      var anchorTotal = 0;
      var scopeIds = {};
      scopeGroups.forEach(function (g) { scopeIds[g.id] = true; });
      (state.points || []).forEach(function (pt) { if (pt.enabled !== false && scopeIds[pt.groupId]) anchorTotal++; });
      elements.diagAnchorCount.textContent = String(anchorTotal);
    }
    var chips = [
      {el: elements.legendOccludedButton, count: problems.occludedCount, map: problems.occludedMap, shortKey: "diagOccShort", titleKey: "diagOccTitle"},
      {el: elements.legendJumpButton, count: problems.jumpCount, map: problems.jumpMap, shortKey: "diagJumpShort", titleKey: "diagJumpTitle"},
      {el: elements.legendManualButton, count: problems.manualCount, map: problems.manualMap, shortKey: "diagManualShort", titleKey: "diagManualTitle"}
    ];
    chips.forEach(function (chip) {
      if (!chip.el) return;
      var countNode = chip.el.querySelector ? chip.el.querySelector(".diag-key-count") : null;
      if (countNode) countNode.textContent = String(chip.count);
      else chip.el.textContent = t(chip.shortKey, {count: chip.count});
      chip.el.disabled = !chip.count || !!state.process;
      var baseTip = chip.count ? t(chip.titleKey, {count: chip.count, frame: firstProblemFrame(chip.map)}) : chip.el.textContent;
      if (chip === chips[2] && typeof t === "function") baseTip = (baseTip ? baseTip + " · " : "") + t("diagManualPcmTipShort");
      chip.el.title = baseTip;
    });
    elements.previousProblemButton.disabled = !problems.frames.length || !!state.process;
    elements.nextProblemButton.disabled = !problems.frames.length || !!state.process;
    if (typeof syncDiagObjectSelect === "function") syncDiagObjectSelect();
    if (typeof drawDiagnosticTimeline === "function") drawDiagnosticTimeline(problems);
  }

  function jumpToProblemKind(kind) {
    if (!state.context || state.process) return;
    var problems = window.AIPT_Multi.collectProblems(state.points, diagScopeGroupsFallback(), state.context.sourceWidth, state.context.sourceHeight);
    var map = kind === "occluded" ? problems.occludedMap : (kind === "jump" ? problems.jumpMap : problems.manualMap);
    var frames = Object.keys(map || {}).map(Number).sort(function (a, b) { return a - b; });
    if (!frames.length) return;
    var target = frames[0];
    for (var i = 0; i < frames.length; i++) {
      if (frames[i] > state.currentFrame) { target = frames[i]; break; }
    }
    setCurrentFrame(clamp(target, minFrame(), maxFrame()), true);
  }

  function jumpToProblem(direction) {
    if (!state.context) return;
    var problems = window.AIPT_Multi.collectProblems(state.points, diagScopeGroupsFallback(), state.context.sourceWidth, state.context.sourceHeight);
    var frames = problems.frames;
    if (!frames.length) return;
    var target = null;
    if (direction > 0) {
      for (var i = 0; i < frames.length; i++) if (frames[i] > state.currentFrame) { target = frames[i]; break; }
      if (target === null) target = frames[0];
    } else {
      for (i = frames.length - 1; i >= 0; i--) if (frames[i] < state.currentFrame) { target = frames[i]; break; }
      if (target === null) target = frames[frames.length - 1];
    }
    setCurrentFrame(clamp(target, minFrame(), maxFrame()), true);
  }

  function updateEmptyPrompt() {
    var hasDecodeError = state.previewError || (state.context && elements.video.getAttribute("src") &&
      elements.videoStage.classList.contains("is-empty"));
    var iconPath = hasDecodeError ? "M12 8v5M12 17h.01M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z" :
      "M12 2v4M12 18v4M2 12h4M18 12h4M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z";
    elements.emptyState.innerHTML = '<span class="empty-icon"><svg class="icon" viewBox="0 0 24 24" fill="none" ' +
      'stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="' + iconPath + '" /></svg></span><span>' +
      t(hasDecodeError ? "decodeErrorPrompt" : (state.directDecoding ? "decodingPrompt" : "emptyPrompt")) + "</span>";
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
    var ready = !!state.context && !state.previewProcess && !state.probeProcess;
    var running = !!state.process;
    var scenePause = !!state.scenePause;
    var extraBusy = scenePause || !!state.sceneSessionActive || !!state.aeRenderBusy;
    var anyBusy = running || extraBusy;
    elements.playButton.disabled = !ready || running;
    elements.previousButton.disabled = !ready || running;
    elements.nextButton.disabled = !ready || running;
    elements.frameSlider.disabled = !ready || running;
    var updating = !!state.updateProcess;
    var trackableCount = trackablePoints(null).length;
    elements.clearPointButton.disabled = running || updating || extraBusy || !activeGroup();
    if (elements.importTrackButton) {
      elements.importTrackButton.disabled = !state.context || running || updating || extraBusy || !!state.importTrackBusy;
    }
    elements.trackButton.disabled = (!trackableCount && !scenePause) || !ready || updating || state.aeRenderBusy;
    if (typeof updatePartialButtons === "function") updatePartialButtons();
    if (typeof updateSmoothButtons === "function") updateSmoothButtons();
    if (typeof updateScenePausePanel === "function") updateScenePausePanel();
    var sceneModeNow = (elements.sceneMode && elements.sceneMode.value) || state.sceneMode || "off";
    var sceneControlsOff = sceneModeNow === "off";
    if (elements.sceneScanButton) {
      elements.sceneScanButton.disabled = sceneControlsOff || running || updating || extraBusy || !ready;
    }
    if (elements.sceneThreshold) elements.sceneThreshold.disabled = sceneControlsOff || running || updating || extraBusy;
    if (elements.patchMinScore) elements.patchMinScore.disabled = sceneControlsOff || running || updating || extraBusy;
    if (elements.resolution) elements.resolution.disabled = running || updating || extraBusy;
    if (elements.nullOffsetX) elements.nullOffsetX.disabled = running || updating || extraBusy;
    if (elements.nullOffsetY) elements.nullOffsetY.disabled = running || updating || extraBusy;
    if (typeof syncTrackRangeUI === "function") syncTrackRangeUI();
    var directionKeys = {
      backward: "trackBackward",
      forward: "trackForward",
      both: "trackBoth"
    };
    var trackLabel = anyBusy ? t("cancelTracking") : t(directionKeys[state.direction]);
    if (elements.trackButtonLabel) {
      elements.trackButtonLabel.textContent = trackLabel;
    } else {
      elements.trackButton.textContent = trackLabel;
    }
    elements.trackButton.classList.toggle("is-running", anyBusy);
    elements.directionButtons.forEach(function (button) {
      var active = button.getAttribute("data-direction") === state.direction;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", active ? "true" : "false");
      button.disabled = running || updating || extraBusy;
    });
    var hasResults = state.groups.some(function (group) {
      return group.enabled && !!window.AIPT_Multi.buildGroupResult(group, state.points);
    });
    elements.applyButton.disabled = !hasResults || running || updating || extraBusy;
    if (document.body) document.body.classList.toggle("has-track-results", hasResults);
    if (elements.applyButtonLabel) elements.applyButtonLabel.textContent = t("applyObjects", {
      count: state.groups.filter(function (group) {
        return group.enabled && !!window.AIPT_Multi.buildGroupResult(group, state.points);
      }).length
    });
    elements.refreshButton.disabled = running || updating || extraBusy;
    elements.updateButton.disabled = running || updating || extraBusy || !!state.previewProcess || !!state.probeProcess || state.updatePhase === "installed";
    elements.updateButton.classList.toggle("is-update-available", state.updatePhase === "available");
    var hasUpdateBadge = state.updatePhase === "available" && !!state.updateInfo;
    if (elements.updateBadgeButton) {
      elements.updateBadgeButton.hidden = !hasUpdateBadge;
      elements.updateBadgeButton.title = hasUpdateBadge
        ? t("updateFound", {version: state.updateInfo.version})
        : t("updateBadgeTitle");
      elements.updateBadgeButton.disabled = running || updating || extraBusy || !!state.previewProcess || !!state.probeProcess;
    }
    if (document.body) document.body.classList.toggle("has-update-badge", hasUpdateBadge);
    var updateRetryButton = byId("updateRetryButton");
    if (updateRetryButton) updateRetryButton.disabled = elements.updateButton.disabled;
    if (typeof updateRefineApplyButtons === "function") updateRefineApplyButtons();
    if (typeof scheduleSessionSave === "function") scheduleSessionSave();
    if (state.sessionCandidate && typeof renderSessionBanner === "function") renderSessionBanner();
    if (typeof syncTrackOffsetInputs === "function") syncTrackOffsetInputs();
    if (typeof syncRawModelSwitchUI === "function") syncRawModelSwitchUI();
    if (typeof syncSessionFileButtons === "function") syncSessionFileButtons();
    if (elements.gearUpdateDot) elements.gearUpdateDot.hidden = !(state.updatePhase === "available" || state.updatePhase === "installed");
    if (elements.settingsGearButton) elements.settingsGearButton.classList.toggle("has-update", state.updatePhase === "available" || state.updatePhase === "installed");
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
    renderPointList();
    updateDiagnosticsUI();
  }

  function updateTimeUI() {
    var fps = state.context ? state.context.sourceFrameRate : 25;
    var time = (state.currentFrame - minFrame()) / fps;
    elements.frameLabel.textContent = state.context ? String(state.currentFrame - minFrame()) : "—";
    elements.timeLabel.textContent = formatTime(time, fps);
    elements.frameSlider.value = String(state.currentFrame);
    drawOverlay();
    updateDiagnosticsUI();
    if (typeof refreshPatchDiagGraph === "function") refreshPatchDiagGraph();
    if (typeof updatePointModeHint === "function") updatePointModeHint();
    if (typeof updatePartialButtons === "function") updatePartialButtons();
    if (state.sceneScanDoneOnce && typeof renderSceneCutChips === "function") renderSceneCutChips();
  }

  function groupPositionAtFrame(group, frame) {
    if (!group) return null;
    var gOff = (group.trackOffset && typeof group.trackOffset === "object") ? [Number(group.trackOffset.x) || 0, Number(group.trackOffset.y) || 0] : [0, 0];
    if (group.manualPositions && group.manualPositions[frame]) {
      return [Number(group.manualPositions[frame][0]) + gOff[0], Number(group.manualPositions[frame][1]) + gOff[1]];
    }
    var result = null;
    try {
      result = window.AIPT_Multi && window.AIPT_Multi.buildGroupResult ? window.AIPT_Multi.buildGroupResult(group, state.points) : null;
    } catch (error) { result = null; }
    if (result && result.tracks && result.tracks[0]) {
      var idx = window.AIPT_Multi.positionIndex(result, frame);
      var pos = idx >= 0 ? result.tracks[0].positions[idx] : null;
      if (pos) return [Number(pos[0]), Number(pos[1])];
    }
    var members = pointsForGroup(group.id);
    for (var i = 0; i < members.length; i++) {
      var point = members[i];
      if (point.result && point.result.tracks && point.result.tracks[0]) {
        var pIdx = window.AIPT_Multi.positionIndex(point.result, frame);
        var pPos = pIdx >= 0 ? point.result.tracks[0].positions[pIdx] : null;
        if (pPos) return [Number(pPos[0]) + gOff[0], Number(pPos[1]) + gOff[1]];
      }
    }
    for (i = 0; i < members.length; i++) {
      if (members[i].frame === frame) return [Number(members[i].x), Number(members[i].y)];
    }
    return null;
  }

  function computeLockedPan(position, sourceWidth, sourceHeight, stageWidth, stageHeight, zoom) {
    var displayX = Number(position[0]) * stageWidth / Math.max(1, sourceWidth);
    var displayY = Number(position[1]) * stageHeight / Math.max(1, sourceHeight);
    var minX = Math.min(0, stageWidth - stageWidth * zoom);
    var minY = Math.min(0, stageHeight - stageHeight * zoom);
    return {
      panX: clamp(stageWidth * 0.5 - displayX * zoom, minX, 0),
      panY: clamp(stageHeight * 0.5 - displayY * zoom, minY, 0)
    };
  }

  function syncLockViewButton() {
    var group = activeGroup();
    if (state.lockView && (!group || !state.context)) state.lockView = false;
    if (!elements.lockViewButton) return;
    elements.lockViewButton.disabled = !state.context || !group;
    elements.lockViewButton.classList.toggle("is-active", state.lockView);
    elements.lockViewButton.setAttribute("aria-pressed", state.lockView ? "true" : "false");
  }

  function applyLockViewPosition() {
    if (!state.lockView || !state.context || !elements.videoStage) return;
    var group = activeGroup();
    if (!group) { setLockView(false); return; }
    var position = groupPositionAtFrame(group, state.currentFrame);
    if (!position) return;
    var rect = elements.videoStage.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    var pan = computeLockedPan(position, state.context.sourceWidth, state.context.sourceHeight, rect.width, rect.height, state.zoom);
    state.panX = pan.panX;
    state.panY = pan.panY;
    applyZoom();
  }

  function setLockView(enabled) {
    var next = !!enabled && !!state.context && !!activeGroup();
    state.lockView = next;
    if (next && state.zoom < 2) state.zoom = 2.5;
    syncLockViewButton();
    applyLockViewPosition();
  }

  function patchCropSize() {
    if (!state.context) return 96;
    var dimension = Math.min(Number(state.context.sourceWidth) || 1, Number(state.context.sourceHeight) || 1);
    return clamp(Math.round(dimension * 0.16), 64, 256);
  }

  function drawPatchCrop(canvas, video, center, sourceCropSize) {
    if (!canvas || !video || !center || !state.context) return false;
    var vw = Number(video.videoWidth) || Number(video.width) || 0;
    var vh = Number(video.videoHeight) || Number(video.height) || 0;
    if (!vw || !vh) return false;
    var width = canvas.width || 128;
    var height = canvas.height || 128;
    var context = canvas.getContext("2d");
    if (!context) return false;
    context.clearRect(0, 0, width, height);
    context.fillStyle = "#080a0d";
    context.fillRect(0, 0, width, height);
    var scaleX = vw / Math.max(1, Number(state.context.sourceWidth));
    var scaleY = vh / Math.max(1, Number(state.context.sourceHeight));
    var sw = sourceCropSize * scaleX;
    var sh = sourceCropSize * scaleY;
    var sx = Number(center[0]) * scaleX - sw * 0.5;
    var sy = Number(center[1]) * scaleY - sh * 0.5;
    context.drawImage(video, sx, sy, sw, sh, 0, 0, width, height);
    context.beginPath();
    context.moveTo(width * 0.5 - 6, height * 0.5);
    context.lineTo(width * 0.5 + 6, height * 0.5);
    context.moveTo(width * 0.5, height * 0.5 - 6);
    context.lineTo(width * 0.5, height * 0.5 + 6);
    context.strokeStyle = "rgba(255,255,255,0.72)";
    context.lineWidth = 1;
    context.stroke();
    return true;
  }

  function clearPatchCanvas(canvas) {
    if (!canvas || !canvas.getContext) return;
    var context = canvas.getContext("2d");
    context.clearRect(0, 0, canvas.width || 128, canvas.height || 128);
    context.fillStyle = "#080a0d";
    context.fillRect(0, 0, canvas.width || 128, canvas.height || 128);
  }

  function copyPatchCanvas(source, target) {
    if (!source || !target || !target.getContext) return;
    var context = target.getContext("2d");
    context.clearRect(0, 0, target.width, target.height);
    context.drawImage(source, 0, 0, target.width, target.height);
  }

  function currentPatchVideoSrc() {
    if (!elements.video) return "";
    return elements.video.currentSrc || elements.video.src || "";
  }

  function patchReferenceKey(point) {
    return [currentPatchVideoSrc(), point.frame, Math.round(point.x * 100) / 100, Math.round(point.y * 100) / 100, patchCropSize()].join("|");
  }

  function ensurePatchVideo() {
    var source = currentPatchVideoSrc();
    if (!source || typeof document === "undefined" || !document.createElement) return null;
    if (!patchVideo) {
      patchVideo = document.createElement("video");
      patchVideo.preload = "auto";
      patchVideo.muted = true;
      patchVideo.playsInline = true;
      patchVideo.setAttribute("playsinline", "");
      patchVideo.style.position = "fixed";
      patchVideo.style.left = "-20px";
      patchVideo.style.top = "-20px";
      patchVideo.style.width = "2px";
      patchVideo.style.height = "2px";
      patchVideo.style.opacity = "0";
      patchVideo.style.pointerEvents = "none";
      if (document.body) document.body.appendChild(patchVideo);
    }
    if (patchVideo.getAttribute("data-patch-source") !== source) {
      patchVideo.setAttribute("data-patch-source", source);
      patchVideo.src = source;
      patchVideo.load();
    }
    return patchVideo;
  }

  function seekPatchVideo(video, time, timeoutMs) {
    return new Promise(function (resolve, reject) {
      var finished = false;
      var frameScheduled = false;
      var timer = setTimeout(function () { finish(new Error("patch seek timeout")); }, timeoutMs || 7000);
      var frameTimer = null;
      function cleanup() {
        clearTimeout(timer);
        if (frameTimer) clearTimeout(frameTimer);
        video.removeEventListener("seeked", onSeeked);
        video.removeEventListener("loadedmetadata", onMetadata);
        video.removeEventListener("error", onError);
      }
      function finish(error) {
        if (finished) return;
        finished = true;
        cleanup();
        if (error) reject(error); else resolve(true);
      }
      function readyAtTarget() {
        return video.readyState >= 2 && Math.abs(Number(video.currentTime) - time) < 0.001;
      }
      function onSeeked() {
        if (!readyAtTarget() || frameScheduled) return;
        frameScheduled = true;
        if (typeof video.requestVideoFrameCallback === "function") {
          video.requestVideoFrameCallback(function () { finish(null); });
          frameTimer = setTimeout(function () { finish(null); }, 600);
        } else {
          setTimeout(function () { finish(null); }, 0);
        }
      }
      function onMetadata() {
        try { video.currentTime = time; } catch (error) { finish(error); }
      }
      function onError() { finish(new Error("patch video error")); }
      video.addEventListener("seeked", onSeeked);
      video.addEventListener("loadedmetadata", onMetadata);
      video.addEventListener("error", onError);
      try {
        video.currentTime = time;
        if (readyAtTarget()) finish(null);
      } catch (error) { finish(error); }
    });
  }

  function storePatchCache(key, canvas) {
    state.patchCache[key] = canvas;
    var keys = Object.keys(state.patchCache);
    while (keys.length > 24) {
      delete state.patchCache[keys.shift()];
    }
  }

  function loadReferencePatch(point) {
    if (!point || !elements.patchReferenceCanvas || !state.context) return;
    var key = patchReferenceKey(point);
    state.patchRequestedReferenceKey = key;
    var requestId = ++patchReferenceRequestId;
    state.patchReferenceFailed = false;
    if (state.patchCache[key]) {
      copyPatchCanvas(state.patchCache[key], elements.patchReferenceCanvas);
      state.patchReferencePending = false;
      if (elements.patchStatus) elements.patchStatus.textContent = "";
      drawCurrentPatch();
      return;
    }
    state.patchReferencePending = true;
    if (elements.patchStatus) elements.patchStatus.textContent = t("patchLoadingReference");
    var video = ensurePatchVideo();
    if (!video) {
      state.patchReferencePending = false;
      state.patchReferenceFailed = true;
      if (elements.patchStatus) elements.patchStatus.textContent = t("patchReferenceError");
      return;
    }
    var time = (Number(point.frame) - Number(state.previewStartFrame || 0)) / Number(state.context.sourceFrameRate || 25) + 0.00001;
    seekPatchVideo(video, Math.max(0, time)).then(function () {
      if (requestId !== patchReferenceRequestId) return;
      var temp = document.createElement("canvas");
      temp.width = elements.patchReferenceCanvas.width || 128;
      temp.height = elements.patchReferenceCanvas.height || 128;
      if (!drawPatchCrop(temp, video, [Number(point.x), Number(point.y)], patchCropSize())) throw new Error("patch draw failed");
      storePatchCache(key, temp);
      if (requestId !== patchReferenceRequestId) return;
      copyPatchCanvas(temp, elements.patchReferenceCanvas);
      state.patchReferencePending = false;
      if (elements.patchStatus) elements.patchStatus.textContent = "";
      drawCurrentPatch();
    }).catch(function () {
      if (requestId !== patchReferenceRequestId) return;
      state.patchReferencePending = false;
      state.patchReferenceFailed = true;
      if (elements.patchStatus) elements.patchStatus.textContent = t("patchReferenceError");
    });
  }

  function selectedPatchPoint(group) {
    if (!group) return null;
    var members = pointsForGroup(group.id);
    if (!members.length) return null;
    var found = null;
    for (var i = 0; i < members.length; i++) if (members[i].id === state.patchReferencePointId) found = members[i];
    if (!found) {
      found = members.filter(function (point) { return point.enabled; })[0] || members[0];
      state.patchReferencePointId = found.id;
    }
    return found;
  }

  function renderDiffCropTo(targetCanvas, refCanvas, position) {
    if (!targetCanvas || !refCanvas || !position) return false;
    var width = targetCanvas.width || 256;
    var height = targetCanvas.height || 256;
    if (!patchCurrentScratch) patchCurrentScratch = document.createElement("canvas");
    patchCurrentScratch.width = width;
    patchCurrentScratch.height = height;
    if (!drawPatchCrop(patchCurrentScratch, (typeof currentPatchVideoSource === "function") ? currentPatchVideoSource() : elements.video, position, patchCropSize())) return false;
    if (!patchDiffRefScratch) patchDiffRefScratch = document.createElement("canvas");
    patchDiffRefScratch.width = width;
    patchDiffRefScratch.height = height;
    var rctx = patchDiffRefScratch.getContext("2d");
    rctx.clearRect(0, 0, width, height);
    rctx.drawImage(refCanvas, 0, 0, width, height);
    var tctx = targetCanvas.getContext("2d");
    var rData = rctx.getImageData(0, 0, width, height).data;
    var cData = patchCurrentScratch.getContext("2d").getImageData(0, 0, width, height).data;
    var out = tctx.createImageData(width, height);
    var o = out.data;
    var gain = Number(state.patchDiffGain) || 3;
    var sum = 0;
    for (var i = 0; i < cData.length; i += 4) {
      var dr = Math.min(255, Math.abs(cData[i] - rData[i]) * gain);
      var dg = Math.min(255, Math.abs(cData[i + 1] - rData[i + 1]) * gain);
      var db = Math.min(255, Math.abs(cData[i + 2] - rData[i + 2]) * gain);
      o[i] = dr; o[i + 1] = dg; o[i + 2] = db; o[i + 3] = 255;
      sum += (dr + dg + db) / 3;
    }
    tctx.putImageData(out, 0, 0);
    state.patchDiffMeanPercent = (cData.length ? (sum / (cData.length / 4)) : 0) / 255 * 100;
    return true;
  }

  function modelPositionAtFrame(group, frame) {
    if (!group) return null;
    try {
      var modelGroup = {};
      for (var key in group) if (Object.prototype.hasOwnProperty.call(group, key)) modelGroup[key] = group[key];
      modelGroup.manualPositions = null;
      modelGroup.smoothedResult = null;
      modelGroup.smoothHistory = null;
      var res = window.AIPT_Multi && window.AIPT_Multi.buildGroupResult ? window.AIPT_Multi.buildGroupResult(modelGroup, state.points) : null;
      if (res && res.tracks && res.tracks[0]) {
        var idx = window.AIPT_Multi.positionIndex(res, frame);
        var pos = idx >= 0 ? res.tracks[0].positions[idx] : null;
        if (pos) return [Number(pos[0]), Number(pos[1])];
      }
    } catch (error) {}
    return groupPositionAtFrame(group, frame);
  }

  function drawCurrentPatch() {
    var patchSrcVideo = (typeof currentPatchVideoSource === "function") ? currentPatchVideoSource() : elements.video;
    if (patchCachePlayer && patchCachePlayer.active) {
      drawCachedCurrentFrame(state.currentFrame);
      return;
    }
    if (!(state.patchLargeOpen) || !elements.patchCurrentCanvas || !state.context) return;
    var group = activeGroup();
    var refSource = state.patchRefSource === "anchor" ? "anchor" : "model";
    if (!group) {
      clearPatchCanvas(elements.patchCurrentCanvas);
      if (refSource === "model") clearPatchCanvas(elements.patchReferenceCanvas);
      state.patchDiffMeanPercent = null;
      if (elements.patchStatus) elements.patchStatus.textContent = t("patchSelectObject");
    } else {
      if (refSource === "model") {
        var mPos = modelPositionAtFrame(group, state.currentFrame);
        if (mPos) drawPatchCrop(elements.patchReferenceCanvas, patchSrcVideo, mPos, patchCropSize());
      }
      var position = groupPositionAtFrame(group, state.currentFrame);
      if (!position) {
        clearPatchCanvas(elements.patchCurrentCanvas);
        state.patchDiffMeanPercent = null;
        if (!state.patchReferencePending && !state.patchReferenceFailed && elements.patchStatus) {
          elements.patchStatus.textContent = t("patchNoPosition");
        }
      } else if (state.patchMode === "diff" && (refSource === "model" || (!state.patchReferencePending && !state.patchReferenceFailed))) {
        if (renderDiffCropTo(elements.patchCurrentCanvas, elements.patchReferenceCanvas, position) && elements.patchStatus) {
          elements.patchStatus.textContent = t("patchDiffHint");
        }
      } else {
        state.patchDiffMeanPercent = null;
        if (drawPatchCrop(elements.patchCurrentCanvas, patchSrcVideo, position, patchCropSize()) &&
            !state.patchReferencePending && !state.patchReferenceFailed && elements.patchStatus) {
          elements.patchStatus.textContent = "";
        }
      }
    }
    if (elements.patchDiffMean) {
      var showMean = state.patchMode === "diff" && typeof state.patchDiffMeanPercent === "number";
      elements.patchDiffMean.hidden = !showMean;
      if (showMean) elements.patchDiffMean.textContent = t("patchDiffMeanLabel", {percent: Math.round(state.patchDiffMeanPercent * 10) / 10});
    }
    drawPatchEditHandle(elements.patchCurrentCanvas);
    if (typeof renderExternalPatchViews === "function") renderExternalPatchViews();
  }

  function installPatchVideoFrameSync() {
    var video = elements.video;
    if (!video || video.__otPatchFrameSyncInstalled) return;
    video.__otPatchFrameSyncInstalled = true;
    if (typeof video.requestVideoFrameCallback !== "function") return;
    var onPresentedFrame = function () {
      if (!state.context) { video.requestVideoFrameCallback(onPresentedFrame); return; }
      /* Fires exactly when a new video frame is composited into <video>, even while paused after a seek. */
      drawOverlay(true);
      if (state.patchLargeOpen && typeof drawCurrentPatch === "function") drawCurrentPatch();
      video.requestVideoFrameCallback(onPresentedFrame);
    };
    video.requestVideoFrameCallback(onPresentedFrame);
  }

  /* EXACT_FRAME_PREVIEW_START */
  /* CEP's HTML5 <video> can paint frame f-1 while reporting currentTime of frame f.
     On pause we therefore display exact source frames decoded by FFmpeg in a worker
     process (indexed by absolute source frame number, identical to the model's indexing)
     on a dedicated canvas layered directly above <video> and below #overlay. */
  var exactPreviewState = {
    proc: null,
    key: "",
    pythonPath: "",
    buffer: "",
    nextId: 1,
    busy: false,
    busyTimer: null,
    pendingFrame: null,
    images: {},
    order: [],
    deferredEdits: [],
    runningDeferred: false,
    warmupTimer: null
  };

  function exactCepAvailable() {
    return typeof isCEP !== "undefined" && !!isCEP;
  }

  function exactFrameContextKey() {
    var ctx = state.context;
    if (!ctx) return "";
    return [
      ctx.sourceInputPath || ctx.sourcePath || ctx.sourceMediaPath || "",
      ctx.sourceKind || "movie",
      ctx.sourceFrameRate || 25,
      ctx.sourceWidth || 0,
      ctx.sourceHeight || 0,
      ctx.sourceSequenceStart || 0,
      ctx.sourceFrameCount || 0
    ].join("|");
  }

  function exactCacheKey(frame) {
    return exactFrameContextKey() + ":" + frame;
  }

  function getCachedExactImage(frame) {
    return exactPreviewState.images[exactCacheKey(frame)] || null;
  }

  function storeCachedExactImage(frame, img) {
    var key = exactCacheKey(frame);
    if (!exactPreviewState.images[key]) exactPreviewState.order.push(key);
    exactPreviewState.images[key] = img;
    while (exactPreviewState.order.length > 32) {
      var oldest = exactPreviewState.order.shift();
      if (oldest !== key) delete exactPreviewState.images[oldest];
    }
  }

  function currentPatchVideoSource() {
    if (elements.exactVideoCanvas && !elements.exactVideoCanvas.hidden &&
        state.exactFrameDisplayed === state.currentFrame &&
        elements.video && elements.video.paused !== false) {
      return elements.exactVideoCanvas;
    }
    return elements.video;
  }

  function applyExactFrameVisibility() {
    var canvas = elements.exactVideoCanvas;
    if (!canvas) return;
    var visible = !!(state.context &&
      state.exactFrameDisplayed === state.currentFrame &&
      elements.video && elements.video.paused !== false);
    canvas.hidden = !visible;
  }

  function handleExactServerGone(proc) {
    if (exactPreviewState.proc !== proc) return;
    if (exactPreviewState.busyTimer) {
      clearTimeout(exactPreviewState.busyTimer);
      exactPreviewState.busyTimer = null;
    }
    exactPreviewState.proc = null;
    exactPreviewState.busy = false;
    exactPreviewState.buffer = "";
    exactPreviewState.pendingFrame = null;
    state.exactFrameDisplayed = null;
    applyExactFrameVisibility();
  }

  function stopExactFrameServer() {
    var ps = exactPreviewState;
    var target = ps.proc;
    if (ps.busyTimer) { clearTimeout(ps.busyTimer); ps.busyTimer = null; }
    if (ps.warmupTimer) { clearTimeout(ps.warmupTimer); ps.warmupTimer = null; }
    ps.proc = null;
    ps.key = "";
    ps.buffer = "";
    ps.busy = false;
    ps.pendingFrame = null;
    ps.images = {};
    ps.order = [];
    ps.deferredEdits = [];
    state.exactFrameDisplayed = null;
    applyExactFrameVisibility();
    if (target) {
      try { if (target.stdin) target.stdin.end(); } catch (error) {}
      try { target.kill(); } catch (error) {}
    }
  }

  function ensureExactFrameServer() {
    if (!exactCepAvailable() || !state.context) return false;
    var key = exactFrameContextKey();
    if (!key) return false;
    var ps = exactPreviewState;
    if (ps.proc && ps.key === key) return true;
    var api = getNode();
    if (!api || !api.spawn || !api.fs) return false;
    var backend = resolveBackend(api);
    var mediaPath = api.path.join(backend.root, "backend", "media.py");
    if (!backend.root || !api.fs.existsSync(mediaPath)) return false;
    var ctx = state.context;
    var sourcePath = ctx.sourceInputPath || ctx.sourcePath || ctx.sourceMediaPath;
    if (!sourcePath) return false;
    var count = Number(ctx.sourceFrameCount) || Number(ctx.sourceTrimOutFrameExclusive) || 10000000;
    var args = [
      mediaPath, "frame-server",
      "--input", sourcePath,
      "--source-kind", ctx.sourceKind || "movie",
      "--fps", String(ctx.sourceFrameRate || 25),
      "--width", String(ctx.sourceWidth || 0),
      "--height", String(ctx.sourceHeight || 0),
      "--frame-count", String(count),
      "--source-frame-count", String(count),
      "--sequence-start", String(ctx.sourceSequenceStart || 0),
      "--color-space", ctx.sourceColorSpace || "srgb",
      "--max-size", "960"
    ];
    var ffmpegValue = elements.ffmpegPath && elements.ffmpegPath.value ? String(elements.ffmpegPath.value).trim() : "";
    if (ffmpegValue) args.push("--ffmpeg", ffmpegValue);
    var env = {};
    var sourceEnv = (api.process && api.process.env) || {};
    for (var envKey in sourceEnv) env[envKey] = sourceEnv[envKey];
    env.PYTHONUNBUFFERED = "1";
    env.PYTHONIOENCODING = "utf-8";
    env.PYTHONUTF8 = "1";
    var pythonPath = ps.pythonPath || resolvePython(api);
    var child;
    try {
      child = api.spawn(pythonPath, args, {
        cwd: api.path.dirname(mediaPath),
        windowsHide: true,
        stdio: ["pipe", "pipe", "pipe"],
        env: env
      });
    } catch (error) {
      return false;
    }
    stopExactFrameServer();
    ps.pythonPath = pythonPath;
    ps.proc = child;
    ps.key = key;
    ps.buffer = "";
    ps.busy = false;
    if (child.stdout) {
      if (child.stdout.setEncoding) child.stdout.setEncoding("utf8");
      child.stdout.on("data", function (chunk) { handleExactStdout(chunk); });
    }
    if (child.stderr) {
      if (child.stderr.setEncoding) child.stderr.setEncoding("utf8");
      child.stderr.on("data", function () {});
    }
    child.on("error", function () { handleExactServerGone(child); });
    child.on("exit", function () { handleExactServerGone(child); });
    return true;
  }

  function runDeferredExactFrameEdits() {
    var ps = exactPreviewState;
    if (ps.runningDeferred || !ps.deferredEdits.length) return;
    var batch = ps.deferredEdits.slice();
    ps.deferredEdits = [];
    ps.runningDeferred = true;
    try {
      for (var i = 0; i < batch.length; i++) {
        var item = batch[i];
        if (item.frame !== state.currentFrame) continue;
        if (!state.context || !elements.video || elements.video.paused === false) continue;
        try { item.fn(); } catch (error) {}
      }
    } finally {
      ps.runningDeferred = false;
    }
  }

  function paintExactImage(frame, img) {
    var canvas = elements.exactVideoCanvas;
    if (!canvas || !img) return false;
    var w = img.naturalWidth || img.width || 0;
    var h = img.naturalHeight || img.height || 0;
    if (!w || !h) return false;
    if (state.currentFrame !== frame || !elements.video || elements.video.paused === false) return false;
    var ctx = canvas.getContext && canvas.getContext("2d");
    if (!ctx) return false;
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    ctx.drawImage(img, 0, 0);
    state.exactFrameDisplayed = frame;
    applyExactFrameVisibility();
    if (typeof applyZoom === "function") applyZoom();
    if (typeof drawOverlay === "function") drawOverlay(true);
    if (typeof drawCurrentPatch === "function") drawCurrentPatch();
    if (typeof renderExternalPatchViews === "function") renderExternalPatchViews();
    runDeferredExactFrameEdits();
    return true;
  }

  function pumpExactFrameRequests() {
    var ps = exactPreviewState;
    if (!ps.proc || ps.busy) return;
    if (!state.context || !elements.video || elements.video.paused === false) {
      ps.pendingFrame = null;
      return;
    }
    var frame = (typeof ps.pendingFrame === "number") ? ps.pendingFrame : state.currentFrame;
    if (frame !== state.currentFrame) frame = state.currentFrame;
    ps.pendingFrame = null;
    if (ps.images[exactCacheKey(frame)]) {
      if (frame === state.currentFrame && state.exactFrameDisplayed !== frame) {
        paintExactImage(frame, ps.images[exactCacheKey(frame)]);
      }
      return;
    }
    var targetProc = ps.proc;
    ps.busy = true;
    var reqId = ps.nextId++;
    try {
      targetProc.stdin.write(JSON.stringify({id: reqId, frame: frame}) + "\n");
    } catch (error) {
      handleExactServerGone(targetProc);
      return;
    }
    if (ps.busyTimer) clearTimeout(ps.busyTimer);
    ps.busyTimer = setTimeout(function () {
      ps.busyTimer = null;
      if (ps.proc !== targetProc) return;
      handleExactServerGone(targetProc);
      if (state.context && elements.video && elements.video.paused !== false) {
        ps.pendingFrame = state.currentFrame;
        if (ensureExactFrameServer()) pumpExactFrameRequests();
      }
    }, 5000);
  }

  function handleExactStdout(chunk) {
    var ps = exactPreviewState;
    ps.buffer += String(chunk || "");
    var nl;
    while ((nl = ps.buffer.indexOf("\n")) !== -1) {
      var line = ps.buffer.slice(0, nl).trim();
      ps.buffer = ps.buffer.slice(nl + 1);
      if (!line) continue;
      var msg = null;
      try { msg = JSON.parse(line); } catch (error) { continue; }
      if (!msg || (msg.type !== "frame" && msg.type !== "frame-error")) continue;
      ps.busy = false;
      if (ps.busyTimer) { clearTimeout(ps.busyTimer); ps.busyTimer = null; }
      if (msg.type === "frame" && msg.data && typeof Image !== "undefined") {
        (function (frameNum, b64) {
          var img = new Image();
          img.onload = function () {
            storeCachedExactImage(frameNum, img);
            if (state.currentFrame === frameNum) paintExactImage(frameNum, img);
            if (state.exactFrameDisplayed !== state.currentFrame) ps.pendingFrame = state.currentFrame;
            pumpExactFrameRequests();
          };
          img.onerror = function () {
            if (state.exactFrameDisplayed !== state.currentFrame) ps.pendingFrame = state.currentFrame;
            pumpExactFrameRequests();
          };
          img.src = "data:image/jpeg;base64," + b64;
        })(Number(msg.frame), msg.data);
      } else {
        if (state.exactFrameDisplayed !== state.currentFrame) ps.pendingFrame = state.currentFrame;
        pumpExactFrameRequests();
      }
    }
  }

  function requestExactFrameForPreview() {
    var ps = exactPreviewState;
    if (!exactCepAvailable() || !state.context || !elements.video || elements.video.paused === false || !elements.exactVideoCanvas) {
      ps.pendingFrame = null;
      state.exactFrameDisplayed = null;
      applyExactFrameVisibility();
      return;
    }
    if (state.exactFrameDisplayed === state.currentFrame) {
      applyExactFrameVisibility();
      return;
    }
    var cached = getCachedExactImage(state.currentFrame);
    if (cached && paintExactImage(state.currentFrame, cached)) {
      ps.pendingFrame = null;
      return;
    }
    state.exactFrameDisplayed = null;
    applyExactFrameVisibility();
    if (ensureExactFrameServer()) {
      ps.pendingFrame = state.currentFrame;
      pumpExactFrameRequests();
    }
  }

  function scheduleExactFrameWarmup() {
    if (!exactCepAvailable() || !state.context || !elements.exactVideoCanvas) return;
    if (exactPreviewState.warmupTimer) clearTimeout(exactPreviewState.warmupTimer);
    exactPreviewState.warmupTimer = setTimeout(function () {
      exactPreviewState.warmupTimer = null;
      if (!state.context) return;
      ensureExactFrameServer();
      requestExactFrameForPreview();
    }, 350);
  }

  function shouldDeferEditForExactFrame() {
    if (exactPreviewState.runningDeferred) return false;
    if (!exactCepAvailable() || !state.context || !elements.video || elements.video.paused === false) return false;
    if (!elements.exactVideoCanvas) return false;
    if (state.exactFrameDisplayed === state.currentFrame) return false;
    return ensureExactFrameServer();
  }

  function queueExactFrameEdit(frame, fn) {
    exactPreviewState.deferredEdits.push({frame: frame, fn: fn});
    if (exactPreviewState.deferredEdits.length > 30) exactPreviewState.deferredEdits.shift();
  }

  function installExactFramePreviewLifecycle() {
    if (typeof window !== "undefined" && window.addEventListener && !installExactFramePreviewLifecycle.done) {
      installExactFramePreviewLifecycle.done = true;
      window.addEventListener("beforeunload", function () { stopExactFrameServer(); });
    }
  }
  /* EXACT_FRAME_PREVIEW_END */

  function scheduleCurrentPatchUpdate() {
    if (!(state.patchLargeOpen) || state.patchCurrentScheduled) return;
    state.patchCurrentScheduled = true;
    var run = function () {
      state.patchCurrentScheduled = false;
      drawCurrentPatch();
    };
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(run);
    else setTimeout(run, 0);
  }

  function updatePatchControls() {
    syncLockViewButton();
    var group = activeGroup();
    var point = selectedPatchPoint(group);
    if (elements.patchSummaryStatus) elements.patchSummaryStatus.textContent = group ? (group.name || group.id) : t("patchSummaryEmpty");
    var members = group ? pointsForGroup(group.id) : [];
    var signature = (group ? group.id : "") + ":" + minFrame() + ":" + members.map(function (item) { return item.id + "@" + item.frame; }).join(",");
    var refSource = state.patchRefSource === "anchor" ? "anchor" : "model";
    if (elements.patchRefSourceSelect) elements.patchRefSourceSelect.value = refSource;
    if (elements.patchReferenceSelect) {
      elements.patchReferenceSelect.disabled = refSource === "model" || !members.length;
      if (signature !== state.patchSelectSignature) {
        elements.patchReferenceSelect.innerHTML = "";
        members.forEach(function (item, index) {
          var option = document.createElement("option");
          option.value = item.id;
          option.textContent = t("patchAnchorOption", {index: index + 1, frame: item.frame - minFrame()});
          elements.patchReferenceSelect.appendChild(option);
        });
        state.patchSelectSignature = signature;
      }
      if (point) elements.patchReferenceSelect.value = point.id;
    }
    var isSide = state.patchMode !== "overlay" && state.patchMode !== "diff";
    var overlay = state.patchMode === "overlay";
    var diff = state.patchMode === "diff";
    if (elements.patchModeSideButton) {
      elements.patchModeSideButton.classList.toggle("is-active", isSide);
      elements.patchModeSideButton.setAttribute("aria-pressed", isSide ? "true" : "false");
    }
    if (elements.patchModeOverlayButton) {
      elements.patchModeOverlayButton.classList.toggle("is-active", overlay);
      elements.patchModeOverlayButton.setAttribute("aria-pressed", overlay ? "true" : "false");
    }
    if (elements.patchModeDiffButton) {
      elements.patchModeDiffButton.classList.toggle("is-active", diff);
      elements.patchModeDiffButton.setAttribute("aria-pressed", diff ? "true" : "false");
    }
    if (elements.patchStage && elements.patchStage.classList) {
      elements.patchStage.classList.toggle("is-overlay", overlay);
      elements.patchStage.classList.toggle("is-side", isSide);
      elements.patchStage.classList.toggle("is-diff", diff);
      elements.patchStage.classList.toggle("is-edit-mode", !!state.patchEditMode);
    }
    if (elements.patchReferenceCanvas && elements.patchReferenceCanvas.style) {
      elements.patchReferenceCanvas.style.opacity = overlay ? String(state.patchOpacity) : "1";
    }
    if (elements.patchReferenceItem && elements.patchReferenceItem.style) {
      elements.patchReferenceItem.style.display = diff ? "none" : "";
    }
    if (elements.patchCurrentCaption) {
      elements.patchCurrentCaption.textContent = diff ? t("patchDiffCaption") : t("patchCurrentCaption");
    }
    if (elements.patchOpacityRow) elements.patchOpacityRow.hidden = !overlay;
    if (elements.patchOpacitySlider) elements.patchOpacitySlider.value = String(Math.round(state.patchOpacity * 100));
    if (elements.patchOpacityValue) elements.patchOpacityValue.textContent = Math.round(state.patchOpacity * 100) + "%";
    if (elements.patchDiffGainRow) elements.patchDiffGainRow.hidden = !diff;
    if (elements.patchDiffGainSlider) elements.patchDiffGainSlider.value = String(state.patchDiffGain || 3);
    if (elements.patchDiffGainValue) elements.patchDiffGainValue.textContent = "×" + (state.patchDiffGain || 3);
    if (elements.patchDiffMean && !diff) elements.patchDiffMean.hidden = true;
    if (state.patchLargeOpen) {
      if (!group) {
        clearPatchCanvas(elements.patchReferenceCanvas);
        clearPatchCanvas(elements.patchCurrentCanvas);
        if (elements.patchStatus) elements.patchStatus.textContent = t("patchSelectObject");
      } else if (refSource === "model") {
        state.patchRequestedReferenceKey = "";
        state.patchReferencePending = false;
        drawCurrentPatch();
      } else {
        if (!point) clearPatchCanvas(elements.patchReferenceCanvas);
        else {
          var key = patchReferenceKey(point);
          if (key !== state.patchRequestedReferenceKey) loadReferencePatch(point);
        }
        scheduleCurrentPatchUpdate();
      }
    }
    if (typeof syncExternalPatchControls === "function") syncExternalPatchControls();
  }

  function applyPatchMode(mode) {
    state.patchMode = mode === "overlay" || mode === "diff" ? mode : "side";
    try { localStorage.setItem("aipt.patchMode", state.patchMode); } catch (error) {}
    updatePatchControls();
  }

  function onPatchFrameChanged() {
    if (!(state.patchLargeOpen)) { syncLockViewButton(); return; }
    updatePatchControls();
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
    if (typeof requestExactFrameForPreview === "function") requestExactFrameForPreview();
  }

  /* External (large modal + detached OS window) patch views and startup overlay */

  function setPatchOpacity(value) {
    state.patchOpacity = clamp(Number(value) || 0.5, 0.1, 1);
    try { localStorage.setItem("aipt.patchOpacity", String(state.patchOpacity)); } catch (error) {}
    updatePatchControls();
    drawCurrentPatch();
  }

  function setPatchDiffGain(value) {
    state.patchDiffGain = clamp(Number(value) || 3, 1, 10);
    try { localStorage.setItem("aipt.patchDiffGain", String(state.patchDiffGain)); } catch (error) {}
    updatePatchControls();
    drawCurrentPatch();
  }

  function selectPatchReference(id) {
    state.patchReferencePointId = id || null;
    state.patchRequestedReferenceKey = "";
    updatePatchControls();
  }

  function setPatchRefSource(source) {
    state.patchRefSource = source === "anchor" ? "anchor" : "model";
    try { localStorage.setItem("aipt.patchRefSource", state.patchRefSource); } catch (error) {}
    state.patchRequestedReferenceKey = "";
    updatePatchControls();
    drawCurrentPatch();
  }

  function selectActiveGroup(groupId) {
    if (!findGroup(groupId)) return;
    var wasCachePlaying = !!(patchCachePlayer && patchCachePlayer.active);
    if (wasCachePlaying) stopPatchComparisonPlayback(false);
    state.activeGroupId = groupId;
    state.adjustPointId = null;
    state.patchReferencePointId = null;
    state.patchRequestedReferenceKey = "";
    updatePointDisplay();
    updateButtons();
    drawOverlay();
    updatePatchControls();
    drawCurrentPatch();
    if (wasCachePlaying) startPatchComparisonPlayback();
  }

  function stepPatchFrame(delta) {
    if (patchCachePlayer && patchCachePlayer.active) stopPatchComparisonPlayback(true);
    setCurrentFrame(state.currentFrame + Number(delta || 0), true);
    drawCurrentPatch();
  }

  function patchActionHandlers() {
    return {
      onMode: function (mode) { applyPatchMode(mode); drawCurrentPatch(); },
      onOpacity: function (value) { setPatchOpacity(value); },
      onDiffGain: function (value) { setPatchDiffGain(value); },
      onSelectObject: function (id) { selectActiveGroup(id); },
      onRefSource: function (src) { setPatchRefSource(src); },
      onReference: function (id) { selectPatchReference(id); },
      onStepFrame: stepPatchFrame,
      onScrubStart: onPatchScrubStart,
      onScrubFrame: onPatchScrubFrame,
      onScrubEnd: onPatchScrubEnd,
      onTogglePlay: function () { togglePatchComparisonPlayback(); },
      onToggleEdit: togglePatchEditMode,
      onUndoEdit: undoLastPatchManual,
      onResetFrameEdit: resetPatchManualAtFrame,
      onResetAllEdits: function () { clearAllManualEditsForGroup(activeGroup()); },
      onChannelChange: setPatchEditChannel,
      onRotationChange: function (val) { applyManualRotationAtFrame(val, false, true); },
      onScaleChange: function (val) { applyManualScaleAtFrame(val, false, true); },
      onDiagGraphSeek: function (frame) {
        setCurrentFrame(clamp(Math.round(Number(frame) || 0), minFrame(), maxFrame()), true);
        drawOverlay();
        drawCurrentPatch();
        refreshPatchDiagGraph();
      },
      onDiagGraphVisibility: function () { refreshPatchDiagGraph(); }
    };
  }

  function buildPatchSnapshot(canvasSize) {
    var group = activeGroup();
    var members = group ? pointsForGroup(group.id) : [];
    var position = null;
    try { position = group ? groupPositionAtFrame(group, state.currentFrame) : null; } catch (error) { position = null; }
    var cachedCount = Object.keys(patchFrameCache).length;
    var cacheText = patchRenderActive
      ? t("patchCacheRendering", {done: patchRenderProgress.done, total: patchRenderProgress.total})
      : (cachedCount > 0 ? t("patchCacheCount", {count: cachedCount}) : "");
    var editCh = state.patchEditChannel || "pos";
    var chMap = group ? (editCh === "rot" ? group.manualRotations : editCh === "scale" ? group.manualScales : group.manualPositions) : null;
    var hasManual = !!(chMap && chMap[state.currentFrame]);
    var hasAnyGroupManual = !!(group && (
      Object.keys(group.manualPositions || {}).length ||
      Object.keys(group.manualRotations || {}).length ||
      Object.keys(group.manualScales || {}).length
    ));
    var curRot = (typeof groupRotationAtFrame === "function" && group) ? groupRotationAtFrame(group, state.currentFrame) : 0;
    var curScale = (typeof groupScaleAtFrame === "function" && group) ? groupScaleAtFrame(group, state.currentFrame) : [100, 100];
    var status = elements.patchStatus ? elements.patchStatus.textContent : "";
    if (!status && hasManual && !state.patchEditMode) status = t("patchManualBadge");
    return {
      mode: state.patchMode,
      refSource: state.patchRefSource === "anchor" ? "anchor" : "model",
      opacity: state.patchOpacity,
      diffGain: state.patchDiffGain || 3,
      diffMeanPercent: state.patchDiffMeanPercent,
      referencePointId: state.patchReferencePointId,
      members: members.map(function (item, index) {
        return {id: item.id, label: t("patchAnchorOption", {index: index + 1, frame: item.frame - minFrame()})};
      }),
      objects: state.groups.map(function (g) { return {id: g.id, label: g.name || g.id, color: g.color}; }),
      activeObjectId: group ? group.id : "",
      currentFrame: state.currentFrame,
      minFrame: minFrame(),
      maxFrame: maxFrame(),
      groupName: group ? (group.name || group.id) : "",
      playing: !!((patchCachePlayer && patchCachePlayer.active) || (elements.video && !elements.video.paused)),
      cacheText: cacheText,
      cacheProgress: patchRenderProgress.total ? patchRenderProgress.done / patchRenderProgress.total : 0,
      cacheBarVisible: patchRenderActive,
      editMode: !!state.patchEditMode,
      editChannel: editCh,
      curRotation: Math.round(curRot * 100) / 100,
      curScale: Math.round((curScale && curScale[0] !== undefined ? Number(curScale[0]) : 100) * 10) / 10,
      hasAnyGroupManual: hasAnyGroupManual,
      hasManualOverride: hasManual,
      canUndoEdit: patchManualUndoStack.length > 0,
      statusText: status,
      hasPosition: !!position,
      canvasSize: canvasSize
    };
  }

  function drawPatchEditHandle(canvas) {
    if (!state.patchEditMode || !canvas || !canvas.getContext) return;
    var ctx = canvas.getContext("2d");
    if (!ctx || !ctx.arc) return;
    var ch = state.patchEditChannel || "pos";
    var grp = typeof activeGroup === "function" ? activeGroup() : null;
    if (ch === "rot" && grp) {
      var deg = typeof groupRotationAtFrame === "function" ? groupRotationAtFrame(grp, state.currentFrame) : 0;
      var rad = (-90 + deg) * Math.PI / 180;
      var cw = canvas.width || 256, chh = canvas.height || 256;
      var cx = cw * 0.5, cy = chh * 0.5;
      var rr = Math.max(16, Math.round(cw * 0.22));
      ctx.save();
      ctx.strokeStyle = "#7ee0ff";
      ctx.lineWidth = Math.max(2, Math.round(cw / 160));
      ctx.beginPath();
      ctx.arc(cx, cy, rr, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(rad) * rr * 1.2, cy + Math.sin(rad) * rr * 1.2);
      ctx.stroke();
      ctx.fillStyle = "#7ee0ff";
      ctx.beginPath();
      ctx.arc(cx + Math.cos(rad) * rr, cy + Math.sin(rad) * rr, Math.max(4, rr * 0.13), 0, Math.PI * 2);
      ctx.fill();
      ctx.font = "bold " + Math.max(11, Math.round(cw / 18)) + "px sans-serif";
      ctx.fillText((Math.round(deg * 10) / 10) + "°", 8, 18);
      ctx.restore();
      return;
    }
    if (ch === "scale" && grp) {
      var sc = typeof groupScaleAtFrame === "function" ? groupScaleAtFrame(grp, state.currentFrame)[0] : 100;
      var sw = canvas.width || 256, sh = canvas.height || 256;
      var half = Math.max(12, Math.min(sw * 0.46, (sw * 0.25) * (sc / 100)));
      ctx.save();
      ctx.strokeStyle = "#5ee59b";
      ctx.lineWidth = Math.max(2, Math.round(sw / 160));
      ctx.strokeRect(sw * 0.5 - half, sh * 0.5 - half, half * 2, half * 2);
      ctx.font = "bold " + Math.max(11, Math.round(sw / 18)) + "px sans-serif";
      ctx.fillStyle = "#5ee59b";
      ctx.fillText((Math.round(sc * 10) / 10) + "%", 8, 18);
      ctx.restore();
      return;
    }
    var w = canvas.width || 256, h = canvas.height || 256;
    var r = Math.max(9, Math.round(w * 0.04));
    ctx.save();
    ctx.strokeStyle = "#ffd166";
    ctx.lineWidth = Math.max(2, Math.round(w / 160));
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.5, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(w * 0.5 - r - 5, h * 0.5); ctx.lineTo(w * 0.5 - r + 2, h * 0.5);
    ctx.moveTo(w * 0.5 + r - 2, h * 0.5); ctx.lineTo(w * 0.5 + r + 5, h * 0.5);
    ctx.moveTo(w * 0.5, h * 0.5 - r - 5); ctx.lineTo(w * 0.5, h * 0.5 - r + 2);
    ctx.moveTo(w * 0.5, h * 0.5 + r - 2); ctx.lineTo(w * 0.5, h * 0.5 + r + 5);
    ctx.stroke();
    ctx.restore();
  }

  function drawIntoBigView(view, canvasSize) {
    var patchSrcVideo = (typeof currentPatchVideoSource === "function") ? currentPatchVideoSource() : elements.video;
    if (!view || !view.curCanvas || !state.context) return;
    var group = activeGroup();
    var refSource = state.patchRefSource === "anchor" ? "anchor" : "model";
    try {
      if (refSource === "model" && group) {
        var mPos = modelPositionAtFrame(group, state.currentFrame);
        if (mPos) drawPatchCrop(view.refCanvas, patchSrcVideo, mPos, patchCropSize());
      } else if (view.refCanvas && view.refCanvas !== elements.patchReferenceCanvas) {
        copyPatchCanvas(elements.patchReferenceCanvas, view.refCanvas);
      }
    } catch (error) {}
    var position = null;
    try { position = group ? groupPositionAtFrame(group, state.currentFrame) : null; } catch (error) { position = null; }
    if (!position) {
      try { clearPatchCanvas(view.curCanvas); } catch (error) {}
      state.patchDiffMeanPercent = null;
      return;
    }
    try {
      if (state.patchMode === "diff" && (refSource === "model" || (!state.patchReferencePending && !state.patchReferenceFailed))) {
        renderDiffCropTo(view.curCanvas, view.refCanvas, position);
      } else {
        state.patchDiffMeanPercent = null;
        drawPatchCrop(view.curCanvas, patchSrcVideo, position, patchCropSize());
      }
      drawPatchEditHandle(view.curCanvas);
    } catch (error) {}
  }

  function renderExternalPatchViews() {
    if (patchCachePlayer && patchCachePlayer.active) { syncExternalPatchControls(); return; }
    if (state.patchLargeOpen && patchLargeView) {
      var size = state.patchMode === "side" ? 256 : 384;
      try { drawIntoBigView(patchLargeView, size); } catch (error) {}
      try { refreshPatchDiagGraph(); } catch (error) {}
      try {
        patchLargeView.update(buildPatchSnapshot(size), t);
        if (elements.patchLargeGroupLabel) elements.patchLargeGroupLabel.textContent = buildPatchSnapshot(size).groupName;
      } catch (error) {}
    }
  }

  function syncExternalPatchControls() {
    if (state.patchLargeOpen && patchLargeView) {
      try {
        var snap = buildPatchSnapshot(state.patchMode === "side" ? 256 : 384);
        patchLargeView.update(snap, t);
        if (elements.patchLargeGroupLabel) elements.patchLargeGroupLabel.textContent = snap.groupName;
      } catch (error) {}
    }
  }

  function openPatchLarge() {
    if (!elements.patchLargeModal) return;
    if (state.process || state.updateProcess) return;
    // Exit any main-preview quick point-adjust mode so returning from the window never surprises the user
    if (state.adjustPointId) {
      state.adjustPointId = null;
      updatePointDisplay();
    }
    state.patchLargeOpen = true;
    if (typeof requestExactFrameForPreview === "function") requestExactFrameForPreview();
    state.refineApplyFeedback = null;
    if (document.body) document.body.classList.add("patch-large-open");
    if (elements.adjustModeButton) elements.adjustModeButton.classList.add("is-active");
    if (typeof updatePointModeHint === "function") updatePointModeHint();
    state.patchRequestedReferenceKey = "";
    updatePatchControls();
    drawCurrentPatch();
    if (patchLargeView && patchLargeView.curCanvas) {
      var size = state.patchMode === "side" ? 256 : 384;
      drawIntoBigView(patchLargeView, size);
      patchLargeView.update(buildPatchSnapshot(size), t);
      refreshPatchDiagGraph();
    }
    syncRefineApplyFeedback();
    updateRefineApplyButtons();
  }

  function syncRefineApplyFeedback() {
    if (!elements.refineApplyStatus) return;
    var fb = state.refineApplyFeedback;
    var text = fb ? (fb.raw || t(fb.key, fb.params || {})) : "";
    if (elements.refineApplyStatus.textContent !== text) elements.refineApplyStatus.textContent = text;
    var cls = "refine-apply-status" + (fb && fb.type ? " is-" + fb.type : "");
    if (elements.refineApplyStatus.className !== cls) elements.refineApplyStatus.className = cls;
  }

  function updateRefineApplyButtons() {
    if (!elements.refineApplyLayerButton || !elements.refineCreateNullButton) return;
    var busy = !!state.process || !!state.updateProcess || !!state.refineApplyBusy || !state.context;
    var group = activeGroup();
    var hasResult = false;
    if (group) {
      try {
        hasResult = !!window.AIPT_Multi.buildGroupResult(group, state.points);
      } catch (error) { hasResult = false; }
    }
    elements.refineApplyLayerButton.disabled = busy || !hasResult;
    elements.refineCreateNullButton.disabled = busy || !hasResult;
  }

  function createNullFromRefineWindow() {
    if (state.refineApplyBusy || state.process || state.updateProcess || !state.context) return;
    var group = activeGroup();
    if (!group) return;
    var result = window.AIPT_Multi.buildGroupResult(group, state.points);
    if (!result) {
      state.refineApplyFeedback = {key: "applyNoResults", type: "error"};
      syncRefineApplyFeedback();
      return;
    }
    var offsetX = readOffsetValue(elements.nullOffsetX);
    var offsetY = readOffsetValue(elements.nullOffsetY);
    var transformOptions = group.transform || {position: true};
    var props = group.mode === "transform" || group.mode === "twoPoint" ? {
      position: transformOptions.position !== false,
      rotation: !!transformOptions.rotation,
      scale: !!transformOptions.scale
    } : {position: true, rotation: false, scale: false};
    for (var mrKey in (group.manualRotations || {})) {
      if (Object.prototype.hasOwnProperty.call(group.manualRotations, mrKey)) { props.rotation = true; break; }
    }
    for (var msKey in (group.manualScales || {})) {
      if (Object.prototype.hasOwnProperty.call(group.manualScales, msKey)) { props.scale = true; break; }
    }
    props.hiddenMode = group.whenHidden || "model";
    props.opacity = !!group.writeOpacity;
    var items = [{
      name: group.name,
      label: (group.color && typeof colorLabel === "function") ? colorLabel(group.color) : (group.label || 8),
      result: result,
      props: props,
      offsetX: offsetX,
      offsetY: offsetY
    }];
    state.refineApplyBusy = true;
    state.refineApplyFeedback = {key: "refineApplyingNull", type: "busy"};
    syncRefineApplyFeedback();
    updateRefineApplyButtons();
    var call = "AIPT_applyTracksToNulls(" + JSON.stringify(JSON.stringify(state.context)) + "," +
      JSON.stringify(JSON.stringify(items)) + "," + JSON.stringify(state.language) + ");";
    evalHost(call).then(function (response) {
      state.refineApplyBusy = false;
      if (!response || !response.ok) throw new Error((response && response.error) || "Null failed");
      state.refineApplyFeedback = {
        key: "refineCreateNullDone", type: "success",
        params: {name: response.nullName || group.name, object: group.name, keyframes: response.keyframes || 0}
      };
      setMessage(response.occludedFrames ? "nullsCompleteOccluded" : "nullsComplete", "success", {
        count: response.nullCount || 1,
        keyframes: response.keyframes || 0,
        occluded: response.occludedFrames || 0
      });
      syncRefineApplyFeedback();
      updateButtons();
    }).catch(function (error) {
      state.refineApplyBusy = false;
      state.refineApplyFeedback = {raw: error.message, type: "error"};
      syncRefineApplyFeedback();
      updateButtons();
    });
  }

  function collectRefineEditedFrames(group, result, channel) {
    var map = {};
    function addFrom(obj) {
      if (!obj) return;
      for (var key in obj) {
        if (Object.prototype.hasOwnProperty.call(obj, key) && obj[key] !== undefined && obj[key] !== null) {
          var f = Math.round(Number(key));
          if (isFinite(f) && window.AIPT_Multi.positionIndex(result, f) >= 0) map[f] = true;
        }
      }
    }
    if (channel === "rot") {
      addFrom(group.manualRotations);
    } else if (channel === "scale") {
      addFrom(group.manualScales);
    } else {
      addFrom(group.manualPositions);
      pointsForGroup(group.id).forEach(function (point) {
        if (point.enabled !== false) addFrom(point.manualFrames);
      });
    }
    return Object.keys(map).map(Number).sort(function (a, b) { return a - b; });
  }

  function applyManualKeysFromRefineWindow() {
    if (state.refineApplyBusy || state.process || state.updateProcess || !state.context) return;
    var group = activeGroup();
    if (!group) return;
    var result = window.AIPT_Multi.buildGroupResult(group, state.points);
    if (!result || !result.tracks || !result.tracks[0]) {
      state.refineApplyFeedback = {key: "applyNoResults", type: "error"};
      syncRefineApplyFeedback();
      return;
    }
    var positions = result.tracks[0].positions || [];
    var startFrame = Number(result.start_frame) || 0;
    var posChecked = elements.applyChannelPosition ? elements.applyChannelPosition.checked : true;
    var rotChecked = elements.applyChannelRotation ? elements.applyChannelRotation.checked : false;
    var scaleChecked = elements.applyChannelScale ? elements.applyChannelScale.checked : false;
    var frames = posChecked ? collectRefineEditedFrames(group, result).filter(function (f) {
      return !!positions[f - startFrame];
    }) : [];
    var rotationFrames = rotChecked ? collectRefineEditedFrames(group, result, "rot") : [];
    var scaleFrames = scaleChecked ? collectRefineEditedFrames(group, result, "scale") : [];
    if (!frames.length && !rotationFrames.length && !scaleFrames.length) {
      state.refineApplyFeedback = {key: "refineApplyNoEdits", type: "error", params: {object: group.name}};
      syncRefineApplyFeedback();
      return;
    }
    var payload = {
      result: result,
      frames: frames,
      rotationFrames: rotationFrames,
      scaleFrames: scaleFrames,
      channels: {position: posChecked, rotation: rotChecked, scale: scaleChecked},
      offsetX: readOffsetValue(elements.nullOffsetX),
      offsetY: readOffsetValue(elements.nullOffsetY)
    };
    state.refineApplyBusy = true;
    state.refineApplyFeedback = {key: "refineApplyingLayer", type: "busy"};
    syncRefineApplyFeedback();
    updateRefineApplyButtons();
    var call = "AIPT_applyManualKeysToSelectedLayer(" + JSON.stringify(JSON.stringify(state.context)) + "," +
      JSON.stringify(JSON.stringify(payload)) + "," + JSON.stringify(state.language) + ");";
    evalHost(call).then(function (response) {
      state.refineApplyBusy = false;
      if (!response || !response.ok) throw new Error((response && response.error) || "Apply failed");
      if (!response.keysWritten && response.skippedOutside) {
        state.refineApplyFeedback = {key: "refineApplyOutside", type: "error"};
      } else {
        state.refineApplyFeedback = {
          key: "refineApplyLayerDone", type: "success",
          params: {
            layer: response.layerName || "",
            added: response.keysAdded || 0,
            updated: response.keysUpdated || 0,
            count: response.keysWritten || 0
          }
        };
      }
      syncRefineApplyFeedback();
      updateButtons();
    }).catch(function (error) {
      state.refineApplyBusy = false;
      state.refineApplyFeedback = {raw: error.message, type: "error"};
      syncRefineApplyFeedback();
      updateButtons();
    });
  }

  function closePatchLarge() {
    if (patchCachePlayer && patchCachePlayer.active) stopPatchComparisonPlayback(true);
    state.patchLargeOpen = false;
    state.patchEditMode = false;
    state.patchEditDragging = false;
    if (document.body) document.body.classList.remove("patch-large-open");
    if (elements.adjustModeButton) elements.adjustModeButton.classList.remove("is-active");
    if (typeof updatePointDisplay === "function") updatePointDisplay();
    if (typeof updatePointModeHint === "function") updatePointModeHint();
    updatePatchControls();
    drawOverlay();
  }

  /* Manual track correction from the comparison view (uses canonical group.manualPositions) */

  function pushPatchManualUndo(group, frame, channel) {
    var ch = channel || "pos";
    var map = ch === "rot" ? group.manualRotations : ch === "scale" ? group.manualScales : group.manualPositions;
    var cur = map && map[frame] !== undefined ? map[frame] : null;
    var prev = cur !== null ? (cur.slice ? cur.slice() : cur) : null;
    patchManualUndoStack.push({groupId: group.id, frame: frame, channel: ch, prev: prev});
    if (patchManualUndoStack.length > 60) patchManualUndoStack.shift();
  }

  function applyManualPositionAtFrame(x, y, lightweight, recordUndo) {
    if (typeof shouldDeferEditForExactFrame === "function" && shouldDeferEditForExactFrame()) {
      if (typeof queueExactFrameEdit === "function") {
        var deferEditX = x, deferEditY = y, deferLight = lightweight, deferUndo = recordUndo, deferEditFrame = state.currentFrame;
        queueExactFrameEdit(deferEditFrame, function () { applyManualPositionAtFrame(deferEditX, deferEditY, deferLight, deferUndo); });
      }
      return true;
    }
    var group = activeGroup();
    if (!group || !state.context) return false;
    var off = (group.trackOffset && typeof group.trackOffset === "object") ? [Number(group.trackOffset.x) || 0, Number(group.trackOffset.y) || 0] : [0, 0];
    var px = Math.round(clamp(Number(x), 0, Number(state.context.sourceWidth) || 10000) * 10) / 10;
    var py = Math.round(clamp(Number(y), 0, Number(state.context.sourceHeight) || 10000) * 10) / 10;
    px = Math.round((px - off[0]) * 10) / 10;
    py = Math.round((py - off[1]) * 10) / 10;
    var prev = group.manualPositions && group.manualPositions[state.currentFrame] ? group.manualPositions[state.currentFrame] : null;
    if (prev && Math.abs(prev[0] - px) < 0.05 && Math.abs(prev[1] - py) < 0.05) return false;
    if (recordUndo !== false) pushPatchManualUndo(group, state.currentFrame, "pos");
    if (recordUndo !== false && typeof pushManualEditHistory === "function") pushManualEditHistory(800);
    if (!group.manualPositions) group.manualPositions = {};
    group.manualPositions[state.currentFrame] = [px, py];
    group.smoothedResult = null;
    group.smoothHistory = [];
    pointsForGroup(group.id).forEach(function (point) {
      if (point.frame === state.currentFrame) {
        point.x = px + off[0];
        point.y = py + off[1];
        if (!point.manualFrames) point.manualFrames = {};
        point.manualFrames[state.currentFrame] = true;
      }
    });
    if (!lightweight) {
      setMessage("manualPointAdjusted", "success", {frame: state.currentFrame - minFrame()});
      updatePointDisplay();
      updateButtons();
    }
    drawOverlay();
    if (patchCachePlayer && patchCachePlayer.active) startPatchFrameRender(state.currentFrame);
    drawCurrentPatch();
    return true;
  }

  function undoLastPatchManual() {
    var entry = patchManualUndoStack.pop();
    if (!entry) return;
    var group = findGroup(entry.groupId);
    if (!group) return;
    var ch = entry.channel || "pos";
    var map = ch === "rot" ? group.manualRotations : ch === "scale" ? group.manualScales : group.manualPositions;
    if (!map) {
      map = {};
      if (ch === "rot") group.manualRotations = map;
      else if (ch === "scale") group.manualScales = map;
      else group.manualPositions = map;
    }
    if (entry.prev !== null && entry.prev !== undefined) {
      map[entry.frame] = entry.prev.slice ? entry.prev.slice() : entry.prev;
    } else delete map[entry.frame];
    if (ch === "pos" && patchCachePlayer && patchCachePlayer.active) startPatchFrameRender(state.currentFrame);
    updatePointDisplay();
    updateButtons();
    drawOverlay();
    updatePatchControls();
    drawCurrentPatch();
    if (typeof refreshPatchDiagGraph === "function") refreshPatchDiagGraph();
    if (typeof scheduleSessionSave === "function") scheduleSessionSave();
  }

  function resetPatchManualAtFrame() {
    var group = activeGroup();
    if (!group) return;
    var ch = state.patchEditChannel || "pos";
    var map = ch === "rot" ? group.manualRotations : ch === "scale" ? group.manualScales : group.manualPositions;
    if (!map || !map[state.currentFrame]) return;
    pushPatchManualUndo(group, state.currentFrame, ch);
    if (typeof pushManualEditHistory === "function") pushManualEditHistory(0);
    delete map[state.currentFrame];
    if (ch === "pos") {
      if (patchCachePlayer && patchCachePlayer.active) startPatchFrameRender(state.currentFrame);
      pointsForGroup(group.id).forEach(function (pt) {
        if (pt.manualFrames && pt.manualFrames[state.currentFrame] && Number(pt.frame) !== state.currentFrame) {
          delete pt.manualFrames[state.currentFrame];
        }
      });
    }
    updatePointDisplay();
    updateButtons();
    drawOverlay();
    updatePatchControls();
    drawCurrentPatch();
    if (typeof refreshPatchDiagGraph === "function") refreshPatchDiagGraph();
    if (typeof scheduleSessionSave === "function") scheduleSessionSave();
  }

  function togglePatchEditMode() {
    state.patchEditMode = !state.patchEditMode;
    if (!state.patchEditMode) state.patchEditDragging = false;
    updatePatchControls();
    drawCurrentPatch();
  }

  function setPatchEditChannel(ch) {
    var next = ch === "rot" || ch === "scale" ? ch : "pos";
    state.patchEditChannel = next;
    try { localStorage.setItem("aipt.patchEditChannel", next); } catch (e) {}
    if (patchLargeView) {
      updatePatchControls();
      drawCurrentPatch();
      if (typeof refreshPatchDiagGraph === "function") refreshPatchDiagGraph();
    }
  }

  function groupRotationAtFrame(group, frame) {
    if (!group) return 0;
    if (group.manualRotations && group.manualRotations[frame] !== undefined && group.manualRotations[frame] !== null) {
      return Number(group.manualRotations[frame]);
    }
    try {
      var res = window.AIPT_Multi.buildGroupResult(group, state.points);
      if (res && res.rotation) {
        var idx = window.AIPT_Multi.positionIndex(res, frame);
        if (idx >= 0 && res.rotation[idx] !== null && res.rotation[idx] !== undefined) return Number(res.rotation[idx]);
      }
    } catch (e) {}
    return 0;
  }

  function groupScaleAtFrame(group, frame) {
    if (!group) return [100, 100];
    if (group.manualScales && group.manualScales[frame]) return group.manualScales[frame];
    try {
      var res = window.AIPT_Multi.buildGroupResult(group, state.points);
      if (res && res.scale) {
        var idx = window.AIPT_Multi.positionIndex(res, frame);
        if (idx >= 0 && res.scale[idx]) return res.scale[idx];
      }
    } catch (e) {}
    return [100, 100];
  }

  function applyManualRotationAtFrame(deg, lightweight, recordUndo) {
    var group = activeGroup();
    if (!group || !state.context) return false;
    var val = Math.round(Number(deg) * 100) / 100;
    if (!isFinite(val)) return false;
    val = clamp(val, -36000, 36000);
    if (!group.manualRotations) group.manualRotations = {};
    var prev = group.manualRotations[state.currentFrame];
    if (prev !== undefined && prev !== null && Math.abs(Number(prev) - val) < 0.005) return false;
    if (recordUndo !== false) {
      pushPatchManualUndo(group, state.currentFrame, "rot");
      if (typeof pushManualEditHistory === "function") pushManualEditHistory(800);
    }
    group.manualRotations[state.currentFrame] = val;
    if (!lightweight) {
      setMessage("manualRotationAdjusted", "success", {frame: state.currentFrame - minFrame(), value: val});
      updatePointDisplay();
      updateButtons();
    }
    updatePatchControls();
    drawCurrentPatch();
    if (typeof refreshPatchDiagGraph === "function") refreshPatchDiagGraph();
    if (typeof scheduleSessionSave === "function") scheduleSessionSave();
    return true;
  }

  function applyManualScaleAtFrame(scalePercent, lightweight, recordUndo) {
    var group = activeGroup();
    if (!group || !state.context) return false;
    var v = typeof scalePercent === "number" ? scalePercent : Number(scalePercent && scalePercent[0]);
    if (!isFinite(v)) return false;
    v = Math.round(clamp(v, 5, 2000) * 10) / 10;
    if (!group.manualScales) group.manualScales = {};
    var prev = group.manualScales[state.currentFrame];
    if (prev && Math.abs(Number(prev[0]) - v) < 0.01 && Math.abs(Number(prev[1]) - v) < 0.01) return false;
    if (recordUndo !== false) {
      pushPatchManualUndo(group, state.currentFrame, "scale");
      if (typeof pushManualEditHistory === "function") pushManualEditHistory(800);
    }
    group.manualScales[state.currentFrame] = [v, v];
    if (!lightweight) {
      setMessage("manualScaleAdjusted", "success", {frame: state.currentFrame - minFrame(), value: v});
      updatePointDisplay();
      updateButtons();
    }
    updatePatchControls();
    drawCurrentPatch();
    if (typeof refreshPatchDiagGraph === "function") refreshPatchDiagGraph();
    if (typeof scheduleSessionSave === "function") scheduleSessionSave();
    return true;
  }

  function clearAllManualEditsForGroup(group) {
    if (!group || state.process) return false;
    var hasAny = Object.keys(group.manualPositions || {}).length ||
      Object.keys(group.manualRotations || {}).length ||
      Object.keys(group.manualScales || {}).length;
    var members = pointsForGroup(group.id);
    if (!hasAny) {
      members.forEach(function (pt) {
        for (var k in (pt.manualFrames || {})) if (pt.manualFrames[k]) hasAny = true;
      });
    }
    if (!hasAny) {
      setMessage("nothingToUndoManual", "");
      return false;
    }
    if (typeof pushManualEditHistory === "function") pushManualEditHistory(0);
    group.manualPositions = {};
    group.manualRotations = {};
    group.manualScales = {};
    members.forEach(function (pt) {
      pt.manualFrames = {};
      if (pt.result && pt.result.tracks && pt.result.tracks[0] && pt.result.tracks[0].manual) {
        var mArr = pt.result.tracks[0].manual;
        for (var i = 0; i < mArr.length; i++) mArr[i] = false;
      }
    });
    group.smoothedResult = null;
    group.smoothHistory = [];
    updatePointDisplay();
    updateButtons();
    drawOverlay();
    updatePatchControls();
    drawCurrentPatch();
    if (typeof refreshPatchDiagGraph === "function") refreshPatchDiagGraph();
    if (typeof scheduleSessionSave === "function") scheduleSessionSave();
    setMessage("manualAllEditsReset", "success", {name: group.name || group.id});
    return true;
  }

  function patchCanvasClientToSource(clientX, clientY) {
    var canvas = patchLargeView ? patchLargeView.curCanvas : null;
    var group = activeGroup();
    if (!canvas || !group || !state.context) return null;
    var pos = groupPositionAtFrame(group, state.currentFrame);
    if (!pos) return null;
    var rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    var fx = (clientX - rect.left) / rect.width;
    var fy = (clientY - rect.top) / rect.height;
    var span = patchCropSize();
    return [pos[0] + (fx - 0.5) * span, pos[1] + (fy - 0.5) * span];
  }

  function installPatchEditInteraction() {
    if (!patchLargeView || !patchLargeView.curCanvas || patchLargeView.curCanvas.__otEditInstalled) return;
    var canvas = patchLargeView.curCanvas;
    canvas.__otEditInstalled = true;
    var channelDrag = null;
    canvas.addEventListener("pointerdown", function (event) {
      if (!state.patchEditMode || (event.button !== undefined && event.button !== 0)) return;
      event.preventDefault();
      var ch = state.patchEditChannel || "pos";
      state.patchEditDragging = true;
      try { canvas.setPointerCapture(event.pointerId); } catch (error) {}
      if (ch === "pos") {
        channelDrag = {kind: "pos"};
        var src = patchCanvasClientToSource(event.clientX, event.clientY);
        if (src) applyManualPositionAtFrame(src[0], src[1], false, true);
        return;
      }
      var group = activeGroup();
      if (!group) return;
      var rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      var cx = rect.left + rect.width * 0.5, cy = rect.top + rect.height * 0.5;
      if (ch === "rot") {
        var startAng = Math.atan2(event.clientY - cy, event.clientX - cx) * 180 / Math.PI;
        channelDrag = {kind: "rot", startAngle: startAng, base: groupRotationAtFrame(group, state.currentFrame), changed: false};
      } else {
        var dx0 = event.clientX - cx, dy0 = event.clientY - cy;
        var d0 = Math.sqrt(dx0 * dx0 + dy0 * dy0);
        channelDrag = {kind: "scale", startDist: Math.max(12, d0), base: groupScaleAtFrame(group, state.currentFrame)[0], changed: false};
      }
    });
    canvas.addEventListener("pointermove", function (event) {
      if (!state.patchEditMode || !state.patchEditDragging) return;
      event.preventDefault();
      var ch = state.patchEditChannel || "pos";
      if (ch === "pos") {
        var src = patchCanvasClientToSource(event.clientX, event.clientY);
        if (src) applyManualPositionAtFrame(src[0], src[1], true, false);
        return;
      }
      if (!channelDrag) return;
      var rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      var cx = rect.left + rect.width * 0.5, cy = rect.top + rect.height * 0.5;
      if (channelDrag.kind === "rot") {
        var curAng = Math.atan2(event.clientY - cy, event.clientX - cx) * 180 / Math.PI;
        var dAng = curAng - channelDrag.startAngle;
        while (dAng > 180) dAng -= 360;
        while (dAng < -180) dAng += 360;
        if (applyManualRotationAtFrame(channelDrag.base + dAng, true, !channelDrag.changed)) channelDrag.changed = true;
      } else if (channelDrag.kind === "scale") {
        var ddx = event.clientX - cx, ddy = event.clientY - cy;
        var dist = Math.sqrt(ddx * ddx + ddy * ddy);
        var ratio = dist / channelDrag.startDist;
        if (ratio > 0.05 && isFinite(ratio)) {
          if (applyManualScaleAtFrame(channelDrag.base * ratio, true, !channelDrag.changed)) channelDrag.changed = true;
        }
      }
    });
    function endDrag(event) {
      if (!state.patchEditDragging) return;
      state.patchEditDragging = false;
      var hadChannelChange = !!(channelDrag && channelDrag.changed);
      channelDrag = null;
      try { canvas.releasePointerCapture(event.pointerId); } catch (error) {}
      updatePointDisplay();
      updateButtons();
      drawOverlay();
      if (hadChannelChange) {
        updatePatchControls();
        drawCurrentPatch();
        if (typeof refreshPatchDiagGraph === "function") refreshPatchDiagGraph();
      }
    }
    canvas.addEventListener("pointerup", endDrag);
    canvas.addEventListener("pointercancel", endDrag);

    document.addEventListener("keydown", function (event) {
      if (!state.patchLargeOpen || !document.body || !document.body.classList.contains("patch-large-open")) return;
      var tag = event.target && event.target.tagName;
      var inputType = (event.target && event.target.type ? String(event.target.type) : "").toLowerCase();
      var isHorizArrow = event.key === "ArrowLeft" || event.key === "ArrowRight";
      var withMod = !!(event.ctrlKey || event.metaKey);

      // Ctrl+Arrow: 1 frame, Ctrl+Shift+Arrow: 10 frames — works even in edit mode and when timeline slider is focused
      if (isHorizArrow && withMod && tag !== "TEXTAREA" && tag !== "SELECT" && !(tag === "INPUT" && inputType !== "range")) {
        event.preventDefault();
        var deltaFrames = event.shiftKey ? 10 : 1;
        stepPatchFrame(event.key === "ArrowLeft" ? -deltaFrames : deltaFrames);
        return;
      }

      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
      if (withMod && !event.altKey) {
        var zKey = event.code === "KeyZ" || event.key === "z" || event.key === "Z" || event.key === "з" || event.key === "З";
        var yKey = event.code === "KeyY" || event.key === "y" || event.key === "Y";
        if ((zKey || yKey) && typeof undoManualEditHistory === "function" && typeof redoManualEditHistory === "function") {
          event.preventDefault();
          if (event.shiftKey || yKey) redoManualEditHistory(); else undoManualEditHistory();
          return;
        }
      }
      if (event.key === "ArrowLeft" || event.key === "ArrowRight" || event.key === "ArrowUp" || event.key === "ArrowDown") {
        event.preventDefault();
        if (state.patchEditMode) {
          var step = event.shiftKey ? 10 : 1;
          var dx = event.key === "ArrowLeft" ? -step : (event.key === "ArrowRight" ? step : 0);
          var dy = event.key === "ArrowUp" ? -step : (event.key === "ArrowDown" ? step : 0);
          var group = activeGroup();
          var eCh = state.patchEditChannel || "pos";
          if (eCh === "rot") {
            var deltaRot = (dx + dy) || 0;
            if (deltaRot && group) applyManualRotationAtFrame(groupRotationAtFrame(group, state.currentFrame) + deltaRot, true, !event.repeat);
            return;
          }
          if (eCh === "scale") {
            var deltaScale = (dx + dy) || 0;
            if (deltaScale && group) applyManualScaleAtFrame(groupScaleAtFrame(group, state.currentFrame)[0] + deltaScale, true, !event.repeat);
            return;
          }
          var pos = group ? groupPositionAtFrame(group, state.currentFrame) : null;
          if (pos) applyManualPositionAtFrame(pos[0] + dx, pos[1] + dy, true, !event.repeat);
          if (state.patchEditMode && patchLargeView) {
            patchLargeView.update(buildPatchSnapshot(state.patchMode === "side" ? 256 : 384), t);
          }
        } else if (isHorizArrow) {
          stepPatchFrame(event.key === "ArrowLeft" ? -1 : 1);
        }
      }
    });
  }

  function finishStartupLoading() {
    if (!state.startupActive) return;
    state.startupActive = false;
    if (elements.startupOverlay) elements.startupOverlay.hidden = true;
    if (startupTimer) { clearTimeout(startupTimer); startupTimer = null; }
  }

  function syncStartupOverlay() {
    if (!state.startupActive || !elements.startupOverlay) return;
    var stage = state.footageLoadingStage;
    if (!stage) { finishStartupLoading(); return; }
    var validStages = ["layer", "codec", "preview", "video"];
    var defaults = {
      layer: t("bootLoadingLayerDetail"),
      codec: t("bootLoadingCodecDetail"),
      preview: t("bootLoadingPreviewDetail"),
      video: t("bootLoadingVideoDetail")
    };
    if (elements.startupDetail) {
      elements.startupDetail.textContent = state.footageLoadingDetail || defaults[stage] || t("startupSubtitle");
    }
    var currentIndex = validStages.indexOf(stage);
    var steps = [elements.startupStepLayer, elements.startupStepCodec, elements.startupStepPreview, elements.startupStepVideo];
    steps.forEach(function (step, index) {
      if (!step || !step.classList) return;
      step.classList.toggle("is-done", index < currentIndex);
      step.classList.toggle("is-active", index === currentIndex);
    });
  }

  /* Smooth main-video playback sync: updates currentFrame, overlay and crops per rAF instead of 4 Hz timeupdate */

  function updatePlaybackLabelsOnly() {
    if (!state.context) return;
    if (elements.frameLabel) elements.frameLabel.textContent = String(state.currentFrame - minFrame());
    if (elements.timeLabel) elements.timeLabel.textContent = formatTime((state.currentFrame - minFrame()) / state.context.sourceFrameRate, state.context.sourceFrameRate);
    if (elements.frameSlider) elements.frameSlider.value = String(state.currentFrame);
  }

  function startVideoPlaybackSync() {
    if (playbackSyncRaf !== null || !elements.video || typeof requestAnimationFrame !== "function") return;
    var loop = function () {
      playbackSyncRaf = null;
      var video = elements.video;
      if (!video || video.paused || !state.context || state.process) return;
      var fps = Number(state.context.sourceFrameRate) || 25;
      var trimOutTime = (maxFrame() + 1 - state.previewStartFrame) / fps;
      if (video.currentTime >= trimOutTime - 0.00001) {
        setCurrentFrame(maxFrame(), true);
        video.pause();
        return;
      }
      var frame = clamp(state.previewStartFrame + Math.floor(video.currentTime * fps + 0.0001), minFrame(), maxFrame());
      if (frame !== state.currentFrame) {
        state.currentFrame = frame;
        updatePlaybackLabelsOnly();
        drawOverlay(true);
        if (state.patchLargeOpen) drawCurrentPatch();
      }
      if (!video.paused) playbackSyncRaf = requestAnimationFrame(loop);
    };
    playbackSyncRaf = requestAnimationFrame(loop);
  }

  function stopVideoPlaybackSync() {
    if (playbackSyncRaf !== null && typeof cancelAnimationFrame === "function") cancelAnimationFrame(playbackSyncRaf);
    playbackSyncRaf = null;
  }

  /* Pre-rendered comparison playback: renders sequential crop frames into an offscreen cache and plays every frame at exact fps */

  function getValidCachedPatchFrame(frame, group, position) {
    var entry = patchFrameCache[frame];
    if (!entry || !group || !position) return null;
    if (entry.groupId !== group.id) return null;
    if (entry.src !== currentPatchVideoSrc()) return null;
    if (Math.abs(entry.cropSize - patchCropSize()) > 0.01) return null;
    if (Math.abs(entry.x - position[0]) > 0.5 || Math.abs(entry.y - position[1]) > 0.5) return null;
    var refSource = state.patchRefSource === "anchor" ? "anchor" : "model";
    if (entry.refSource !== refSource) return null;
    if (refSource === "model") {
      var mPos = modelPositionAtFrame(group, frame);
      if (!mPos || !entry.refCanvas || Math.abs(entry.mX - mPos[0]) > 0.5 || Math.abs(entry.mY - mPos[1]) > 0.5) return null;
    }
    return entry.canvas;
  }

  function storePatchFrameCache(frame, entry) {
    patchFrameCache[frame] = entry;
    var keys = Object.keys(patchFrameCache);
    if (keys.length > PATCH_CACHE_LIMIT) {
      var excess = keys.length - PATCH_CACHE_LIMIT;
      for (var i = 0; i < excess; i++) delete patchFrameCache[keys[i]];
    }
  }

  function drawDiffFromCropCanvas(curCropCanvas, refCanvas, targetCanvas) {
    if (!curCropCanvas || !refCanvas || !targetCanvas) return;
    var width = targetCanvas.width || 256;
    var height = targetCanvas.height || 256;
    var refTemp = document.createElement("canvas");
    refTemp.width = width; refTemp.height = height;
    refTemp.getContext("2d").drawImage(refCanvas, 0, 0, width, height);
    var curTemp = document.createElement("canvas");
    curTemp.width = width; curTemp.height = height;
    curTemp.getContext("2d").drawImage(curCropCanvas, 0, 0, width, height);
    var rData = refTemp.getContext("2d").getImageData(0, 0, width, height).data;
    var cData = curTemp.getContext("2d").getImageData(0, 0, width, height).data;
    var tctx = targetCanvas.getContext("2d");
    var out = tctx.createImageData(width, height);
    var o = out.data;
    var gain = Number(state.patchDiffGain) || 3;
    var sum = 0;
    for (var i = 0; i < cData.length; i += 4) {
      var dr = Math.min(255, Math.abs(cData[i] - rData[i]) * gain);
      var dg = Math.min(255, Math.abs(cData[i + 1] - rData[i + 1]) * gain);
      var db = Math.min(255, Math.abs(cData[i + 2] - rData[i + 2]) * gain);
      o[i] = dr; o[i + 1] = dg; o[i + 2] = db; o[i + 3] = 255;
      sum += (dr + dg + db) / 3;
    }
    tctx.putImageData(out, 0, 0);
    state.patchDiffMeanPercent = (cData.length ? (sum / (cData.length / 4)) : 0) / 255 * 100;
  }

  function paintCachedCropTo(targetCanvas, sourceCropCanvas, refSourceCanvas) {
    if (!targetCanvas || !sourceCropCanvas) return;
    var refCanvas = refSourceCanvas || elements.patchReferenceCanvas;
    var canDiff = refCanvas && (state.patchRefSource !== "anchor" || (!state.patchReferencePending && !state.patchReferenceFailed));
    if (state.patchMode === "diff" && canDiff) {
      drawDiffFromCropCanvas(sourceCropCanvas, refCanvas, targetCanvas);
    } else {
      copyPatchCanvas(sourceCropCanvas, targetCanvas);
    }
  }

  function drawCachedCurrentFrame(frame) {
    var group = activeGroup();
    if (!group || !state.context) return;
    var position = groupPositionAtFrame(group, frame);
    var cached = getValidCachedPatchFrame(frame, group, position);
    if (!cached) { syncExternalPatchControls(); return; }
    var entry = patchFrameCache[frame];
    var refCanvasSrc = (state.patchRefSource !== "anchor" && entry && entry.refCanvas) ? entry.refCanvas : elements.patchReferenceCanvas;
    if (refCanvasSrc !== elements.patchReferenceCanvas) copyPatchCanvas(refCanvasSrc, elements.patchReferenceCanvas);
    paintCachedCropTo(elements.patchCurrentCanvas, cached, refCanvasSrc);
    drawPatchEditHandle(elements.patchCurrentCanvas);
    if (elements.patchDiffMean) {
      var showMean = state.patchMode === "diff" && typeof state.patchDiffMeanPercent === "number";
      elements.patchDiffMean.hidden = !showMean;
      if (showMean) elements.patchDiffMean.textContent = t("patchDiffMeanLabel", {percent: Math.round(state.patchDiffMeanPercent * 10) / 10});
    }
    if (state.patchLargeOpen && patchLargeView) {
      drawIntoBigViewFromCache(patchLargeView, cached, refCanvasSrc);
      patchLargeView.update(buildPatchSnapshot(state.patchMode === "side" ? 256 : 384), t);
    }
    syncExternalPatchControls();
  }

  function drawIntoBigViewFromCache(view, cachedCanvas, refCanvasSrc) {
    if (!view) return;
    var src = refCanvasSrc || elements.patchReferenceCanvas;
    if (view.refCanvas && view.refCanvas !== src) {
      copyPatchCanvas(src, view.refCanvas);
    }
    paintCachedCropTo(view.curCanvas, cachedCanvas, view.refCanvas || src);
    drawPatchEditHandle(view.curCanvas);
  }

  function seekVideoForRender(video, time) {
    return new Promise(function (resolve, reject) {
      if (!video) { reject(new Error("no render video")); return; }
      var done = false;
      function finish(err) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        video.removeEventListener("seeked", onSeeked);
        video.removeEventListener("loadedmetadata", onMeta);
        video.removeEventListener("error", onErr);
        if (err) reject(err); else resolve(true);
      }
      function atTarget() {
        return video.readyState >= 2 && Math.abs(Number(video.currentTime) - time) < 0.002;
      }
      function onSeeked() {
        if (atTarget()) setTimeout(function () { finish(null); }, 0);
        else setTimeout(function () { if (!done && atTarget()) finish(null); }, 30);
      }
      function onMeta() { try { video.currentTime = time; } catch (e) { finish(e); } }
      function onErr() { finish(new Error("render video error")); }
      var timer = setTimeout(function () { finish(new Error("render seek timeout")); }, 1500);
      video.addEventListener("seeked", onSeeked);
      video.addEventListener("loadedmetadata", onMeta);
      video.addEventListener("error", onErr);
      try {
        video.currentTime = time;
        if (atTarget()) setTimeout(function () { finish(null); }, 0);
      } catch (e) { finish(e); }
    });
  }

  function startPatchFrameRender(fromFrame) {
    var generation = ++patchRenderGeneration;
    var group = activeGroup();
    if (!group || !state.context) return;
    var video = ensurePatchVideo();
    if (!video) return;
    var fps = Number(state.context.sourceFrameRate) || 25;
    var start = clamp(fromFrame, minFrame(), maxFrame());
    var end = maxFrame();
    patchRenderActive = true;
    patchRenderProgress = {done: 0, total: Math.max(1, end - start + 1)};
    var cursor = start;
    syncExternalPatchControls();

    function finishRender() {
      if (generation !== patchRenderGeneration) return;
      patchRenderActive = false;
      syncExternalPatchControls();
    }

    function step() {
      if (generation !== patchRenderGeneration || !patchCachePlayer || !patchCachePlayer.active) { finishRender(); return; }
      if (cursor > end) { finishRender(); return; }
      var frame = cursor++;
      var position = groupPositionAtFrame(group, frame);
      if (!position) {
        patchRenderProgress.done++;
        setTimeout(step, 0);
        return;
      }
      if (getValidCachedPatchFrame(frame, group, position)) {
        patchRenderProgress.done++;
        if (patchRenderProgress.done % 5 === 0) syncExternalPatchControls();
        setTimeout(step, 0);
        return;
      }
      var time = Math.max(0, (frame - state.previewStartFrame) / fps + 0.00001);
      seekVideoForRender(video, time).then(function () {
        if (generation !== patchRenderGeneration) return;
        var canvas = document.createElement("canvas");
        canvas.width = PATCH_CACHE_RES;
        canvas.height = PATCH_CACHE_RES;
        if (drawPatchCrop(canvas, video, position, patchCropSize())) {
          var refSource = state.patchRefSource === "anchor" ? "anchor" : "model";
          var refCanvas = null, mX = 0, mY = 0;
          if (refSource === "model") {
            var mPos = modelPositionAtFrame(group, frame);
            if (mPos) {
              refCanvas = document.createElement("canvas");
              refCanvas.width = PATCH_CACHE_RES;
              refCanvas.height = PATCH_CACHE_RES;
              drawPatchCrop(refCanvas, video, mPos, patchCropSize());
              mX = mPos[0]; mY = mPos[1];
            }
          }
          storePatchFrameCache(frame, {
            canvas: canvas, x: position[0], y: position[1], refCanvas: refCanvas, mX: mX, mY: mY, refSource: refSource,
            groupId: group.id, src: currentPatchVideoSrc(), cropSize: patchCropSize()
          });
        }
        patchRenderProgress.done++;
        syncExternalPatchControls();
        setTimeout(step, 0);
      }).catch(function () {
        if (generation !== patchRenderGeneration) return;
        patchRenderProgress.done++;
        setTimeout(step, 20);
      });
    }
    step();
  }

  function startPatchComparisonPlayback() {
    if (!state.context || state.process) return;
    var group = activeGroup();
    if (!group) return;
    if (elements.video && !elements.video.paused) elements.video.pause();
    stopVideoPlaybackSync();
    stopPatchComparisonPlayback(false);
    var startFrame = state.currentFrame >= maxFrame() ? minFrame() : clamp(state.currentFrame, minFrame(), maxFrame());
    setCurrentFrame(startFrame, true);
    drawCurrentPatch();
    patchCachePlayer = {active: true, frame: startFrame, nextDue: 0, timerId: null, groupId: group.id, waitingSince: 0};
    startPatchFrameRender(startFrame);
    syncExternalPatchControls();

    var tick = function () {
      var player = patchCachePlayer;
      if (!player || !player.active) return;
      if (state.process || !state.context) { stopPatchComparisonPlayback(false); return; }
      var now = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
      var fps = Number(state.context.sourceFrameRate) || 25;
      var stepMs = 1000 / fps;
      if (!player.nextDue) player.nextDue = now;
      var guard = 0;
      while (now >= player.nextDue && guard < 2) {
        guard++;
        var frameGroup = findGroup(player.groupId) || activeGroup();
        var position = frameGroup ? groupPositionAtFrame(frameGroup, player.frame) : null;
        var cached = position && getValidCachedPatchFrame(player.frame, frameGroup, position);
        if (!cached) {
          // Never skip unrendered frames: hold current frame and wait for the render queue
          if (!player.waitingSince) player.waitingSince = now;
          if (!patchRenderActive && now - player.waitingSince > 400) {
            player.waitingSince = now;
            startPatchFrameRender(player.frame);
          }
          player.nextDue = now + Math.min(stepMs, 16);
          break;
        }
        player.waitingSince = 0;
        drawCachedCurrentFrame(player.frame);
        state.currentFrame = player.frame;
        updatePlaybackLabelsOnly();
        drawOverlay(true);
        player.frame++;
        if (player.frame > maxFrame()) {
          player.frame = minFrame();
          player.nextDue = now + stepMs;
          startPatchFrameRender(minFrame());
          break;
        }
        player.nextDue += stepMs;
        if (now - player.nextDue > stepMs * 4) player.nextDue = now + stepMs;
      }
      syncExternalPatchControls();
      if (patchCachePlayer && patchCachePlayer.active) {
        var delay = Math.max(4, Math.min(50, Math.round(player.nextDue - now)));
        patchCachePlayer.timerId = setTimeout(tick, delay);
      }
    };
    patchCachePlayer.timerId = setTimeout(tick, 0);
  }

  function stopPatchComparisonPlayback(syncVideo) {
    var wasActive = !!(patchCachePlayer && patchCachePlayer.active);
    if (patchCachePlayer) {
      patchCachePlayer.active = false;
      if (patchCachePlayer.timerId) clearTimeout(patchCachePlayer.timerId);
      patchCachePlayer = null;
    }
    patchRenderGeneration++;
    patchRenderActive = false;
    if (wasActive && syncVideo && state.context) setCurrentFrame(state.currentFrame, true);
    if (typeof syncExternalPatchControls === "function") syncExternalPatchControls();
  }

  function togglePatchComparisonPlayback() {
    if (patchCachePlayer && patchCachePlayer.active) stopPatchComparisonPlayback(true);
    else startPatchComparisonPlayback();
  }

  function onPatchScrubStart() {
    if (patchScrubState) return;
    patchScrubState = {wasCachePlaying: !!(patchCachePlayer && patchCachePlayer.active)};
    if (patchCachePlayer && patchCachePlayer.active) stopPatchComparisonPlayback(false);
    if (elements.video && !elements.video.paused) elements.video.pause();
    stopVideoPlaybackSync();
  }

  function onPatchScrubFrame(frame) {
    pendingScrubFrame = frame;
    if (patchScrubRaf !== null) return;
    if (typeof requestAnimationFrame !== "function") {
      setCurrentFrame(frame, true);
      drawCurrentPatch();
      return;
    }
    patchScrubRaf = requestAnimationFrame(function () {
      patchScrubRaf = null;
      if (pendingScrubFrame !== null) {
        setCurrentFrame(pendingScrubFrame, true);
        drawCurrentPatch();
      }
    });
  }

  function onPatchScrubEnd(frame) {
    if (patchScrubRaf !== null && typeof cancelAnimationFrame === "function") cancelAnimationFrame(patchScrubRaf);
    patchScrubRaf = null;
    var target = frame !== null && frame !== undefined ? frame : pendingScrubFrame;
    pendingScrubFrame = null;
    if (target !== null && target !== undefined) {
      setCurrentFrame(target, true);
      drawCurrentPatch();
    }
    var resume = !!(patchScrubState && patchScrubState.wasCachePlaying);
    patchScrubState = null;
    if (resume) startPatchComparisonPlayback();
  }


  function resizeVideoStage() {
    var winWidth = (typeof window !== "undefined" && window.innerWidth) ? window.innerWidth : 0;
    var wide = winWidth >= 900;
    var availableWidth = wide ? (elements.viewerSection.clientWidth || 680) : Math.min(elements.viewerSection.clientWidth || 512, 512);
    var winHeight = (typeof window !== "undefined" && window.innerHeight) ? window.innerHeight : 0;
    var maxHeight = wide ? (winHeight > 0 ? Math.max(220, Math.min(430, winHeight - 470)) : 430) : 512;
    if (!state.context) {
      elements.videoStage.style.width = Math.round(availableWidth) + "px";
      elements.videoStage.style.height = (wide ? Math.min(maxHeight, 260, Math.round(availableWidth * 0.56)) : Math.min(220, availableWidth)) + "px";
      applyZoom();
      return;
    }
    var scale = Math.min(
      availableWidth / state.context.sourceWidth,
      maxHeight / state.context.sourceHeight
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
    if (elements.exactVideoCanvas) elements.exactVideoCanvas.style.transform = transform;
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

  function drawOverlayTrack(result, manualMap, color, isActive, label, width, cross, frameColors, hiddenMode, drawLine) {
    if (!result || !result.tracks || !result.tracks[0]) return;
    var context = elements.overlay.getContext("2d");
    var track = result.tracks[0];
    var positions = track.positions;
    var occluded = track.occluded || [];
    var start = Number(result.start_frame) || 0;
    var mode = hiddenMode || "model";
    var useHiddenPositions = mode !== "skip";
    var manualAt = function (abs, idx) {
      if (manualMap) return !!manualMap[abs];
      return !!(track.manual && track.manual[idx]);
    };
    var lsTrack = (state.overlayLineScale && isFinite(state.overlayLineScale)) ? state.overlayLineScale : 1;
    context.lineWidth = Math.max(isActive ? 2.5 : 1.8, width / (isActive ? 280 : 380)) * lsTrack;
    var hasDash = typeof context.setLineDash === "function";
    if (drawLine !== false) {
      for (var i = 1; i < positions.length; i++) {
        if (!positions[i] || !positions[i - 1]) continue;
        var hiddenSegment = !!(occluded[i] || occluded[i - 1]);
        var manualSegment = manualAt(start + i, i) || manualAt(start + i - 1, i - 1);
        context.beginPath();
        context.moveTo(positions[i - 1][0], positions[i - 1][1]);
        context.lineTo(positions[i][0], positions[i][1]);
        if (hiddenSegment) {
          context.globalAlpha = useHiddenPositions ? (isActive ? 0.92 : 0.6) : (isActive ? 0.42 : 0.28);
          if (hasDash) context.setLineDash([Math.max(5, width / 85), Math.max(4, width / 110)]);
          context.strokeStyle = manualSegment ? MANUAL_COLOR : OCCLUDED_COLOR;
        } else {
          context.globalAlpha = isActive ? 0.96 : 0.62;
          if (hasDash) context.setLineDash([]);
          context.strokeStyle = manualSegment ? MANUAL_COLOR : (frameColors && frameColors[i] ? frameColors[i] : color);
        }
        context.stroke();
      }
    }
    if (hasDash) context.setLineDash([]);
    context.lineWidth = Math.max(isActive ? 2.5 : 1.8, width / (isActive ? 280 : 380)) * lsTrack;
    context.globalAlpha = isActive ? 0.96 : 0.62;

    if (drawLine !== false) {
      for (i = 0; i < positions.length; i++) {
        if (!positions[i]) continue;
        var frameNumber = start + i;
        if (window.AIPT_Multi.isJumpAt(result, i, width, state.context.sourceHeight)) {
          context.globalAlpha = 0.95;
          context.beginPath();
          context.arc(positions[i][0], positions[i][1], Math.max(3, width / 500) * lsTrack, 0, Math.PI * 2);
          context.lineWidth = Math.max(1.5, width / 900);
          context.strokeStyle = JUMP_COLOR;
          context.stroke();
        }
        if (manualAt(frameNumber, i)) {
          context.globalAlpha = 1;
          context.beginPath();
          context.arc(positions[i][0], positions[i][1], Math.max(3, width / 420) * lsTrack, 0, Math.PI * 2);
          context.fillStyle = MANUAL_COLOR;
          context.fill();
        }
      }
    }

    var currentIndex = window.AIPT_Multi.positionIndex(result, state.currentFrame);
    if (label && currentIndex >= 0 && positions[currentIndex]) {
      context.globalAlpha = 1;
      var curHidden = !!occluded[currentIndex];
      var curColor = manualAt(state.currentFrame, currentIndex) ? MANUAL_COLOR : (curHidden ? OCCLUDED_COLOR : (frameColors && frameColors[currentIndex] ? frameColors[currentIndex] : color));
      drawCircle(positions[currentIndex][0], positions[currentIndex][1], curColor, Math.max(5, width / 170) * lsTrack);
      context.font = "bold " + Math.max(12, Math.round(width / 75)) + "px Segoe UI, Arial, sans-serif";
      context.fillStyle = "#ffffff";
      context.strokeStyle = "rgba(0,0,0,0.85)";
      context.lineWidth = Math.max(2, width / 700);
      context.strokeText(label, positions[currentIndex][0] + cross, positions[currentIndex][1] - cross * 0.5);
      context.fillText(label, positions[currentIndex][0] + cross, positions[currentIndex][1] - cross * 0.5);
    }
  }

  function drawQueryCrosshair(x, y, color, cross, width, tag) {
    var context = elements.overlay.getContext("2d");
    var lsQ = (state.overlayLineScale && isFinite(state.overlayLineScale)) ? state.overlayLineScale : 1;
    context.globalAlpha = 1;
    drawCircle(x, y, color, Math.max(4, width / 190) * lsQ);
    context.beginPath();
    context.moveTo(x - cross, y);
    context.lineTo(x + cross, y);
    context.moveTo(x, y - cross);
    context.lineTo(x, y + cross);
    context.lineWidth = Math.max(1.5, width / 600);
    context.strokeStyle = "rgba(255,255,255,0.9)";
    context.stroke();
    if (tag) {
      context.font = "bold " + Math.max(11, Math.round(width / 85)) + "px Segoe UI, Arial, sans-serif";
      context.fillStyle = "#ffffff";
      context.strokeStyle = "rgba(0,0,0,0.85)";
      context.lineWidth = Math.max(2, width / 700);
      context.strokeText(tag, x + cross * 0.8, y - cross * 0.8);
      context.fillText(tag, x + cross * 0.8, y - cross * 0.8);
    }
  }

  function buildOverlayGroupResult(group) {
    if (state.viewRawModel) {
      if (window.AIPT_Multi.buildRawModelResult) return window.AIPT_Multi.buildRawModelResult(group, state.points);
      if (window.AIPT_Multi.buildBaseGroupResult) return window.AIPT_Multi.buildBaseGroupResult(group, state.points);
    }
    return window.AIPT_Multi.buildGroupResult(group, state.points);
  }

  function overlayPointTrackResult(point, group) {
    if (!point || !point.result || state.viewRawModel) return point ? point.result : null;
    var off = groupOffsetXY(group);
    if (!off[0] && !off[1]) return point.result;
    var copy = {};
    for (var k in point.result) if (Object.prototype.hasOwnProperty.call(point.result, k)) copy[k] = point.result[k];
    var srcTrack = point.result.tracks && point.result.tracks[0];
    if (srcTrack) {
      var tCopy = {};
      for (var tk in srcTrack) if (Object.prototype.hasOwnProperty.call(srcTrack, tk)) tCopy[tk] = srcTrack[tk];
      tCopy.positions = (srcTrack.positions || []).map(function (p) { return p ? [p[0] + off[0], p[1] + off[1]] : p; });
      copy.tracks = [tCopy];
    }
    return copy;
  }

  function drawOverlay(playbackTick) {
    if (typeof applyLockViewPosition === "function") applyLockViewPosition();
    if (!playbackTick && typeof onPatchFrameChanged === "function") onPatchFrameChanged();
    if (!playbackTick && typeof drawTrajectoryGraph === "function") drawTrajectoryGraph();
    if (!state.context || !elements.overlay) return;
    var canvas = elements.overlay;
    var width = state.context.sourceWidth;
    var height = state.context.sourceHeight;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    var context = canvas.getContext("2d");
    context.clearRect(0, 0, width, height);

    var cross = Math.max(9, width / 90) * ((state.overlayLineScale && isFinite(state.overlayLineScale)) ? state.overlayLineScale : 1);
    context.lineCap = "round";
    context.lineJoin = "round";

    state.groups.forEach(function (group, groupIndex) {
      if (!group.enabled) return;
      var isActive = group.id === state.activeGroupId;
      var label = String(group.number || (groupIndex + 1));
      var members = pointsForGroup(group.id);

      if (!group.mode || group.mode === "chain") {
        var chainResult = buildOverlayGroupResult(group);
        var chainColors = null;
        if (chainResult) {
          chainColors = new Array(chainResult.tracks[0].positions.length);
          window.AIPT_Multi.chainOwnerIntervals(group, state.points).forEach(function (iv) {
            var ownerPoint = null;
            for (var op = 0; op < state.points.length; op++) if (state.points[op].id === iv.pointId) ownerPoint = state.points[op];
            var segColor = (ownerPoint && ownerPoint.color) || group.color;
            var fromIdx = Math.max(0, iv.start - chainResult.start_frame);
            var toIdx = Math.min(chainColors.length, iv.end - chainResult.start_frame);
            for (var ci = fromIdx; ci < toIdx; ci++) chainColors[ci] = segColor;
          });
          drawOverlayTrack(chainResult, null, group.color, isActive, label, width, cross, chainColors, group.whenHidden || "model", group.pathVisible !== false);
        }
        members.forEach(function (point) {
          if (!point.enabled) return;
          if (!chainResult || state.currentFrame === point.frame) {
            context.globalAlpha = 1;
            context.beginPath();
            context.arc(point.x, point.y, Math.max(5, width / 230), 0, Math.PI * 2);
            context.lineWidth = Math.max(2, width / 420);
            context.strokeStyle = point.color || group.color;
            context.stroke();
            drawQueryCrosshair(point.x, point.y, point.color || group.color, cross, width);
          }
        });
        return;
      }

      var transformPositions = [];
      members.forEach(function (point) {
        if (!point.enabled) return;
        var pointTrackRes = overlayPointTrackResult(point, group);
        drawOverlayTrack(pointTrackRes, state.viewRawModel ? null : point.manualFrames, point.color || group.color, isActive, "", width, cross, null, group.whenHidden || "model", group.pathVisible !== false);
        if (pointTrackRes && state.currentFrame !== point.frame) {
          var pIdx = window.AIPT_Multi.positionIndex(pointTrackRes, state.currentFrame);
          var pTrack = pointTrackRes.tracks[0];
          if (pIdx >= 0 && !pTrack.occluded[pIdx] && pTrack.positions[pIdx]) transformPositions.push(pTrack.positions[pIdx]);
        } else if (point.result) {
          transformPositions.push([point.x, point.y]);
        }
        if (!point.result || state.currentFrame === point.frame) {
          var roleTag = "";
          if (group.mode === "twoPoint") roleTag = point.id === group.point2Id && point.id !== group.point1Id ? "P2" : "P1";
          drawQueryCrosshair(point.x, point.y, point.color || group.color, cross, width, roleTag);
        }
      });
      if (transformPositions.length >= 2 && group.pathVisible !== false) {
        context.globalAlpha = 0.78;
        context.beginPath();
        context.moveTo(transformPositions[0][0], transformPositions[0][1]);
        for (var k = 1; k < transformPositions.length; k++) context.lineTo(transformPositions[k][0], transformPositions[k][1]);
        context.lineWidth = Math.max(1.5, width / 480);
        context.strokeStyle = group.color;
        context.stroke();
      }
      var groupResult = buildOverlayGroupResult(group);
      drawOverlayTrack(groupResult, null, group.color, isActive, label, width, cross, null, group.whenHidden || "model", group.pathVisible !== false);
    });
    context.globalAlpha = 1;

    state.groups.forEach(function (group) {
      if (!group.enabled || !group.cutAnchors || !group.cutAnchors.length) return;
      group.cutAnchors.forEach(function (ca) {
        if (Math.abs(ca.frame - state.currentFrame) > 1) return;
        context.globalAlpha = ca.frame === state.currentFrame ? 1 : 0.55;
        context.beginPath();
        context.arc(ca.x, ca.y, Math.max(8, width / 160), 0, Math.PI * 2);
        context.lineWidth = Math.max(2, width / 420);
        context.strokeStyle = ca.auto ? "#38bdf8" : MANUAL_COLOR;
        context.stroke();
      });
    });
    context.globalAlpha = 1;

    if (state.sceneMode !== "off" && state.detectedCuts && state.detectedCuts.indexOf(state.currentFrame) !== -1) {
      context.fillStyle = "rgba(245, 158, 11, 0.85)";
      context.fillRect(0, 0, width, Math.max(5, height / 160));
      context.font = "bold " + Math.max(14, Math.round(height / 26)) + "px sans-serif";
      context.fillStyle = "#fbbf24";
      context.fillText(typeof t === "function" ? t("cutOverlayBadge") : "CUT", Math.round(width * 0.02), Math.max(24, Math.round(height / 22)));
    }

    if (state.scenePause && state.scenePause.manualAnchor) {
      var ma = state.scenePause.manualAnchor;
      if (ma.frame === state.currentFrame) {
        context.globalAlpha = 1;
        context.beginPath();
        context.arc(ma.x, ma.y, Math.max(9, width / 140), 0, Math.PI * 2);
        context.lineWidth = Math.max(3, width / 300);
        context.strokeStyle = MANUAL_COLOR;
        context.stroke();
        drawQueryCrosshair(ma.x, ma.y, MANUAL_COLOR, cross, width);
      }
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
    state.groups.forEach(function (group) {
      group.manualPositions = {};
      group.customTrack = null;
      group.partialBackup = null;
      group.smoothedResult = null;
      group.smoothHistory = [];
      group.cutAnchors = [];
      group.sceneCuts = null;
    });
    state.points.forEach(function (point) {
      point.result = null;
      point.manualFrames = {};
    });
    setProgress(0, false);
    updateButtons();
    drawOverlay();
  }

  function cancelPreview() {
    if (typeof stopPatchComparisonPlayback === "function") stopPatchComparisonPlayback(false);
    patchFrameCache = {};
    if (typeof setFootageLoading === "function") setFootageLoading("");
    state.previewRequestId++;
    clearDirectPreviewTimer();
    state.directDecoding = false;
    if (state.previewProcess) {
      var process = state.previewProcess;
      state.previewProcess = null;
      process.kill();
    }
    if (state.probeProcess) {
      var probe = state.probeProcess;
      state.probeProcess = null;
      probe.kill();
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

  function clearDirectPreviewTimer() {
    if (state.directPreviewTimer) {
      clearTimeout(state.directPreviewTimer);
      state.directPreviewTimer = null;
    }
  }

  function attachPreview(filePath, previewStartFrame, isConverted) {
    if (typeof setFootageLoading === "function") setFootageLoading("video");
    clearDirectPreviewTimer();
    state.previewStartFrame = Number(previewStartFrame) || 0;
    state.previewError = false;
    state.usingConvertedPreview = !!isConverted;
    state.directDecoding = !state.usingConvertedPreview;
    elements.video.src = pathToFileURL(filePath);
    elements.video.load();
    elements.videoStage.classList.toggle("is-empty", state.directDecoding);
    updateEmptyPrompt();
    setCurrentFrame(state.currentFrame, true);
    if (state.usingConvertedPreview) {
      setMessage("videoLoaded");
    } else {
      setMessage("videoLoading");
      state.directPreviewTimer = setTimeout(function () { fallbackToFFmpegPreview(); }, 7000);
    }
    if (typeof scheduleExactFrameWarmup === "function") scheduleExactFrameWarmup();
  }

  function fallbackToFFmpegPreview() {
    clearDirectPreviewTimer();
    if (!state.context || state.context.requiresFFmpegPreview || state.previewProcess) return;
    state.directDecoding = false;
    state.context.requiresFFmpegPreview = true;
    state.previewError = false;
    preparePreview(state.context, true);
  }

  function probeVideoCodec(context) {
    return new Promise(function (resolve, reject) {
      var api = getNode();
      if (!api) { reject(new Error(t("nodeUnavailable"))); return; }
      var backend = resolveBackend(api);
      var mediaPath = api.path.join(backend.root, "backend", "media.py");
      if (!backend.root || !api.fs.existsSync(mediaPath)) {
        reject(new Error(t("mediaBackendMissing"))); return;
      }
      var args = [mediaPath, "probe", "--input", context.sourcePath || context.sourceMediaPath];
      if (elements.ffmpegPath.value.trim()) args.push("--ffmpeg", elements.ffmpegPath.value.trim());
      var requestId = ++state.previewRequestId;
      setProgress(0, true, true);
      setMessage("codecChecking");
      var child;
      try {
        child = api.spawn(resolvePython(api), args, {
          cwd: api.path.dirname(mediaPath), windowsHide: true,
          env: (function () {
            var environment = {};
            for (var key in api.process.env) environment[key] = api.process.env[key];
            environment.PYTHONUNBUFFERED = "1";
            environment.PYTHONIOENCODING = "utf-8";
            environment.PYTHONUTF8 = "1";
            return environment;
          }())
        });
      } catch (error) { reject(error); return; }
      state.probeProcess = child;
      updateButtons();
      var info = null;
      var errorInfo = null;
      var stdoutBuffer = "";
      var stderr = "";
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
          if (event.type === "codec") info = event;
          if (event.type === "error") errorInfo = event;
        });
      });
      child.stderr.on("data", function (chunk) { stderr = (stderr + chunk).slice(-8000); });
      child.on("error", function (error) {
        if (settled || requestId !== state.previewRequestId) return;
        settled = true;
        state.probeProcess = null;
        updateButtons();
        reject(error);
      });
      child.on("close", function (code) {
        if (settled || requestId !== state.previewRequestId) return;
        settled = true;
        state.probeProcess = null;
        updateButtons();
        if (code === 0 && info) {
          setProgress(0, false);
          resolve(info);
        } else {
          reject(new Error(errorInfo && errorInfo.message ? errorInfo.message : (compactStderr(stderr) || "Codec probe failed")));
        }
      });
    });
  }

  function preparePreview(context, automaticFallback) {
    if (typeof setFootageLoading === "function") setFootageLoading("preview");
    clearDirectPreviewTimer();
    var api = getNode();
    if (!api) {
      if (typeof setFootageLoading === "function") setFootageLoading("");
      setMessage("nodeUnavailable", "error");
      return;
    }
    var backend = resolveBackend(api);
    var mediaPath = api.path.join(backend.root, "backend", "media.py");
    if (!backend.root || !api.fs.existsSync(mediaPath)) {
      if (typeof setFootageLoading === "function") setFootageLoading("");
      setMessage("mediaBackendMissing", "error");
      return;
    }
    state.extensionPath = backend.root;
    var args = [
      mediaPath, "preview", "--input", context.sourceInputPath || context.sourcePath,
      "--cache-source", context.sourceMediaPath || context.sourcePath,
      "--source-kind", context.sourceKind || "movie",
      "--color-space", context.sourceColorSpace || "srgb",
      "--sequence-start", String(context.sourceSequenceStart || 0),
      "--fps", String(context.sourceFrameRate), "--width", String(context.sourceWidth),
      "--height", String(context.sourceHeight), "--trim-start", String(minFrame()),
      "--trim-end", String(maxFrame() + 1)
    ];
    if (elements.ffmpegPath.value.trim()) args.push("--ffmpeg", elements.ffmpegPath.value.trim());

    var requestId = ++state.previewRequestId;
    state.previewError = false;
    state.usingConvertedPreview = true;
    state.directDecoding = false;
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
        cwd: api.path.dirname(mediaPath), windowsHide: true,
        env: (function () {
          var environment = {};
          for (var key in api.process.env) environment[key] = api.process.env[key];
          environment.PYTHONUNBUFFERED = "1";
          environment.PYTHONIOENCODING = "utf-8";
          environment.PYTHONUTF8 = "1";
          return environment;
        }())
      });
    } catch (error) {
      if (typeof setFootageLoading === "function") setFootageLoading("");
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
          if (typeof setFootageLoading === "function") setFootageLoading("preview", t("previewProgress", {percent: Math.round(event.percent)}));
        } else if (event.type === "preview") {
          attached = true;
          attachPreview(event.path, event.previewStartFrame, true);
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
      if (typeof setFootageLoading === "function") setFootageLoading("");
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
        if (typeof setFootageLoading === "function") setFootageLoading("");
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

  function prepareSourcePreview(context) {
    if (typeof setFootageLoading === "function" && !context.requiresFFmpegPreview && context.sourceKind !== "sequence") setFootageLoading("codec");
    if (context.requiresFFmpegPreview || context.sourceKind === "sequence") {
      preparePreview(context, false);
      return;
    }
    probeVideoCodec(context).then(function (info) {
      if (state.context !== context) return;
      if (!info.directPreview) {
        context.requiresFFmpegPreview = true;
        preparePreview(context, true);
        setRawMessage(t("codecAutoFallback", {codec: info.displayName || info.codec}), "");
      } else {
        attachPreview(context.sourcePath, 0, false);
      }
    }).catch(function () {
      if (state.context !== context) return;
      // If probing itself fails, FFmpeg conversion is the safer path and also
      // produces the detailed decoder error if the file is actually broken.
      context.requiresFFmpegPreview = true;
      preparePreview(context, true);
    });
  }

  function refreshFootage() {
    if (state.process || state.updateProcess) return;
    cancelPreview();
    if (typeof setFootageLoading === "function") setFootageLoading("layer");
    setMessage("refreshing");
    evalHost("AIPT_getFootageContext(" + JSON.stringify(state.language) + ");").then(function (context) {
      if (!context.ok) throw new Error(context.error);
      state.context = context;
      state.customTrimIn = null;
      state.customTrimOut = null;
      resetAllPoints();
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
      prepareSourcePreview(context);
      updateButtons();
      updateTimeUI();
      if (typeof renderSessionBanner === "function") renderSessionBanner();
    }).catch(function (error) {
      cancelPreview();
      state.context = null;
      resetAllPoints();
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

  function toggleSettingsPanel(forceOpen) {
    if (!document.body) return;
    var open = typeof forceOpen === "boolean" ? forceOpen : !document.body.classList.contains("settings-open");
    document.body.classList.toggle("settings-open", open);
    document.body.classList.remove("credits-open");
    if (elements.creditsButton) elements.creditsButton.classList.remove("is-active");
    if (elements.settingsGearButton) elements.settingsGearButton.classList.toggle("is-active", open);
    if (open && elements.settingsModalClose && elements.settingsModalClose.focus) {
      try { elements.settingsModalClose.focus(); } catch (focusErr) {}
    }
  }

  function toggleCreditsPanel(forceOpen) {
    if (!document.body) return;
    var open = typeof forceOpen === "boolean" ? forceOpen : !document.body.classList.contains("credits-open");
    document.body.classList.toggle("credits-open", open);
    if (open) renderCreditsList();
    if (elements.creditsButton) elements.creditsButton.classList.toggle("is-active", open);
    if (open && elements.creditsModalClose && elements.creditsModalClose.focus) {
      try { elements.creditsModalClose.focus(); } catch (focusErr) {}
    } else if (!open && document.body.classList.contains("settings-open") && elements.creditsButton && elements.creditsButton.focus) {
      try { elements.creditsButton.focus(); } catch (focusErr) {}
    }
  }

  /* Testers & contributors: add real names, roles and social links here.
     Each entry: { name, role: {ru, en}, links: [{type: "telegram"|"github"|"youtube"|"globe", url, label}] } */
  var CREDITS_PEOPLE = [
    {
      name: "AE Templates",
      role: {ru: "Распространение", en: "Promotion & distribution"},
      links: [{type: "telegram", url: "https://t.me/AETemp", label: "Telegram — @AETemp"}]
    },
    {
      name: "Artem Sergeevich",
      role: {ru: "Тестирование, форк под Nuke", en: "Testing, Nuke fork"},
      links: [{type: "telegram", url: "https://t.me/Artemiy_0810", label: "Telegram — @Artemiy_0810"}]
    },
    {
      name: "George",
      role: {ru: "Тестирование", en: "Testing"},
      links: [{type: "telegram", url: "https://t.me/k1geoorge", label: "Telegram — @k1geoorge"}]
    },
    {
      name: "Max Fisher",
      role: {ru: "Тестирование", en: "Testing"},
      links: [{type: "telegram", url: "https://t.me/fishermaxi", label: "Telegram — @fishermaxi"}]
    },
    {
      name: "Nikita Shilov",
      role: {ru: "Тестирование", en: "Testing"},
      links: [{type: "telegram", url: "https://t.me/motionxamon", label: "Telegram — @motionxamon"}]
    }
  ];

  var SOCIAL_SVG_PATHS = {
    telegram: "M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm4.64 6.8c-.15.79-1.15 4.77-1.63 6.33-.2.66-.59.88-.97.9-.82.05-1.44-.54-2.24-1.06-1.24-.81-1.94-1.32-3.15-2.12-.13-.09-.3-.18-.3-.36 0-.17.18-.28.3-.35l4.68-2.98c.2-.13.43-.3.32-.46-.12-.16-.3-.1-.48-.04-.22.07-3.43 2.18-6.05 3.87-.57.38-1.09.57-1.56.56-.52-.01-1.52-.3-2.26-.55-.91-.3-1.64-.46-1.57-.97.03-.27.42-.55 1.16-.84 4.54-1.98 7.57-3.29 9.1-3.93 4.32-1.8 5.22-2.11 5.8-2.12.13 0 .42.03.6.15.15.1.2.24.22.39.02.12.01.36-.03.67z",
    github: "M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.56 0-.28-.01-1.02-.02-2-3.2.7-3.88-1.54-3.88-1.54-.52-1.33-1.28-1.68-1.28-1.68-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.76 2.7 1.25 3.36.96.1-.75.4-1.25.73-1.54-2.55-.29-5.23-1.28-5.23-5.68 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.78 0c2.2-1.49 3.16-1.18 3.16-1.18.63 1.59.24 2.76.12 3.05.74.81 1.18 1.83 1.18 3.09 0 4.41-2.69 5.38-5.25 5.67.41.35.78 1.05.78 2.12 0 1.53-.01 2.76-.01 3.14 0 .31.21.67.8.56A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5z",
    youtube: "M23.5 6.2a3.02 3.02 0 0 0-2.12-2.14C19.5 3.55 12 3.55 12 3.55s-7.5 0-9.38.51A3.02 3.02 0 0 0 .5 6.2 31.6 31.6 0 0 0 0 12a31.6 31.6 0 0 0 .5 5.8 3.02 3.02 0 0 0 2.12 2.14c1.88.51 9.38.51 9.38.51s7.5 0 9.38-.51a3.02 3.02 0 0 0 2.12-2.14A31.6 31.6 0 0 0 24 12a31.6 31.6 0 0 0-.5-5.8zM9.6 15.6V8.4l6.27 3.6-6.27 3.6z",
    globe: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm7.93 9h-3.18c-.15-3.12-1.28-5.84-2.94-7.37A8.02 8.02 0 0 1 19.93 11zM12 4.07c1.5 0 3.02 2.95 3.13 6.93H8.87c.11-3.98 1.63-6.93 3.13-6.93zM2.07 13h3.18c.15 3.12 1.28 5.84 2.94 7.37A8.02 8.02 0 0 1 2.07 13zm3.18-2H2.07a8.02 8.02 0 0 1 6.12-7.37C6.53 5.16 5.4 7.88 5.25 11zm6.75 8.93c-1.5 0-3.02-2.95-3.13-6.93h6.26c-.11 3.98-1.63 6.93-3.13 6.93zm3.81-2.56c1.66-1.53 2.79-4.25 2.94-7.37h3.18a8.02 8.02 0 0 1-6.12 7.37z"
  };

  function renderCreditsList() {
    var container = elements && elements.creditsList;
    if (!container) return;
    container.innerHTML = "";
    var lang = state.language === "en" ? "en" : "ru";
    CREDITS_PEOPLE.forEach(function (person) {
      var card = createElement("div", "credits-person");
      var main = createElement("div", "credits-person-main");
      main.appendChild(createElement("div", "credits-person-name", person.name));
      var roleText = person.role ? (person.role[lang] || person.role.ru || "") : "";
      main.appendChild(createElement("div", "credits-person-role", roleText));
      card.appendChild(main);
      var socials = createElement("div", "credits-person-links");
      (person.links || []).forEach(function (link) {
        var btn = createElement("button", "credits-link-button");
        btn.type = "button";
        btn.title = link.label || link.type || "Link";
        btn.setAttribute("aria-label", person.name + " — " + (link.label || link.type || "link"));
        btn.setAttribute("data-url", link.url || "");
        btn.setAttribute("data-social", link.type || "globe");
        btn.innerHTML = '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path fill="currentColor" d="' +
          (SOCIAL_SVG_PATHS[link.type] || SOCIAL_SVG_PATHS.globe) + '"></path></svg>';
        btn.addEventListener("click", function (event) {
          if (link.url) openExternalLink(link.url, event);
        });
        socials.appendChild(btn);
      });
      card.appendChild(socials);
      container.appendChild(card);
    });
  }

  function selectedGraphPoint() {
    var p = state.graphPointId ? findPoint(state.graphPointId) : null;
    if (p) return p;
    p = state.adjustPointId ? findPoint(state.adjustPointId) : null;
    if (p) return p;
    var active = activeGroup();
    if (active) {
      var members = pointsForGroup(active.id);
      var enabled = members.filter(function (item) { return item.enabled; });
      if (enabled.length || members.length) return enabled[0] || members[0];
    }
    return state.points.length ? state.points[0] : null;
  }

  function setPointPanelTab(tab) {
    var next = tab === "graph" ? "graph" : "points";
    state.pointPanelTab = next;
    try { localStorage.setItem("aipt.pointPanelTab", next); } catch (err) {}
    if (document.body) document.body.classList.toggle("graph-tab-active", next === "graph");
    if (elements.trajectoryGraphPanel) elements.trajectoryGraphPanel.hidden = next !== "graph";
    if (elements.tabPointsButton) {
      elements.tabPointsButton.classList.toggle("is-active", next === "points");
      elements.tabPointsButton.setAttribute("aria-selected", next === "points" ? "true" : "false");
    }
    if (elements.tabGraphButton) {
      elements.tabGraphButton.classList.toggle("is-active", next === "graph");
      elements.tabGraphButton.setAttribute("aria-selected", next === "graph" ? "true" : "false");
    }
    if (typeof drawTrajectoryGraph === "function") drawTrajectoryGraph();
  }

  function startGraphPointEdit() {
    if (state.process) return;
    var point = selectedGraphPoint();
    if (!point) return;
    state.graphPointId = point.id;
    state.activeGroupId = point.groupId;
    state.addTargetGroupId = null;
    state.adjustPointId = point.id;
    updatePointDisplay();
    updateButtons();
    drawOverlay();
  }

  function renderGraphPointChips(selected) {
    var container = elements.graphPointChips;
    if (!container) return;
    var key = state.points.map(function (p) {
      return p.id + ":" + (p.color || "") + ":" + p.enabled;
    }).join("|") + "#" + (selected ? selected.id : "");
    if (state._graphChipsKey === key) return;
    state._graphChipsKey = key;
    container.innerHTML = "";
    state.points.forEach(function (point) {
      var group = findGroup(point.groupId);
      var chip = createActionButton(group ? group.name : point.id, "graph-point-chip" + (selected && selected.id === point.id ? " is-selected" : "") + (point.enabled ? "" : " is-disabled"), function () {
        state.graphPointId = point.id;
        state.activeGroupId = point.groupId;
        state._graphChipsKey = "";
        updatePointDisplay();
        drawOverlay();
      }, point.id);
      chip.style.borderColor = selected && selected.id === point.id ? (pointColor(point, group) || "#3b8bff") : "";
      container.appendChild(chip);
    });
  }

  function drawTrajectoryGraph() {
    if (!elements || !elements.trajectoryCanvas || !elements.trajectoryGraphPanel) return;
    if (elements.trajectoryGraphPanel.hidden) return;
    var canvas = elements.trajectoryCanvas;
    var cssWidth = Math.max(200, canvas.clientWidth || (canvas.parentNode && canvas.parentNode.clientWidth) || 360);
    var height = 210;
    var dpr = (typeof window !== "undefined" && window.devicePixelRatio) ? Math.min(2, window.devicePixelRatio) : 1;
    var targetW = Math.round(cssWidth * dpr);
    var targetH = Math.round(height * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    var ctx2d = canvas.getContext("2d");
    if (!ctx2d) return;
    ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx2d.clearRect(0, 0, cssWidth, height);
    ctx2d.fillStyle = "#0f131a";
    ctx2d.fillRect(0, 0, cssWidth, height);

    var padL = 42, padR = 12, padT = 12, plotBottom = height - 38;
    var plotW = Math.max(10, cssWidth - padL - padR);
    var plotH = plotBottom - padT;

    ctx2d.font = "10px Consolas, monospace";
    if (!state.context) {
      ctx2d.fillStyle = "#8b95a5";
      ctx2d.fillText(t("graphEmptySource"), 14, height / 2);
      return;
    }

    var minF = minFrame(), maxF = maxFrame();
    var span = Math.max(1, maxF - minF);
    function frameToX(f) { return padL + ((f - minF) / span) * plotW; }

    var selected = selectedGraphPoint();
    renderGraphPointChips(selected);
    if (elements.graphEditButton) {
      elements.graphEditButton.disabled = !selected || !!state.process;
      elements.graphEditButton.classList.toggle("is-active", !!(selected && state.adjustPointId === selected.id));
    }

    ctx2d.strokeStyle = "#232b38";
    ctx2d.lineWidth = 1;
    for (var g = 0; g <= 4; g++) {
      var gy = padT + (plotH / 4) * g;
      ctx2d.beginPath(); ctx2d.moveTo(padL, gy); ctx2d.lineTo(padL + plotW, gy); ctx2d.stroke();
    }

    if (!selected || !window.AIPT_Multi) {
      ctx2d.fillStyle = "#8b95a5";
      ctx2d.fillText(t("graphEmptyPoints"), padL + 12, padT + 24);
      return;
    }

    var group = findGroup(selected.groupId);
    var result = selected.result || (group && window.AIPT_Multi.buildGroupResult ? window.AIPT_Multi.buildGroupResult(group, state.points) : null);
    var track = result && result.tracks && result.tracks[0] ? result.tracks[0] : null;
    if (!track) {
      ctx2d.fillStyle = "#8b95a5";
      ctx2d.fillText(t("graphEmptyTrack"), padL + 12, padT + 24);
      return;
    }

    var xs = [], ys = [], minV = Infinity, maxV = -Infinity;
    for (var f = minF; f <= maxF; f++) {
      var idx = window.AIPT_Multi.positionIndex(result, f);
      var pos = idx >= 0 && track.positions ? track.positions[idx] : null;
      xs.push(pos ? pos[0] : null);
      ys.push(pos ? pos[1] : null);
      if (pos && pos[0] !== undefined && pos[1] !== undefined) {
        if (pos[0] < minV) minV = pos[0];
        if (pos[1] < minV) minV = pos[1];
        if (pos[0] > maxV) maxV = pos[0];
        if (pos[1] > maxV) maxV = pos[1];
      }
    }
    if (!isFinite(minV)) { minV = 0; maxV = 100; }
    var spanV = maxV - minV;
    if (spanV < 10) { minV -= 5; maxV += 5; spanV = maxV - minV; }
    var padV = spanV * 0.08;
    minV -= padV; maxV += padV; spanV = maxV - minV;
    function valToY(v) { return padT + plotH - ((v - minV) / spanV) * plotH; }

    ctx2d.fillStyle = "#8b95a5";
    ctx2d.fillText(String(Math.round(maxV - padV)), 4, padT + 8);
    ctx2d.fillText(String(Math.round(minV + padV)), 4, plotBottom);

    var cutFrames = {};
    if (state.sceneMode !== "off") {
      (state.detectedCuts || []).forEach(function (cf) { cutFrames[cf] = true; });
      if (group && group.sceneCuts) group.sceneCuts.forEach(function (cf) { cutFrames[cf] = true; });
    }

    /* X curve (red) and Y curve (green) like AE Graph Editor */
    function drawSeries(values, strokeColor) {
      ctx2d.strokeStyle = strokeColor;
      ctx2d.lineWidth = 1.6;
      ctx2d.globalAlpha = 0.95;
      ctx2d.beginPath();
      var started = false;
      for (var i = 0; i < values.length; i++) {
        var v = values[i];
        if (v === null || v === undefined) { started = false; continue; }
        var px = frameToX(minF + i), py = valToY(v);
        if (!started) { ctx2d.moveTo(px, py); started = true; } else { ctx2d.lineTo(px, py); }
      }
      ctx2d.stroke();
    }
    drawSeries(xs, "#ff6b6b");
    drawSeries(ys, "#5fd97a");
    ctx2d.globalAlpha = 1;

    /* Status strip: occluded red, jump amber, manual blue, cuts white ticks */
    var stripY = plotBottom + 5;
    ctx2d.fillStyle = "#232b38";
    ctx2d.fillRect(padL, stripY, plotW, 8);
    var graphManualMap = group ? realManualMapForGroup(group) : {};
    for (f = minF; f < maxF; f++) {
      var si = window.AIPT_Multi.positionIndex(result, f);
      if (si < 0) continue;
      var isOcc = track.occluded && track.occluded[si];
      var isManual = !!graphManualMap[f] || !!(selected.manualFrames && selected.manualFrames[f]);
      var isJump = !isOcc && window.AIPT_Multi.isJumpAt ? window.AIPT_Multi.isJumpAt(result, si, state.context.sourceWidth, state.context.sourceHeight) : false;
      if (isOcc || isJump || isManual || cutFrames[f + 1] || cutFrames[f]) {
        ctx2d.fillStyle = isOcc ? "#e5484d" : (isJump ? "#f5a524" : (isManual ? "#3b8bff" : "#232b38"));
        var x1 = frameToX(f), x2 = frameToX(f + 1);
        ctx2d.fillRect(x1, stripY, Math.max(1, x2 - x1), 8);
      }
      if (cutFrames[f] || cutFrames[f + 1]) {
        ctx2d.fillStyle = "#ffffff";
        var cx = frameToX(cutFrames[f] ? f : f + 1);
        ctx2d.fillRect(cx - 0.5, padT, 1.5, plotH);
        ctx2d.fillRect(cx - 0.5, stripY - 2, 1.5, 12);
      }
    }

    /* X axis frame ticks (relative to trim start, matching frameLabel) */
    ctx2d.fillStyle = "#8b95a5";
    var ticks = 4;
    for (var ti = 0; ti <= ticks; ti++) {
      var tf = minF + (span * ti / ticks);
      ctx2d.fillText(String(Math.round(tf - minF)), frameToX(tf) - 8, height - 4);
    }

    /* Current frame playhead */
    var playX = frameToX(clamp(state.currentFrame, minF, maxF));
    ctx2d.strokeStyle = "#ffd24d";
    ctx2d.lineWidth = 1.6;
    ctx2d.beginPath();
    ctx2d.moveTo(playX, 0);
    ctx2d.lineTo(playX, stripY + 10);
    ctx2d.stroke();
    ctx2d.fillStyle = "#ffd24d";
    ctx2d.fillText(String(state.currentFrame - minF), Math.min(padL + plotW - 26, Math.max(padL, playX - 12)), 10);
  }

  function drawPatchDiagGraph(canvas) {
    if (!canvas || canvas.hidden || !canvas.getContext || !state.patchLargeOpen || !state.context) return;
    var ctx2d = canvas.getContext("2d");
    if (!ctx2d) return;
    var group = activeGroup();
    var cssWidth = Math.max(200, canvas.clientWidth || (canvas.parentNode && canvas.parentNode.clientWidth) || 420);
    var height = 112;
    var dpr = (typeof window !== "undefined" && window.devicePixelRatio) ? Math.min(2, window.devicePixelRatio) : 1;
    var targetW = Math.max(1, Math.round(cssWidth * dpr));
    var targetH = Math.round(height * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) { canvas.width = targetW; canvas.height = targetH; }
    if (ctx2d.setTransform) ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx2d.fillStyle = "#0f131a";
    ctx2d.fillRect(0, 0, cssWidth, height);

    var minF = minFrame(), maxF = maxFrame();
    var span = Math.max(1, maxF - minF);
    var padL = 34, padR = 10, padT = 10, plotBottom = height - 28;
    var plotW = Math.max(10, cssWidth - padL - padR), plotH = plotBottom - padT;
    function frameToX(f) { return padL + ((f - minF) / span) * plotW; }

    ctx2d.strokeStyle = "#232b38";
    ctx2d.lineWidth = 1;
    for (var g = 0; g <= 3; g++) {
      var gy = padT + (plotH / 3) * g;
      ctx2d.beginPath(); ctx2d.moveTo(padL, gy); ctx2d.lineTo(padL + plotW, gy); ctx2d.stroke();
    }

    if (!group || !window.AIPT_Multi) {
      ctx2d.fillStyle = "#8b95a5";
      ctx2d.font = "10px Consolas, monospace";
      ctx2d.fillText(t("graphEmptyPoints"), padL + 8, padT + 22);
      return;
    }

    var result = null;
    try { result = window.AIPT_Multi.buildGroupResult ? window.AIPT_Multi.buildGroupResult(group, state.points) : null; } catch (err) { result = null; }
    var track = result && result.tracks && result.tracks[0];
    if (!track) {
      ctx2d.fillStyle = "#8b95a5";
      ctx2d.font = "10px Consolas, monospace";
      ctx2d.fillText(t("graphEmptyTrack"), padL + 8, padT + 22);
      return;
    }

    var gCh = state.patchEditChannel || "pos";
    var xs = [], ys = [], minV = Infinity, maxV = -Infinity;
    for (var f = minF; f <= maxF; f++) {
      var idx = window.AIPT_Multi.positionIndex(result, f);
      var pos = idx >= 0 && track.positions ? track.positions[idx] : null;
      if (gCh === "rot") {
        var rv = (result.rotation && idx >= 0) ? result.rotation[idx] : null;
        xs.push(rv !== null && rv !== undefined ? Number(rv) : 0);
        ys.push(null);
        if (xs[xs.length - 1] !== null) {
          if (xs[xs.length - 1] < minV) minV = xs[xs.length - 1];
          if (xs[xs.length - 1] > maxV) maxV = xs[xs.length - 1];
        }
      } else if (gCh === "scale") {
        var sv = (result.scale && idx >= 0 && result.scale[idx]) ? Number(result.scale[idx][0]) : 100;
        xs.push(sv);
        ys.push(null);
        if (sv !== null) {
          if (sv < minV) minV = sv;
          if (sv > maxV) maxV = sv;
        }
      } else {
        xs.push(pos ? pos[0] : null);
        ys.push(pos ? pos[1] : null);
        if (pos && pos[0] !== undefined && pos[1] !== undefined && pos[0] !== null && pos[1] !== null) {
          if (pos[0] < minV) minV = pos[0];
          if (pos[1] < minV) minV = pos[1];
          if (pos[0] > maxV) maxV = pos[0];
          if (pos[1] > maxV) maxV = pos[1];
        }
      }
    }
    if (!isFinite(minV)) { minV = 0; maxV = 100; }
    var spanV = maxV - minV;
    if (spanV < 10) { var midV = (maxV + minV) / 2; minV = midV - 10; maxV = midV + 10; spanV = maxV - minV; }
    var padV = spanV * 0.08;
    minV -= padV; maxV += padV; spanV = maxV - minV;
    function valToY(v) { return padT + plotH - ((v - minV) / spanV) * plotH; }

    ctx2d.fillStyle = "#8b95a5";
    ctx2d.font = "9px Consolas, monospace";
    ctx2d.fillText(String(Math.round(maxV - padV)), 2, padT + 6);
    ctx2d.fillText(String(Math.round(minV + padV)), 2, plotBottom);

    function drawSeries(values, strokeColor) {
      ctx2d.strokeStyle = strokeColor;
      ctx2d.lineWidth = 1.5;
      ctx2d.beginPath();
      var started = false;
      for (var i = 0; i < values.length; i++) {
        var v = values[i];
        if (v === null || v === undefined) { started = false; continue; }
        var px = frameToX(minF + i), py = valToY(v);
        if (!started) { ctx2d.moveTo(px, py); started = true; } else { ctx2d.lineTo(px, py); }
      }
      ctx2d.stroke();
    }
    drawSeries(xs, gCh === "rot" ? "#7ee0ff" : (gCh === "scale" ? "#5ee59b" : "#ff6b6b"));
    if (gCh === "pos") drawSeries(ys, "#5fd97a");

    var stripY = plotBottom + 5;
    ctx2d.fillStyle = "#232b38";
    ctx2d.fillRect(padL, stripY, plotW, 7);
    var cutFrames = {};
    if (group.sceneCuts) group.sceneCuts.forEach(function (cf) { cutFrames[Number(cf)] = true; });
    var manualMap = realManualMapForGroup(group);
    for (var f2 = minF; f2 <= maxF; f2++) {
      var si = window.AIPT_Multi.positionIndex(result, f2);
      if (si < 0) continue;
      var isOcc = !!(track.occluded && track.occluded[si]);
      var isManual = !!manualMap[f2];
      var isJump = !isOcc && window.AIPT_Multi.isJumpAt ? window.AIPT_Multi.isJumpAt(result, si, state.context.sourceWidth, state.context.sourceHeight) : false;
      if (isOcc || isJump || isManual) {
        ctx2d.fillStyle = isOcc ? "#e5484d" : (isJump ? "#f5a524" : "#ffd166");
        var x1 = frameToX(f2), x2 = frameToX(Math.min(maxF + 1, f2 + 1));
        ctx2d.fillRect(x1, stripY, Math.max(1, x2 - x1), 7);
      }
      if (cutFrames[f2]) {
        ctx2d.fillStyle = "#ffffff";
        ctx2d.fillRect(frameToX(f2) - 0.5, padT, 1, plotH);
      }
    }

    var anchorTicks = [];
    (typeof pointsForGroup === "function" ? pointsForGroup(group.id) : []).forEach(function (pt) {
      if (pt.enabled === false) return;
      var af = Number(pt.frame);
      if (af >= minF && af <= maxF && anchorTicks.indexOf(af) === -1) anchorTicks.push(af);
    });
    ctx2d.fillStyle = group.color || "#9699e6";
    anchorTicks.forEach(function (af) {
      ctx2d.fillRect(Math.max(padL, frameToX(af) - 1), padT, 2.5, 5);
    });

    ctx2d.fillStyle = "#8b95a5";
    for (var ti = 0; ti <= 4; ti++) {
      var tf = minF + (span * ti / 4);
      ctx2d.fillText(String(Math.round(tf - minF)), frameToX(tf) - 6, height - 4);
    }

    var playX = frameToX(clamp(state.currentFrame, minF, maxF));
    ctx2d.strokeStyle = "#ffd24d";
    ctx2d.lineWidth = 1.5;
    ctx2d.beginPath();
    ctx2d.moveTo(playX, 0);
    ctx2d.lineTo(playX, stripY + 9);
    ctx2d.stroke();
    ctx2d.fillStyle = "#ffd24d";
    ctx2d.fillText(String(state.currentFrame - minF), Math.min(padL + plotW - 24, Math.max(padL, playX - 10)), 9);
  }

  function realManualMapForGroup(group) {
    var map = {};
    if (!group) return map;
    function addMap(src) { for (var k in (src || {})) { if (src[k]) map[Number(k)] = true; } }
    addMap(group.manualPositions);
    addMap(group.manualRotations);
    addMap(group.manualScales);
    var members = (typeof pointsForGroup === "function") ? pointsForGroup(group.id) : (state.points || []).filter(function (p) { return p.groupId === group.id; });
    members.forEach(function (p) { addMap(p.manualFrames); });
    var ct = group.customTrack && group.customTrack.tracks && group.customTrack.tracks[0];
    if (ct && ct.manual) {
      var cs = Number(group.customTrack.start_frame) || 0;
      for (var i = 0; i < ct.manual.length; i++) if (ct.manual[i]) map[cs + i] = true;
    }
    return map;
  }

  function refreshPatchDiagGraph() {
    if (state.patchLargeOpen && patchLargeView && patchLargeView.diagCanvas) {
      try { drawPatchDiagGraph(patchLargeView.diagCanvas); } catch (error) {}
    }
  }

  function pointDisplayPosition(point) {
    if (point.result && point.result.tracks && point.result.tracks[0]) {
      var track = point.result.tracks[0];
      var index = window.AIPT_Multi.positionIndex(point.result, state.currentFrame);
      if (index >= 0 && !track.occluded[index]) return track.positions[index];
      if (state.currentFrame !== point.frame) return null;
    }
    return [point.x, point.y];
  }

  function removePointAtSource(x, y) {
    if (!state.context || !elements.overlay) return false;
    var rect = elements.overlay.getBoundingClientRect();
    if (!rect.width) return false;
    var tolerance = Math.max(6, 14 * state.context.sourceWidth / rect.width);
    var nearest = null;
    var nearestDistance = tolerance;
    for (var i = 0; i < state.points.length; i++) {
      var point = state.points[i];
      var group = findGroup(point.groupId);
      if (!group || !group.enabled) continue;
      var position = pointDisplayPosition(point);
      if (!position) continue;
      var distance = Math.sqrt(Math.pow(position[0] - x, 2) + Math.pow(position[1] - y, 2));
      if (distance <= nearestDistance) {
        nearest = point;
        nearestDistance = distance;
      }
    }
    if (!nearest) return false;
    deletePoint(nearest.id);
    setMessage("pointRemoved");
    return true;
  }

  function handleVideoContextMenu(event) {
    if (event) event.preventDefault();
    if (!state.context || state.process || state.previewProcess || elements.videoStage.classList.contains("is-empty")) return;
    if (!elements.video.paused) elements.video.pause();
    var rect = elements.overlay.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    var x = (event.clientX - rect.left) * state.context.sourceWidth / rect.width;
    var y = (event.clientY - rect.top) * state.context.sourceHeight / rect.height;
    removePointAtSource(x, y);
  }

  function handleVideoClick(event) {
    if (!state.context || state.process || state.previewProcess || elements.videoStage.classList.contains("is-empty")) return;
    if (state.lockView && typeof setLockView === "function") setLockView(false);
    if (!elements.video.paused) elements.video.pause();
    /* The transformed canvas rect includes both pan and zoom, so this still
       converts the click directly to original source pixels. */
    var rect = elements.overlay.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    var x = (event.clientX - rect.left) * state.context.sourceWidth / rect.width;
    var y = (event.clientY - rect.top) * state.context.sourceHeight / rect.height;
    x = clamp(x, 0, state.context.sourceWidth - 1);
    y = clamp(y, 0, state.context.sourceHeight - 1);
    if (state.scenePause) {
      state.scenePause.manualAnchor = {frame: state.currentFrame, x: x, y: y};
      if (typeof updateScenePausePanel === "function") updateScenePausePanel();
      if (typeof drawOverlay === "function") drawOverlay();
      return;
    }
    if (state.adjustPointId) {
      adjustPointAt(x, y);
      return;
    }
    if (state.addTargetGroupId && findGroup(state.addTargetGroupId)) {
      addPointToGroup(state.addTargetGroupId, x, y, state.currentFrame);
      return;
    }
    addPointAt(x, y, state.currentFrame);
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
        localAppData, "OpenTrack", "venv", "Scripts", "python.exe"
      ));
      /* Migration fallback: keep an already-working legacy engine until the OpenTrack runtime is installed */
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

  function trackingArguments(scriptPath, outputPath, batch) {
    var seedList = batch.seedPoints || batch.points;
    var pointsText = seedList.map(function (point) { return point.x + "," + point.y; }).join(";");
    var args = [
      scriptPath,
      "--video", state.context.sourceMediaPath || state.context.sourcePath,
      "--points", pointsText,
      "--start-frame", String(batch.frame),
      "--direction", batch.direction || state.direction,
      "--trim-start", String(batch.trimStart !== undefined ? batch.trimStart : minFrame()),
      "--trim-end", String(batch.trimEnd !== undefined ? batch.trimEnd : maxFrame() + 1),
      "--json-out", outputPath,
      "--no-video",
      "--res", elements.resolution.value,
      "--device", elements.device.value,
      "--lang", state.language
    ];
    if (batch.imageManifest) {
      args.push(
        "--image-manifest", batch.imageManifest,
        "--source-width", String(state.context.sourceWidth),
        "--source-height", String(state.context.sourceHeight),
        "--fps", String(state.context.sourceFrameRate),
        "--source-frame-count", String(state.context.sourceFrameCount)
      );
    } else if (state.context.requiresFFmpegPreview || state.context.sourceKind === "sequence") {
      args.push(
        "--use-ffmpeg", "--input", state.context.sourceInputPath || state.context.sourcePath,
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
    if (elements.checkpointPath.value.trim()) args.push("--checkpoint", elements.checkpointPath.value.trim());
    if (elements.smoothStartCheckbox) {
      var smoothFrames = Number(state.smoothStartFrames);
      var smoothArg = (isFinite(smoothFrames) && smoothFrames > 0) ? String(Math.round(smoothFrames)) : "14";
      args.push("--smooth-start", elements.smoothStartCheckbox.checked ? smoothArg : "0");
    }
    var blurSigmaVal = Number(state.blurSigma);
    if (isFinite(blurSigmaVal) && blurSigmaVal !== 3) {
      args.push("--blur-sigma", String(blurSigmaVal));
    }
    if (elements.cropRefineCheckbox && elements.cropRefineCheckbox.checked) {
      args.push("--crop-refine");
    }
    if (elements.driftSensitivity && elements.driftSensitivity.value) {
      args.push("--drift-sensitivity", elements.driftSensitivity.value);
    }
    return args;
  }

  function buildTrackingProgressState(event, info) {
    var phase = (event.phase === "crop_refine" || info.phase === "crop_refine") ? "crop_refine" : "main";
    var cropOn = !!info.cropRefineEnabled;
    var pFrac = Math.max(0, Math.min(1, (Number(event.percent) || 0) / 100));
    var passFrac = cropOn ? (phase === "crop_refine" ? 0.5 + 0.5 * pFrac : 0.5 * pFrac) : pFrac;
    var overall = ((Number(info.batchIndex) || 0) + passFrac) / Math.max(1, Number(info.batchCount) || 1) * 100;
    var batchEst = Math.max(1, Number(info.batchEst) || 1);
    var doneEst = (Number(info.completedEstimatedFrames) || 0) + batchEst * (cropOn ? (phase === "crop_refine" ? 1 + pFrac : pFrac) : pFrac);
    var totalWork = Number(info.totalWorkFrames) || Number(info.totalEstimatedFrames) || 1;
    var fraction = totalWork > 0 ? doneEst / totalWork : overall / 100;
    var isCrop = phase === "crop_refine";
    var title = info.partialMode ? t("overlayPartialTitle") : (isCrop ? t("overlayCropTitle") : (cropOn ? t("overlayPass1Title") : t("overlayTrackingTitle")));
    var detail = isCrop ?
      t("overlayCropProgressDetail", {percent: Math.round(pFrac * 100), frame: event.frame}) :
      t("overlayFrameDetail", {frame: event.frame, current: event.current, total: event.total});
    var msgKey = isCrop ? "progressCrop" : "progress";
    var msgParams = isCrop ? {percent: Math.round(pFrac * 100)} : {
      direction: t(event.direction === "backward" ? "directionBackward" : "directionForward"),
      frame: event.frame, current: event.current, total: event.total
    };
    return {phase: phase, overall: overall, fraction: fraction, title: title, detail: detail, msgKey: msgKey, msgParams: msgParams};
  }

  function estimateBatchFrames(batch) {
    var start = Number(batch.trimStart !== undefined ? batch.trimStart : minFrame()) || 0;
    var end = Number(batch.trimEnd !== undefined ? batch.trimEnd : maxFrame() + 1) || (start + 1);
    if (end <= start) end = start + 1;
    var frame = Math.min(end - 1, Math.max(start, Math.round(Number(batch.frame) || 0)));
    var dir = batch.direction || state.direction;
    if (dir === "forward") return Math.max(1, end - frame);
    if (dir === "backward") return Math.max(1, frame + 1 - start);
    return Math.max(1, end - start);
  }

  function formatEtaTime(seconds) {
    seconds = Math.max(1, Math.round(Number(seconds) || 0));
    if (seconds < 60) return seconds + " " + t("etaUnitSec");
    var m = Math.floor(seconds / 60), s = seconds % 60;
    return m + " " + t("etaUnitMin") + (s ? " " + s + " " + t("etaUnitSec") : "");
  }

  function removeTempDir(api, dirPath) {
    if (!dirPath || !api || !api.fs) return;
    try {
      if (!api.fs.existsSync(dirPath)) return;
      var entries = api.fs.readdirSync(dirPath);
      for (var i = 0; i < entries.length; i++) {
        var full = api.path.join(dirPath, entries[i]);
        try {
          if (api.fs.statSync(full).isDirectory()) removeTempDir(api, full);
          else api.fs.unlinkSync(full);
        } catch (innerError) {}
      }
      api.fs.rmdirSync(dirPath);
    } catch (error) {}
  }

  function prepareAERenderedFrames(api) {
    if (state.aeRenderBusy) return Promise.reject(new Error(t("aeRenderInProgress")));
    var tmpDir = api.path.join(api.os.tmpdir(), "opentrack-ae-" + Date.now() + "-" + Math.floor(Math.random() * 100000));
    state.aeRenderBusy = true;
    setProgress(0, true, true, "", {title: t("overlayAERenderTitle"), detail: t("aeRenderInProgress"), cancelLabel: ""});
    setMessage("aeRenderInProgress");
    if (typeof updateButtons === "function") updateButtons();
    var call = "AIPT_renderLayerFramesToPng(" + JSON.stringify(JSON.stringify(state.context)) + "," +
      JSON.stringify(JSON.stringify({outDir: tmpDir, fileBase: "opentrack_frame"})) + "," +
      JSON.stringify(state.language) + ");";
    return evalHost(call).then(function (response) {
      state.aeRenderBusy = false;
      if (!response || !response.ok || !response.manifestPath) {
        removeTempDir(api, tmpDir);
        throw new Error(response && response.error ? response.error : "Render returned no manifest");
      }
      if (typeof updateButtons === "function") updateButtons();
      return {manifestPath: response.manifestPath, dir: response.dir || api.path.dirname(response.manifestPath)};
    }).catch(function (error) {
      state.aeRenderBusy = false;
      removeTempDir(api, tmpDir);
      if (typeof updateButtons === "function") updateButtons();
      throw error;
    });
  }

  function sceneMediaSourceArgs(imageManifest) {
    var args;
    if (imageManifest) {
      args = ["--image-manifest", imageManifest];
    } else {
      args = [
        "--input", state.context.sourceInputPath || state.context.sourcePath || state.context.sourceMediaPath,
        "--source-kind", state.context.sourceKind || "movie",
        "--color-space", state.context.sourceColorSpace || "srgb",
        "--width", String(state.context.sourceWidth),
        "--height", String(state.context.sourceHeight),
        "--fps", String(state.context.sourceFrameRate || 25),
        "--frame-count", String(state.context.sourceFrameCount || 0),
        "--sequence-start", String(state.context.sourceSequenceStart || 0)
      ];
      if (elements.ffmpegPath && elements.ffmpegPath.value && elements.ffmpegPath.value.trim()) {
        args.push("--ffmpeg", elements.ffmpegPath.value.trim());
      }
    }
    args.push("--trim-start", String(minFrame()), "--trim-end", String(maxFrame() + 1));
    return args;
  }

  function spawnSceneStep(api, pythonPath, scriptPath, extraArgs, onEvent) {
    return new Promise(function (resolve) {
      var child;
      try {
        child = api.spawn(pythonPath, [scriptPath].concat(extraArgs), {
          cwd: api.path.dirname(scriptPath),
          windowsHide: true,
          env: (function () {
            var environment = {};
            for (var key in api.process.env) environment[key] = api.process.env[key];
            environment.PYTHONUNBUFFERED = "1";
            environment.PYTHONIOENCODING = "utf-8";
            environment.PYTHONUTF8 = "1";
            return environment;
          }())
        });
      } catch (error) {
        resolve({code: -1, spawnError: error.message, stderr: "", cancelled: false});
        return;
      }
      state.process = child;
      if (typeof updateButtons === "function") updateButtons();
      var stdoutBuffer = "", stderr = "", backendError = "", backendErrorCode = "", settled = false;
      if (child.stdout && child.stdout.setEncoding) child.stdout.setEncoding("utf8");
      if (child.stderr && child.stderr.setEncoding) child.stderr.setEncoding("utf8");
      child.stdout.on("data", function (chunk) {
        stdoutBuffer += chunk;
        var lines = stdoutBuffer.split(/\r?\n/);
        stdoutBuffer = lines.pop();
        lines.forEach(function (line) {
          if (!line.trim()) return;
          var event;
          try { event = JSON.parse(line); } catch (parseError) { return; }
          if (event.type === "error") { backendError = event.message; backendErrorCode = event.code || ""; }
          if (event.type === "checkpoint_progress") {
            handleCheckpointProgressEvent(event);
            return;
          }
          if (event.type === "stage" && event.stage === "downloading_checkpoint") {
            setProgress(0, true, true, "", {title: t("overlayCheckpointTitle"), detail: event.message || "", cancelLabel: t("cancelTracking")});
            return;
          }
          if (onEvent) onEvent(event);
        });
      });
      if (child.stderr) child.stderr.on("data", function (chunk) { stderr = (stderr + chunk).slice(-12000); });
      child.on("error", function (error) {
        if (settled) return;
        settled = true;
        state.process = null;
        if (typeof updateButtons === "function") updateButtons();
        resolve({code: -1, spawnError: error.message, stderr: stderr, cancelled: false});
      });
      child.on("close", function (code) {
        if (settled) return;
        settled = true;
        state.process = null;
        if (typeof updateButtons === "function") updateButtons();
        resolve({
          code: code, stderr: stderr, errorMessage: backendError, errorCode: backendErrorCode,
          cancelled: !!state.cancelRequested
        });
      });
    });
  }

  function sceneCutThresholdValue() {
    var map = {sensitive: 0.08, normal: 0.11, strict: 0.12};
    var key = elements.sceneThreshold && elements.sceneThreshold.value ? elements.sceneThreshold.value : "normal";
    return map[key] || 0.11;
  }

  function scenePatchMinScore() {
    var value = elements.patchMinScore ? parseFloat(elements.patchMinScore.value) : 0.85;
    if (!isFinite(value)) value = 0.85;
    return Math.min(0.95, Math.max(0.2, value));
  }

  function runSceneCutScan(api, pythonPath, mediaScript, imageManifest, threshold, onProgress) {
    return spawnSceneStep(api, pythonPath, mediaScript,
      ["scenes", "--threshold", String(threshold)].concat(sceneMediaSourceArgs(imageManifest)),
      function (event) {
        if (event.type === "scenes" && event.cuts) onProgress({cuts: event.cuts, details: event.details || []});
        else if (event.type === "progress" && event.percent !== undefined) onProgress({percent: event.percent});
      }).then(function (res) {
        return {code: res.code, cancelled: res.cancelled, result: res, stderr: res.stderr};
      });
  }

  function runScenePatchMatch(api, pythonPath, mediaScript, outputDir, jobs, threshold, imageManifest) {
    var stamp = Date.now() + "-" + Math.floor(Math.random() * 10000);
    var jobsPath = api.path.join(outputDir, "patch-jobs-" + stamp + ".json");
    var outPath = api.path.join(outputDir, "patch-out-" + stamp + ".json");
    api.fs.writeFileSync(jobsPath, JSON.stringify({threshold: threshold, jobs: jobs}), "utf8");
    var extraArgs = ["match-patch", "--jobs", jobsPath, "--json-out", outPath, "--threshold", String(threshold)]
      .concat(sceneMediaSourceArgs(imageManifest));
    return spawnSceneStep(api, pythonPath, mediaScript, extraArgs, null).then(function (res) {
      var results = [];
      try {
        if (res.code === 0 && api.fs.existsSync(outPath)) {
          results = JSON.parse(api.fs.readFileSync(outPath, "utf8")).results || [];
        }
      } catch (readError) {}
      try { api.fs.unlinkSync(jobsPath); } catch (ignoreA) {}
      try { api.fs.unlinkSync(outPath); } catch (ignoreB) {}
      return {results: results, raw: res};
    });
  }

  var scenePauseContinuation = null;

  function resolveScenePause(choice) {
    if (!state.scenePause) return;
    var manualAnchor = state.scenePause.manualAnchor || null;
    var fn = scenePauseContinuation;
    scenePauseContinuation = null;
    state.scenePause = null;
    if (fn) fn(choice === "cancel" ? "cancel" : (choice === "skip" ? "skip" : "continue"), manualAnchor);
  }

  function runTrackingWithSceneCuts(options) {
    var api = options.api;
    var trackerScript = options.trackerScriptPath;
    var mediaScript = api.path.join(api.path.dirname(trackerScript), "media.py");
    var pythonPath = options.pythonPath;
    var outputDir = options.outputDir;
    var sceneMode = options.sceneMode;
    var frameEngine = options.frameEngine || "ffmpeg";

    var chainGroups = [];
    var seenGroups = {};
    options.selected.forEach(function (p) {
      var g = findGroup(p.groupId);
      if (g && g.enabled !== false && (!g.mode || g.mode === "chain") && !seenGroups[g.id]) {
        seenGroups[g.id] = true;
        chainGroups.push(g);
      }
    });
    if (!chainGroups.length) {
      setMessage("sceneNeedChain", "error");
      if (typeof updateButtons === "function") updateButtons();
      return;
    }

    state.sceneSessionActive = true;
    state.cancelRequested = false;
    state.scenePause = null;
    scenePauseContinuation = null;
    if (elements.video && !elements.video.paused && elements.video.pause) elements.video.pause();

    var trimStartAll = minFrame();
    var trimEndAll = maxFrame() + 1;
    var cuts = [];
    var manifestPath = "";
    var aeDir = "";
    var totalAuto = 0;
    var totalManual = 0;

    function cleanupTemp() {
      if (aeDir) { removeTempDir(api, aeDir); aeDir = ""; manifestPath = ""; }
    }

    function commitGroupTrack(g, gs) {
      if (!gs.pieces.length || !window.AIPT_Multi || !window.AIPT_Multi.assembleCutTrack) return;
      var pins = Object.keys(gs.pinsByFrame).map(function (key) { return gs.pinsByFrame[key]; });
      var assembled = window.AIPT_Multi.assembleCutTrack(trimStartAll, trimEndAll, gs.pieces, pins);
      g.customTrack = {
        start_frame: assembled.start_frame,
        frame_count: assembled.frame_count,
        fps: state.context.sourceFrameRate,
        resolution: [state.context.sourceWidth, state.context.sourceHeight],
        tracks: [{point: 0, positions: assembled.positions, occluded: assembled.occluded, manual: assembled.manual}]
      };
      g.sceneCuts = cuts.slice();
      if (typeof drawOverlay === "function") drawOverlay();
    }

    function finishSession(messageKey, messageType, params) {
      cleanupTemp();
      state.sceneSessionActive = false;
      state.scenePause = null;
      scenePauseContinuation = null;
      state.process = null;
      state.cancelRequested = false;
      setProgress(0, false);
      if (messageKey) setMessage(messageKey, messageType || "", params || {});
      if (typeof updateButtons === "function") updateButtons();
      if (typeof updatePointDisplay === "function") updatePointDisplay();
      if (typeof drawOverlay === "function") drawOverlay();
      if (typeof renderSceneCutChips === "function") renderSceneCutChips();
    }

    function failStep(stepResult) {
      var detail = stepResult.spawnError || stepResult.errorMessage ||
        (typeof compactStderr === "function" ? compactStderr(stepResult.stderr) : stepResult.stderr) || String(stepResult.code);
      finishSession("sceneTrackError", "error", {error: detail});
    }

    function runGroupAt(groupIdx) {
      if (state.cancelRequested) {
        finishSession("cancelled");
        return;
      }
      if (groupIdx >= chainGroups.length) {
        finishSession("sceneCutDone", "success", {cuts: cuts.length, auto: totalAuto, manual: totalManual});
        return;
      }
      var group = chainGroups[groupIdx];
      group.customTrack = null;
      group.manualPositions = {};
      group.partialBackup = null;
      group.smoothedResult = null;
      group.smoothHistory = [];
      group.cutAnchors = [];

      var members = pointsForGroup(group.id).filter(function (p) { return p.enabled; });
      if (!members.length) members = pointsForGroup(group.id);
      if (!members.length) { runGroupAt(groupIdx + 1); return; }
      members.sort(function (a, b) { return a.frame - b.frame; });
      var queryPoint = members[0];
      var startAnchor = {frame: queryPoint.frame, x: queryPoint.x, y: queryPoint.y};

      var directions = state.direction === "backward" ? ["backward"] :
        (state.direction === "forward" ? ["forward"] : ["backward", "forward"]);
      var gs = {pieces: [], pinsByFrame: {}};

      function runPhase(phaseIdx) {
        if (phaseIdx >= directions.length) {
          commitGroupTrack(group, gs);
          runGroupAt(groupIdx + 1);
          return;
        }
        var dir = directions[phaseIdx];
        var intervals = window.AIPT_Multi.planCutIntervals(dir, startAnchor.frame, trimStartAll, trimEndAll, cuts);
        gs.pinsByFrame[String(startAnchor.frame)] = {frame: startAnchor.frame, x: startAnchor.x, y: startAnchor.y, manual: false};

        function runInterval(intervalIdx, anchor) {
          if (state.cancelRequested) {
            commitGroupTrack(group, gs);
            finishSession("cancelled");
            return;
          }
          if (intervalIdx >= intervals.length) { runPhase(phaseIdx + 1); return; }
          var interval = intervals[intervalIdx];
          var aFrame = Math.max(interval.pieceFrom, Math.min(interval.pieceToExclusive - 1, Math.round(anchor.frame)));
          var bTrimStart = dir === "forward" ? aFrame : interval.pieceFrom;
          var bTrimEnd = dir === "forward" ? interval.pieceToExclusive : aFrame + 1;
          if (bTrimEnd <= bTrimStart) { runInterval(intervalIdx + 1, anchor); return; }

          var outJson = api.path.join(outputDir, "cut-track-" + Date.now() + "-" + groupIdx + "-" + phaseIdx + "-" + intervalIdx + ".json");
          var batch = {
            frame: aFrame,
            points: [{x: anchor.x, y: anchor.y}],
            seedPoints: [{x: anchor.x, y: anchor.y}],
            direction: dir,
            trimStart: bTrimStart,
            trimEnd: bTrimEnd,
            imageManifest: manifestPath || null
          };
          var args = trackingArguments(trackerScript, outJson, batch);
          /* trackingArguments already starts with trackerScript; spawnSceneStep prepends scriptPath itself. */
          if (args[0] === trackerScript) args.shift();
          setMessage("sceneCutProgress", "", {current: groupIdx + 1, total: chainGroups.length, seg: intervalIdx + 1, segTotal: intervals.length});
          spawnSceneStep(api, pythonPath, trackerScript, args, function (event) {
            if (event.type === "stage" && event.stage === "initializing") {
              setProgress(0, true, true, "", {title: t("overlayInitTitle"), detail: event.message || "", cancelLabel: t("cancelTracking")});
            } else if (event.type === "progress") {
              var basePct = intervalIdx / intervals.length;
              var span = 1 / Math.max(1, intervals.length);
              var pct = (basePct + span * (Number(event.percent) || 0) / 100) * 100;
              setProgress(pct, true, false, "", {
                title: event.phase === "crop_refine" ? t("overlayCropTitle") : t("overlaySceneTrackTitle"),
                detail: event.phase === "crop_refine" ?
                  t("overlayCropProgressDetail", {percent: Math.round(Number(event.percent) || 0), frame: event.frame}) :
                  t("overlayFrameDetail", {frame: event.frame, current: event.current, total: event.total}),
                cancelLabel: t("cancelTracking")
              });
            }
          }).then(function (step) {
            if (step.cancelled || state.cancelRequested) {
              commitGroupTrack(group, gs);
              finishSession("cancelled");
              return;
            }
            if (step.code !== 0) {
              commitGroupTrack(group, gs);
              failStep(step);
              return;
            }
            var payload;
            try {
              payload = JSON.parse(api.fs.readFileSync(outJson, "utf8"));
              try { api.fs.unlinkSync(outJson); } catch (ignoreUnlink) {}
            } catch (readError) {
              failStep({code: -1, spawnError: readError.message, stderr: ""});
              return;
            }
            if (!payload.tracks || !payload.tracks[0] || !payload.tracks[0].positions || !payload.tracks[0].positions.length) {
              failStep({code: -1, spawnError: t("emptyResult"), stderr: ""});
              return;
            }
            var track = payload.tracks[0];
            var pFrom = Number(payload.start_frame);
            gs.pieces.push({from: pFrom, toExclusive: pFrom + track.positions.length, positions: track.positions, occluded: track.occluded});
            commitGroupTrack(group, gs);

            function proceedNextInterval(nextAnchor, pinManual, recordCutAnchor, isAuto, score) {
              if (pinManual) {
                gs.pinsByFrame[String(nextAnchor.frame)] = {frame: nextAnchor.frame, x: nextAnchor.x, y: nextAnchor.y, manual: true};
              } else {
                gs.pinsByFrame[String(nextAnchor.frame)] = {frame: nextAnchor.frame, x: nextAnchor.x, y: nextAnchor.y, manual: false};
              }
              if (recordCutAnchor) {
                group.cutAnchors.push({frame: nextAnchor.frame, x: nextAnchor.x, y: nextAnchor.y, auto: !!isAuto, score: score !== undefined ? score : null});
                if (isAuto) totalAuto++; else totalManual++;
              }
              runInterval(intervalIdx + 1, nextAnchor);
            }

            if (interval.cutBoundary === null || intervalIdx + 1 >= intervals.length) {
              runInterval(intervalIdx + 1, anchor);
              return;
            }

            var refIdx = interval.refFrame - pFrom;
            var lastPos = (refIdx >= 0 && refIdx < track.positions.length) ? track.positions[refIdx] :
              track.positions[track.positions.length - 1];
            var targetFrame = interval.nextAnchorFrame;

            function enterPause(matchScore, matchDetail) {
              var displayFrame = interval.cutBoundary - trimStartAll;
              setCurrentFrameSafe(targetFrame);
              if (typeof setProgress === "function") setProgress(0, false);
              var pauseThreshold = scenePatchMinScore();
              setMessage(sceneMode === "auto" ? "scenePausedAutoFailed" : "scenePausedAtCut",
                sceneMode === "auto" ? "error" : "", {
                  frame: displayFrame,
                  score: matchScore !== undefined && matchScore !== null ? matchScore : 0,
                  pct: Math.round((Number(matchScore) || 0) * 100),
                  threshold: Math.round(pauseThreshold * 100)
                });
              var capturedGroup = group;
              scenePauseContinuation = function (choice, manualAnchor) {
                if (choice === "cancel") {
                  commitGroupTrack(capturedGroup, gs);
                  finishSession("sceneCutPartialKept");
                  return;
                }
                if (choice === "continue" && manualAnchor) {
                  proceedNextInterval(manualAnchor, true, true, false, null);
                } else if (choice === "continue") {
                  proceedNextInterval({frame: targetFrame, x: lastPos[0], y: lastPos[1]}, false, true, true, matchScore);
                } else {
                  proceedNextInterval({frame: targetFrame, x: lastPos[0], y: lastPos[1]}, false, false, false, null);
                }
              };
              state.scenePause = {
                groupId: capturedGroup.id, groupName: capturedGroup.name,
                cutFrame: interval.cutBoundary, targetFrame: targetFrame,
                score: matchScore, matchThreshold: pauseThreshold,
                matchReason: (matchDetail && matchDetail.reason) || "",
                autoFailed: sceneMode === "auto",
                manualAnchor: null
              };
              if (typeof updateButtons === "function") updateButtons();
            }

            if (sceneMode === "auto") {
              setMessage("sceneMatchPatching", "", {frame: interval.cutBoundary - trimStartAll});
              setProgress((intervalIdx / Math.max(1, intervals.length)) * 100, true, true, "", {
                title: t("overlayScenePatchTitle"),
                detail: "",
                cancelLabel: t("cancelTracking")
              });
              runScenePatchMatch(api, pythonPath, mediaScript, outputDir, [{
                key: group.id, groupId: group.id,
                refFrame: interval.refFrame, targetFrame: targetFrame,
                x: lastPos[0], y: lastPos[1], patchSize: 0
              }], scenePatchMinScore(), manifestPath || null).then(function (matchRes) {
                if (matchRes.raw.cancelled || state.cancelRequested) {
                  commitGroupTrack(group, gs);
                  finishSession("cancelled");
                  return;
                }
                var r = matchRes.results && matchRes.results[0];
                if (r && r.ok) {
                  proceedNextInterval({frame: targetFrame, x: r.x, y: r.y}, true, true, true, r.score);
                } else {
                  enterPause(r && r.score !== undefined ? r.score : 0, r);
                }
              });
              return;
            }
            enterPause(null);
          });
        }

        runInterval(0, startAnchor);
      }

      runPhase(0);
    }

    function setCurrentFrameSafe(frame) {
      if (typeof setCurrentFrame === "function") setCurrentFrame(frame, true);
      else state.currentFrame = frame;
    }

    function startAfterPrep() {
      if (state.cancelRequested) { finishSession("cancelled"); return; }
      setProgress(0, true, true, "", {title: t("overlaySceneScanTitle"), detail: "", cancelLabel: t("cancelTracking")});
      setMessage("sceneScanning");
      state.sceneScanning = true;
      if (typeof renderSceneCutChips === "function") renderSceneCutChips();
      var eventScenes = null;
      runSceneCutScan(api, pythonPath, mediaScript, manifestPath || null, sceneCutThresholdValue(), function (payload) {
        if (payload.cuts) eventScenes = payload;
        else if (payload.percent !== undefined) setProgress(Math.min(99, payload.percent) * 0.1, true, false, "", {title: t("overlaySceneScanTitle"), cancelLabel: t("cancelTracking")});
      }).then(function (scanRes) {
        state.sceneScanning = false;
        if (scanRes.cancelled || state.cancelRequested || state.sceneMode === "off") { finishSession("cancelled"); return; }
        if (scanRes.code !== 0) { failStep(scanRes.result); return; }
        cuts = eventScenes && eventScenes.cuts ? eventScenes.cuts : [];
        state.detectedCuts = cuts.slice();
        state.sceneScanDoneOnce = true;
        if (typeof renderSceneCutChips === "function") renderSceneCutChips();
        setProgress(0, true, true, "", {title: t("overlayTrackingTitle"), cancelLabel: t("cancelTracking")});
        runGroupAt(0);
      });
    }

    if (frameEngine === "ae") {
      prepareAERenderedFrames(api).then(function (rendered) {
        manifestPath = rendered.manifestPath;
        aeDir = rendered.dir || api.path.dirname(manifestPath);
        startAfterPrep();
      }).catch(function (error) {
        cleanupTemp();
        state.sceneSessionActive = false;
        finishSession("aeRenderFailed", "error", {error: error && error.message ? error.message : String(error)});
      });
    } else {
      startAfterPrep();
    }
  }

  function runSceneScanOnly() {
    if (state.sceneMode === "off" || (elements.sceneMode && elements.sceneMode.value === "off")) return;
    if (state.process || state.sceneSessionActive || state.scenePause || state.aeRenderBusy || !state.context) return;
    var api = getNode();
    if (!api) { setMessage("nodeUnavailable", "error"); return; }
    var backend = resolveBackend(api);
    if (!backend.scriptPath) { setMessage("backendMissing", "error", {paths: (backend.attempts || []).join(" | ")}); return; }
    state.extensionPath = backend.root;
    var mediaScript = api.path.join(api.path.dirname(backend.scriptPath), "media.py");
    var pythonPath = resolvePython(api);
    var eventScenes = null;
    state.sceneScanning = true;
    state.cancelRequested = false;
    setMessage("sceneScanning");
    setProgress(0, true, true, "", {title: t("overlaySceneScanTitle"), cancelLabel: t("cancelTracking")});
    updateButtons();
    if (typeof renderSceneCutChips === "function") renderSceneCutChips();
    runSceneCutScan(api, pythonPath, mediaScript, null, sceneCutThresholdValue(), function (payload) {
      if (payload.cuts) eventScenes = payload;
      else if (payload.percent !== undefined) setProgress(payload.percent, true, false, "", {title: t("overlaySceneScanTitle"), cancelLabel: t("cancelTracking")});
    }).then(function (scanRes) {
      state.sceneScanning = false;
      state.cancelRequested = false;
      setProgress(0, false);
      if (scanRes.cancelled) {
        setMessage(state.sceneMode === "off" ? "sceneModeDisabledHint" : "cancelled");
      } else if (scanRes.code !== 0) {
        var detail = scanRes.result.spawnError || scanRes.result.errorMessage || scanRes.stderr || String(scanRes.code);
        setRawMessage(detail, "error");
      } else {
        state.detectedCuts = eventScenes && eventScenes.cuts ? eventScenes.cuts.slice() : [];
        state.sceneScanDoneOnce = true;
        setMessage(state.detectedCuts.length ? "sceneScanDone" : "sceneScanNone", "success", {count: state.detectedCuts.length});
      }
      updateButtons();
      drawOverlay();
      if (typeof renderSceneCutChips === "function") renderSceneCutChips();
    });
  }

  function runTracking(pointIds, partialOptions) {
    if (state.updateProcess || state.previewProcess || state.probeProcess) return;
    if (state.aeRenderBusy) return;
    if (state.scenePause && !state.process) {
      resolveScenePause("cancel");
      return;
    }
    if (state.process) {
      state.cancelRequested = true;
      state.process.kill();
      setMessage("stopping");
      return;
    }
    var partialMode = !!(partialOptions && (partialOptions.side === "forward" || partialOptions.side === "backward") &&
      typeof partialOptions.anchorFrame === "number");
    var selected = partialMode ? trackablePoints([partialOptions.pointId]) :
      trackablePoints(Array.isArray(pointIds) ? pointIds : null);
    if (!state.context || !selected.length) {
      setMessage("noTrackablePoints", "error");
      return;
    }
    var rangeSpan = partialMode
      ? (partialOptions.side === "forward" ? (maxFrame() - Math.round(partialOptions.anchorFrame) + 1) : (Math.round(partialOptions.anchorFrame) - minFrame() + 1))
      : (maxFrame() - minFrame() + 1);
    if (rangeSpan < 2) {
      setMessage("trackRangeTooShort", "error");
      setProgress(0, false);
      updateButtons();
      return;
    }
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
    var pythonPath = resolvePython(api);
    var engineSetting = (elements.frameEngine && elements.frameEngine.value) || state.frameEngine || "ffmpeg";
    var sceneSetting = (elements.sceneMode && elements.sceneMode.value) || state.sceneMode || "off";
    if (!partialMode && (sceneSetting === "auto" || sceneSetting === "pause")) {
      if (!elements.video.paused) elements.video.pause();
      state.adjustPointId = null;
      runTrackingWithSceneCuts({
        api: api, trackerScriptPath: scriptPath, pythonPath: pythonPath, outputDir: outputDir,
        selected: selected, sceneMode: sceneSetting, frameEngine: engineSetting
      });
      return;
    }

    var aeTempDir = "";
    function cleanupAETemp() {
      if (aeTempDir) { removeTempDir(api, aeTempDir); aeTempDir = ""; }
    }
    var batches;
    var partialAnchor = 0;
    var partialGroup = partialMode && partialOptions.groupId ? findGroup(partialOptions.groupId) : null;
    var partialBaseResult = null;
    var partialManualMap = {};
    if (partialMode) {
      var partialPoint = selected[0];
      partialAnchor = Math.round(partialOptions.anchorFrame);
      var seedPosition = null;
      if (partialGroup && (!partialGroup.mode || partialGroup.mode === "chain")) {
        partialBaseResult = window.AIPT_Multi.buildGroupResult(partialGroup, state.points);
        partialGroupBaseTrackManual(partialBaseResult, partialManualMap);
        membersForProtection(partialGroup).forEach(function (member) { partialManualMap[member.frame] = true; });
        var memberKeys = Object.keys(partialGroup.manualPositions || {});
        memberKeys.forEach(function (key) { partialManualMap[Math.round(Number(key))] = true; });
        var manualAtAnchor = partialGroup.manualPositions && partialGroup.manualPositions[partialAnchor];
        if (manualAtAnchor) {
          seedPosition = manualAtAnchor;
        } else if (partialBaseResult) {
          var baseIdx = window.AIPT_Multi.positionIndex(partialBaseResult, partialAnchor);
          var baseTrack = partialBaseResult.tracks[0];
          if (baseIdx >= 0 && baseTrack.positions[baseIdx]) seedPosition = baseTrack.positions[baseIdx];
        }
      }
      if (!seedPosition) {
        var existingIndex = window.AIPT_Multi.positionIndex(partialPoint.result, partialAnchor);
        var existingTrack = partialPoint.result && partialPoint.result.tracks ? partialPoint.result.tracks[0] : null;
        seedPosition = existingIndex >= 0 && existingTrack && existingTrack.positions[existingIndex] ?
          existingTrack.positions[existingIndex] : [partialPoint.x, partialPoint.y];
      }
      var batchItem = {
        frame: partialAnchor,
        points: [partialPoint],
        seedPoints: [{x: Number(seedPosition[0]), y: Number(seedPosition[1])}],
        direction: partialOptions.side,
        trimStart: partialOptions.side === "forward" ? partialAnchor : minFrame(),
        trimEnd: partialOptions.side === "forward" ? maxFrame() + 1 : partialAnchor + 1,
        anchorFrame: partialAnchor,
        partialSide: partialOptions.side
      };
      if (partialGroup && (!partialGroup.mode || partialGroup.mode === "chain")) batchItem.targetGroup = partialGroup;
      if (partialGroup) {
        partialGroup.smoothedResult = null;
        partialGroup.smoothHistory = [];
      }
      batches = [batchItem];
    } else {
      state.groups.forEach(function (group) {
        if (!group.mode || group.mode === "chain") group.manualPositions = {};
        group.customTrack = null;
        group.partialBackup = null;
        group.smoothedResult = null;
        group.smoothHistory = [];
      });
      var batchesByFrame = {};
      var chainGroups = {};
      var chainPointIds = {};
      selected.forEach(function (point) {
        var group = findGroup(point.groupId);
        if (group && (!group.mode || group.mode === "chain")) {
          if (!chainGroups[group.id]) chainGroups[group.id] = [];
          chainGroups[group.id].push(point);
        }
      });
      batches = [];
      Object.keys(chainGroups).forEach(function (groupId) {
        var group = findGroup(groupId);
        var groupPoints = chainGroups[groupId];
        if (groupPoints.length < 2 || (group.mode || "chain") !== "chain") return;
        var segments = window.AIPT_Multi.buildChainSegments(group, state.points, minFrame(), maxFrame());
        segments.forEach(function (segment) {
          chainPointIds[segment.point.id] = true;
          batches.push({
            frame: segment.frame,
            points: [segment.point],
            seedPoints: [{x: segment.seedX, y: segment.seedY}],
            direction: segment.direction || state.direction,
            trimStart: segment.trimStart,
            trimEnd: segment.trimEnd,
            isChain: true
          });
        });
      });
      selected.forEach(function (point) {
        if (chainPointIds[point.id]) return;
        var key = String(point.frame);
        if (!batchesByFrame[key]) batchesByFrame[key] = {frame: point.frame, points: []};
        batchesByFrame[key].points.push(point);
      });
      Object.keys(batchesByFrame).forEach(function (key) { batches.push(batchesByFrame[key]); });
      batches.sort(function (a, b) { return a.frame - b.frame; });
    }
    var rangeBaseIn = state.context && typeof state.context.sourceTrimInFrame === "number" ? state.context.sourceTrimInFrame : 0;
    for (var bvi = 0; bvi < batches.length; bvi++) {
      var vb = batches[bvi];
      var vbStart = vb.trimStart !== undefined ? vb.trimStart : minFrame();
      var vbEndEx = vb.trimEnd !== undefined ? vb.trimEnd : maxFrame() + 1;
      if (vbEndEx - vbStart < 2) {
        setMessage("trackRangeTooShort", "error");
        updateButtons();
        return;
      }
      if (vb.frame < vbStart || vb.frame >= vbEndEx) {
        setMessage("pointOutsideTrackRange", "error", {
          frame: Math.round(vb.frame - rangeBaseIn), start: Math.round(minFrame() - rangeBaseIn), end: Math.round(maxFrame() - rangeBaseIn)
        });
        updateButtons();
        return;
      }
    }
    var uniqueGroups = {};
    selected.forEach(function (point) { uniqueGroups[point.groupId] = true; });
    var objectCount = Object.keys(uniqueGroups).length;
    var completedPoints = 0;
    var totalEstimatedFrames = batches.reduce(function (sum, item) { return sum + estimateBatchFrames(item); }, 0);
    var cropRefineEnabled = !!(elements.cropRefineCheckbox && elements.cropRefineCheckbox.checked);
    var totalWorkFrames = totalEstimatedFrames * (cropRefineEnabled ? 2 : 1);
    var completedEstimatedFrames = 0;
    var etaTracker = window.AIPT_Multi && window.AIPT_Multi.createEtaTracker ? window.AIPT_Multi.createEtaTracker() : null;

    if (!elements.video.paused) elements.video.pause();
    state.adjustPointId = partialMode ? selected[0].id : null;
    state.cancelRequested = false;
    setProgress(0, true, true, "", {title: t("overlayInitTitle"), detail: "", cancelLabel: t("cancelTracking")});
    updateButtons();

    function finishFailure(messageKey, errorText) {
      cleanupAETemp();
      state.process = null;
      state.cancelRequested = false;
      setProgress(0, false);
      if (messageKey) setMessage(messageKey, "error", {error: errorText, code: errorText});
      else setRawMessage(errorText, "error");
      updateButtons();
    }

    function runBatch(batchIndex) {
      if (state.cancelRequested) return;
      var batch = batches[batchIndex];
      var outputPath = api.path.join(outputDir, "track-" + Date.now() + "-" + batchIndex + ".json");
      var args = trackingArguments(scriptPath, outputPath, batch);
      setProgress((batchIndex / batches.length) * 100, true, true, "", {
        title: t("overlayInitTitle"),
        detail: t("trackingGroup", {current: batchIndex + 1, total: batches.length, count: batch.points.length}),
        cancelLabel: t("cancelTracking")
      });
      if (batch.isChain) setMessage("chainSegmentProgress", "", {current: batchIndex + 1, total: batches.length});
      else setMessage("trackingGroup", "", {current: batchIndex + 1, total: batches.length, count: batch.points.length});

      var child;
      var batchPhase = "main";
      try {
        child = api.spawn(pythonPath, args, {
          cwd: api.path.dirname(scriptPath),
          windowsHide: true,
          env: (function () {
            var environment = {};
            for (var key in api.process.env) environment[key] = api.process.env[key];
            environment.PYTHONUNBUFFERED = "1";
            environment.PYTHONIOENCODING = "utf-8";
            environment.PYTHONUTF8 = "1";
            return environment;
          }())
        });
      } catch (error) {
        finishFailure("pythonLaunchError", error.message);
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
          if (event.type === "checkpoint_progress") {
            handleCheckpointProgressEvent(event);
          } else if (event.type === "video") {
            setProgress(0, true, true, "", {title: t("overlayInitTitle"), detail: event.message || "", cancelLabel: t("cancelTracking")});
            setMessage("videoPrepared");
          } else if (event.type === "stage") {
            if (event.stage === "crop_refine") batchPhase = "crop_refine";
            if (event.stage === "downloading_checkpoint") {
              setProgress(0, true, true, "", {title: t("overlayCheckpointTitle"), detail: event.message || "", cancelLabel: t("cancelTracking")});
            } else {
              var stageBarPct = event.stage === "crop_refine" && cropRefineEnabled ?
                ((batchIndex + 0.5) / batches.length) * 100 : ((batchIndex / batches.length) * 100);
              setProgress(stageBarPct, true, event.stage === "initializing", "", {
                title: event.stage === "initializing" ? t("overlayInitTitle") : (event.stage === "crop_refine" ? t("overlayCropTitle") : t("overlayTrackingTitle")),
                detail: event.message || "",
                cancelLabel: t("cancelTracking")
              });
            }
            setRawMessage(event.message);
          } else if (event.type === "progress") {
            var batchEst = estimateBatchFrames(batch);
            var view = buildTrackingProgressState(event, {
              batchIndex: batchIndex, batchCount: batches.length, batchEst: batchEst,
              completedEstimatedFrames: completedEstimatedFrames, totalWorkFrames: totalWorkFrames,
              totalEstimatedFrames: totalEstimatedFrames, cropRefineEnabled: cropRefineEnabled,
              phase: batchPhase, partialMode: partialMode
            });
            batchPhase = view.phase;
            var fraction = view.fraction;
            var etaSec = window.AIPT_Multi && window.AIPT_Multi.updateEtaTracker ? window.AIPT_Multi.updateEtaTracker(etaTracker, fraction, Date.now()) : null;
            var etaText = fraction > 0.002 ? (etaSec === null ? t("etaEstimating") : t("etaRemaining", {time: formatEtaTime(etaSec)})) : "";
            setProgress(view.overall, true, false, etaText, {
              title: view.title,
              detail: view.detail,
              cancelLabel: t("cancelTracking")
            });
            setMessage(view.msgKey, "", view.msgParams);
          } else if (event.type === "log") {
            setRawMessage(event.message);
          } else if (event.type === "error") {
            backendError = event.message;
            backendErrorCode = event.code || "";
          }
        });
      });
      child.stderr.on("data", function (chunk) { stderr = (stderr + chunk).slice(-12000); });
      child.on("error", function (error) {
        if (settled) return;
        settled = true;
        finishFailure("pythonNotStarted", error.message);
      });
      child.on("close", function (code) {
        if (settled) return;
        settled = true;
        state.process = null;
        if (state.cancelRequested) {
          cleanupAETemp();
          state.cancelRequested = false;
          setProgress(0, false);
          setMessage("cancelled");
          updateButtons();
          return;
        }
        if (code !== 0) {
          if (backendErrorCode === "dependencies_missing") finishFailure("dependenciesMissing", "");
          else finishFailure(backendError ? null : "pythonExitCode", backendError || compactStderr(stderr) || String(code));
          return;
        }
        try {
          var payload = JSON.parse(api.fs.readFileSync(outputPath, "utf8"));
          if (!payload.tracks || payload.tracks.length < batch.points.length) throw new Error(t("emptyResult"));
          var mergedResults = [];
          var groupMerged = null;
          for (var i = 0; i < batch.points.length; i++) {
            var positions = payload.tracks[i].positions;
            if (!positions || !positions.length) throw new Error(t("emptyResult"));
            if (partialMode) {
              if (batch.targetGroup) {
                groupMerged = window.AIPT_Multi.mergePartialTrack(
                  partialBaseResult, partialManualMap, payload, i, batch.anchorFrame, batch.partialSide
                );
              } else {
                groupMerged = null;
              }
              var merged = groupMerged || window.AIPT_Multi.mergePartialTrack(
                batch.points[i].result, batch.points[i].manualFrames, payload, i, batch.anchorFrame, batch.partialSide
              );
              if (!merged) throw new Error(t("emptyResult"));
              mergedResults.push(merged);
            }
          }
          for (var j = 0; j < batch.points.length; j++) {
            if (partialMode) {
              if (batch.targetGroup) {
                var targetGroup = batch.targetGroup;
                if (!targetGroup.partialBackup) {
                  targetGroup.partialBackup = {
                    hadCustom: !!targetGroup.customTrack,
                    customTrack: targetGroup.customTrack ? JSON.parse(JSON.stringify(targetGroup.customTrack)) : null
                  };
                }
                targetGroup.customTrack = mergedResults[j].result;
              } else {
                var targetPoint = batch.points[j];
                if (!targetPoint.partialBackup) {
                  targetPoint.partialBackup = {
                    result: targetPoint.result ? JSON.parse(JSON.stringify(targetPoint.result)) : null,
                    manualFrames: JSON.parse(JSON.stringify(targetPoint.manualFrames || {}))
                  };
                }
                targetPoint.result = mergedResults[j].result;
                targetPoint.manualFrames = mergedResults[j].manualFrames;
              }
            } else {
              batch.points[j].partialBackup = null;
              batch.points[j].result = window.AIPT_Multi.makePointResult(payload, payload.tracks[j], j);
              batch.points[j].manualFrames = {};
            }
          }
          completedPoints += batch.points.length;
          completedEstimatedFrames += estimateBatchFrames(batch);
          updateButtons();
          drawOverlay();
        } catch (error) {
          finishFailure("resultReadError", error.message);
          return;
        }
        if (batchIndex + 1 < batches.length) {
          setTimeout(function () { runBatch(batchIndex + 1); }, 40);
        } else {
          cleanupAETemp();
          setProgress(100, true, false, "");
          if (partialMode) {
            setMessage("partialTrackComplete", "success");
          } else {
            setMessage("trackingMultipleComplete", "success", {objects: objectCount, points: completedPoints});
          }
          updateButtons();
          drawOverlay();
          if (partialMode && typeof updatePointDisplay === "function") updatePointDisplay();
        }
      });
    }

    if (engineSetting === "ae") {
      setProgress(0, true, true, "");
      prepareAERenderedFrames(api).then(function (rendered) {
        aeTempDir = rendered.dir || api.path.dirname(rendered.manifestPath);
        batches.forEach(function (item) { item.imageManifest = rendered.manifestPath; });
        totalEstimatedFrames = batches.reduce(function (sum, item) { return sum + estimateBatchFrames(item); }, 0);
        totalWorkFrames = totalEstimatedFrames * (cropRefineEnabled ? 2 : 1);
        setProgress(0, true, true, "");
        runBatch(0);
      }).catch(function (error) {
        cleanupAETemp();
        finishFailure("aeRenderFailed", error && error.message ? error.message : String(error));
      });
      return;
    }
    runBatch(0);
  }

  function runPartialTrack(side) {
    if (state.process || state.updateProcess || state.previewProcess) return;
    var point = findPoint(state.adjustPointId);
    if (!point || (side !== "forward" && side !== "backward")) return;
    var group = findGroup(point.groupId);
    var options = {pointId: point.id, anchorFrame: state.currentFrame, side: side};
    if (group && (!group.mode || group.mode === "chain")) {
      var enabledCount = pointsForGroup(group.id).filter(function (p) { return p.enabled; }).length;
      if (enabledCount > 1 || group.customTrack) options.groupId = group.id;
    }
    runTracking([point.id], options);
  }

  function undoPartialTrack() {
    if (state.process || state.updateProcess || state.previewProcess) return;
    var point = findPoint(state.adjustPointId);
    if (!point) return;
    var group = findGroup(point.groupId);
    if (group && group.partialBackup) {
      group.customTrack = group.partialBackup.hadCustom ? group.partialBackup.customTrack : null;
      group.partialBackup = null;
    } else if (point.partialBackup) {
      point.result = point.partialBackup.result;
      point.manualFrames = point.partialBackup.manualFrames || {};
      point.partialBackup = null;
    } else {
      return;
    }
    setMessage("partialUndoDone", "success");
    updatePointDisplay();
    updateButtons();
    drawOverlay();
  }

  function partialGroupBaseTrackManual(result, manualMap) {
    if (!result || !result.tracks || !result.tracks[0]) return false;
    var track = result.tracks[0];
    var start = Number(result.start_frame) || 0;
    for (var i = 0; i < (track.manual || []).length; i++) if (track.manual[i]) manualMap[start + i] = true;
    return true;
  }

  function membersForProtection(group) {
    return pointsForGroup(group.id).filter(function (point) { return point.enabled; });
  }

  function applySmoothToGroups() {
    if (state.process || state.updateProcess) return;
    var opts = readSmoothOptions();
    if (!opts.position && !opts.rotation && !opts.scale) {
      opts.position = true;
      if (elements.smoothPosition) elements.smoothPosition.checked = true;
    }
    var groups = state.groups.filter(function (group) {
      return group.enabled && !!window.AIPT_Multi.buildGroupResult(group, state.points);
    });
    if (!groups.length) {
      setMessage("smoothNoResults", "error");
      return;
    }
    var count = 0;
    groups.forEach(function (group) {
      if (window.AIPT_Multi.smoothGroupTrack(group, state.points, opts)) count++;
    });
    if (count) {
      updatePointDisplay();
      updateSmoothButtons();
      drawOverlay();
      setMessage("smoothDone", "success", {count: count});
    }
  }

  function undoSmoothForGroups() {
    if (state.process || state.updateProcess) return;
    var count = 0;
    state.groups.forEach(function (group) {
      if (window.AIPT_Multi.undoSmoothGroup(group)) count++;
    });
    if (count) {
      updatePointDisplay();
      updateSmoothButtons();
      drawOverlay();
      setMessage("smoothUndone", "success", {count: count});
    }
  }

  function readSmoothOptions() {
    return {
      radius: elements.smoothRadius ? Math.min(30, Math.max(1, Number(elements.smoothRadius.value) || 5)) : 5,
      position: elements.smoothPosition ? !!elements.smoothPosition.checked : true,
      rotation: elements.smoothRotation ? !!elements.smoothRotation.checked : false,
      scale: elements.smoothScale ? !!elements.smoothScale.checked : false,
      includeStart: elements.smoothIncludeStart ? !!elements.smoothIncludeStart.checked : false
    };
  }

  function updateSmoothButtons() {
    if (!elements.smoothApplyButton || !elements.smoothUndoButton) return;
    var busy = !!(state.process || state.updateProcess);
    var hasResults = state.groups.some(function (group) {
      return group.enabled && !!window.AIPT_Multi.buildGroupResult(group, state.points);
    });
    elements.smoothApplyButton.disabled = busy || !hasResults;
    elements.smoothUndoButton.disabled = busy || !state.groups.some(function (group) {
      return group.smoothHistory && group.smoothHistory.length;
    });
  }

  function importTracksFromHost() {
    if (state.importTrackBusy || state.process || state.updateProcess || !state.context) return;
    state.importTrackBusy = true;
    updateButtons();
    setMessage("importTrackBusy");
    var call = "AIPT_importTracksFromSelectedLayers(" + JSON.stringify(JSON.stringify(state.context)) + "," + JSON.stringify(state.language) + ");";
    evalHost(call).then(function (response) {
      state.importTrackBusy = false;
      if (!response || !response.ok) throw new Error((response && response.error) || "Import failed");
      var items = response.layers || [];
      if (!items.length) {
        setMessage("importTrackEmpty", "error");
        updateButtons();
        return;
      }
      state.adjustPointId = null;
      state.addTargetGroupId = null;
      state.groupSelection = [];
      var firstGroupId = null;
      var totalFrames = 0;
      var createdCount = 0;
      items.forEach(function (item) {
        if (!item.positions || !item.positions.length) return;
        var groupId = "g" + (state.nextGroupId++);
        var pointId = "p" + (state.nextPointId++);
        var objectNumber = nextObjectNumber();
        var color = colorForAELabel(item.label) || nextColor();
        var start = Number(item.start_frame) || 0;
        var end = start + item.positions.length - 1;
        var anchorFrame = (state.currentFrame >= start && state.currentFrame <= end) ? state.currentFrame : start;
        var anchorPos = item.positions[anchorFrame - start] || item.positions[0];
        var occluded = item.occluded || item.positions.map(function () { return false; });
        var manual = item.positions.map(function () { return false; });
        var pointResult = {
          start_frame: start,
          fps: Number(item.fps) || state.context.sourceFrameRate,
          resolution: [state.context.sourceWidth, state.context.sourceHeight],
          tracks: [{point: 0, positions: item.positions, occluded: occluded, manual: manual}]
        };
        var group = {
          id: groupId, number: objectNumber, name: item.name || t("objectName", {number: objectNumber}),
          color: color, label: item.label || colorLabel(color), enabled: true, pathVisible: true,
          mode: "chain", referenceFrame: anchorFrame, whenHidden: "model",
          transform: {position: true, rotation: false, scale: false}, manualPositions: {}
        };
        var point = {
          id: pointId, groupId: groupId, color: color, x: anchorPos[0], y: anchorPos[1],
          frame: anchorFrame, enabled: true, result: pointResult, manualFrames: {}
        };
        state.groups.push(group);
        state.points.push(point);
        state.groupSelection.push(groupId);
        if (!firstGroupId) firstGroupId = groupId;
        totalFrames += item.positions.length;
        createdCount++;
      });
      if (!createdCount) {
        setMessage("importTrackEmpty", "error");
        updateButtons();
        return;
      }
      state.activeGroupId = firstGroupId || state.activeGroupId;
      state.patchRequestedReferenceKey = "";
      updatePointDisplay();
      updatePointModeHint();
      updateButtons();
      updateTimeUI();
      drawOverlay();
      if (state.patchLargeOpen) {
        updatePatchControls();
        drawCurrentPatch();
      }
      if (response.skippedCount) {
        setMessage("importTrackDoneSkipped", "success", {count: createdCount, skipped: response.skippedCount});
      } else {
        setMessage("importTrackDone", "success", {count: createdCount, frames: totalFrames});
      }
    }).catch(function (error) {
      state.importTrackBusy = false;
      setRawMessage(error.message, "error");
      updateButtons();
    });
  }

  function applyToNull() {
    if (state.process || state.updateProcess || !state.context) return;
    var offsetX = readOffsetValue(elements.nullOffsetX);
    var offsetY = readOffsetValue(elements.nullOffsetY);
    var items = [];
    state.groups.forEach(function (group) {
      if (!group.enabled) return;
      var result = window.AIPT_Multi.buildGroupResult(group, state.points);
      if (result) {
        var transformOptions = group.transform || {position: true};
        var props = group.mode === "transform" || group.mode === "twoPoint" ? {
          position: transformOptions.position !== false,
          rotation: !!transformOptions.rotation,
          scale: !!transformOptions.scale
        } : {position: true, rotation: false, scale: false};
        for (var mrK in (group.manualRotations || {})) {
          if (Object.prototype.hasOwnProperty.call(group.manualRotations, mrK)) { props.rotation = true; break; }
        }
        for (var msK in (group.manualScales || {})) {
          if (Object.prototype.hasOwnProperty.call(group.manualScales, msK)) { props.scale = true; break; }
        }
        props.hiddenMode = group.whenHidden || "model";
        props.opacity = !!group.writeOpacity;
        items.push({name: group.name, label: (group.color && typeof colorLabel === "function") ? colorLabel(group.color) : (group.label || 8), result: result, props: props, offsetX: offsetX, offsetY: offsetY});
      }
    });
    if (!items.length) {
      setMessage("applyNoResults", "error");
      return;
    }
    elements.applyButton.disabled = true;
    setMessage("applying");
    var call = "AIPT_applyTracksToNulls(" + JSON.stringify(JSON.stringify(state.context)) + "," +
      JSON.stringify(JSON.stringify(items)) + "," + JSON.stringify(state.language) + ");";
    evalHost(call).then(function (response) {
      if (!response.ok) throw new Error(response.error);
      setMessage(response.occludedFrames ? "nullsCompleteOccluded" : "nullsComplete", "success", {
        count: response.nullCount || 1,
        keyframes: response.keyframes || 0,
        occluded: response.occludedFrames || 0
      });
      updateButtons();
    }).catch(function (error) {
      setRawMessage(error.message, "error");
      updateButtons();
    });
  }

  function readOffsetValue(element) {
    if (!element || element.value === "" || element.value === undefined) return 0;
    var value = Number(String(element.value).replace(",", "."));
    return isFinite(value) ? value : 0;
  }

  function loadSettings() {
    elements.pythonPath.value = localStorage.getItem("aipt.pythonPath") || "";
    elements.checkpointPath.value = localStorage.getItem("aipt.checkpointPath") || "";
    elements.ffmpegPath.value = localStorage.getItem("aipt.ffmpegPath") || "";
    var savedResolution = localStorage.getItem("aipt.resolution");
    elements.resolution.value = savedResolution === "256" ? "256" : "512";
    elements.device.value = localStorage.getItem("aipt.device") || "auto";
    if (elements.frameEngine) {
      var savedEngine = localStorage.getItem("aipt.frameEngine") || "ffmpeg";
      elements.frameEngine.value = savedEngine === "ae" ? "ae" : "ffmpeg";
      state.frameEngine = elements.frameEngine.value;
    }
    if (elements.sceneMode) {
      var savedSceneMode = localStorage.getItem("aipt.sceneMode") || "off";
      elements.sceneMode.value = (savedSceneMode === "auto" || savedSceneMode === "pause") ? savedSceneMode : "off";
      state.sceneMode = elements.sceneMode.value;
    }
    if (elements.sceneThreshold) {
      var savedSceneThresh = localStorage.getItem("aipt.sceneThreshold") || "normal";
      elements.sceneThreshold.value = ["sensitive", "normal", "strict"].indexOf(savedSceneThresh) !== -1 ? savedSceneThresh : "normal";
    }
    if (elements.patchMinScore) {
      var savedPatchScore = parseFloat(localStorage.getItem("aipt.patchMinScore.v2") || "0.85");
      elements.patchMinScore.value = isFinite(savedPatchScore) ? String(Math.min(0.95, Math.max(0.2, savedPatchScore))) : "0.85";
    }
    if (elements.smoothStartCheckbox) {
      elements.smoothStartCheckbox.checked = localStorage.getItem("aipt.smoothStart") !== "0";
    }
    if (elements.driftSensitivity) {
      var savedDrift = localStorage.getItem("aipt.driftSensitivity") || "medium";
      elements.driftSensitivity.value = ["off", "low", "medium", "high"].indexOf(savedDrift) !== -1 ? savedDrift : "medium";
    }
    if (elements.cropRefineCheckbox) {
      elements.cropRefineCheckbox.checked = localStorage.getItem("aipt.cropRefine") === "1";
    }
    var savedOvAlpha = parseFloat(localStorage.getItem("aipt.overlayOpacity") || "1");
    var savedOvScale = parseFloat(localStorage.getItem("aipt.overlayLineScale") || "1");
    state.overlayOpacity = isFinite(savedOvAlpha) ? Math.min(1, Math.max(0.15, savedOvAlpha)) : 1;
    state.overlayLineScale = isFinite(savedOvScale) ? Math.min(3, Math.max(0.5, savedOvScale)) : 1;
    var savedPatchOpacity = parseFloat(localStorage.getItem("aipt.patchOpacity") || "0.5");
    var savedPatchMode = localStorage.getItem("aipt.patchMode");
    state.patchMode = savedPatchMode === "overlay" || savedPatchMode === "diff" ? savedPatchMode : "side";
    state.patchOpacity = isFinite(savedPatchOpacity) ? Math.min(1, Math.max(0.1, savedPatchOpacity)) : 0.5;
    var savedDiffGain = parseFloat(localStorage.getItem("aipt.patchDiffGain") || "3");
    state.patchDiffGain = isFinite(savedDiffGain) ? Math.min(10, Math.max(1, savedDiffGain)) : 3;
    applyOverlayDisplaySettings();
  }

  function applyOverlayDisplaySettings() {
    var alpha = (state.overlayOpacity && isFinite(state.overlayOpacity)) ? Math.min(1, Math.max(0.15, state.overlayOpacity)) : 1;
    var scale = (state.overlayLineScale && isFinite(state.overlayLineScale)) ? Math.min(3, Math.max(0.5, state.overlayLineScale)) : 1;
    if (elements.overlay && elements.overlay.style) elements.overlay.style.opacity = String(alpha);
    if (elements.overlayOpacitySlider) elements.overlayOpacitySlider.value = String(Math.round(alpha * 100));
    var scaleSlider = scale <= 1 ? (scale - 0.5) * 100 : 50 + (scale - 1) * 25;
    if (elements.overlayThicknessSlider) elements.overlayThicknessSlider.value = String(Math.round(scaleSlider));
    if (elements.overlayOpacityValue) elements.overlayOpacityValue.textContent = Math.round(alpha * 100) + "%";
    if (elements.overlayThicknessValue) elements.overlayThicknessValue.textContent = String(Math.round(scale * 100) / 100) + "×";
  }

  function saveSettings() {
    localStorage.setItem("aipt.pythonPath", elements.pythonPath.value.trim());
    localStorage.setItem("aipt.checkpointPath", elements.checkpointPath.value.trim());
    localStorage.setItem("aipt.ffmpegPath", elements.ffmpegPath.value.trim());
    localStorage.setItem("aipt.resolution", elements.resolution.value);
    localStorage.setItem("aipt.device", elements.device.value);
    if (elements.frameEngine) {
      localStorage.setItem("aipt.frameEngine", elements.frameEngine.value);
      state.frameEngine = elements.frameEngine.value;
    }
    if (elements.sceneMode) {
      localStorage.setItem("aipt.sceneMode", elements.sceneMode.value);
      state.sceneMode = elements.sceneMode.value;
    }
    if (elements.sceneThreshold) localStorage.setItem("aipt.sceneThreshold", elements.sceneThreshold.value);
    if (elements.patchMinScore) localStorage.setItem("aipt.patchMinScore", String(scenePatchMinScore()));
    if (elements.smoothStartCheckbox) {
      localStorage.setItem("aipt.smoothStart", elements.smoothStartCheckbox.checked ? "1" : "0");
    }
    setMessage("settingsSaved", "success");
  }

  function shortUpdateDetail(detail) {
    var text = String(detail || "").replace(/\s+/g, " ").trim();
    if (text.length > 280) text = text.slice(0, 277) + "…";
    return text;
  }

  function syncUpdateFeedback() {
    if (!state.updateFeedback || !window.AIPT_UI || !window.AIPT_UI.setUpdateStatus) return;
    var entry = state.updateFeedback;
    var text = t(entry.key, entry.params);
    var detail = shortUpdateDetail(entry.detail);
    if (detail && text.indexOf(detail) === -1) text += " (" + detail + ")";
    var busy = state.updatePhase === "checking" || state.updatePhase === "installing";
    window.AIPT_UI.setUpdateStatus(text, entry.type || "", !!entry.retry && !busy, t("updateRetry"), busy);
  }

  function setUpdateFeedback(key, type, params, options) {
    options = options || {};
    state.updateFeedback = {key: key, type: type || "", params: params || {}, detail: options.detail || "", retry: !!options.retry};
    if (!options.modalOnly) setMessage(key, type, params);
    syncUpdateFeedback();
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

  function buildInlineReopenHostCall() {
    /* Self-contained: runs against the pre-update JSX engine and still reopens the updated panel. */
    var menuLookup = 'app.findMenuCommandId("OpenTrack")';
    var reopenCode = 'var m=' + menuLookup + ';if(m>0){app.executeCommand(m);}';
    return '(function(){var m=' + menuLookup + ';if(!m){return "no-menu";}' +
      'app.scheduleTask(' + JSON.stringify(reopenCode) + ',1800,false);return "scheduled";})()';
  }

  function hardReloadPanel() {
    try {
      var cleanHref = String(window.location.href || "").split(/[?#]/)[0];
      window.location.replace(cleanHref + "?aiptReload=" + new Date().getTime());
    } catch (error) {
      window.location.reload();
    }
  }

  function restartPanelAfterUpdate() {
    if (!isCEP || !csInterface) {
      hardReloadPanel();
      return;
    }
    var closeRequested = false;
    var closePanel = function () {
      if (closeRequested) return;
      closeRequested = true;
      try {
        if (typeof csInterface.closeExtension === "function") {
          csInterface.closeExtension();
        } else if (window.__adobe_cep__ && typeof window.__adobe_cep__.closeExtension === "function") {
          window.__adobe_cep__.closeExtension();
        }
      } catch (error) {
        closeRequested = false;
      }
    };

    /* If closing truly destroyed this context, this timer dies with it. Otherwise force a fresh load. */
    setTimeout(hardReloadPanel, 6500);

    try {
      csInterface.evalScript(buildInlineReopenHostCall(), function (response) {
        if (response !== "scheduled" && response !== '"scheduled"') {
          hardReloadPanel();
          return;
        }
        setTimeout(closePanel, 250);
      });
      setTimeout(closePanel, 1400);
    } catch (error) {
      hardReloadPanel();
    }
  }

  function runUpdate(mode, rollbackRelease, options) {
    var autoSilent = !!(options && options.auto) && mode === "check";
    if (state.process || state.updateProcess) return;
    if (mode === "install" && (!state.updateInfo || state.updatePhase !== "available")) return;
    if (mode === "rollback" && !rollbackRelease) return;
    var releaseInfo = mode === "rollback" ? rollbackRelease : state.updateInfo;
    var api = getNode();
    if (!api) {
      if (!autoSilent) setMessage("nodeUnavailable", "error");
      return;
    }
    var backend = resolveBackend(api);
    if (!backend.scriptPath) {
      if (!autoSilent) {
        var checked = backend.attempts.length ? backend.attempts.join(" | ") : t("cepPathMissing");
        setMessage("backendMissing", "error", {paths: checked});
      }
      return;
    }
    state.extensionPath = backend.root;
    var updaterPath = api.path.join(backend.root, "backend", "updater.py");
    if (!api.fs.existsSync(updaterPath)) {
      if (!autoSilent) setUpdateFeedback("updateUpdaterMissing", "error", {}, {retry: false});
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
      if (!autoSilent) setUpdateFeedback("pythonNotStarted", "error", {error: error.message}, {retry: true});
      updateButtons();
      return;
    }

    state.updateProcess = child;
    state.updateAction = mode;
    state.updatePhase = mode === "check" ? "checking" : "installing";
    if (mode === "check") {
      if (!autoSilent) setUpdateFeedback("updateChecking", "", {}, {retry: false});
    } else if (mode === "rollback") {
      setUpdateFeedback("rollbackDownloading", "", {version: releaseInfo.version}, {retry: false});
    } else {
      setUpdateFeedback("updateDownloading", "", {version: releaseInfo.version}, {retry: false});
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
      if (!autoSilent) setUpdateFeedback("pythonNotStarted", "error", {error: error.message}, {retry: true});
      updateButtons();
    });
    child.on("close", function () {
      if (settled) return;
      settled = true;
      state.updateProcess = null;
      var payload = parseUpdaterPayload(stdout);
      var failureKey = mode === "check" ? "updateCheckFailed" : mode === "rollback" ? "rollbackFailed" : "updateFailed";
      if (!payload) {
        state.updatePhase = state.updateInfo ? "available" : "idle";
        if (!autoSilent) setUpdateFeedback(failureKey, "error", {error: compactStderr(stderr) || t("updateError_invalid_response")}, {retry: true});
        updateButtons();
        return;
      }
      if (!payload.ok) {
        state.updatePhase = state.updateInfo ? "available" : "idle";
        if (!autoSilent) setUpdateFeedback(failureKey, "error", {error: updateErrorText(payload)}, {detail: payload.detail, retry: true});
        updateButtons();
        return;
      }

      if (mode === "check") {
        state.rollbackInfo = Array.isArray(payload.rollbacks) ? payload.rollbacks : [];
        if (payload.update_available) {
          state.updateInfo = payload;
          state.updatePhase = "available";
          setUpdateFeedback("updateFound", "success", {version: payload.version}, {retry: false, modalOnly: autoSilent});
        } else {
          state.updateInfo = null;
          state.updatePhase = "idle";
          if (autoSilent) {
            if (state.updateFeedback && state.updateFeedback.key === "updateFound") {
              state.updateFeedback = null;
              if (window.AIPT_UI && window.AIPT_UI.setUpdateStatus) window.AIPT_UI.setUpdateStatus("", "", false, t("updateRetry"), false);
            }
          } else {
            setUpdateFeedback("updateLatest", "success", {version: CURRENT_VERSION}, {retry: false});
          }
        }
      } else {
        state.updateInfo = null;
        state.updatePhase = "installed";
        if (mode === "rollback") localStorage.setItem(WHATS_NEW_STORAGE_KEY, payload.version);
        setUpdateFeedback("panelRestarting", "success", {version: payload.version}, {retry: false});
        updateButtons();
        setTimeout(restartPanelAfterUpdate, 900);
        return;
      }
      updateButtons();
    });
  }

  function handleUpdateClick() {
    runUpdate(state.updatePhase === "available" ? "install" : "check");
  }

  function openUpdateFromBadge() {
    if (state.updatePhase !== "available" || !state.updateInfo) return;
    setUpdateFeedback("updateFound", "success", {version: state.updateInfo.version}, {retry: false, modalOnly: true});
    toggleSettingsPanel(true);
  }

  function scheduleAutoUpdateCheck() {
    if (!isCEP) return;
    setTimeout(function () {
      if (state.process || state.updateProcess || state.previewProcess || state.probeProcess || state.sceneSessionActive) return;
      runUpdate("check", null, {auto: true});
    }, 2500);
  }

  function setUpdateChannel(channel) {
    if (state.process || state.updateProcess || ["main", "beta"].indexOf(channel) === -1) return;
    if (state.updateChannel === channel) return;
    state.updateChannel = channel;
    state.updateInfo = null;
    state.rollbackInfo = [];
    state.updatePhase = "idle";
    localStorage.setItem("aipt.updateChannel", channel);
    setUpdateFeedback("updateChannelChanged", "", {channel: channel === "beta" ? "Beta" : "Main"}, {retry: false});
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
    if (elements.updateBadgeButton) elements.updateBadgeButton.addEventListener("click", openUpdateFromBadge);
    window.addEventListener("aipt:retry-update", function () {
      if (!state.updateProcess) handleUpdateClick();
    });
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
    elements.overlay.addEventListener("contextmenu", handleVideoContextMenu);
    elements.clearPointButton.addEventListener("click", clearPoint);
    elements.addPointModeButton.addEventListener("click", setAddMode);
    elements.adjustModeButton.addEventListener("click", function () { openPatchLarge(); });
    if (elements.importTrackButton) elements.importTrackButton.addEventListener("click", importTracksFromHost);
    elements.mergeGroupsButton.addEventListener("click", mergeSelectedGroups);
    if (elements.settingsGearButton) elements.settingsGearButton.addEventListener("click", function () { toggleSettingsPanel(); });
    if (elements.creditsButton) elements.creditsButton.addEventListener("click", function () { toggleCreditsPanel(); });
    if (elements.settingsModalClose) elements.settingsModalClose.addEventListener("click", function () { toggleSettingsPanel(false); });
    if (elements.creditsModalClose) elements.creditsModalClose.addEventListener("click", function () { toggleCreditsPanel(false); });
    var settingsBackdrop = byId("settingsModal");
    if (settingsBackdrop) settingsBackdrop.addEventListener("click", function (event) {
      if (event.target === settingsBackdrop) toggleSettingsPanel(false);
    });
    var creditsBackdrop = byId("creditsModal");
    if (creditsBackdrop) creditsBackdrop.addEventListener("click", function (event) {
      if (event.target === creditsBackdrop) toggleCreditsPanel(false);
    });
    document.addEventListener("keydown", function (event) {
      if (event.key !== "Escape" || !document.body) return;
      if (state.startupActive) { finishStartupLoading(); return; }
      if (document.getElementById("whatsNewDialog")) return;
      if (document.body.classList.contains("patch-large-open")) closePatchLarge();
      else if (document.body.classList.contains("credits-open")) toggleCreditsPanel(false);
      else if (document.body.classList.contains("settings-open")) toggleSettingsPanel(false);
    });
    if (elements.tabPointsButton) elements.tabPointsButton.addEventListener("click", function () { setPointPanelTab("points"); });
    if (elements.tabGraphButton) elements.tabGraphButton.addEventListener("click", function () { setPointPanelTab("graph"); });
    if (elements.graphEditButton) elements.graphEditButton.addEventListener("click", startGraphPointEdit);
    if (elements.trajectoryCanvas) {
      elements.trajectoryCanvas.addEventListener("click", function (event) {
        if (!state.context) return;
        var rect = elements.trajectoryCanvas.getBoundingClientRect();
        var width = rect.width || 360;
        var ratio = clamp(((event.clientX - rect.left) - 42) / Math.max(1, width - 54), 0, 1);
        var target = Math.round(minFrame() + ratio * (maxFrame() - minFrame()));
        setCurrentFrame(clamp(target, minFrame(), maxFrame()), true);
      });
      elements.trajectoryCanvas.addEventListener("dblclick", function (event) {
        if (!state.context) return;
        var rect = elements.trajectoryCanvas.getBoundingClientRect();
        var width = rect.width || 360;
        var ratio = clamp(((event.clientX - rect.left) - 42) / Math.max(1, width - 54), 0, 1);
        var target = Math.round(minFrame() + ratio * (maxFrame() - minFrame()));
        setCurrentFrame(clamp(target, minFrame(), maxFrame()), true);
        startGraphPointEdit();
      });
    }
    elements.previousProblemButton.addEventListener("click", function () { jumpToProblem(-1); });
    elements.nextProblemButton.addEventListener("click", function () { jumpToProblem(1); });
    if (elements.legendOccludedButton) elements.legendOccludedButton.addEventListener("click", function () { jumpToProblemKind("occluded"); });
    if (elements.legendJumpButton) elements.legendJumpButton.addEventListener("click", function () { jumpToProblemKind("jump"); });
    if (elements.legendManualButton) elements.legendManualButton.addEventListener("click", function () { jumpToProblemKind("manual"); });
    if (elements.overlayOpacitySlider) elements.overlayOpacitySlider.addEventListener("input", function () {
      state.overlayOpacity = Number(elements.overlayOpacitySlider.value) / 100;
      localStorage.setItem("aipt.overlayOpacity", String(state.overlayOpacity));
      applyOverlayDisplaySettings();
      drawOverlay();
    });
    if (elements.overlayThicknessSlider) elements.overlayThicknessSlider.addEventListener("input", function () {
      var sv = Number(elements.overlayThicknessSlider.value);
      var rawScale = sv <= 50 ? 0.5 + (sv / 50) * 0.5 : 1 + ((sv - 50) / 50) * 2;
      state.overlayLineScale = Math.round(rawScale * 10) / 10;
      localStorage.setItem("aipt.overlayLineScale", String(state.overlayLineScale));
      applyOverlayDisplaySettings();
      drawOverlay();
    });
    elements.showPathsCheckbox.addEventListener("change", function () {
      setAllTrajectoryLinesVisible(elements.showPathsCheckbox.checked);
    });
    if (elements.overlayObjectPathsList) elements.overlayObjectPathsList.addEventListener("change", function (event) {
      var input = event.target;
      if (!input || !input.getAttribute) return;
      var groupId = input.getAttribute("data-path-group-id");
      if (groupId) setGroupTrajectoryLineVisible(groupId, input.checked);
    });
    if (elements.lockViewButton) elements.lockViewButton.addEventListener("click", function () { setLockView(!state.lockView); });

    if (elements.patchReferenceSelect) elements.patchReferenceSelect.addEventListener("change", function () {
      state.patchReferencePointId = elements.patchReferenceSelect.value || null;
      state.patchRequestedReferenceKey = "";
      updatePatchControls();
    });
    if (elements.patchRefSourceSelect) elements.patchRefSourceSelect.addEventListener("change", function () {
      setPatchRefSource(elements.patchRefSourceSelect.value);
    });
    if (elements.patchModeSideButton) elements.patchModeSideButton.addEventListener("click", function () { applyPatchMode("side"); drawCurrentPatch(); });
    if (elements.patchModeOverlayButton) elements.patchModeOverlayButton.addEventListener("click", function () { applyPatchMode("overlay"); drawCurrentPatch(); });
    if (elements.patchModeDiffButton) elements.patchModeDiffButton.addEventListener("click", function () { applyPatchMode("diff"); drawCurrentPatch(); });
    if (elements.patchOpacitySlider) elements.patchOpacitySlider.addEventListener("input", function () {
      setPatchOpacity(Number(elements.patchOpacitySlider.value) / 100);
    });
    if (elements.patchDiffGainSlider) elements.patchDiffGainSlider.addEventListener("input", function () {
      setPatchDiffGain(Number(elements.patchDiffGainSlider.value));
    });
    if (elements.patchExpandButton) elements.patchExpandButton.addEventListener("click", openPatchLarge);
    if (elements.patchBackButton) elements.patchBackButton.addEventListener("click", closePatchLarge);
    if (elements.refineApplyLayerButton) elements.refineApplyLayerButton.addEventListener("click", applyManualKeysFromRefineWindow);
    if (elements.refineCreateNullButton) elements.refineCreateNullButton.addEventListener("click", createNullFromRefineWindow);
    if (elements.patchLargeModal) elements.patchLargeModal.addEventListener("click", function (event) {
      if (event.target === elements.patchLargeModal) closePatchLarge();
    });
    if (elements.startupSkipButton) elements.startupSkipButton.addEventListener("click", finishStartupLoading);
    if (elements.video) {
      elements.video.addEventListener("play", function () {
        startVideoPlaybackSync();
        if (typeof requestExactFrameForPreview === "function") requestExactFrameForPreview();
        if (typeof syncExternalPatchControls === "function") syncExternalPatchControls();
      });
      elements.video.addEventListener("pause", function () {
        stopVideoPlaybackSync();
        if (state.context && !(patchCachePlayer && patchCachePlayer.active)) updateTimeUI();
        if (typeof requestExactFrameForPreview === "function") requestExactFrameForPreview();
        if (typeof syncExternalPatchControls === "function") syncExternalPatchControls();
      });
      elements.video.addEventListener("ended", function () {
        stopVideoPlaybackSync();
        if (state.context) updateTimeUI();
      });
    }
    installPatchVideoFrameSync();
    elements.video.addEventListener("seeked", function () {
      drawOverlay(true);
      if (state.patchLargeOpen && typeof drawCurrentPatch === "function") drawCurrentPatch();
      if (typeof requestExactFrameForPreview === "function") requestExactFrameForPreview();
    });
    if (typeof installPatchVideoFrameSync === "function") installPatchVideoFrameSync();
    if (typeof installExactFramePreviewLifecycle === "function") installExactFramePreviewLifecycle();
    elements.trackButton.addEventListener("click", runTracking);
    window.addEventListener("aipt:cancel-tracking", cancelActiveTrackingFromOverlay);
    if (elements.partialBackwardButton) elements.partialBackwardButton.addEventListener("click", function () { runPartialTrack("backward"); });
    if (elements.partialForwardButton) elements.partialForwardButton.addEventListener("click", function () { runPartialTrack("forward"); });
    if (elements.undoPartialButton) elements.undoPartialButton.addEventListener("click", undoPartialTrack);
    elements.directionButtons.forEach(function (button) {
      button.addEventListener("click", function () {
        setDirection(button.getAttribute("data-direction"));
      });
    });
    elements.applyButton.addEventListener("click", applyToNull);
    elements.saveSettingsButton.addEventListener("click", saveSettings);
    if (elements.resolution) elements.resolution.addEventListener("change", function () {
      localStorage.setItem("aipt.resolution", elements.resolution.value === "256" ? "256" : "512");
    });
    if (elements.smoothApplyButton) elements.smoothApplyButton.addEventListener("click", applySmoothToGroups);
    if (elements.smoothUndoButton) elements.smoothUndoButton.addEventListener("click", undoSmoothForGroups);
    if (elements.smoothRadius) elements.smoothRadius.addEventListener("input", function () {
      if (elements.smoothRadiusLabel) elements.smoothRadiusLabel.textContent = elements.smoothRadius.value;
    });
    if (elements.frameEngine) elements.frameEngine.addEventListener("change", function () {
      state.frameEngine = elements.frameEngine.value === "ae" ? "ae" : "ffmpeg";
      localStorage.setItem("aipt.frameEngine", state.frameEngine);
    });
    if (elements.smoothStartCheckbox) elements.smoothStartCheckbox.addEventListener("change", function () {
      localStorage.setItem("aipt.smoothStart", elements.smoothStartCheckbox.checked ? "1" : "0");
    });
    if (elements.driftSensitivity) elements.driftSensitivity.addEventListener("change", function () {
      localStorage.setItem("aipt.driftSensitivity", elements.driftSensitivity.value);
    });
    if (elements.cropRefineCheckbox) elements.cropRefineCheckbox.addEventListener("change", function () {
      localStorage.setItem("aipt.cropRefine", elements.cropRefineCheckbox.checked ? "1" : "0");
    });
    if (elements.sceneMode) elements.sceneMode.addEventListener("change", function () {
      state.sceneMode = elements.sceneMode.value;
      localStorage.setItem("aipt.sceneMode", state.sceneMode);
      if (state.sceneMode === "off") {
        if (state.scenePause) resolveScenePause("cancel");
        if (state.sceneScanning && state.process) {
          state.cancelRequested = true;
          try { state.process.kill(); } catch (ignoreKill) {}
        }
        state.detectedCuts = [];
        state.sceneScanDoneOnce = false;
        state.sceneScanning = false;
        (state.groups || []).forEach(function (g) { g.sceneCuts = null; });
        if (typeof renderSceneCutChips === "function") renderSceneCutChips();
        if (typeof drawOverlay === "function") drawOverlay();
        setMessage("sceneModeDisabledHint", "");
      }
      updateButtons();
    });
    if (elements.sceneThreshold) elements.sceneThreshold.addEventListener("change", function () {
      localStorage.setItem("aipt.sceneThreshold", elements.sceneThreshold.value);
    });
    if (elements.patchMinScore) elements.patchMinScore.addEventListener("change", function () {
      elements.patchMinScore.value = String(scenePatchMinScore());
      localStorage.setItem("aipt.patchMinScore.v2", elements.patchMinScore.value);
    });
    if (elements.sceneScanButton) elements.sceneScanButton.addEventListener("click", runSceneScanOnly);
    if (elements.brandAuthorLink) elements.brandAuthorLink.addEventListener("click", function (event) {
      openExternalLink("https://t.me/amisarik", event);
    });
    if (elements.scenePauseContinue) elements.scenePauseContinue.addEventListener("click", function () { resolveScenePause("continue"); });
    if (elements.scenePauseSkip) elements.scenePauseSkip.addEventListener("click", function () { resolveScenePause("skip"); });
    if (elements.scenePauseCancel) elements.scenePauseCancel.addEventListener("click", function () { resolveScenePause("cancel"); });

    elements.playButton.addEventListener("click", function () {
      if (patchCachePlayer && patchCachePlayer.active) stopPatchComparisonPlayback(false);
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
    if (elements.trackRangeIn && elements.trackRangeOut) {
      elements.trackRangeIn.addEventListener("change", function () {
        commitTrackRange(elements.trackRangeIn.value, elements.trackRangeOut.value, "in");
      });
      elements.trackRangeOut.addEventListener("change", function () {
        commitTrackRange(elements.trackRangeIn.value, elements.trackRangeOut.value, "out");
      });
    }
    if (elements.setRangeInButton) elements.setRangeInButton.addEventListener("click", function () {
      if (!state.context) return;
      var baseIn = typeof state.context.sourceTrimInFrame === "number" ? state.context.sourceTrimInFrame : 0;
      commitTrackRange(state.currentFrame - baseIn, elements.trackRangeOut.value, "in");
    });
    if (elements.setRangeOutButton) elements.setRangeOutButton.addEventListener("click", function () {
      if (!state.context) return;
      var baseIn = typeof state.context.sourceTrimInFrame === "number" ? state.context.sourceTrimInFrame : 0;
      commitTrackRange(elements.trackRangeIn.value, state.currentFrame - baseIn, "out");
    });
    if (elements.resetRangeButton) elements.resetRangeButton.addEventListener("click", function () {
      if (!state.context) return;
      state.customTrimIn = null;
      state.customTrimOut = null;
      var cf = clamp(state.currentFrame, minFrame(), maxFrame());
      setCurrentFrame(cf, true);
      syncTrackRangeUI();
      updateSourceDisplay();
      updateButtons();
      drawOverlay();
    });

    elements.video.addEventListener("loadedmetadata", function () {
      if (!state.context) return;
      state.previewError = false;
      if (state.usingConvertedPreview) elements.videoStage.classList.remove("is-empty");
      resizeVideoStage();
      setCurrentFrame(state.currentFrame, true);
      updateButtons();
    });
    elements.video.addEventListener("loadeddata", function () {
      if (!state.context) return;
      clearDirectPreviewTimer();
      state.directDecoding = false;
      state.previewError = false;
      elements.videoStage.classList.remove("is-empty");
      setCurrentFrame(state.currentFrame, true);
      if (typeof setFootageLoading === "function") setFootageLoading("");
      setMessage("videoLoaded");
      updateButtons();
    });
    elements.video.addEventListener("timeupdate", function () {
      if (!state.context || state.process) return;
      if (!elements.video.paused && typeof requestAnimationFrame === "function") {
        var trimOutPlaybackTime = (maxFrame() + 1 - state.previewStartFrame) / state.context.sourceFrameRate;
        if (elements.video.currentTime >= trimOutPlaybackTime - 0.00001) {
          setCurrentFrame(maxFrame(), true);
          elements.video.pause();
        }
        return;
      }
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
        /* Container metadata can load even when CEP cannot decode frames. */
        fallbackToFFmpegPreview();
        return;
      }
      state.previewError = true;
      if (typeof setFootageLoading === "function") setFootageLoading("");
      elements.videoStage.classList.add("is-empty");
      updateEmptyPrompt();
      setMessage("decodeError", "error");
    });
    window.addEventListener("resize", function () {
      resizeVideoStage();
      drawOverlay();
    });
  }

  function openExternalLink(url, event) {
    if (event && event.preventDefault) event.preventDefault();
    /* 1) Most reliable inside CEP: hand URL straight to OS shell via Node child_process. */
    try {
      var nodeRequire = window.cep_node && typeof window.cep_node.require === "function" ? window.cep_node.require :
        (typeof window.require === "function" ? window.require : null);
      if (nodeRequire) {
        var cp = nodeRequire("child_process");
        var proc = typeof process !== "undefined" ? process : null;
        var platformName = proc && proc.platform ? proc.platform : (navigator.platform || "");
        if (platformName.indexOf("win") !== -1 || platformName.toLowerCase().indexOf("win") !== -1) {
          var winChild = cp.spawn("rundll32.exe", ["url.dll,FileProtocolHandler", url], {
            detached: true, stdio: "ignore", windowsHide: true
          });
          if (winChild && typeof winChild.unref === "function") winChild.unref();
          return true;
        }
        var macChild = cp.spawn("open", [url], {detached: true, stdio: "ignore"});
        if (macChild && typeof macChild.unref === "function") macChild.unref();
        return true;
      }
    } catch (nodeError) {}
    /* 2) CEP host bridge fallback. */
    try {
      if (isCEP && csInterface && typeof csInterface.openURLInDefaultBrowser === "function") {
        csInterface.openURLInDefaultBrowser(url);
        return true;
      }
    } catch (cepError) {}
    /* 3) Standard browser fallback. */
    try {
      if (typeof window.open === "function") window.open(url, "_blank");
    } catch (openError) {}
    return false;
  }

  function ensureMinimumWindowWidth() {
    if (!isCEP || !csInterface || typeof csInterface.resizeContent !== "function") return;
    var minWidth = 380;
    var currentWidth = window.innerWidth || (document.documentElement && document.documentElement.clientWidth) || 0;
    if (currentWidth > 0 && currentWidth < minWidth) {
      try {
        var targetHeight = Math.max(560, Math.round(window.innerHeight || 760));
        csInterface.resizeContent(440, targetHeight);
      } catch (error) {}
    }
  }

  /* Session persistence, main panel hotkeys and unified diagnostic timeline */

  function sessionLocalDir(api) {
    var env = (api.process && api.process.env) || {};
    var base = env.LOCALAPPDATA || (env.USERPROFILE ? api.path.join(env.USERPROFILE, "AppData", "Local") : "") || api.os.tmpdir();
    return api.path.join(base, "OpenTrack", "sessions");
  }

  function sessionHashString(text) {
    var s = String(text || ""), h1 = 2166136261, h2 = 2246822519;
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      h1 = Math.imul ? Math.imul(h1 ^ c, 16777619) : ((h1 ^ c) * 16777619);
      h2 = Math.imul ? Math.imul(h2 ^ c, 3266489917) : ((h2 ^ c) * 3266489917);
    }
    return (h1 >>> 0).toString(16) + (h2 >>> 0).toString(16);
  }

  function sessionFilePathForContext(api, context) {
    var key = [context.compId || context.compName || "", context.layerId || context.layerIndex || "", context.sourcePath || ""].join("|");
    return api.path.join(sessionLocalDir(api), "session_" + sessionHashString(key) + ".json");
  }

  function countSessionManualEdits(groups, points) {
    var frames = {};
    (groups || []).forEach(function (g) {
      [g.manualPositions, g.manualRotations, g.manualScales].forEach(function (mp) {
        for (var k in (mp || {})) { if (Object.prototype.hasOwnProperty.call(mp, k) && mp[k] !== undefined) frames[g.id + ":" + k] = true; }
      });
    });
    (points || []).forEach(function (p) {
      var mf = p.manualFrames || {};
      for (var k2 in mf) { if (Object.prototype.hasOwnProperty.call(mf, k2) && mf[k2]) frames[p.groupId + ":" + k2] = true; }
    });
    return Object.keys(frames).length;
  }

  function sanitizeGroupForSession(group) {
    var copy = {};
    for (var key in group) {
      if (!Object.prototype.hasOwnProperty.call(group, key)) continue;
      if (key === "smoothHistory" || key === "partialBackup" || key === "diagnostics") continue;
      copy[key] = group[key];
    }
    return JSON.parse(JSON.stringify(copy));
  }

  function sanitizePointForSession(point) {
    var copy = {};
    for (var key in point) {
      if (!Object.prototype.hasOwnProperty.call(point, key)) continue;
      if (key === "partialBackup" || key === "partialTrack") continue;
      copy[key] = point[key];
    }
    return JSON.parse(JSON.stringify(copy));
  }

  function buildSessionPayload() {
    return {
      format: 1,
      appVersion: CURRENT_VERSION,
      savedAt: Date.now(),
      context: JSON.parse(JSON.stringify(state.context)),
      groups: state.groups.map(sanitizeGroupForSession),
      points: state.points.map(sanitizePointForSession),
      customTrimIn: typeof state.customTrimIn === "number" ? state.customTrimIn : null,
      customTrimOut: typeof state.customTrimOut === "number" ? state.customTrimOut : null,
      direction: state.direction || "forward",
      currentFrame: state.currentFrame,
      activeGroupId: state.activeGroupId,
      groupSelection: (state.groupSelection || []).slice(),
      zoom: Number(state.zoom) || 1,
      panX: Number(state.panX) || 0,
      panY: Number(state.panY) || 0,
      manualEditCount: countSessionManualEdits(state.groups, state.points)
    };
  }

  function pruneOldSessionFiles(api, dir, keepPath) {
    try {
      var names = api.fs.readdirSync(dir).filter(function (n) { return /\.json$/.test(n); });
      var items = names.map(function (n) {
        var full = api.path.join(dir, n);
        var mtime = 0;
        try { mtime = api.fs.statSync(full).mtimeMs || 0; } catch (e) {}
        return {path: full, mtime: mtime};
      }).sort(function (a, b) { return b.mtime - a.mtime; });
      for (var i = 8; i < items.length; i++) {
        if (items[i].path !== keepPath) { try { api.fs.unlinkSync(items[i].path); } catch (e2) {} }
      }
    } catch (error) {}
  }

  function saveSessionNow() {
    if (!state.context || state.restoringSession || state.process || state.updateProcess) return false;
    if (!state.groups.length && !state.points.length) return false;
    var api = getNode();
    if (!api || !api.fs || !api.path || !api.os) return false;
    try {
      var payload = buildSessionPayload();
      var fullJson = JSON.stringify(payload);
      if (fullJson.length > 30 * 1024 * 1024) return false;
      var coreObj = {};
      for (var k in payload) if (Object.prototype.hasOwnProperty.call(payload, k) && k !== "savedAt") coreObj[k] = payload[k];
      var coreJson = JSON.stringify(coreObj);
      var dir = sessionLocalDir(api);
      var finalPath = sessionFilePathForContext(api, state.context);
      if (state.lastSessionCoreJson !== coreJson || !api.fs.existsSync(finalPath)) {
        api.fs.mkdirSync(dir, {recursive: true});
        var tmpPath = finalPath + ".tmp";
        api.fs.writeFileSync(tmpPath, fullJson, "utf8");
        try { api.fs.renameSync(tmpPath, finalPath); }
        catch (renameErr) {
          api.fs.copyFileSync(tmpPath, finalPath);
          try { api.fs.unlinkSync(tmpPath); } catch (uErr) {}
        }
        state.lastSessionCoreJson = coreJson;
        pruneOldSessionFiles(api, dir, finalPath);
      }
      state.sessionDirty = false;
      return true;
    } catch (error) { return false; }
  }

  function scheduleSessionSave() {
    if (state.restoringSession || state.updateProcess || state.sceneSessionActive) return;
    state.sessionDirty = true;
    if (state.sessionSaveTimer) clearTimeout(state.sessionSaveTimer);
    state.sessionSaveTimer = setTimeout(function () {
      state.sessionSaveTimer = null;
      if (state.process || state.updateProcess) { scheduleSessionSave(); return; }
      saveSessionNow();
    }, 1200);
  }

  function listSessionCandidates(api) {
    var out = [];
    try {
      var dir = sessionLocalDir(api);
      if (!api.fs.existsSync(dir)) return out;
      var names = api.fs.readdirSync(dir).filter(function (n) { return /\.json$/.test(n); });
      for (var i = 0; i < names.length; i++) {
        var full = api.path.join(dir, names[i]);
        try {
          var data = JSON.parse(api.fs.readFileSync(full, "utf8"));
          if (!data || data.format !== 1 || !data.context || !data.context.sourcePath || !Array.isArray(data.groups) || !data.groups.length) continue;
          out.push({data: data, path: full});
        } catch (parseErr) {}
      }
      out.sort(function (a, b) { return (b.data.savedAt || 0) - (a.data.savedAt || 0); });
    } catch (error) {}
    return out;
  }

  function sessionMatchesCurrentContext(s, ctx) {
    if (!s || !s.context || !ctx) return false;
    var a = String(s.context.sourcePath || "").toLowerCase();
    var b = String(ctx.sourcePath || "").toLowerCase();
    if (!a || a !== b) return false;
    var layerMatch = (s.context.layerId && ctx.layerId) ?
      Number(s.context.layerId) === Number(ctx.layerId) :
      Number(s.context.layerIndex || 0) === Number(ctx.layerIndex || -1);
    var compMatch = !s.context.compId || !ctx.compId || Number(s.context.compId) === Number(ctx.compId);
    return layerMatch && compMatch;
  }

  function renderSessionBanner() {
    if (!elements.sessionBanner) return;
    var candidate = state.sessionCandidate;
    var s = candidate && candidate.data;
    var show = !!(s && !state.sessionBannerDismissed && s.groups && s.groups.length);
    elements.sessionBanner.hidden = !show;
    if (!show) return;
    var timeStr = "";
    try {
      timeStr = new Date(s.savedAt || Date.now()).toLocaleString(state.language === "ru" ? "ru-RU" : "en-US", {
        day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit"
      });
    } catch (e) { timeStr = String(s.savedAt || ""); }
    if (elements.sessionBannerText) {
      elements.sessionBannerText.textContent = t("sessionBannerSummary", {
        objects: s.groups.length, points: (s.points || []).length, time: timeStr
      });
    }
    if (elements.sessionBannerSub) {
      var matches = sessionMatchesCurrentContext(s, state.context);
      var baseName = String((s.context && s.context.sourcePath) || "").split(/[\\/]/).pop();
      elements.sessionBannerSub.textContent = matches ? t("sessionBannerSameSource") : t("sessionBannerOtherSource", {source: baseName});
    }
    if (elements.sessionRestoreButton) {
      elements.sessionRestoreButton.disabled = !!(state.process || state.updateProcess || state.restoringSession);
      elements.sessionRestoreButton.textContent = state.restoringSession ? t("sessionRestoring") : t("sessionRestoreButton");
    }
  }

  function maybeOfferSessionRestore() {
    if (state.sessionCandidate || state.sessionBannerDismissed || state.restoringSession || !isCEP) return;
    var api = getNode();
    if (!api) return;
    var list = listSessionCandidates(api);
    if (!list.length) return;
    var chosen = list[0];
    for (var i = 0; i < list.length; i++) {
      if (sessionMatchesCurrentContext(list[i].data, state.context)) { chosen = list[i]; break; }
    }
    state.sessionCandidate = chosen;
    renderSessionBanner();
  }

  function numericIdSuffix(id) {
    var m = /^[gp](\d+)$/.exec(String(id || ""));
    return m ? parseInt(m[1], 10) : 0;
  }

  function restoreSessionDataCore(s, options) {
    options = options || {};
    state.restoringSession = true;
    renderSessionBanner();
    if (options.onStart) options.onStart();
    var call = "AIPT_revalidateSessionContext(" + JSON.stringify(JSON.stringify(s.context)) + "," + JSON.stringify(state.language) + ");";
    return evalHost(call).then(function (response) {
      if (!response || !response.ok || !response.context) throw new Error((response && response.error) || t("sessionRestoreNoContext"));
      cancelPreview();
      state.context = response.context;
      state.customTrimIn = typeof s.customTrimIn === "number" ? s.customTrimIn : null;
      state.customTrimOut = typeof s.customTrimOut === "number" ? s.customTrimOut : null;
      state.direction = ["forward", "backward", "both"].indexOf(s.direction) !== -1 ? s.direction : "forward";
      state.groups = JSON.parse(JSON.stringify(s.groups || []));
      state.points = JSON.parse(JSON.stringify(s.points || []));
      var maxG = 0, maxP = 0;
      state.groups.forEach(function (g) {
        maxG = Math.max(maxG, numericIdSuffix(g.id));
        if (typeof g.pathVisible !== "boolean") g.pathVisible = true;
        if (g.enabled === undefined) g.enabled = true;
        if (!g.manualPositions) g.manualPositions = {};
        if (!g.manualRotations) g.manualRotations = {};
        if (!g.manualScales) g.manualScales = {};
      });
      state.points.forEach(function (p) {
        maxP = Math.max(maxP, numericIdSuffix(p.id));
        if (p.enabled === undefined) p.enabled = true;
        if (!p.manualFrames) p.manualFrames = {};
      });
      state.nextGroupId = Math.max(state.nextGroupId || 1, maxG + 1);
      state.nextPointId = Math.max(state.nextPointId || 1, maxP + 1);
      var groupIds = state.groups.map(function (g) { return g.id; });
      state.activeGroupId = groupIds.indexOf(s.activeGroupId) !== -1 ? s.activeGroupId : (groupIds[0] || null);
      state.groupSelection = Array.isArray(s.groupSelection) && s.groupSelection.length ? s.groupSelection.filter(function (id) { return groupIds.indexOf(id) !== -1; }) : (state.activeGroupId ? [state.activeGroupId] : []);
      state.adjustPointId = null;
      state.addTargetGroupId = null;
      state.scenePause = null;
      state.sessionPauseReason = null;
      state.currentFrame = clamp(Math.round(Number(s.currentFrame) || minFrame()), minFrame(), maxFrame());
      state.previewError = false;
      resizeVideoStage();
      resetZoom();
      state.zoom = clamp(Number(s.zoom) || 1, 0.25, 8);
      state.panX = Number(s.panX) || 0;
      state.panY = Number(s.panY) || 0;
      applyZoom();
      state.lockView = false;
      syncLockViewButton();

      state.restoringSession = false;
      state.sessionCandidate = null;
      state.sessionBannerDismissed = true;
      state.lastSessionCoreJson = "";
      state.sessionDirty = true;
      renderSessionBanner();

      updateSourceDisplay();
      if (elements.sourceStatus) elements.sourceStatus.classList.add("is-ready");
      syncTrackRangeUI();
      updatePointDisplay();
      updatePointModeHint();
      updateButtons();
      updateTimeUI();
      drawOverlay();
      scheduleSessionSave();
      prepareSourcePreview(state.context);
      if (options.onSuccess) options.onSuccess(state.groups.length);
      return true;
    }).catch(function (error) {
      state.restoringSession = false;
      renderSessionBanner();
      var msg = error.message || String(error);
      if (options.onError) options.onError(msg);
      else setRawMessage(msg, "error");
      updateButtons();
      return false;
    });
  }

  function restoreSessionFromBanner() {
    var candidate = state.sessionCandidate;
    if (!candidate || !candidate.data || state.restoringSession || state.process || state.updateProcess) return;
    setMessage("sessionRestoring");
    return restoreSessionDataCore(candidate.data, {
      onSuccess: function (count) { setMessage("sessionRestored", "success", {count: count}); }
    });
  }

  /* 1.0.19b: track offset, raw/final model view, model presets, session JSON export/import */

  var MODEL_PRESETS = {
    standard: {resolution: "512", cropRefine: false, smoothStart: true, smoothStartFrames: 14, blurSigma: 3, driftSensitivity: "medium"},
    smallObject: {resolution: "512", cropRefine: true, smoothStart: true, smoothStartFrames: 14, blurSigma: 3, driftSensitivity: "high"},
    fastPreview: {resolution: "256", cropRefine: false, smoothStart: false, smoothStartFrames: 0, blurSigma: 3, driftSensitivity: "low"},
    complexScene: {resolution: "512", cropRefine: true, smoothStart: true, smoothStartFrames: 20, blurSigma: 4, driftSensitivity: "high"}
  };

  var MODEL_PRESET_HINT_KEYS = {
    standard: "presetHintStandard",
    smallObject: "presetHintSmallObject",
    fastPreview: "presetHintFastPreview",
    complexScene: "presetHintComplexScene",
    custom: "presetHintCustom"
  };

  function groupOffsetXY(group) {
    if (!group || !group.trackOffset) return [0, 0];
    if (Array.isArray(group.trackOffset)) {
      return [Number(group.trackOffset[0]) || 0, Number(group.trackOffset[1]) || 0];
    }
    return [Number(group.trackOffset.x) || 0, Number(group.trackOffset.y) || 0];
  }

  function formatOffsetValue(v) {
    var n = Math.round((Number(v) || 0) * 10) / 10;
    return String(n === 0 ? 0 : n);
  }

  function syncTrackOffsetInputs() {
    if (!elements.trackOffsetX || !elements.trackOffsetY) return;
    var group = activeGroup();
    var off = groupOffsetXY(group);
    var disabled = !group || !!state.process;
    elements.trackOffsetX.disabled = disabled;
    elements.trackOffsetY.disabled = disabled;
    if (elements.trackOffsetResetButton) elements.trackOffsetResetButton.disabled = disabled;
    if (typeof document !== "undefined" && document.activeElement !== elements.trackOffsetX) {
      if (elements.trackOffsetX.value !== formatOffsetValue(off[0])) elements.trackOffsetX.value = formatOffsetValue(off[0]);
    }
    if (typeof document !== "undefined" && document.activeElement !== elements.trackOffsetY) {
      if (elements.trackOffsetY.value !== formatOffsetValue(off[1])) elements.trackOffsetY.value = formatOffsetValue(off[1]);
    }
  }

  function commitGroupTrackOffsetFromInputs(lightweight) {
    var group = activeGroup();
    if (!group || state.process || !elements.trackOffsetX || !elements.trackOffsetY) return;
    var ox = Math.round((Number(elements.trackOffsetX.value) || 0) * 10) / 10;
    var oy = Math.round((Number(elements.trackOffsetY.value) || 0) * 10) / 10;
    group.trackOffset = {x: ox, y: oy};
    state.activeGroupId = group.id;
    drawOverlay();
    drawCurrentPatch();
    if (lightweight) {
      if (typeof scheduleSessionSave === "function") scheduleSessionSave();
    } else {
      updatePointDisplay();
      updateButtons();
    }
  }

  function resetGroupTrackOffset() {
    if (elements.trackOffsetX) elements.trackOffsetX.value = "0";
    if (elements.trackOffsetY) elements.trackOffsetY.value = "0";
    commitGroupTrackOffsetFromInputs(false);
  }

  function syncRawModelSwitchUI() {
    if (!elements.viewModelButton || !elements.viewFinalButton) return;
    var raw = !!state.viewRawModel;
    elements.viewModelButton.classList.toggle("is-active", raw);
    elements.viewModelButton.setAttribute("aria-pressed", raw ? "true" : "false");
    elements.viewFinalButton.classList.toggle("is-active", !raw);
    elements.viewFinalButton.setAttribute("aria-pressed", raw ? "false" : "true");
    var disabled = !state.context || !!state.process;
    elements.viewModelButton.disabled = disabled;
    elements.viewFinalButton.disabled = disabled;
  }

  function setRawModelView(raw) {
    state.viewRawModel = !!raw;
    syncRawModelSwitchUI();
    drawOverlay();
  }

  function initModelPresetState() {
    var sf = parseFloat(localStorage.getItem("aipt.smoothStartFrames"));
    state.smoothStartFrames = isFinite(sf) && sf >= 0 && sf <= 120 ? sf : 14;
    var bs = parseFloat(localStorage.getItem("aipt.blurSigma"));
    state.blurSigma = isFinite(bs) && bs >= 1 && bs <= 10 ? bs : 3;
    syncModelPresetUI();
  }

  function currentModelSettingsSnapshot() {
    return {
      resolution: elements.resolution ? elements.resolution.value : "512",
      cropRefine: !!(elements.cropRefineCheckbox && elements.cropRefineCheckbox.checked),
      smoothStart: !!(elements.smoothStartCheckbox && elements.smoothStartCheckbox.checked),
      smoothStartFrames: Number(state.smoothStartFrames === undefined ? 14 : state.smoothStartFrames),
      blurSigma: Number(state.blurSigma === undefined ? 3 : state.blurSigma),
      driftSensitivity: elements.driftSensitivity ? elements.driftSensitivity.value : "medium"
    };
  }

  function detectModelPreset() {
    var cur = currentModelSettingsSnapshot();
    var keys = Object.keys(MODEL_PRESETS);
    for (var i = 0; i < keys.length; i++) {
      var p = MODEL_PRESETS[keys[i]];
      if (cur.resolution === p.resolution &&
          cur.cropRefine === p.cropRefine &&
          cur.smoothStart === p.smoothStart &&
          Number(cur.smoothStartFrames) === Number(p.smoothStartFrames) &&
          Number(cur.blurSigma) === Number(p.blurSigma) &&
          cur.driftSensitivity === p.driftSensitivity) {
        return keys[i];
      }
    }
    return "custom";
  }

  function updateModelPresetHint(key) {
    if (!elements.modelPresetHint) return;
    elements.modelPresetHint.textContent = t(MODEL_PRESET_HINT_KEYS[key] || MODEL_PRESET_HINT_KEYS.custom);
  }

  function syncModelPresetUI() {
    if (!elements.modelPresetSelect) return;
    var detected = detectModelPreset();
    elements.modelPresetSelect.value = detected;
    updateModelPresetHint(detected);
  }

  function applyModelPreset(key) {
    var p = MODEL_PRESETS[key];
    if (!p) { syncModelPresetUI(); return; }
    if (elements.resolution) {
      elements.resolution.value = p.resolution;
      localStorage.setItem("aipt.resolution", p.resolution);
    }
    if (elements.cropRefineCheckbox) {
      elements.cropRefineCheckbox.checked = p.cropRefine;
      localStorage.setItem("aipt.cropRefine", p.cropRefine ? "1" : "0");
    }
    if (elements.smoothStartCheckbox) {
      elements.smoothStartCheckbox.checked = p.smoothStart;
      localStorage.setItem("aipt.smoothStart", p.smoothStart ? "1" : "0");
    }
    if (elements.driftSensitivity) {
      elements.driftSensitivity.value = p.driftSensitivity;
      localStorage.setItem("aipt.driftSensitivity", p.driftSensitivity);
    }
    state.smoothStartFrames = p.smoothStartFrames;
    state.blurSigma = p.blurSigma;
    localStorage.setItem("aipt.smoothStartFrames", String(p.smoothStartFrames));
    localStorage.setItem("aipt.blurSigma", String(p.blurSigma));
    if (elements.modelPresetSelect) elements.modelPresetSelect.value = key;
    updateModelPresetHint(key);
  }

  function buildSessionDiagnosticReport() {
    var problems = {problemCount: 0, occludedCount: 0, jumpCount: 0, manualCount: 0, sampleFrames: []};
    try {
      if (window.AIPT_Multi && window.AIPT_Multi.collectProblems && state.context) {
        var pr = window.AIPT_Multi.collectProblems(state.points, state.groups, state.context.sourceWidth, state.context.sourceHeight);
        problems = {
          problemCount: pr.problemCount || 0,
          occludedCount: pr.occludedCount || 0,
          jumpCount: pr.jumpCount || 0,
          manualCount: pr.manualCount || 0,
          sampleFrames: (pr.frames || []).slice(0, 120)
        };
      }
    } catch (e) {}
    return {
      generatedAt: new Date().toISOString(),
      panelVersion: CURRENT_VERSION,
      userAgent: (typeof navigator !== "undefined" && navigator.userAgent) ? navigator.userAgent : "",
      settings: {
        resolution: elements.resolution ? elements.resolution.value : "",
        device: elements.device ? elements.device.value : "",
        frameEngine: elements.frameEngine ? elements.frameEngine.value : "",
        cropRefine: !!(elements.cropRefineCheckbox && elements.cropRefineCheckbox.checked),
        smoothStart: !!(elements.smoothStartCheckbox && elements.smoothStartCheckbox.checked),
        smoothStartFrames: Number(state.smoothStartFrames),
        blurSigma: Number(state.blurSigma),
        driftSensitivity: elements.driftSensitivity ? elements.driftSensitivity.value : ""
      },
      source: state.context ? {
        width: state.context.sourceWidth,
        height: state.context.sourceHeight,
        fps: state.context.sourceFrameRate,
        path: state.context.sourcePath,
        compName: state.context.compName,
        layerName: state.context.layerName
      } : null,
      trim: {minFrame: minFrame(), maxFrame: maxFrame()},
      direction: state.direction,
      counts: {
        groups: state.groups.length,
        points: state.points.length,
        manualEdits: countSessionManualEdits(state.groups, state.points)
      },
      problems: problems
    };
  }

  function setSessionFileRaw(text, type) {
    state.sessionFileFeedback = {raw: String(text || ""), type: type || ""};
    renderSessionFileFeedback();
  }

  function setSessionFileFeedback(key, type, params) {
    state.sessionFileFeedback = {key: key, params: params || null, type: type || ""};
    renderSessionFileFeedback();
  }

  function renderSessionFileFeedback() {
    if (!elements.sessionFileStatus) return;
    var fb = state.sessionFileFeedback;
    var text = fb ? (fb.key ? t(fb.key, fb.params || undefined) : (fb.raw || "")) : "";
    elements.sessionFileStatus.textContent = text;
    elements.sessionFileStatus.className = "session-file-status" + (fb && fb.type ? " is-" + fb.type : "");
  }

  function syncSessionFileFeedback() {
    renderSessionFileFeedback();
  }

  function syncSessionFileButtons() {
    if (!elements.exportSessionFileButton && !elements.importSessionFileButton) return;
    var busy = !!state.sessionFileBusy || state.restoringSession;
    if (elements.exportSessionFileButton) {
      elements.exportSessionFileButton.disabled = busy || !state.groups.length;
    }
    if (elements.importSessionFileButton) {
      elements.importSessionFileButton.disabled = busy || !!state.process || !!state.updateProcess;
    }
  }

  function sessionDefaultFileName() {
    var base = (state.context && (state.context.layerName || state.context.compName)) || "track";
    if (!base && state.context && state.context.sourcePath) base = String(state.context.sourcePath).split(/[\\/]/).pop();
    base = String(base || "track").replace(/\.[^.]+$/, "").replace(/[\\/:*?"<>|\x00-\x1f]+/g, "_").trim() || "track";
    var stamp = "";
    try {
      var d = new Date();
      var pad = function (n) { return n < 10 ? "0" + n : String(n); };
      stamp = d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + "-" + pad(d.getHours()) + pad(d.getMinutes());
    } catch (e) { stamp = String(Date.now()); }
    return "OpenTrack-session-" + base.slice(0, 60) + "-" + stamp + ".json";
  }

  function validSessionFileData(data) {
    return !!(data && data.format === 1 && data.context && data.context.sourcePath &&
      Array.isArray(data.groups) && data.groups.length);
  }

  function exportSessionToJsonFile() {
    if (state.sessionFileBusy) return Promise.resolve(false);
    if (!state.groups.length) {
      setSessionFileFeedback("sessionExportEmpty", "error");
      return Promise.resolve(false);
    }
    var api = getNode();
    if (!api || !api.fs || !isCEP) {
      setSessionFileFeedback("sessionFileCEPOnly", "error");
      return Promise.resolve(false);
    }
    state.sessionFileBusy = true;
    syncSessionFileButtons();
    setSessionFileFeedback("sessionExporting", "");
    var dialogCall = "AIPT_sessionSaveFileDialog(" + JSON.stringify(sessionDefaultFileName()) + "," + JSON.stringify(state.language) + ");";
    return evalHost(dialogCall).then(function (response) {
      if (!response || response.cancelled) {
        state.sessionFileBusy = false;
        state.sessionFileFeedback = null;
        renderSessionFileFeedback();
        syncSessionFileButtons();
        return false;
      }
      if (!response.ok || !response.path) throw new Error((response && response.error) || t("sessionFileDialogError"));
      var payload = buildSessionPayload();
      payload.diagnosticReport = buildSessionDiagnosticReport();
      var json = JSON.stringify(payload);
      api.fs.writeFileSync(response.path, json, "utf8");
      var sizeKb = Math.max(1, Math.round(json.length / 1024));
      var name = String(response.path).split(/[\\/]/).pop();
      state.sessionFileBusy = false;
      setSessionFileFeedback("sessionExportDone", "success", {file: name, size: sizeKb});
      syncSessionFileButtons();
      return true;
    }).catch(function (error) {
      state.sessionFileBusy = false;
      setSessionFileRaw((error && error.message) ? error.message : String(error), "error");
      syncSessionFileButtons();
      return false;
    });
  }

  function importSessionFromJsonFile() {
    if (state.sessionFileBusy || state.restoringSession || state.process || state.updateProcess) return Promise.resolve(false);
    var api = getNode();
    if (!api || !api.fs || !isCEP) {
      setSessionFileFeedback("sessionFileCEPOnly", "error");
      return Promise.resolve(false);
    }
    state.sessionFileBusy = true;
    syncSessionFileButtons();
    var openCall = "AIPT_sessionOpenFileDialog(" + JSON.stringify(state.language) + ");";
    return evalHost(openCall).then(function (response) {
      if (!response || response.cancelled) {
        state.sessionFileBusy = false;
        renderSessionFileFeedback();
        syncSessionFileButtons();
        return false;
      }
      if (!response.ok || !response.path) throw new Error((response && response.error) || t("sessionFileDialogError"));
      var raw = api.fs.readFileSync(response.path, "utf8");
      if (!raw || raw.length > 60 * 1024 * 1024) throw new Error(t("sessionImportBadFile"));
      var data = null;
      try { data = JSON.parse(raw); } catch (parseErr) { data = null; }
      if (!validSessionFileData(data)) throw new Error(t("sessionImportBadFile"));
      setSessionFileFeedback("sessionRestoring", "");
      setMessage("sessionRestoring");
      state.sessionFileBusy = false;
      return restoreSessionDataCore(data, {
        onSuccess: function (count) {
          setSessionFileFeedback("sessionImportDone", "success", {count: count});
          setMessage("sessionRestored", "success", {count: count});
          syncSessionFileButtons();
        },
        onError: function (msg) {
          setSessionFileRaw(msg, "error");
          setRawMessage(msg, "error");
          syncSessionFileButtons();
        }
      });
    }).catch(function (error) {
      state.sessionFileBusy = false;
      setSessionFileRaw((error && error.message) ? error.message : String(error), "error");
      syncSessionFileButtons();
      return false;
    });
  }

  function bind1019bFeatureEvents() {
    if (elements.viewModelButton) elements.viewModelButton.addEventListener("click", function () { setRawModelView(true); });
    if (elements.viewFinalButton) elements.viewFinalButton.addEventListener("click", function () { setRawModelView(false); });
    if (elements.modelPresetSelect) {
      elements.modelPresetSelect.addEventListener("change", function () {
        var key = elements.modelPresetSelect.value;
        if (key && key !== "custom") applyModelPreset(key);
      });
    }
    [elements.resolution, elements.cropRefineCheckbox, elements.smoothStartCheckbox, elements.driftSensitivity].forEach(function (el) {
      if (el) el.addEventListener("change", function () { syncModelPresetUI(); });
    });
    if (elements.trackOffsetX) {
      elements.trackOffsetX.addEventListener("input", function () { commitGroupTrackOffsetFromInputs(true); });
      elements.trackOffsetX.addEventListener("change", function () { commitGroupTrackOffsetFromInputs(false); });
    }
    if (elements.trackOffsetY) {
      elements.trackOffsetY.addEventListener("input", function () { commitGroupTrackOffsetFromInputs(true); });
      elements.trackOffsetY.addEventListener("change", function () { commitGroupTrackOffsetFromInputs(false); });
    }
    if (elements.trackOffsetResetButton) elements.trackOffsetResetButton.addEventListener("click", resetGroupTrackOffset);
    if (elements.exportSessionFileButton) elements.exportSessionFileButton.addEventListener("click", function () { exportSessionToJsonFile(); });
    if (elements.importSessionFileButton) elements.importSessionFileButton.addEventListener("click", function () { importSessionFromJsonFile(); });
    syncModelPresetUI();
    syncRawModelSwitchUI();
    syncTrackOffsetInputs();
    syncSessionFileButtons();
  }

  function deleteSessionCandidate() {
    var candidate = state.sessionCandidate;
    var api = getNode();
    if (candidate && api && api.fs) {
      try { if (candidate.path && api.fs.existsSync(candidate.path)) api.fs.unlinkSync(candidate.path); } catch (e) {}
      try {
        var defaultPath = sessionFilePathForContext(api, candidate.data.context);
        if (api.fs.existsSync(defaultPath)) api.fs.unlinkSync(defaultPath);
      } catch (e2) {}
    }
    state.sessionCandidate = null;
    state.lastSessionCoreJson = "";
    renderSessionBanner();
    setMessage("sessionDeleted", "");
  }

  function installSessionPersistence() {
    var flush = function () {
      if (state.sessionSaveTimer) { clearTimeout(state.sessionSaveTimer); state.sessionSaveTimer = null; }
      saveSessionNow();
    };
    if (window.addEventListener) {
      window.addEventListener("beforeunload", flush);
      window.addEventListener("pagehide", flush);
    }
    if (elements.sessionRestoreButton) elements.sessionRestoreButton.addEventListener("click", restoreSessionFromBanner);
    if (elements.sessionDismissButton) elements.sessionDismissButton.addEventListener("click", function () {
      state.sessionBannerDismissed = true;
      renderSessionBanner();
    });
    if (elements.sessionDeleteButton) elements.sessionDeleteButton.addEventListener("click", deleteSessionCandidate);
    renderSessionBanner();
    setTimeout(maybeOfferSessionRestore, 2600);
    setTimeout(maybeOfferSessionRestore, 6000);
  }

  /* Manual edit removal (back to model) + Undo/Redo history for edits */

  var manualEditHistory = {undo: [], redo: [], lastTime: 0, lastKey: ""};

  function cloneManualMap(map) {
    var out = {};
    for (var k in (map || {})) if (Object.prototype.hasOwnProperty.call(map, k) && map[k] !== undefined) out[k] = (map[k] && map[k].slice) ? map[k].slice() : map[k];
    return out;
  }

  function captureManualEditSnapshot() {
    var groups = {}, points = {};
    (state.groups || []).forEach(function (g) {
      groups[g.id] = {pos: cloneManualMap(g.manualPositions), rot: cloneManualMap(g.manualRotations), scale: cloneManualMap(g.manualScales)};
    });
    (state.points || []).forEach(function (p) {
      points[p.id] = {x: p.x, y: p.y, frame: p.frame, manualFrames: cloneManualMap(p.manualFrames)};
    });
    return {frame: state.currentFrame, groups: groups, points: points};
  }

  function pushManualEditHistory(coalesceMs) {
    var now = (typeof Date !== "undefined" && Date.now) ? Date.now() : 0;
    var key = String(state.activeGroupId || "") + ":" + String(state.currentFrame) + ":" + String(state.patchEditChannel || "pos");
    var lastEntry = manualEditHistory.undo[manualEditHistory.undo.length - 1];
    var shouldCoalesce = coalesceMs > 0 && (now - manualEditHistory.lastTime) < coalesceMs && manualEditHistory.lastKey === key && manualEditHistory.undo.length > 0 && !(lastEntry && lastEntry.kind);
    manualEditHistory.lastTime = now;
    manualEditHistory.lastKey = key;
    if (shouldCoalesce) {
      manualEditHistory.redo = [];
      return;
    }
    manualEditHistory.undo.push(captureManualEditSnapshot());
    if (manualEditHistory.undo.length > 80) manualEditHistory.undo.shift();
    manualEditHistory.redo = [];
    if (typeof updatePatchControls === "function") { try { updatePatchControls(); } catch (e) {} }
  }

  function cloneStructureData(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function captureStructureSnapshot(kind) {
    return {
      kind: kind || "structure",
      frame: state.currentFrame,
      groupsData: cloneStructureData(state.groups || []),
      pointsData: cloneStructureData(state.points || []),
      activeGroupId: state.activeGroupId || null,
      groupSelection: (state.groupSelection || []).slice(),
      addTargetGroupId: state.addTargetGroupId || null
    };
  }

  function pushStructureUndoSnapshot() {
    if (state.process) return;
    manualEditHistory.undo.push(captureStructureSnapshot("structure"));
    if (manualEditHistory.undo.length > 80) manualEditHistory.undo.shift();
    manualEditHistory.redo = [];
    manualEditHistory.lastTime = 0;
    manualEditHistory.lastKey = "";
  }

  function applyManualEditSnapshot(snap) {
    if (!snap) return;
    if (snap.kind === "structure" && snap.groupsData && snap.pointsData) {
      state.groups = cloneStructureData(snap.groupsData);
      state.points = cloneStructureData(snap.pointsData);
      state.activeGroupId = snap.activeGroupId || (state.groups[0] && state.groups[0].id) || null;
      state.groupSelection = (snap.groupSelection || []).filter(function (id) { return !!findGroup(id); });
      state.addTargetGroupId = snap.addTargetGroupId || null;
      state.adjustPointId = null;
      state.currentFrame = clamp(Math.round(Number(snap.frame) || minFrame()), minFrame(), maxFrame());
      if (typeof updateTimeUI === "function") updateTimeUI();
      updatePointDisplay();
      updateButtons();
      drawOverlay();
      if (typeof drawCurrentPatch === "function") drawCurrentPatch();
      if (typeof updatePatchControls === "function") updatePatchControls();
      if (typeof scheduleSessionSave === "function") scheduleSessionSave();
      return;
    }
    (state.groups || []).forEach(function (g) {
      if (Object.prototype.hasOwnProperty.call(snap.groups, g.id)) {
        var gs = snap.groups[g.id];
        if (gs && (gs.pos || gs.rot || gs.scale)) {
          g.manualPositions = cloneManualMap(gs.pos);
          g.manualRotations = cloneManualMap(gs.rot);
          g.manualScales = cloneManualMap(gs.scale);
        } else {
          g.manualPositions = cloneManualMap(gs);
        }
        g.smoothedResult = null;
        g.smoothHistory = [];
      }
    });
    (state.points || []).forEach(function (p) {
      var sp = snap.points[p.id];
      if (sp) {
        p.x = sp.x;
        p.y = sp.y;
        if (typeof sp.frame === "number") p.frame = sp.frame;
        p.manualFrames = cloneManualMap(sp.manualFrames);
      }
    });
    var targetFrame = clamp(Math.round(Number(snap.frame) || minFrame()), minFrame(), maxFrame());
    state.currentFrame = targetFrame;
    if (typeof updateTimeUI === "function") updateTimeUI();
    updatePointDisplay();
    updateButtons();
    drawOverlay();
    if (typeof drawCurrentPatch === "function") drawCurrentPatch();
    if (typeof updatePatchControls === "function") updatePatchControls();
    if (typeof startPatchFrameRender === "function" && typeof patchCachePlayer !== "undefined" && patchCachePlayer && patchCachePlayer.active) {
      startPatchFrameRender(state.currentFrame);
    }
    if (typeof scheduleSessionSave === "function") scheduleSessionSave();
  }

  function undoManualEditHistory() {
    if (!manualEditHistory.undo.length || state.process) {
      setMessage("nothingToUndoManual", "");
      return false;
    }
    var snap = manualEditHistory.undo.pop();
    manualEditHistory.redo.push(snap.kind === "structure" ? captureStructureSnapshot("structure") : captureManualEditSnapshot());
    applyManualEditSnapshot(snap);
    setMessage("manualUndoDone", "");
    return true;
  }

  function redoManualEditHistory() {
    if (!manualEditHistory.redo.length || state.process) {
      setMessage("nothingToRedoManual", "");
      return false;
    }
    var snap = manualEditHistory.redo.pop();
    manualEditHistory.undo.push(snap.kind === "structure" ? captureStructureSnapshot("structure") : captureManualEditSnapshot());
    applyManualEditSnapshot(snap);
    setMessage("manualRedoDone", "");
    return true;
  }

  function clearManualEditsAtFrameAllGroups(frame, onlyGroupId) {
    if (!state.context || state.process) return false;
    var f = Math.round(Number(frame));
    if (!isFinite(f)) return false;
    var touched = false;
    var groupsInScope = onlyGroupId ? (state.groups || []).filter(function (g) { return g.id === onlyGroupId; }) : (state.groups || []);
    var pointsInScope = onlyGroupId ? (state.points || []).filter(function (p) { return p.groupId === onlyGroupId; }) : (state.points || []);
    groupsInScope.forEach(function (g) {
      if ((g.manualPositions && g.manualPositions[f]) ||
          (g.manualRotations && g.manualRotations[f] !== undefined) ||
          (g.manualScales && g.manualScales[f])) touched = true;
    });
    pointsInScope.forEach(function (p) {
      if (p.manualFrames && p.manualFrames[f]) touched = true;
    });
    if (!touched) return false;
    pushManualEditHistory(0);
    groupsInScope.forEach(function (g) {
      if ((g.manualPositions && g.manualPositions[f]) ||
          (g.manualRotations && g.manualRotations[f] !== undefined) ||
          (g.manualScales && g.manualScales[f])) {
        if (g.manualPositions) delete g.manualPositions[f];
        if (g.manualRotations) delete g.manualRotations[f];
        if (g.manualScales) delete g.manualScales[f];
        g.smoothedResult = null;
        g.smoothHistory = [];
      }
    });
    pointsInScope.forEach(function (p) {
      if (p.manualFrames && p.manualFrames[f]) {
        delete p.manualFrames[f];
      }
      if (p.result && p.result.tracks && p.result.tracks[0] && p.result.tracks[0].manual) {
        var idx = window.AIPT_Multi.positionIndex(p.result, f);
        if (idx >= 0) p.result.tracks[0].manual[idx] = false;
      }
    });
    updatePointDisplay();
    updateButtons();
    drawOverlay();
    if (typeof drawCurrentPatch === "function") drawCurrentPatch();
    if (typeof updatePatchControls === "function") updatePatchControls();
    if (typeof scheduleSessionSave === "function") scheduleSessionSave();
    setMessage("manualEditRemovedToModel", "success", {frame: f - minFrame()});
    return true;
  }

  /* Unified diagnostic timeline */

  var diagTimelineCache = {key: "", canvas: null, info: null};

  function updateDiagnosticTimelineCollapseUI() {
    if (!elements.diagnosticTimeline) return;
    var collapsed = !!state.diagTimelineCollapsed;
    elements.diagnosticTimeline.classList.toggle("is-collapsed", collapsed);
    if (elements.diagnosticTimelineBody) elements.diagnosticTimelineBody.hidden = collapsed;
    if (elements.diagnosticTimelineToggle) elements.diagnosticTimelineToggle.setAttribute("aria-expanded", collapsed ? "false" : "true");
    if (!collapsed) drawDiagnosticTimeline();
  }

  function clearDiagnosticTimeline() {
    diagTimelineCache.key = "";
    diagTimelineCache.info = null;
    if (elements.diagnosticTimelineCanvas && elements.diagnosticTimelineCanvas.getContext) {
      try {
        var c = elements.diagnosticTimelineCanvas;
        c.getContext("2d").clearRect(0, 0, c.width || 320, c.height || 52);
      } catch (e) {}
    }
  }

  function diagnosticScopeGroups() {
    var all = state.groups || [];
    if (!all.length) return all;
    var wantId = state.diagGroupId || state.activeGroupId || null;
    if (!wantId) return all;
    var chosen = null;
    for (var i = 0; i < all.length; i++) {
      if (all[i].id === wantId) { chosen = all[i]; break; }
    }
    if (!chosen) return all;
    if (chosen.enabled) return [chosen];
    var copy = {};
    for (var k in chosen) copy[k] = chosen[k];
    copy.enabled = true;
    return [copy];
  }

  function drawDiagnosticTimeline(problems) {
    var canvas = elements.diagnosticTimelineCanvas;
    if (!canvas || state.diagTimelineCollapsed) return;
    if (!state.context || !window.AIPT_Multi || !canvas.getContext) { clearDiagnosticTimeline(); return; }
    if (!problems) problems = window.AIPT_Multi.collectProblems(state.points, state.groups, state.context.sourceWidth, state.context.sourceHeight);
    var cssW = canvas.clientWidth || (canvas.parentNode && canvas.parentNode.clientWidth) || 320;
    var cssH = 52;
    var dpr = Math.min(2, (typeof window !== "undefined" && window.devicePixelRatio) || 1);
    var minF = minFrame(), maxF = maxFrame();
    var span = Math.max(1, maxF - minF + 1);

    var anchorList = [], cutList = [];
    var scopeGroups = diagnosticScopeGroups();
    scopeGroups.forEach(function (g) {
      if (!g.enabled) return;
      pointsForGroup(g.id).forEach(function (p) {
        if (p.enabled && Number(p.frame) >= minF && Number(p.frame) <= maxF) anchorList.push({frame: Number(p.frame), color: g.color || p.color || "#9699e6"});
      });
      (g.sceneCuts || []).forEach(function (cf) { cutList.push(Number(cf)); });
    });

    function mapHash(map) {
      var h = 0, c = 0;
      if (!map) return "0";
      for (var k in map) if (map[k]) { h = (h * 31 + Number(k)) | 0; c++; }
      return c + ":" + h;
    }
    var sig = [scopeGroups.map(function (g) { return g.id; }).join(","), minF, maxF, cssW, dpr, mapHash(problems.occludedMap), mapHash(problems.jumpMap), mapHash(problems.manualMap),
      anchorList.map(function (a) { return a.frame + ":" + a.color; }).join(","), cutList.join(",")].join("|");

    var pad = 3, innerW = Math.max(1, cssW - pad * 2), slot = innerW / span;
    var ctx = canvas.getContext("2d");
    if (!ctx) return;
    try {
      if (diagTimelineCache.key !== sig || !diagTimelineCache.canvas) {
        var off = document.createElement("canvas");
        off.width = Math.max(1, Math.round(cssW * dpr));
        off.height = Math.round(cssH * dpr);
        var octx = off.getContext("2d");
        octx.scale(dpr, dpr);
        octx.fillStyle = "#1b1b1f";
        octx.fillRect(0, 0, cssW, cssH);
        octx.fillStyle = "#242429";
        octx.fillRect(pad, 1, innerW, 11);
        octx.fillRect(pad, 14, innerW, 12);
        octx.fillRect(pad, 28, innerW, 12);
        octx.fillRect(pad, 42, innerW, 8);

        function xAt(frame) { return pad + (frame - minF) * slot; }
        function drawMapBars(map, color, y, h) {
          if (!map) return;
          octx.fillStyle = color;
          for (var k in map) {
            if (!map[k]) continue;
            var f = Number(k);
            if (f < minF || f > maxF) continue;
            var bx = xAt(f);
            octx.fillRect(bx, y, Math.max(1, slot + 0.55), h);
          }
        }
        drawMapBars(problems.occludedMap, "#ff5964", 14, 12);
        drawMapBars(problems.jumpMap, "#ff9f43", 14, 12);
        drawMapBars(problems.manualMap, "#ffd166", 28, 12);

        for (var a = 0; a < anchorList.length; a++) {
          var item = anchorList[a];
          var ax = xAt(item.frame);
          octx.fillStyle = item.color;
          octx.fillRect(Math.max(pad, ax - 0.8), 1, Math.max(1.8, slot * 0.6), 11);
          octx.fillRect(Math.max(pad, ax - 1.5), 0, 3, 3);
        }
        for (var ci = 0; ci < cutList.length; ci++) {
          if (cutList[ci] < minF || cutList[ci] > maxF) continue;
          octx.fillStyle = "rgba(110, 168, 255, 0.75)";
          octx.fillRect(xAt(cutList[ci]), 0, 1, cssH - 1);
        }
        canvas.width = off.width;
        canvas.height = off.height;
        diagTimelineCache.canvas = off;
        diagTimelineCache.key = sig;
      }
      canvas.width = Math.max(1, Math.round(cssW * dpr));
      canvas.height = Math.round(cssH * dpr);
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, cssW, cssH);
      ctx.drawImage(diagTimelineCache.canvas, 0, 0, cssW, cssH);
      var px = pad + (state.currentFrame - minF + 0.5) * slot;
      px = clamp(px, pad, cssW - pad);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(Math.round(px) - 0.75, 0, 1.5, cssH);
      ctx.fillStyle = "#b9bbf2";
      ctx.beginPath();
      ctx.moveTo(px - 4, 0);
      ctx.lineTo(px + 4, 0);
      ctx.lineTo(px, 5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      diagTimelineCache.info = {
        minF: minF, maxF: maxF, span: span, pad: pad, innerW: innerW, cssW: cssW,
        occMap: problems.occludedMap || {}, jumpMap: problems.jumpMap || {}, manualMap: problems.manualMap || {},
        anchors: anchorList
      };
    } catch (error) {}
  }

  function diagTimelineFrameFromEvent(event) {
    var info = diagTimelineCache.info;
    if (!info || !elements.diagnosticTimelineCanvas) return null;
    var rect = elements.diagnosticTimelineCanvas.getBoundingClientRect();
    if (!rect || !rect.width) return null;
    var ratio = clamp(((event.clientX - rect.left) - info.pad) / Math.max(1, info.cssW - info.pad * 2), 0, 0.999999);
    return clamp(info.minF + Math.floor(ratio * info.span), info.minF, info.maxF);
  }

  function bindDiagnosticTimelineEvents() {
    var canvas = elements.diagnosticTimelineCanvas;
    updateDiagnosticTimelineCollapseUI();
    if (elements.diagObjectSelect && !elements.diagObjectSelect.__otBound) {
      elements.diagObjectSelect.__otBound = true;
      elements.diagObjectSelect.addEventListener("change", function () {
        var gid = elements.diagObjectSelect.value;
        if (!gid) return;
        state.diagGroupId = gid;
        state.activeGroupId = gid;
        state._diagLastActiveGroupId = gid;
        if (typeof syncCardSelectionClasses === "function") syncCardSelectionClasses();
        if (typeof updatePointDisplay === "function") updatePointDisplay();
        if (typeof updateDiagnosticsUI === "function") updateDiagnosticsUI();
        if (typeof updateButtons === "function") updateButtons();
        drawOverlay();
      });
    }
    if (elements.diagEditObjectButton && !elements.diagEditObjectButton.__otBound) {
      elements.diagEditObjectButton.__otBound = true;
      elements.diagEditObjectButton.addEventListener("click", function () { editDiagScopeObject(); });
    }
    if (elements.diagnosticTimelineToggle) {
      elements.diagnosticTimelineToggle.addEventListener("click", function () {
        state.diagTimelineCollapsed = !state.diagTimelineCollapsed;
        try { localStorage.setItem("aipt.diagTimelineCollapsed", state.diagTimelineCollapsed ? "1" : "0"); } catch (e) {}
        updateDiagnosticTimelineCollapseUI();
      });
    }
    if (!canvas) return;
    var scrubRaf = false, pendingEvent = null;
    var scrubToEvent = function (event) {
      if (state.process) return;
      var frame = diagTimelineFrameFromEvent(event);
      if (frame !== null) setCurrentFrame(frame, true);
    };
    canvas.addEventListener("pointerdown", function (event) {
      if (!state.context || state.process) return;
      event.preventDefault();
      state.diagTimelineDragging = true;
      try { canvas.setPointerCapture(event.pointerId); } catch (e) {}
      scrubToEvent(event);
    });
    canvas.addEventListener("pointermove", function (event) {
      var info = diagTimelineCache.info;
      var frame = diagTimelineFrameFromEvent(event);
      if (info && frame !== null) {
        var anchorsAt = 0;
        info.anchors.forEach(function (a) { if (a.frame === frame) anchorsAt++; });
        canvas.title = t("diagTimelineTip", {
          frame: frame - minFrame(), anchors: anchorsAt,
          occ: info.occMap[frame] ? 1 : 0, jump: info.jumpMap[frame] ? 1 : 0, manual: info.manualMap[frame] ? 1 : 0
        });
        if (info.manualMap[frame]) canvas.title += " · " + t("diagTimelineManualHint");
      }
      if (!state.diagTimelineDragging) return;
      pendingEvent = event;
      if (!scrubRaf) {
        scrubRaf = true;
        var run = function () {
          scrubRaf = false;
          if (pendingEvent) scrubToEvent(pendingEvent);
          pendingEvent = null;
        };
        if (typeof requestAnimationFrame === "function") requestAnimationFrame(run); else setTimeout(run, 16);
      }
    });
    var endScrub = function (event) {
      state.diagTimelineDragging = false;
      try { canvas.releasePointerCapture(event.pointerId); } catch (e) {}
    };
    canvas.addEventListener("contextmenu", function (event) {
      if (event && event.preventDefault) event.preventDefault();
      if (typeof clearManualEditsAtFrameAllGroups !== "function") return;
      var frame = diagTimelineFrameFromEvent(event);
      var scope = diagnosticScopeGroups();
      var onlyId = scope.length === 1 ? scope[0].id : null;
      if (frame !== null) clearManualEditsAtFrameAllGroups(frame, onlyId);
    });
    canvas.addEventListener("pointerup", endScrub);
    canvas.addEventListener("pointercancel", endScrub);
    canvas.addEventListener("pointerleave", function () {
      if (!state.diagTimelineDragging) canvas.title = t("diagTimelineToggleTitle");
    });
  }

  /* Main panel hotkeys (layout-independent via event.code) */

  function installMainPanelHotkeys() {
    document.addEventListener("keydown", function (event) {
      if (state.patchLargeOpen || (document.body && document.body.classList.contains("patch-large-open"))) return;
      if (document.body && (document.body.classList.contains("settings-open") || document.body.classList.contains("credits-open"))) return;
      if (document.getElementById && document.getElementById("whatsNewDialog")) return;

      var target = event.target;
      var tag = target && target.tagName;
      var inputType = target && target.type ? String(target.type).toLowerCase() : "";
      var isField = tag === "SELECT" || tag === "TEXTAREA" || (target && target.isContentEditable) || (tag === "INPUT" && inputType !== "range");
      if (isField) {
        if (event.key === "Escape" && target && typeof target.blur === "function") target.blur();
        return;
      }

      if (event.key === "Escape") {
        var didSomething = false;
        if (state.adjustPointId || state.addTargetGroupId) {
          state.adjustPointId = null;
          state.addTargetGroupId = null;
          updatePointDisplay();
          updateButtons();
          drawOverlay();
          didSomething = true;
        }
        if (elements.video && !elements.video.paused && typeof elements.video.pause === "function") {
          elements.video.pause();
          didSomething = true;
        }
        if (didSomething) event.preventDefault();
        return;
      }
      if ((event.ctrlKey || event.metaKey) && !event.altKey) {
        var hk = String(event.code || "");
        var isZ = hk === "KeyZ" || event.key === "z" || event.key === "Z" || event.key === "з" || event.key === "З";
        var isY = hk === "KeyY" || event.key === "y" || event.key === "Y";
        if (isZ || isY) {
          if (!state.context || state.process) return;
          event.preventDefault();
          var doRedo = !!event.shiftKey || isY;
          if (doRedo) {
            if (typeof redoManualEditHistory === "function") redoManualEditHistory();
          } else {
            if (typeof undoManualEditHistory === "function") undoManualEditHistory();
          }
          return;
        }
      }
      if (event.ctrlKey || event.metaKey || event.altKey || !state.context || state.process) return;

      var code = event.code || "";
      if ((code === "Space" || event.key === " ") && !event.repeat) {
        if (elements.playButton && !elements.playButton.disabled) {
          event.preventDefault();
          elements.playButton.click();
        }
        return;
      }
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        if (event.shiftKey || tag !== "INPUT") {
          event.preventDefault();
          var step = event.shiftKey ? 10 : 1;
          setCurrentFrame(state.currentFrame + (event.key === "ArrowLeft" ? -step : step), true);
        }
        return;
      }
      if (event.repeat) return;
      if (code === "KeyI" && elements.setRangeInButton && !elements.setRangeInButton.disabled) {
        event.preventDefault();
        elements.setRangeInButton.click();
      } else if (code === "KeyO" && elements.setRangeOutButton && !elements.setRangeOutButton.disabled) {
        event.preventDefault();
        elements.setRangeOutButton.click();
      } else if (code === "KeyN") {
        var btn = event.shiftKey ? elements.previousProblemButton : elements.nextProblemButton;
        if (btn && !btn.disabled) { event.preventDefault(); btn.click(); }
      } else if (code === "KeyA" && elements.addPointModeButton && !elements.addPointModeButton.disabled) {
        event.preventDefault();
        elements.addPointModeButton.click();
      } else if (code === "KeyE" && elements.adjustModeButton && !elements.adjustModeButton.disabled) {
        event.preventDefault();
        elements.adjustModeButton.click();
      }
    });
  }

  function init() {
    [
      "refreshButton", "updateButton", "sourceStatus", "layerName", "compName", "sourceMeta", "sourceMetaFormat", "sourceMetaRange",
      "footageLoadingPanel", "footageLoadingDetail", "footageStepLayer", "footageStepCodec", "footageStepPreview", "footageStepVideo",
      "viewerSection", "videoStage", "video", "exactVideoCanvas", "overlay", "emptyState", "resetZoomButton", "playButton",
      "previousButton", "nextButton", "timeLabel", "frameSlider", "frameLabel",
      "pointLabel", "pointList", "pointModeHint", "addPointModeButton", "importTrackButton", "adjustModeButton", "mergeGroupsButton",
      "showPathsCheckbox", "previousProblemButton", "nextProblemButton", "problemSummary", "applyButtonLabel",
      "legendOccludedButton", "legendJumpButton", "legendManualButton", "brandAuthorLink",
      "clearPointButton", "trackButton", "trackButtonLabel", "applyButton", "message",
      "progressBar", "progressLabel", "pythonPath", "checkpointPath", "ffmpegPath", "resolution",
      "device", "saveSettingsButton", "versionLabel", "updateButtonLabel", "updateChannelHint",
      "rollbackDetails", "rollbackVersion", "rollbackButton", "whatsNewButton",
      "partialTrackPanel", "partialBackwardButton", "partialForwardButton", "undoPartialButton",
      "nullOffsetX", "nullOffsetY", "smoothRadius", "smoothRadiusLabel", "smoothPosition",
      "smoothRotation", "smoothScale", "smoothIncludeStart", "smoothApplyButton", "smoothUndoButton",
      "frameEngine", "sceneMode", "sceneThreshold", "patchMinScore", "sceneScanButton", "sceneScanSummary",
      "sceneCutChips", "scenePausePanel", "scenePauseCaption", "scenePauseContinue", "scenePauseSkip", "scenePauseCancel",
      "scenePauseReason", "smoothStartCheckbox", "driftSensitivity", "cropRefineCheckbox", "settingsGearButton", "gearUpdateDot",
      "creditsButton", "creditsList", "settingsModalClose", "creditsModalClose", "overlayObjectPathsList", "overlayPathsEmpty", "overlaySettingsButton",
      "tabPointsButton", "tabGraphButton",
      "trajectoryGraphPanel", "graphPointChips", "graphEditButton", "trajectoryCanvas",
      "trackRangeIn", "trackRangeOut", "setRangeInButton", "setRangeOutButton", "resetRangeButton", "trackRangeCount",
      "overlayOpacitySlider", "overlayOpacityValue", "overlayThicknessSlider", "overlayThicknessValue", "updateBadgeButton",
      "lockViewButton", "patchLargeModal", "patchLargeBody", "patchLargeGroupLabel",
      "patchBackButton", "refineActionsBar", "refineApplyStatus", "refineApplyLayerButton", "refineCreateNullButton",
      "applyChannelPosition", "applyChannelRotation", "applyChannelScale",
      "sessionBanner", "sessionBannerText", "sessionBannerSub", "sessionRestoreButton", "sessionDismissButton", "sessionDeleteButton",
      "diagnosticTimeline", "diagnosticTimelineToggle", "diagnosticTimelineBody", "diagnosticTimelineCanvas", "diagTimelineCaret", "diagAnchorCount",
      "rawModelSwitch", "viewModelButton", "viewFinalButton", "diagObjectSelect", "diagEditObjectButton", "modelPresetSelect", "modelPresetHint",
      "trackOffsetX", "trackOffsetY", "trackOffsetResetButton", "exportSessionFileButton", "importSessionFileButton", "sessionFileStatus",
      "startupOverlay", "startupDetail", "startupStepLayer",
      "startupStepCodec", "startupStepPreview", "startupStepVideo", "startupSkipButton"
    ].forEach(function (id) { elements[id] = byId(id); });
    // Offscreen working buffers (inline comparison block was removed; large window renders into patchLargeView)
    elements.patchReferenceCanvas = document.createElement("canvas");
    elements.patchReferenceCanvas.width = 256;
    elements.patchReferenceCanvas.height = 256;
    elements.patchCurrentCanvas = document.createElement("canvas");
    elements.patchCurrentCanvas.width = 256;
    elements.patchCurrentCanvas.height = 256;
    elements.patchStatus = document.createElement("div");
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
    if (typeof initModelPresetState === "function") initModelPresetState();
    elements.versionLabel.textContent = "v" + CURRENT_VERSION;
    bindEvents();
    if (typeof bind1019bFeatureEvents === "function") bind1019bFeatureEvents();
    if (typeof installSessionPersistence === "function") installSessionPersistence();
    if (typeof installMainPanelHotkeys === "function") installMainPanelHotkeys();
    if (typeof bindDiagnosticTimelineEvents === "function") bindDiagnosticTimelineEvents();
    applyLanguage(state.language);
    setPointPanelTab(localStorage.getItem("aipt.pointPanelTab") === "graph" ? "graph" : "points");
    if (localStorage.getItem(WHATS_NEW_STORAGE_KEY) !== CURRENT_VERSION) {
      openWhatsNew(CURRENT_VERSION, true);
    }
    resizeVideoStage();
    ensureMinimumWindowWidth();
    setTimeout(ensureMinimumWindowWidth, 300);
    if (window.AIPT_PatchBigView && elements.patchLargeBody) {
      patchLargeView = window.AIPT_PatchBigView.mount(elements.patchLargeBody, "patchLarge", patchActionHandlers());
    }
    if (elements.refineActionsBar && elements.patchLargeBody) {
      elements.patchLargeBody.appendChild(elements.refineActionsBar);
    }
    installPatchEditInteraction();
    if (isCEP) {
      state.startupActive = true;
      if (elements.startupOverlay) elements.startupOverlay.hidden = false;
      if (elements.startupDetail) elements.startupDetail.textContent = t("startupSubtitle");
      startupTimer = setTimeout(function () { finishStartupLoading(); }, 30000);
      state.extensionPath = csInterface.getSystemPath(CSInterface.SystemPath.EXTENSION);
      setFootageLoading("layer", t("bootLoadingStartDetail"));
      refreshFootage();
      scheduleAutoUpdateCheck();
    } else {
      state.startupActive = true;
      finishStartupLoading();
      setMessage("openInAE", "error");
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
}());
