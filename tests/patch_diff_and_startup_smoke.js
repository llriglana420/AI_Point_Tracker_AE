const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
const panel = fs.readFileSync(path.join(root, "cep", "js", "panel.js"), "utf8");
const app = fs.readFileSync(path.join(root, "ui", "app.jsx"), "utf8");
const css = fs.readFileSync(path.join(root, "cep", "css", "panel.css"), "utf8");
const bigViewSrc = fs.readFileSync(path.join(root, "cep", "js", "patch-big-view.js"), "utf8");
const multiSrc = fs.readFileSync(path.join(root, "cep", "js", "multi-track.js"), "utf8");
const indexHtml = fs.readFileSync(path.join(root, "cep", "index.html"), "utf8");
const i18nSrc = fs.readFileSync(path.join(root, "cep", "js", "i18n.js"), "utf8");

const i18nCtx = {window: {}};
vm.createContext(i18nCtx);
vm.runInContext(i18nSrc, i18nCtx);
const i18n = i18nCtx.window.AIPT_I18N;

/* 1) Markup and wiring presence */
for (const id of [
  "patchLargeModal", "patchLargeBody", "patchBackButton", "adjustModeButton",
  "startupOverlay", "startupDetail", "startupSkipButton"
]) {
  assert.strictEqual((app.match(new RegExp(`id="${id}"`, "g")) || []).length, 1, `${id} once in JSX`);
}
assert.strictEqual(app.indexOf('id="patchPopoutDirectButton"'), -1, "Duplicate pop-out icon removed from inline controls");
assert.strictEqual(app.indexOf('id="patchPanel"'), -1, "Inline patch details removed under preview");
assert.strictEqual(app.indexOf('id="patchExpandButton"'), -1, "Inline expand button removed");
assert.strictEqual(app.indexOf('id="patchRefSourceSelect"'), -1, "Inline reference source select removed");
assert.ok(indexHtml.includes("js/patch-big-view.js"), "Shared big view script loaded before panel.js");
assert.ok(indexHtml.indexOf("js/patch-big-view.js") < indexHtml.indexOf("js/panel.js"));
assert.ok(!fs.existsSync(path.join(root, "cep", "patch-window.html")), "Detached pop-out page removed");
assert.ok(!panel.includes("openPatchPopout") && !panel.includes("window.open(\"patch-window.html"), "No pop-out launcher left in panel.js");
assert.ok(bigViewSrc.includes('data-role="refSourceSelect"') && bigViewSrc.includes('data-role="objectSelect"') && bigViewSrc.includes('data-role="timelineSlider"'), "Object selector and timeline in shared big view");
for (const role of ["editToggle", "undoEditBtn", "resetFrameBtn", "editHint"]) {
  assert.ok(bigViewSrc.includes(`data-role="${role}"`), `Big view edit control ${role}`);
}
assert.ok(css.includes("body.patch-large-open #patchLargeModal") && css.includes(".startup-overlay[hidden]") && css.includes(".patch-edit-toggle-button.is-active"));

for (const key of [
  "patchModeDiff", "patchDiffGainLabel", "patchDiffMeanLabel", "patchLargeTitle",
  "patchBackButton", "startupTitle", "startupSkipButton", "patchObjectLabel",
  "patchRefSourceLabel", "patchRefSourceModel", "patchRefSourceAnchor", "patchEditFinishLabel", "patchTimelineKeysHint", "patchEditModeLabel", "patchUndoEdit", "patchResetFrameEdit", "patchEditHint", "patchManualBadge"
]) {
  assert.ok(i18n.has("ru", key) && i18n.has("en", key), `RU/EN key: ${key}`);
}

