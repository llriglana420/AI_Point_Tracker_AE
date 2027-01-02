/* Shared large patch-comparison view used by the in-panel modal and the pop-out window. */
(function (global) {
  "use strict";

  function el(root, role) {
    return root.querySelector('[data-role="' + role + '"]');
  }

  function setText(node, value) {
    var text = String(value);
    if (node && node.textContent !== text) node.textContent = text;
  }

  function mount(container, prefix, handlers) {
    handlers = handlers || {};
    container.innerHTML =
      '<div class="patch-big-toolbar">' +
        '<div class="patch-big-selectors">' +
          '<label class="patch-big-select-field"><span data-role="objectLabel"></span>' +
            '<select data-role="objectSelect"></select></label>' +
          '<label class="patch-big-select-field"><span data-role="refSourceLabel"></span>' +
            '<select data-role="refSourceSelect">' +
              '<option value="model" data-role="refSourceModelOpt"></option>' +
              '<option value="anchor" data-role="refSourceAnchorOpt"></option>' +
            '</select></label>' +
          '<label class="patch-big-select-field"><span data-role="refLabel"></span>' +
            '<select data-role="refSelect"></select></label>' +
        '</div>' +
        '<div class="patch-mode-switch patch-big-mode-switch" role="group">' +
          '<button type="button" data-role="modeSide" data-patch-big-mode="side"></button>' +
          '<button type="button" data-role="modeOverlay" data-patch-big-mode="overlay"></button>' +
          '<button type="button" data-role="modeDiff" data-patch-big-mode="diff"></button>' +
        '</div>' +
      '</div>' +
      '<div class="patch-stage patch-big-stage is-side" data-role="stage">' +
        '<div class="patch-item patch-reference-item" data-role="refItem">' +
          '<span class="patch-item-caption" data-role="refCaption">Reference</span>' +
          '<div class="patch-canvas-frame"><canvas data-role="refCanvas" width="320" height="320"></canvas></div>' +
        '</div>' +
        '<div class="patch-item patch-current-item">' +
          '<span class="patch-item-caption" data-role="curCaption">Current</span>' +
          '<div class="patch-canvas-frame"><canvas data-role="curCanvas" width="320" height="320"></canvas></div>' +
        '</div>' +
      '</div>' +
      '<div class="patch-opacity-row" data-role="opacityRow" hidden>' +
        '<label><span data-role="opacityLabel"></span>' +
          '<input type="range" data-role="opacitySlider" min="10" max="100" step="5" value="50"></label>' +
        '<span class="patch-opacity-value" data-role="opacityValue">50%</span>' +
      '</div>' +
      '<div class="patch-opacity-row" data-role="diffRow" hidden>' +
        '<label><span data-role="diffGainLabel"></span>' +
          '<input type="range" data-role="diffSlider" min="1" max="10" step="0.5" value="3"></label>' +
        '<span class="patch-opacity-value" data-role="diffValue">×3</span>' +
      '</div>' +
      '<div class="patch-diff-mean" data-role="diffMean" hidden></div>' +
      '<div class="patch-channel-bar">' +
        '<button type="button" data-role="chanPos" data-patch-channel="pos" aria-pressed="false"></button>' +
        '<button type="button" data-role="chanRot" data-patch-channel="rot" aria-pressed="false"></button>' +
        '<button type="button" data-role="chanScale" data-patch-channel="scale" aria-pressed="false"></button>' +
      '</div>' +
      '<div class="patch-edit-bar">' +
        '<button type="button" class="patch-edit-toggle-button" data-role="editToggle" aria-pressed="false"></button>' +
        '<button type="button" class="patch-edit-action-button" data-role="undoEditBtn"></button>' +
        '<button type="button" class="patch-edit-action-button" data-role="resetFrameBtn"></button>' +
        '<button type="button" class="patch-edit-action-button patch-reset-all-btn" data-role="resetAllEditBtn"></button>' +
      '</div>' +
      '<div class="patch-channel-value-row" data-role="channelValueRow" hidden>' +
        '<label data-role="rotField" hidden><span data-role="rotValueLabel"></span><input type="number" data-role="rotInput" step="1" min="-36000" max="36000"><b>°</b></label>' +
        '<label data-role="scaleField" hidden><span data-role="scaleValueLabel"></span><input type="number" data-role="scaleInput" step="1" min="5" max="2000"><b>%</b></label>' +
      '</div>' +
      '<div class="patch-edit-hint" data-role="editHint" hidden></div>' +
      '<div class="patch-diag-graph-wrap" data-role="diagGraphWrap">' +
        '<div class="patch-diag-graph-head">' +
          '<button type="button" class="patch-diag-graph-toggle" data-role="diagGraphToggle" aria-expanded="true">' +
            '<span class="patch-diag-graph-caret" data-role="diagGraphCaret">▾</span>' +
            '<span class="patch-diag-graph-title" data-role="diagGraphTitle"></span>' +
          '</button>' +
          '<span class="patch-diag-graph-legend">' +
            '<span data-role="legendXWrap"><i class="pg-swatch pg-x"></i><span data-role="legendXLabel">X</span></span>' +
            '<span data-role="legendYWrap"><i class="pg-swatch pg-y"></i><span data-role="legendYLabel">Y</span></span>' +
            '<i class="pg-swatch pg-anc"></i><span data-role="dgAncLabel"></span>' +
            '<i class="pg-swatch pg-occ"></i><span data-role="dgOccLabel"></span>' +
            '<i class="pg-swatch pg-jmp"></i><span data-role="dgJumpLabel"></span>' +
            '<i class="pg-swatch pg-man"></i><span data-role="dgManLabel"></span>' +
          '</span>' +
        '</div>' +
        '<canvas class="patch-diag-graph-canvas" data-role="diagGraphCanvas" height="112"></canvas>' +
      '</div>' +
      '<div class="patch-timeline-block">' +
        '<div class="patch-cache-bar" data-role="cacheBarWrap" hidden><i data-role="cacheBarFill"></i></div>' +
        '<input type="range" class="patch-big-timeline" data-role="timelineSlider" min="0" max="0" step="1" value="0">' +
      '</div>' +
      '<div class="patch-big-transport">' +
        '<button type="button" class="patch-big-step-button" data-role="prevBtn"></button>' +
        '<button type="button" class="patch-big-play-button" data-role="playBtn">▶</button>' +
        '<button type="button" class="patch-big-step-button" data-role="nextBtn"></button>' +
        '<span class="patch-big-frame-label" data-role="frameLabel"></span>' +
        '<span class="patch-cache-label" data-role="cacheLabel"></span>' +
      '</div>' +
      '<div class="patch-timeline-keys-hint" data-role="timelineHint"></div>' +
      '<div class="patch-status patch-big-status" data-role="status"></div>';

    var nodes = {
      stage: el(container, "stage"),
      refItem: el(container, "refItem"),
      refCanvas: el(container, "refCanvas"),
      curCanvas: el(container, "curCanvas"),
      objectSelect: el(container, "objectSelect"),
      refSelect: el(container, "refSelect"),
      modeSide: el(container, "modeSide"),
      modeOverlay: el(container, "modeOverlay"),
      modeDiff: el(container, "modeDiff"),
      opacityRow: el(container, "opacityRow"),
      opacitySlider: el(container, "opacitySlider"),
      diffRow: el(container, "diffRow"),
      diffSlider: el(container, "diffSlider"),
      objectLabel: el(container, "objectLabel"),
      refSourceLabel: el(container, "refSourceLabel"),
      refSourceSelect: el(container, "refSourceSelect"),
      refSourceModelOpt: el(container, "refSourceModelOpt"),
      refSourceAnchorOpt: el(container, "refSourceAnchorOpt"),
      refLabel: el(container, "refLabel"),
      refCaption: el(container, "refCaption"),
      curCaption: el(container, "curCaption"),
      opacityLabel: el(container, "opacityLabel"),
      opacityValue: el(container, "opacityValue"),
      diffGainLabel: el(container, "diffGainLabel"),
      diffValue: el(container, "diffValue"),
      diffMean: el(container, "diffMean"),
      editToggle: el(container, "editToggle"),
      undoEditBtn: el(container, "undoEditBtn"),
      resetFrameBtn: el(container, "resetFrameBtn"),
      resetAllEditBtn: el(container, "resetAllEditBtn"),
      chanPos: el(container, "chanPos"),
      chanRot: el(container, "chanRot"),
      chanScale: el(container, "chanScale"),
      channelValueRow: el(container, "channelValueRow"),
      rotField: el(container, "rotField"),
      rotValueLabel: el(container, "rotValueLabel"),
      rotInput: el(container, "rotInput"),
      scaleField: el(container, "scaleField"),
      scaleValueLabel: el(container, "scaleValueLabel"),
      scaleInput: el(container, "scaleInput"),
      editHint: el(container, "editHint"),
      cacheBarWrap: el(container, "cacheBarWrap"),
      cacheBarFill: el(container, "cacheBarFill"),
      timelineSlider: el(container, "timelineSlider"),
      diagGraphWrap: el(container, "diagGraphWrap"),
      diagGraphTitle: el(container, "diagGraphTitle"),
      diagGraphToggle: el(container, "diagGraphToggle"),
      diagGraphCaret: el(container, "diagGraphCaret"),
      diagGraphCanvas: el(container, "diagGraphCanvas"),
      legendXWrap: el(container, "legendXWrap"), legendXLabel: el(container, "legendXLabel"), legendYWrap: el(container, "legendYWrap"), legendYLabel: el(container, "legendYLabel"),
      dgAncLabel: el(container, "dgAncLabel"),
      dgOccLabel: el(container, "dgOccLabel"),
      dgJumpLabel: el(container, "dgJumpLabel"),
      dgManLabel: el(container, "dgManLabel"),
      prevBtn: el(container, "prevBtn"),
      nextBtn: el(container, "nextBtn"),
      playBtn: el(container, "playBtn"),
      frameLabel: el(container, "frameLabel"),
      cacheLabel: el(container, "cacheLabel"),
      timelineHint: el(container, "timelineHint"),
      status: el(container, "status")
    };

    container.setAttribute("data-patch-view", prefix || "big");

    var modeButtons = container.querySelectorAll("[data-patch-big-mode]");
    Array.prototype.forEach.call(modeButtons, function (button) {
      button.addEventListener("click", function () {
        if (handlers.onMode) handlers.onMode(button.getAttribute("data-patch-big-mode"));
      });
    });
    function blurNode(node) { try { if (node && node.blur) node.blur(); } catch (e) {} }
    nodes.objectSelect.addEventListener("change", function () {
      if (handlers.onSelectObject) handlers.onSelectObject(nodes.objectSelect.value);
      blurNode(nodes.objectSelect);
    });
    nodes.refSelect.addEventListener("change", function () {
      if (handlers.onReference) handlers.onReference(nodes.refSelect.value);
      blurNode(nodes.refSelect);
    });
    nodes.refSourceSelect.addEventListener("change", function () {
      if (handlers.onRefSource) handlers.onRefSource(nodes.refSourceSelect.value);
      blurNode(nodes.refSourceSelect);
    });
    nodes.opacitySlider.addEventListener("input", function () {
      if (handlers.onOpacity) handlers.onOpacity(Number(nodes.opacitySlider.value) / 100);
    });
    nodes.diffSlider.addEventListener("input", function () {
      if (handlers.onDiffGain) handlers.onDiffGain(Number(nodes.diffSlider.value));
    });
    nodes.prevBtn.addEventListener("click", function () {
      if (handlers.onStepFrame) handlers.onStepFrame(-1);
    });
    nodes.nextBtn.addEventListener("click", function () {
      if (handlers.onStepFrame) handlers.onStepFrame(1);
    });
    nodes.playBtn.addEventListener("click", function () {
      if (handlers.onTogglePlay) handlers.onTogglePlay();
    });
    nodes.editToggle.addEventListener("click", function () {
      if (handlers.onToggleEdit) handlers.onToggleEdit();
    });
    nodes.undoEditBtn.addEventListener("click", function () {
      if (handlers.onUndoEdit) handlers.onUndoEdit();
    });
    nodes.resetFrameBtn.addEventListener("click", function () {
      if (handlers.onResetFrameEdit) handlers.onResetFrameEdit();
    });
    nodes.resetAllEditBtn.addEventListener("click", function () {
      if (handlers.onResetAllEdits) handlers.onResetAllEdits();
      blurNode(nodes.resetAllEditBtn);
    });
    var chanButtons = container.querySelectorAll("[data-patch-channel]");
    Array.prototype.forEach.call(chanButtons, function (btn) {
      btn.addEventListener("click", function () {
        if (handlers.onChannelChange) handlers.onChannelChange(btn.getAttribute("data-patch-channel"));
        blurNode(btn);
      });
    });
    nodes.rotInput.addEventListener("change", function () {
      var v = parseFloat(nodes.rotInput.value);
      if (isFinite(v) && handlers.onRotationChange) handlers.onRotationChange(v);
      blurNode(nodes.rotInput);
    });
    nodes.scaleInput.addEventListener("change", function () {
      var v = parseFloat(nodes.scaleInput.value);
      if (isFinite(v) && handlers.onScaleChange) handlers.onScaleChange(v);
      blurNode(nodes.scaleInput);
    });

    var scrubbing = false;
    var lastScrubFrame = null;
    function endScrub() {
      if (!scrubbing) return;
      scrubbing = false;
      if (handlers.onScrubEnd) handlers.onScrubEnd(lastScrubFrame);
      lastScrubFrame = null;
    }
    nodes.timelineSlider.addEventListener("pointerdown", function () {
      scrubbing = true;
      if (handlers.onScrubStart) handlers.onScrubStart();
    });
    nodes.timelineSlider.addEventListener("input", function () {
      var frame = Number(nodes.timelineSlider.value);
      lastScrubFrame = frame;
      if (!scrubbing && handlers.onScrubStart) {
        scrubbing = true;
        handlers.onScrubStart();
      }
      if (handlers.onScrubFrame) handlers.onScrubFrame(frame);
    });
    nodes.timelineSlider.addEventListener("change", function () { endScrub(); blurNode(nodes.timelineSlider); });
    nodes.timelineSlider.addEventListener("pointerup", function () { endScrub(); blurNode(nodes.timelineSlider); });
    nodes.timelineSlider.addEventListener("keyup", endScrub);
    var diagGraphCollapsed = false;
    try { if (typeof localStorage !== "undefined" && localStorage.getItem("aipt.patchDiagGraphCollapsed") === "1") diagGraphCollapsed = true; } catch (e) {}
    function applyDiagGraphCollapse() {
      nodes.diagGraphCanvas.hidden = diagGraphCollapsed;
      if (nodes.diagGraphWrap && nodes.diagGraphWrap.classList) nodes.diagGraphWrap.classList.toggle("is-collapsed", diagGraphCollapsed);
      nodes.diagGraphToggle.setAttribute("aria-expanded", diagGraphCollapsed ? "false" : "true");
      setText(nodes.diagGraphCaret, diagGraphCollapsed ? "▸" : "▾");
      try { if (typeof localStorage !== "undefined") localStorage.setItem("aipt.patchDiagGraphCollapsed", diagGraphCollapsed ? "1" : "0"); } catch (e) {}
    }
    nodes.diagGraphToggle.addEventListener("click", function () {
      diagGraphCollapsed = !diagGraphCollapsed;
      applyDiagGraphCollapse();
      if (handlers.onDiagGraphVisibility) handlers.onDiagGraphVisibility(!diagGraphCollapsed);
    });
    applyDiagGraphCollapse();
    nodes.diagGraphCanvas.addEventListener("click", function (event) {
      var range = nodes.diagGraphCanvas.__otRange || {minFrame: 0, maxFrame: 0};
      var rect = nodes.diagGraphCanvas.getBoundingClientRect();
      var width = rect.width || 360;
      var ratio = Math.max(0, Math.min(1, ((event.clientX - rect.left) - 34) / Math.max(1, width - 44)));
      var frame = Math.round(range.minFrame + ratio * (range.maxFrame - range.minFrame));
      if (handlers.onDiagGraphSeek) handlers.onDiagGraphSeek(frame);
    });

    var optionSignature = "";
    var objectSignature = "";
    var view = {
      container: container,
      refCanvas: nodes.refCanvas,
      curCanvas: nodes.curCanvas,
      diagCanvas: nodes.diagGraphCanvas,
      stage: nodes.stage,
      update: function (snap, t) {
        snap = snap || {};
        var mode = snap.mode === "overlay" || snap.mode === "diff" ? snap.mode : "side";
        var refSource = snap.refSource === "anchor" ? "anchor" : "model";
        setText(nodes.objectLabel, t("patchObjectLabel"));
        setText(nodes.refSourceLabel, t("patchRefSourceLabel"));
        setText(nodes.refSourceModelOpt, t("patchRefSourceModel"));
        setText(nodes.refSourceAnchorOpt, t("patchRefSourceAnchor"));
        nodes.refSourceSelect.value = refSource;
        setText(nodes.refLabel, t("patchReferenceLabel"));
        setText(nodes.modeSide, t("patchModeSide"));
        setText(nodes.modeOverlay, t("patchModeOverlay"));
        setText(nodes.modeDiff, t("patchModeDiff"));

        var objects = snap.objects || [];
        var objSig = objects.map(function (o) { return o.id + ":" + o.label; }).join(",");
        if (objSig !== objectSignature) {
          nodes.objectSelect.innerHTML = "";
          objects.forEach(function (item) {
            var option = document.createElement("option");
            option.value = item.id;
            option.textContent = item.label;
            nodes.objectSelect.appendChild(option);
          });
          objectSignature = objSig;
        }
        nodes.objectSelect.disabled = !objects.length;
        if (snap.activeObjectId) nodes.objectSelect.value = snap.activeObjectId;

        var signature = (snap.groupName || "") + ":" + (snap.minFrame || 0) + ":" +
          (snap.members || []).map(function (m) { return m.id + "@" + m.label; }).join(",");
        if (signature !== optionSignature) {
          nodes.refSelect.innerHTML = "";
          (snap.members || []).forEach(function (member) {
            var option = document.createElement("option");
            option.value = member.id;
            option.textContent = member.label;
            nodes.refSelect.appendChild(option);
          });
          optionSignature = signature;
        }
        nodes.refSelect.disabled = refSource === "model" || !(snap.members && snap.members.length);
        if (snap.referencePointId) nodes.refSelect.value = snap.referencePointId;

        var modePairs = [[nodes.modeSide, "side"], [nodes.modeOverlay, "overlay"], [nodes.modeDiff, "diff"]];
        modePairs.forEach(function (pair) {
          var active = mode === pair[1];
          pair[0].classList.toggle("is-active", active);
          pair[0].setAttribute("aria-pressed", active ? "true" : "false");
        });

        nodes.stage.classList.toggle("is-side", mode === "side");
        nodes.stage.classList.toggle("is-overlay", mode === "overlay");
        nodes.stage.classList.toggle("is-diff", mode === "diff");
        nodes.stage.classList.toggle("is-edit-mode", !!snap.editMode);
        nodes.refItem.style.display = mode === "diff" ? "none" : "";
        nodes.refCanvas.style.opacity = mode === "overlay" ? String(snap.opacity != null ? snap.opacity : 0.5) : "1";
        setText(nodes.refCaption, t("patchReferenceCaption"));
        setText(nodes.curCaption, mode === "diff" ? t("patchDiffCaption") : t("patchCurrentCaption"));

        nodes.opacityRow.hidden = mode !== "overlay";
        nodes.opacitySlider.value = String(Math.round((snap.opacity != null ? snap.opacity : 0.5) * 100));
        setText(nodes.opacityLabel, t("patchVisibilityLabel"));
        setText(nodes.opacityValue, Math.round((snap.opacity != null ? snap.opacity : 0.5) * 100) + "%");

        nodes.diffRow.hidden = mode !== "diff";
        nodes.diffSlider.value = String(snap.diffGain || 3);
        setText(nodes.diffGainLabel, t("patchDiffGainLabel"));
        setText(nodes.diffValue, "×" + (snap.diffGain || 3));
        var showMean = mode === "diff" && typeof snap.diffMeanPercent === "number";
        nodes.diffMean.hidden = !showMean;
        setText(nodes.diffMean, showMean
          ? t("patchDiffMeanLabel", {percent: Math.round(snap.diffMeanPercent * 10) / 10})
          : "");

        nodes.editToggle.classList.toggle("is-active", !!snap.editMode);
        nodes.editToggle.setAttribute("aria-pressed", snap.editMode ? "true" : "false");
        setText(nodes.editToggle, snap.editMode ? t("patchEditFinishLabel") : t("patchEditModeLabel"));
        setText(nodes.undoEditBtn, t("patchUndoEdit"));
        setText(nodes.resetFrameBtn, t("patchResetFrameEdit"));
        nodes.undoEditBtn.disabled = !snap.canUndoEdit;
        nodes.resetFrameBtn.disabled = !snap.hasManualOverride;

        var editCh = snap.editChannel === "rot" || snap.editChannel === "scale" ? snap.editChannel : "pos";
        var chPairs = [[nodes.chanPos, "pos"], [nodes.chanRot, "rot"], [nodes.chanScale, "scale"]];
        chPairs.forEach(function (pair) {
          var active = editCh === pair[1];
          pair[0].classList.toggle("is-active", active);
          pair[0].setAttribute("aria-pressed", active ? "true" : "false");
        });
        setText(nodes.chanPos, t("patchChanPos"));
        setText(nodes.chanRot, t("patchChanRot"));
        setText(nodes.chanScale, t("patchChanScale"));
        nodes.chanPos.title = t("patchChanPosTitle");
        nodes.chanRot.title = t("patchChanRotTitle");
        nodes.chanScale.title = t("patchChanScaleTitle");
        setText(nodes.resetAllEditBtn, t("patchResetAllEditsShort"));
        nodes.resetAllEditBtn.title = t("patchResetAllEditsTitle");
        nodes.resetAllEditBtn.disabled = !snap.hasAnyGroupManual;
        nodes.channelValueRow.hidden = editCh === "pos";
        nodes.rotField.hidden = editCh !== "rot";
        nodes.scaleField.hidden = editCh !== "scale";
        setText(nodes.rotValueLabel, t("patchRotValueLabel"));
        setText(nodes.scaleValueLabel, t("patchScaleValueLabel"));
        if (typeof document === "undefined" || document.activeElement !== nodes.rotInput) {
          nodes.rotInput.value = String(snap.curRotation != null ? snap.curRotation : 0);
        }
        if (typeof document === "undefined" || document.activeElement !== nodes.scaleInput) {
          nodes.scaleInput.value = String(snap.curScale != null ? snap.curScale : 100);
        }
        nodes.editHint.hidden = !snap.editMode;
        var hintKey = editCh === "rot" ? "patchEditHintRot" : (editCh === "scale" ? "patchEditHintScale" : "patchEditHint");
        setText(nodes.editHint, snap.editMode ? t(hintKey) : "");

        nodes.timelineSlider.min = String(snap.minFrame || 0);
        nodes.timelineSlider.max = String(Math.max(snap.minFrame || 0, snap.maxFrame || 0));
        nodes.timelineSlider.disabled = !snap.hasPosition && !objects.length;
        if (!scrubbing) nodes.timelineSlider.value = String(Math.round(snap.currentFrame || 0));

        setText(nodes.prevBtn, t("patchStepBack"));
        setText(nodes.nextBtn, t("patchStepForward"));
        nodes.playBtn.textContent = snap.playing ? "❚❚" : "▶";
        nodes.playBtn.setAttribute("aria-label", t("patchPlayRenderTitle"));
        nodes.playBtn.title = t("patchPlayRenderTitle");
        var shownFrame = scrubbing && lastScrubFrame !== null ? lastScrubFrame : Math.round(snap.currentFrame || 0);
        setText(nodes.frameLabel, t("frame") + " " +
          Math.round(shownFrame - (snap.minFrame || 0)) + " / " +
          Math.max(0, Math.round((snap.maxFrame || 0) - (snap.minFrame || 0))));
        setText(nodes.cacheLabel, snap.cacheText || "");
        setText(nodes.timelineHint, t("patchTimelineKeysHint"));
        setText(nodes.diagGraphTitle, t("patchDiagGraphTitle"));
        var gCh = snap.editChannel === "rot" || snap.editChannel === "scale" ? snap.editChannel : "pos";
        setText(nodes.legendXLabel, gCh === "rot" ? "°" : (gCh === "scale" ? "%" : "X"));
        nodes.legendYWrap.style.display = gCh === "pos" ? "" : "none";
        setText(nodes.dgAncLabel, t("diagLaneAnchorShort"));
        setText(nodes.dgOccLabel, t("graphLegendOcc"));
        setText(nodes.dgJumpLabel, t("graphLegendJump"));
        setText(nodes.dgManLabel, t("graphLegendManual"));
        nodes.diagGraphCanvas.__otRange = {minFrame: Number(snap.minFrame) || 0, maxFrame: Number(snap.maxFrame) || 0};

        var progress = Math.max(0, Math.min(1, Number(snap.cacheProgress) || 0));
        nodes.cacheBarWrap.hidden = !snap.cacheBarVisible;
        var widthPct = Math.round(progress * 100) + "%";
        if (nodes.cacheBarFill.style.width !== widthPct) nodes.cacheBarFill.style.width = widthPct;

        var status = snap.statusText || "";
        if (!status && mode === "diff" && snap.hasPosition) status = t("patchDiffHint");
        setText(nodes.status, status);

        var targetSize = Number(snap.canvasSize) || 320;
        [nodes.refCanvas, nodes.curCanvas].forEach(function (canvas) {
          if (canvas.width !== targetSize) canvas.width = targetSize;
          if (canvas.height !== targetSize) canvas.height = targetSize;
        });
      }
    };
    return view;
  }

  global.AIPT_PatchBigView = {mount: mount};
}(window));
