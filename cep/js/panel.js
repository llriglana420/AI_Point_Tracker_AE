(function () {
  "use strict";

  var CURRENT_VERSION = "1.0.17a";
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
    updatePointDisplay();
    updateEmptyPrompt();
    updateButtons();
    if (state.messageKey) setMessage(state.messageKey, state.messageType, state.messageParams);
    if (state.updateFeedback) syncUpdateFeedback();
    if (window.AIPT_UI && window.AIPT_UI.getState().whatsNew.visible) {
      openWhatsNew(state.whatsNewVersion, false);
    }
    renderCreditsList();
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
    setMessage("pointAdded", "", {frame: frame});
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
    updatePointDisplay();
    updateButtons();
    drawOverlay();
  }

  function adjustPointAt(x, y) {
    var point = findPoint(state.adjustPointId);
    if (!point) return;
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
          pointGroup.manualPositions[state.currentFrame] = [x, y];
          if (point.frame === state.currentFrame) {
            point.x = x;
            point.y = y;
          }
          state.activeGroupId = pointGroup.id;
          setMessage("manualPointAdjusted", "success", {frame: state.currentFrame});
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
        setMessage("manualPointAdjusted", "success", {frame: state.currentFrame});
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
      track.positions[index] = [x, y];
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
    setMessage("manualPointAdjusted", "success", {frame: state.currentFrame});
    updatePointDisplay();
    updateButtons();
    drawOverlay();
  }

  function mergeSelectedGroups() {
    var selected = state.groupSelection.filter(function (id) { return !!findGroup(id); });
    if (selected.length < 2 || state.process) return;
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
    elements.pointList.innerHTML = "";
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

      var opacityLabel = createElement("label", "opacity-key-label");
      opacityLabel.title = t("opacityKeysTitle");
      var opacityBox = createElement("input");
      opacityBox.type = "checkbox";
      opacityBox.checked = !!group.writeOpacity;
      opacityBox.disabled = busy;
      opacityBox.setAttribute("aria-label", t("opacityKeysTitle"));
      opacityBox.addEventListener("change", function () { group.writeOpacity = opacityBox.checked; });
      opacityLabel.appendChild(opacityBox);
      opacityLabel.appendChild(createElement("span", "", t("writeOpacityShort")));
      hiddenRow.appendChild(opacityLabel);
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
          frame: point.frame, x: point.x.toFixed(0), y: point.y.toFixed(0)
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
        var jumpButton = createActionButton(t("jumpShort"), "member-action", function () {
          state.activeGroupId = group.id;
          setCurrentFrame(point.frame, true);
          updatePointDisplay();
        }, t("jumpToQuery"));
        var rowAdjustButton = createActionButton(t("adjustPointAction"), "member-action" + (point.id === state.adjustPointId ? " is-active" : ""), function () {
          state.activeGroupId = group.id;
          if (state.adjustPointId === point.id) {
            state.adjustPointId = null;
            updatePointDisplay();
            updateButtons();
            drawOverlay();
          } else {
            toggleAdjustMode(group.id, point.id);
          }
        }, t("adjustPointActionTitle"));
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
        memberActionsGroup.appendChild(jumpButton);
        memberActionsGroup.appendChild(rowAdjustButton);
        memberActionsGroup.appendChild(removeButton);
        memberRow.appendChild(memberActionsGroup);
        membersList.appendChild(memberRow);
      });
      card.appendChild(membersList);

      var actions = createElement("div", "object-actions");
      var trackIds = members.filter(function (point) { return point.enabled; }).map(function (point) { return point.id; });
      var retrack = createActionButton(t("retrackObject"), "object-action", function () {
        state.activeGroupId = group.id;
        runTracking(trackIds);
      }, t("retrackObject"));
      retrack.disabled = busy || !group.enabled || !trackIds.length;
      var groupInAdjust = !!(state.adjustPointId && members.some(function (point) { return point.id === state.adjustPointId; }));
      var adjust = createActionButton(groupInAdjust ? t("finishAdjust") : t("adjustObject"), "object-action" + (groupInAdjust ? " is-finish-adjust" : ""), function () {
        if (groupInAdjust) toggleAdjustMode();
        else toggleAdjustMode(group.id);
      }, t("adjustMode"));
      adjust.disabled = busy || !members.length;
      var addHere = createActionButton(t("addPointToObject"), "object-action object-add-point", function () {
        toggleAddTargetGroup(group.id);
      }, t("addPointToObjectTitle"));
      addHere.disabled = busy || !group.enabled;
      if (group.id === state.addTargetGroupId) addHere.classList.add("is-active");
      actions.appendChild(addHere);
      actions.appendChild(retrack);
      actions.appendChild(adjust);

      var selectLabel = createElement("label", "merge-check");
      var selectInput = createElement("input");
      selectInput.type = "checkbox";
      selectInput.checked = state.groupSelection.indexOf(group.id) !== -1;
      selectInput.disabled = busy;
      selectInput.setAttribute("aria-label", t("mergeSelected"));
      selectInput.addEventListener("change", function () {
        if (selectInput.checked && state.groupSelection.indexOf(group.id) === -1) state.groupSelection.push(group.id);
        if (!selectInput.checked) state.groupSelection = state.groupSelection.filter(function (id) { return id !== group.id; });
        updateButtons();
      });
      selectLabel.appendChild(selectInput);
      selectLabel.appendChild(createElement("span", "", t("mergeShort")));
      actions.appendChild(selectLabel);
      card.appendChild(actions);
      elements.pointList.appendChild(card);
    });
    elements.addPointModeButton.classList.toggle("is-active", !state.adjustPointId && !state.addTargetGroupId);
    elements.adjustModeButton.classList.toggle("is-active", !!state.adjustPointId);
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

  function updatePointDisplay() {
    renderPointList();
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
    if (state.scenePause) {
      elements.pointModeHint.textContent = t("scenePauseHint");
      elements.pointModeHint.classList.toggle("is-adjusting", true);
      return;
    }
    var adjustPoint = findPoint(state.adjustPointId);
    var adjustGroup = adjustPoint ? findGroup(adjustPoint.groupId) : null;
    var targetGroup = state.addTargetGroupId ? findGroup(state.addTargetGroupId) : null;
    if (adjustPoint && adjustGroup) {
      elements.pointModeHint.textContent = t("adjustPointHint", {name: adjustGroup.name, anchorFrame: adjustPoint.frame, frame: state.currentFrame});
      elements.pointModeHint.classList.toggle("is-adjusting", true);
    } else if (targetGroup) {
      var targetKey = (!targetGroup.mode || targetGroup.mode === "chain") ? "addTargetHint" : "addTargetMultiHint";
      elements.pointModeHint.textContent = t(targetKey, {name: targetGroup.name, frame: state.currentFrame});
      elements.pointModeHint.classList.toggle("is-adjusting", false);
    } else {
      elements.pointModeHint.textContent = t("addModeHint");
      elements.pointModeHint.classList.toggle("is-adjusting", false);
    }
  }

  function firstProblemFrame(map) {
    var keys = Object.keys(map || {}).map(Number).sort(function (a, b) { return a - b; });
    return keys.length ? keys[0] : null;
  }

  function updateDiagnosticsUI() {
    if (!elements.problemSummary || !state.context) return;
    var problems = window.AIPT_Multi.collectProblems(state.points, state.groups, state.context.sourceWidth, state.context.sourceHeight);
    var totalCount = problems.problemCount || problems.manualCount || 0;
    elements.problemSummary.textContent = totalCount ? t("problemSummaryTotal", {count: totalCount}) : t("noProblems");
    var chips = [
      {el: elements.legendOccludedButton, count: problems.occludedCount, map: problems.occludedMap, shortKey: "diagOccShort", titleKey: "diagOccTitle"},
      {el: elements.legendJumpButton, count: problems.jumpCount, map: problems.jumpMap, shortKey: "diagJumpShort", titleKey: "diagJumpTitle"},
      {el: elements.legendManualButton, count: problems.manualCount, map: problems.manualMap, shortKey: "diagManualShort", titleKey: "diagManualTitle"}
    ];
    chips.forEach(function (chip) {
      if (!chip.el) return;
      chip.el.textContent = t(chip.shortKey, {count: chip.count});
      chip.el.disabled = !chip.count || !!state.process;
      chip.el.title = chip.count ? t(chip.titleKey, {count: chip.count, frame: firstProblemFrame(chip.map)}) : chip.el.textContent;
    });
    elements.previousProblemButton.disabled = !problems.frames.length || !!state.process;
    elements.nextProblemButton.disabled = !problems.frames.length || !!state.process;
  }

  function jumpToProblemKind(kind) {
    if (!state.context || state.process) return;
    var problems = window.AIPT_Multi.collectProblems(state.points, state.groups, state.context.sourceWidth, state.context.sourceHeight);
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
    var problems = window.AIPT_Multi.collectProblems(state.points, state.groups, state.context.sourceWidth, state.context.sourceHeight);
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
    if (elements.applyButtonLabel) elements.applyButtonLabel.textContent = t("applyObjects", {
      count: state.groups.filter(function (group) {
        return group.enabled && !!window.AIPT_Multi.buildGroupResult(group, state.points);
      }).length
    });
    elements.refreshButton.disabled = running || updating || extraBusy || !!state.previewProcess || !!state.probeProcess;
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
    if (typeof updatePointModeHint === "function") updatePointModeHint();
    if (typeof updatePartialButtons === "function") updatePartialButtons();
    if (state.sceneScanDoneOnce && typeof renderSceneCutChips === "function") renderSceneCutChips();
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

  function drawOverlayTrack(result, manualMap, color, isActive, label, width, cross, frameColors, hiddenMode) {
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
    if (hasDash) context.setLineDash([]);
    context.lineWidth = Math.max(isActive ? 2.5 : 1.8, width / (isActive ? 280 : 380)) * lsTrack;
    context.globalAlpha = isActive ? 0.96 : 0.62;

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

  function drawOverlay() {
    if (typeof drawTrajectoryGraph === "function") drawTrajectoryGraph();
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
    if (!state.showTrajectories) return;

    var cross = Math.max(9, width / 90) * ((state.overlayLineScale && isFinite(state.overlayLineScale)) ? state.overlayLineScale : 1);
    context.lineCap = "round";
    context.lineJoin = "round";

    state.groups.forEach(function (group, groupIndex) {
      if (!group.enabled) return;
      var isActive = group.id === state.activeGroupId;
      var label = String(group.number || (groupIndex + 1));
      var members = pointsForGroup(group.id);

      if (!group.mode || group.mode === "chain") {
        var chainResult = window.AIPT_Multi.buildGroupResult(group, state.points);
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
          drawOverlayTrack(chainResult, null, group.color, isActive, label, width, cross, chainColors, group.whenHidden || "model");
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
        drawOverlayTrack(point.result, point.manualFrames, point.color || group.color, isActive, "", width, cross, null, group.whenHidden || "model");
        if (point.result && state.currentFrame !== point.frame) {
          var pIdx = window.AIPT_Multi.positionIndex(point.result, state.currentFrame);
          var pTrack = point.result.tracks[0];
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
      if (transformPositions.length >= 2) {
        context.globalAlpha = 0.78;
        context.beginPath();
        context.moveTo(transformPositions[0][0], transformPositions[0][1]);
        for (var k = 1; k < transformPositions.length; k++) context.lineTo(transformPositions[k][0], transformPositions[k][1]);
        context.lineWidth = Math.max(1.5, width / 480);
        context.strokeStyle = group.color;
        context.stroke();
      }
      var groupResult = window.AIPT_Multi.buildGroupResult(group, state.points);
      drawOverlayTrack(groupResult, null, group.color, isActive, label, width, cross, null, group.whenHidden || "model");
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
    clearDirectPreviewTimer();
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

  function prepareSourcePreview(context) {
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
    if (open) {
      document.body.classList.remove("credits-open");
      if (elements.creditsButton) elements.creditsButton.classList.remove("is-active");
    }
    if (elements.settingsGearButton) elements.settingsGearButton.classList.toggle("is-active", open);
    if (open && elements.settingsModalClose && elements.settingsModalClose.focus) {
      try { elements.settingsModalClose.focus(); } catch (focusErr) {}
    }
  }

  function toggleCreditsPanel(forceOpen) {
    if (!document.body) return;
    var open = typeof forceOpen === "boolean" ? forceOpen : !document.body.classList.contains("credits-open");
    document.body.classList.toggle("credits-open", open);
    if (open) {
      document.body.classList.remove("settings-open");
      if (elements.settingsGearButton) elements.settingsGearButton.classList.remove("is-active");
      renderCreditsList();
    }
    if (elements.creditsButton) elements.creditsButton.classList.toggle("is-active", open);
    if (open && elements.creditsModalClose && elements.creditsModalClose.focus) {
      try { elements.creditsModalClose.focus(); } catch (focusErr) {}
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
      role: {ru: "Распространение и тестирование", en: "Promotion & testing"},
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
    for (f = minF; f < maxF; f++) {
      var si = window.AIPT_Multi.positionIndex(result, f);
      if (si < 0) continue;
      var isOcc = track.occluded && track.occluded[si];
      var isManual = (selected.manualFrames && selected.manualFrames[f]) || (track.manual && track.manual[si]);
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
      args.push("--smooth-start", elements.smoothStartCheckbox.checked ? "14" : "0");
    }
    if (elements.cropRefineCheckbox && elements.cropRefineCheckbox.checked) {
      args.push("--crop-refine");
    }
    if (elements.driftSensitivity && elements.driftSensitivity.value) {
      args.push("--drift-sensitivity", elements.driftSensitivity.value);
    }
    return args;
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
                title: t("overlaySceneTrackTitle"),
                detail: t("overlayFrameDetail", {frame: event.frame, current: event.current, total: event.total}),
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
            if (event.stage === "downloading_checkpoint") {
              setProgress(0, true, true, "", {title: t("overlayCheckpointTitle"), detail: event.message || "", cancelLabel: t("cancelTracking")});
            } else {
              setProgress((batchIndex / batches.length) * 100, true, event.stage === "initializing", "", {
                title: event.stage === "initializing" ? t("overlayInitTitle") : (event.stage === "crop_refine" ? t("overlayCropTitle") : t("overlayTrackingTitle")),
                detail: event.message || "",
                cancelLabel: t("cancelTracking")
              });
            }
            setRawMessage(event.message);
          } else if (event.type === "progress") {
            var overall = ((batchIndex + (Number(event.percent) || 0) / 100) / batches.length) * 100;
            var batchEst = estimateBatchFrames(batch);
            var doneEst = completedEstimatedFrames + Math.min(batchEst, Number(event.current) || 0);
            var fraction = totalEstimatedFrames > 0 ? doneEst / totalEstimatedFrames : overall / 100;
            var etaSec = window.AIPT_Multi && window.AIPT_Multi.updateEtaTracker ? window.AIPT_Multi.updateEtaTracker(etaTracker, fraction, Date.now()) : null;
            var etaText = fraction > 0.002 ? (etaSec === null ? t("etaEstimating") : t("etaRemaining", {time: formatEtaTime(etaSec)})) : "";
            setProgress(overall, true, false, etaText, {
              title: partialMode ? t("overlayPartialTitle") : t("overlayTrackingTitle"),
              detail: t("overlayFrameDetail", {frame: event.frame, current: event.current, total: event.total}),
              cancelLabel: t("cancelTracking")
            });
            setMessage("progress", "", {
              direction: t(event.direction === "backward" ? "directionBackward" : "directionForward"),
              frame: event.frame, current: event.current, total: event.total
            });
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
    elements.adjustModeButton.addEventListener("click", function () { toggleAdjustMode(); });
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
      if (document.getElementById("whatsNewDialog")) return;
      if (document.body.classList.contains("credits-open")) {
        toggleCreditsPanel(false);
      } else if (document.body.classList.contains("settings-open")) {
        toggleSettingsPanel(false);
      }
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
      state.showTrajectories = elements.showPathsCheckbox.checked;
      drawOverlay();
    });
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
      setMessage("videoLoaded");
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
        /* Container metadata can load even when CEP cannot decode frames. */
        fallbackToFFmpegPreview();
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

  function init() {
    [
      "refreshButton", "updateButton", "sourceStatus", "layerName", "compName", "sourceMeta",
      "viewerSection", "videoStage", "video", "overlay", "emptyState", "resetZoomButton", "playButton",
      "previousButton", "nextButton", "timeLabel", "frameSlider", "frameLabel",
      "pointLabel", "pointList", "pointModeHint", "addPointModeButton", "adjustModeButton", "mergeGroupsButton",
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
      "creditsButton", "creditsList", "settingsModalClose", "creditsModalClose", "tabPointsButton", "tabGraphButton",
      "trajectoryGraphPanel", "graphPointChips", "graphEditButton", "trajectoryCanvas",
      "trackRangeIn", "trackRangeOut", "setRangeInButton", "setRangeOutButton", "resetRangeButton", "trackRangeCount",
      "overlayOpacitySlider", "overlayOpacityValue", "overlayThicknessSlider", "overlayThicknessValue", "updateBadgeButton"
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
    setPointPanelTab(localStorage.getItem("aipt.pointPanelTab") === "graph" ? "graph" : "points");
    if (localStorage.getItem(WHATS_NEW_STORAGE_KEY) !== CURRENT_VERSION) {
      openWhatsNew(CURRENT_VERSION, true);
    }
    resizeVideoStage();
    ensureMinimumWindowWidth();
    setTimeout(ensureMinimumWindowWidth, 300);
    if (isCEP) {
      state.extensionPath = csInterface.getSystemPath(CSInterface.SystemPath.EXTENSION);
      refreshFootage();
      scheduleAutoUpdateCheck();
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