/* 2) multi-track chain assembly must survive an untracked anchor point (root cause of blank Reference & broken preview) */
const mtCtx = {window: {}, Math, Object, Array, Number};
vm.createContext(mtCtx);
vm.runInContext(multiSrc, mtCtx);
const A = mtCtx.window.AIPT_Multi;
const basePos = [];
for (let i = 0; i < 60; i++) basePos.push([100 + i * 2, 200]);
const baseRes = {start_frame: 0, fps: 25, resolution: [640, 360], tracks: [{positions: basePos, occluded: new Array(60).fill(false)}]};
const testGroup = {id: "g1", mode: "chain", enabled: true, manualPositions: {}};
const testPoints = [
  {id: "p1", groupId: "g1", frame: 0, x: 100, y: 200, enabled: true, result: baseRes, manualFrames: {}},
  {id: "p2", groupId: "g1", frame: 20, x: 120, y: 210, enabled: true, result: null, manualFrames: {}}
];
let assembled = null;
assert.doesNotThrow(() => { assembled = A.buildGroupResult(testGroup, testPoints); }, "Chain build never throws on untracked anchor");
assert.ok(assembled && assembled.tracks[0].positions.length === 60);

/* 3) Difference math: identical pixels -> amplified difference, clamped, mean % */
const refData = new Array(256 * 256 * 4).fill(0).map((_, i) => (i % 4 === 3 ? 255 : 100));
const refCanvas = {width: 256, height: 256, _data: refData};
const targetCanvas = {width: 256, height: 256, getContext: () => ({createImageData: (w, h) => ({data: new Uint8ClampedArray(w * h * 4)}), putImageData(out) { targetOutPixels = Array.from(out.data); }})};
let targetOutPixels = null;
const diffState = {context: {sourceWidth: 1000, sourceHeight: 1000}, patchDiffGain: 3, patchDiffMeanPercent: null};
const dCtx = {
  Math, state: diffState, elements: {video: {}},
  patchCurrentScratch: null, patchDiffRefScratch: null,
  document: {createElement: () => {
    const c = {width: 256, height: 256, _data: refData.slice()};
    const ctxObj = {
      clearRect() {},
      drawImage(src) { c._data = src._data.slice(); },
      getImageData() { return {data: new Uint8ClampedArray(c._data)}; },
      createImageData: (w, h) => ({data: new Uint8ClampedArray(w * h * 4)}),
      putImageData(out) { targetOutPixels = Array.from(out.data); }
    };
    c.getContext = () => ctxObj;
    return c;
  }},
  drawPatchCrop: (canvas) => { canvas._data = refData.map((v, i) => (i % 4 === 3 ? 255 : v + 20)); return true; },
  patchCropSize: () => 100
};
vm.createContext(dCtx);
const d0 = panel.indexOf("  function renderDiffCropTo(");
const d1 = panel.indexOf("  function drawCurrentPatch()", d0);
vm.runInContext(panel.slice(d0, d1), dCtx);
assert.strictEqual(dCtx.renderDiffCropTo(targetCanvas, refCanvas, [500, 500]), true);
assert.strictEqual(targetOutPixels[0], 60, "Difference amplified by gain 3");
assert.ok(dCtx.state.patchDiffMeanPercent > 23.4 && dCtx.state.patchDiffMeanPercent < 23.7);

