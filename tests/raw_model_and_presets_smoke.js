const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const {execFileSync} = require("child_process");

const root = path.resolve(__dirname, "..");
const panel = fs.readFileSync(path.join(root, "cep", "js", "panel.js"), "utf8");
const app = fs.readFileSync(path.join(root, "ui", "app.jsx"), "utf8");
const css = fs.readFileSync(path.join(root, "cep", "css", "panel.css"), "utf8");
const trackerPy = fs.readFileSync(path.join(root, "cep", "backend", "tracker.py"), "utf8");

/* 1) Markup IDs present once, CSS rules exist, i18n keys complete */
const ids = [
  "rawModelSwitch", "viewModelButton", "viewFinalButton",
  "modelPresetSelect", "modelPresetHint",
  "trackOffsetX", "trackOffsetY", "trackOffsetResetButton",
  "exportSessionFileButton", "importSessionFileButton", "sessionFileStatus"
];
for (const id of ids) {
  assert.strictEqual((app.match(new RegExp(`id="${id}"`, "g")) || []).length, 1, `${id} present once in app.jsx`);
  assert.ok(panel.includes(`"${id}"`), `${id} registered in elements init`);
}
assert.ok(css.includes(".raw-model-switch") && css.includes(".model-preset-row") && css.includes(".track-offset-row") && css.includes(".session-file-section"), "new CSS classes present");

const i18nCtx = {window: {}};
vm.runInNewContext(fs.readFileSync(path.join(root, "cep", "js", "i18n.js"), "utf8"), i18nCtx);
const i18n = i18nCtx.window.AIPT_I18N;
const newKeys = [
  "viewModelButton", "viewFinalButton", "viewModelTitle", "viewFinalTitle", "rawModelSwitchLabel",
  "modelPresetLabel", "modelPresetTitle", "presetStandard", "presetSmallObject", "presetFastPreview",
  "presetComplexScene", "presetCustom", "presetHintStandard", "presetHintSmallObject", "presetHintFastPreview",
  "presetHintComplexScene", "presetHintCustom", "trackOffsetLabel", "trackOffsetTitle", "trackOffsetResetTitle",
  "sessionFileSectionTitle", "sessionFileHint", "exportSessionFile", "importSessionFile",
  "sessionExportEmpty", "sessionExporting", "sessionExportDone", "sessionImportDone", "sessionImportBadFile",
  "sessionFileDialogError", "sessionFileCEPOnly"
];
for (const lang of ["ru", "en"]) {
  for (const k of newKeys) assert.ok(i18n.has(lang, k), `${lang} key ${k} exists`);
  assert.strictEqual(i18n.notes(lang, "1.0.19b").length, 7, `1.0.19b has 7 release notes in ${lang}`);
}

/* 2) trackingArguments: smoothStartFrames and blurSigma */
const tStart = panel.indexOf("  function trackingArguments(");
const tEnd = panel.indexOf("  function estimateBatchFrames(", tStart);
const argCtx = {
  String, Number, isFinite, Math,
  state: {
    context: {sourceMediaPath: "clip.mp4", sourcePath: "clip.mp4", sourceWidth: 1920, sourceHeight: 1080, sourceFrameRate: 25, sourceFrameCount: 100, requiresFFmpegPreview: false, sourceKind: "movie"},
    direction: "both", language: "ru", smoothStartFrames: 20, blurSigma: 4
  },
  elements: {
    resolution: {value: "512"}, device: {value: "cpu"}, ffmpegPath: {value: ""}, checkpointPath: {value: ""},
    smoothStartCheckbox: {checked: true}, cropRefineCheckbox: {checked: false}, driftSensitivity: {value: "medium"}
  },
  minFrame: () => 0, maxFrame: () => 99
};
vm.createContext(argCtx);
vm.runInContext(panel.slice(tStart, tEnd), argCtx);

let args = argCtx.trackingArguments("tracker.py", "out.json", {frame: 0, points: [{x: 1, y: 2}]});
assert.strictEqual(args[args.indexOf("--smooth-start") + 1], "20", "smoothStartFrames=20 passed");
assert.strictEqual(args[args.indexOf("--blur-sigma") + 1], "4", "--blur-sigma 4 passed");

argCtx.state.blurSigma = 3;
args = argCtx.trackingArguments("tracker.py", "out.json", {frame: 0, points: [{x: 1, y: 2}]});
assert.ok(!args.includes("--blur-sigma"), "default blurSigma=3 omits --blur-sigma to keep legacy args identical");

argCtx.state.smoothStartFrames = undefined;
argCtx.elements.smoothStartCheckbox.checked = false;
args = argCtx.trackingArguments("tracker.py", "out.json", {frame: 0, points: [{x: 1, y: 2}]});
assert.strictEqual(args[args.indexOf("--smooth-start") + 1], "0", "disabled smoothStart passes 0");