/* 4) Startup overlay lifecycle */
const lSteps = [0, 1, 2, 3].map(() => {
  const set = new Set();
  return {classList: {toggle(c, on) { if (on) set.add(c); else set.delete(c); }, contains: (c) => set.has(c)}};
});
const sSteps = [0, 1, 2, 3].map(() => {
  const set = new Set();
  return {classList: {toggle(c, on) { if (on) set.add(c); else set.delete(c); }, contains: (c) => set.has(c)}};
});
const startupEl = {hidden: false};
const lCtx = {
  clearTimeout: () => {},
  state: {footageLoadingStage: "", footageLoadingDetail: "", startupActive: true},
  elements: {
    footageLoadingPanel: {hidden: true}, footageLoadingDetail: {textContent: ""},
    footageStepLayer: lSteps[0], footageStepCodec: lSteps[1], footageStepPreview: lSteps[2], footageStepVideo: lSteps[3],
    startupOverlay: startupEl, startupDetail: {textContent: ""},
    startupStepLayer: sSteps[0], startupStepCodec: sSteps[1], startupStepPreview: sSteps[2], startupStepVideo: sSteps[3]
  },
  t: (k, p) => i18n.t("ru", k, p),
  startupTimer: 123
};
vm.createContext(lCtx);
const s0 = panel.indexOf("  function setFootageLoading(stage, detail) {");
const s1 = panel.indexOf("  function setProgress(", s0);
vm.runInContext(panel.slice(s0, s1), lCtx);
const f0 = panel.indexOf("  function finishStartupLoading()");
const f1 = panel.indexOf("  function updatePlaybackLabelsOnly()", f0);
vm.runInContext(panel.slice(f0, f1), lCtx);
lCtx.setFootageLoading("preview", "FFmpeg 40%");
assert.strictEqual(startupEl.hidden, false);
assert.strictEqual(sSteps[2].classList.contains("is-active"), true);
lCtx.setFootageLoading("");
assert.strictEqual(startupEl.hidden, true);
lCtx.state.startupActive = true;
startupEl.hidden = false;
lCtx.setFootageLoading("preview", "FFmpeg 10%");
lCtx.finishStartupLoading();
assert.strictEqual(startupEl.hidden, true);
assert.strictEqual(lCtx.elements.footageLoadingPanel.hidden, false, "Inline footage progress remains after skip");

/* 5) Manual correction, Undo and per-frame reset via canonical manualPositions */
const editGroup = {id: "g1", mode: "chain", enabled: true, smoothedResult: {x: 1}};
const editPoints = [{id: "p1", groupId: "g1", frame: 5, x: 100, y: 200, enabled: true, result: null, manualFrames: {}}];
const eCtx = {
  state: {currentFrame: 5, context: {sourceWidth: 640, sourceHeight: 360}, points: editPoints},
  patchManualUndoStack: [],
  patchCachePlayer: null,
  Math,
  minFrame: () => 0,
  activeGroup: () => editGroup,
  pointsForGroup: () => editPoints,
  findGroup: () => editGroup,
  clamp: (v, a, b) => Math.max(a, Math.min(b, v)),
  setMessage() {}, updatePointDisplay() {}, updateButtons() {}, drawOverlay() {}, updatePatchControls() {}, drawCurrentPatch() {}, startPatchFrameRender() {}
};
vm.createContext(eCtx);
const m0 = panel.indexOf("  function pushPatchManualUndo(");
const m1 = panel.indexOf("  function togglePatchEditMode()", m0);
vm.runInContext(panel.slice(m0, m1), eCtx);
assert.strictEqual(eCtx.applyManualPositionAtFrame(177.36, 211.22, false, true), true);
assert.deepStrictEqual(Array.from(editGroup.manualPositions[5]), [177.4, 211.2], "Manual position stored with 0.1px precision");
assert.strictEqual(editGroup.smoothedResult, null, "Smoothing cache invalidated on manual edit");
assert.strictEqual(editPoints[0].manualFrames[5], true, "Anchor frame flagged manual");
eCtx.state.currentFrame = 6;
assert.strictEqual(eCtx.resetPatchManualAtFrame(), undefined);
eCtx.state.currentFrame = 5;
eCtx.applyManualPositionAtFrame(180, 215, false, true);
eCtx.undoLastPatchManual();
assert.deepStrictEqual(Array.from(editGroup.manualPositions[5]), [177.4, 211.2], "Undo restores previous manual position");
eCtx.resetPatchManualAtFrame();
assert.strictEqual(editGroup.manualPositions[5], undefined, "Reset frame removes manual override");

console.log("Patch Difference, manual edit, startup overlay & chain guards smoke test: OK");