/* 3) Presets: applyModelPreset, detectModelPreset and custom detection */
const pStart = panel.indexOf("  var MODEL_PRESETS = {");
const pEnd = panel.indexOf("  function buildSessionDiagnosticReport(", pStart);
const store = {};
const presetElements = {
  resolution: {value: "512"},
  cropRefineCheckbox: {checked: false},
  smoothStartCheckbox: {checked: true},
  driftSensitivity: {value: "medium"},
  modelPresetSelect: {value: "standard"},
  modelPresetHint: {textContent: ""}
};
const presetState = {smoothStartFrames: 14, blurSigma: 3};
const presetCtx = {
  Number, String, Math, isFinite, Object, Array, localStorage: {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); }
  },
  elements: presetElements, state: presetState,
  t: (key) => key,
  document: {activeElement: null}
};
vm.createContext(presetCtx);
vm.runInContext(panel.slice(pStart, pEnd), presetCtx);

assert.strictEqual(presetCtx.detectModelPreset(), "standard", "defaults match standard preset");
presetCtx.applyModelPreset("smallObject");
assert.strictEqual(presetElements.resolution.value, "512");
assert.strictEqual(presetElements.cropRefineCheckbox.checked, true);
assert.strictEqual(presetElements.driftSensitivity.value, "high");
assert.strictEqual(presetCtx.detectModelPreset(), "smallObject");
assert.strictEqual(presetElements.modelPresetHint.textContent, "presetHintSmallObject");

presetCtx.applyModelPreset("fastPreview");
assert.strictEqual(presetElements.resolution.value, "256");
assert.strictEqual(presetElements.cropRefineCheckbox.checked, false);
assert.strictEqual(presetElements.smoothStartCheckbox.checked, false);
assert.strictEqual(presetCtx.detectModelPreset(), "fastPreview");

presetCtx.applyModelPreset("complexScene");
assert.strictEqual(presetElements.resolution.value, "512");
assert.strictEqual(presetElements.cropRefineCheckbox.checked, true);
assert.strictEqual(presetState.smoothStartFrames, 20);
assert.strictEqual(presetState.blurSigma, 4);
assert.strictEqual(presetCtx.detectModelPreset(), "complexScene");

presetElements.driftSensitivity.value = "low";
assert.strictEqual(presetCtx.detectModelPreset(), "custom", "manual change switches to custom");
presetCtx.syncModelPresetUI();
assert.strictEqual(presetElements.modelPresetSelect.value, "custom");
assert.strictEqual(presetElements.modelPresetHint.textContent, "presetHintCustom");

/* 4) Raw / Final view selection via buildOverlayGroupResult */
const oStart = panel.indexOf("  function buildOverlayGroupResult(");
const oEnd = panel.indexOf("  function drawOverlay(playbackTick) {", oStart);
let rawCalls = 0, finalCalls = 0;
const overlayState = {viewRawModel: false, points: [pointFixture()]};
function pointFixture() { return {id: "p1", groupId: "g1"}; }
const overlayCtx = {
  window: {AIPT_Multi: {
    buildRawModelResult: (g) => { rawCalls++; return {kind: "raw", id: g.id}; },
    buildGroupResult: (g) => { finalCalls++; return {kind: "final", id: g.id}; }
  }},
  state: overlayState,
  groupOffsetXY: (g) => (g && g.trackOffset ? [g.trackOffset.x || 0, g.trackOffset.y || 0] : [0, 0])
};
vm.createContext(overlayCtx);
vm.runInContext(panel.slice(oStart, oEnd), overlayCtx);
const dummyGroup = {id: "g1", trackOffset: {x: 10, y: 20}};
assert.strictEqual(overlayCtx.buildOverlayGroupResult(dummyGroup).kind, "final");
overlayCtx.setRawModelView ? null : null;
overlayState.viewRawModel = true;
assert.strictEqual(overlayCtx.buildOverlayGroupResult(dummyGroup).kind, "raw");
assert.strictEqual(rawCalls, 1);
assert.strictEqual(finalCalls, 1);
assert.ok(panel.includes('drawOverlayTrack(pointTrackRes, state.viewRawModel ? null : point.manualFrames'), "drawOverlay uses buildOverlayGroupResult and raw branch");

overlayState.viewRawModel = false;
// Non-chain offset copy must not mutate point.result
const srcPoint = {result: {start_frame: 0, tracks: [{positions: [[10, 10], [20, 20]]}]}};
const shifted = overlayCtx.overlayPointTrackResult(srcPoint, {trackOffset: {x: 5, y: -5}});
assert.deepStrictEqual(JSON.parse(JSON.stringify(shifted.tracks[0].positions)), [[15, 5], [25, 15]], "overlayPointTrackResult shifts positions");
assert.deepStrictEqual(srcPoint.result.tracks[0].positions, [[10, 10], [20, 20]], "source point.result untouched");

/* 5) Python syntax and --blur-sigma flag */
execFileSync("python", ["-m", "py_compile", path.join(root, "cep", "backend", "tracker.py")], {stdio: "pipe"});
assert.ok(trackerPy.includes('"--blur-sigma"'), "tracker.py declares --blur-sigma");
assert.ok(trackerPy.includes("sigma=blur_sigma"), "tracker.py passes blur_sigma to blur_aware_smooth");

console.log("Raw model view and model presets smoke test: OK");
