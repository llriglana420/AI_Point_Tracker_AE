const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
const panel = fs.readFileSync(path.join(root, "cep", "js", "panel.js"), "utf8");
const jsxSource = fs.readFileSync(path.join(root, "cep", "jsx", "hostscript.jsx"), "utf8");
const appJsx = fs.readFileSync(path.join(root, "ui", "app.jsx"), "utf8");
const css = fs.readFileSync(path.join(root, "cep", "css", "panel.css"), "utf8");

/* 1) UI markup, styles and i18n wiring */
assert.strictEqual((appJsx.match(/id="refineApplyLayerButton"/g) || []).length, 1, "Apply to layer button exists once in PatchLargeModal");
assert.strictEqual((appJsx.match(/id="refineCreateNullButton"/g) || []).length, 1, "Create Null button exists once in PatchLargeModal");
assert.strictEqual((appJsx.match(/id="refineApplyStatus"/g) || []).length, 1, "Inline apply status exists in PatchLargeModal");
assert.ok(css.includes(".refine-actions-bar"), "Inline actions block styles present");
assert.ok(css.includes("body.patch-large-open #patchLargeModal { display: flex;"), "Large modal uses bounded flex layout instead of expanding grid tracks");
assert.ok(css.includes("overflow-y: auto; overflow-x: hidden;"), "Large modal body scrolls vertically and never overflows horizontally");
assert.ok(css.includes(".refine-apply-status.is-success"), "Success status style present");
assert.ok(panel.includes("elements.patchLargeBody.appendChild(elements.refineActionsBar);"), "Action bar is mounted directly below hints inside large modal body");

const i18nCtx = {window: {}};
vm.runInNewContext(fs.readFileSync(path.join(root, "cep", "js", "i18n.js"), "utf8"), i18nCtx);
const I18N = i18nCtx.window.AIPT_I18N;
["refineApplyLayerButton", "refineCreateNullButton", "refineApplyLayerTitle", "refineCreateNullTitle",
  "refineApplyNoEdits", "refineApplyLayerDone", "refineCreateNullDone", "refineApplyingLayer", "refineApplyingNull",
  "refineApplyOutside"].forEach(function (key) {
  assert.ok(I18N.has("ru", key) && I18N.has("en", key), "i18n key present in both locales: " + key);
});
assert.strictEqual(I18N.t("ru", "refineApplyLayerButton"), "Применить к слою");
assert.strictEqual(I18N.t("en", "refineApplyLayerButton"), "Apply to layer");
assert.ok(I18N.t("ru", "refineApplyLayerDone", {layer: "Null 1", added: 2, updated: 1, count: 3}).includes("Null 1"), "Done template interpolates params");

assert.ok(panel.includes("AIPT_applyManualKeysToSelectedLayer("), "Panel calls new manual-keys JSX entry point");
assert.ok(panel.includes('if (elements.refineApplyLayerButton) elements.refineApplyLayerButton.addEventListener("click", applyManualKeysFromRefineWindow);'),
  "Apply to layer click handler bound");
assert.ok(panel.includes('if (elements.refineCreateNullButton) elements.refineCreateNullButton.addEventListener("click", createNullFromRefineWindow);'),
  "Create Null click handler bound");

/* 2) JSX behavior in mocked After Effects environment */
const INTERP = {LINEAR: 6613, BEZIER: 6612};

function PositionProperty(initialKeys, is3D) {
  // keys: [{time, value, inInterp, outInterp}]
  this.keys = initialKeys.map(function (k) {
    return {time: k.time, value: k.value.slice(), inInterp: k.inInterp || INTERP.BEZIER, outInterp: k.outInterp || INTERP.BEZIER};
  }).sort(function (a, b) { return a.time - b.time; });
  this.is3D = !!is3D;
}
Object.defineProperty(PositionProperty.prototype, "numKeys", {
  get: function () { return this.keys.length; }
});
PositionProperty.prototype.nearestKeyIndex = function (time) {
  if (!this.keys.length) return 1;
  var best = 1, bestDiff = Infinity;
  for (var i = 0; i < this.keys.length; i++) {
    var diff = Math.abs(this.keys[i].time - time);
    if (diff < bestDiff - 1e-9) { bestDiff = diff; best = i + 1; }
  }
  return best;
};
PositionProperty.prototype.keyTime = function (index) { return this.keys[index - 1].time; };
PositionProperty.prototype.valueAtTime = function (time) {
  if (this.is3D) return [0, 0, 777];
  return [0, 0];
};
PositionProperty.prototype.setValueAtTime = function (time, value) {
  var tolerance = 0.00001;
  for (var i = 0; i < this.keys.length; i++) {
    if (Math.abs(this.keys[i].time - time) < tolerance) {
      this.keys[i].value = value.slice();
      return;
    }
  }
  this.keys.push({time: time, value: value.slice(), inInterp: INTERP.BEZIER, outInterp: INTERP.BEZIER});
  this.keys.sort(function (a, b) { return a.time - b.time; });
};
PositionProperty.prototype.setInterpolationTypeAtKey = function (index, inType, outType) {
  this.keys[index - 1].inInterp = inType;
  this.keys[index - 1].outInterp = outType;
};
PositionProperty.prototype.setValuesAtTimes = function (times, values) {
  this.keys = times.map(function (t, i) {
    return {time: t, value: values[i].slice(), inInterp: INTERP.BEZIER, outInterp: INTERP.BEZIER};
  });
};

function CompItem(name) {
  this.name = name;
  this.id = 100;
  this.width = 1280;
  this.height = 720;
  this.duration = 10;
  this.time = 1.25;
  this.layersList = [];
  this.numLayers = 0;
  this.selectedLayers = [];
  const self = this;
  this.layers = {
    addNull: function () {
      const pos = new PositionProperty([]);
      const nullLayer = {
        id: 900 + self.layersList.length, name: "", label: 0, comment: "", selected: false, threeDLayer: false,
        _pos: pos,
        property: function () { return {property: function () { return pos; }}; },
        moveBefore: function () {}
      };
      self.layersList.push(nullLayer);
      self.numLayers = self.layersList.length;
      return nullLayer;
    }
  };
}
CompItem.prototype.layer = function (index) { return this.layersList[index - 1]; };

const comp = new CompItem("Refine Comp");
const sourcePath = path.join(root, "test.mp4");
const videoLayer = {
  id: 42, name: "Source.mp4", stretch: 100, startTime: 0, inPoint: 0, outPoint: 9.9,
  threeDLayer: false, selected: false,
  source: {file: {fsName: sourcePath, exists: true}, width: 1280, height: 720, duration: 10, frameDuration: 1/25, pixelAspect: 1},
  sourcePointToComp: function (pt) { return [pt[0] * 2 + comp.time, pt[1] * 2]; },
  property: function () { return {property: function () { return {valueAtTime: function () { return [0, 0]; }}; }}; }
};
const targetLayer = {
  id: 77, name: "Existing Track Null", threeDLayer: false, selected: true,
  _pos: new PositionProperty([
    {time: 0.48, value: [111, 222], inInterp: INTERP.BEZIER, outInterp: INTERP.BEZIER},
    {time: 0.8, value: [333, 444], inInterp: INTERP.BEZIER, outInterp: INTERP.BEZIER},
    {time: 1.2, value: [555, 666], inInterp: INTERP.BEZIER, outInterp: INTERP.BEZIER}
  ]),
  property: function () { return {property: function () { return targetLayer._pos; }}; }
};

comp.layersList = [videoLayer, targetLayer];
comp.numLayers = 2;
comp.selectedLayers = [targetLayer];

const context = {
  console, Math, CompItem,
  File: function () { this.exists = false; },
  KeyframeInterpolationType: INTERP,
  app: {
    project: {activeItem: comp, numItems: 0},
    undoGroupOpen: false,
    undoGroupCount: 0,
    beginUndoGroup: function () { this.undoGroupOpen = true; this.undoGroupCount++; },
    endUndoGroup: function () { this.undoGroupOpen = false; }
  }
};
vm.createContext(context);
vm.runInContext(jsxSource, context);

function makeTrackResult() {
  const positions = [], occluded = [], manual = [];
  for (let i = 0; i < 60; i++) {
    positions.push([100 + i * 5, 200 + i * 3]);
    occluded.push(false);
    manual.push(i === 5 || i === 12 || i === 30);
  }
  return {start_frame: 0, fps: 25, resolution: [1280, 720], tracks: [{point: 0, positions, occluded, manual}]};
}

function callApply(payload) {
  const expr = "AIPT_applyManualKeysToSelectedLayer(" +
    JSON.stringify(JSON.stringify({layerId: 42, layerIndex: 1, sourcePath: sourcePath, sourceWidth: 1280, sourceHeight: 720, sourceFrameRate: 25, compId: 100})) + "," +
    JSON.stringify(JSON.stringify(payload)) + ",\"ru\")";
  return JSON.parse(vm.runInContext(expr, context));
}

// Apply ONLY frames 5 (new key at t=0.2) and 12 (existing key at t=0.48)
const res1 = callApply({result: makeTrackResult(), frames: [12, 5], offsetX: 10, offsetY: -20});
assert.strictEqual(res1.ok, true, res1.error);
assert.strictEqual(res1.keysWritten, 2, "Two manual keys written");
assert.strictEqual(res1.keysAdded, 1, "One new key added");
assert.strictEqual(res1.keysUpdated, 1, "One existing key updated");
assert.strictEqual(res1.layerName, "Existing Track Null", "Returns target layer name");
assert.strictEqual(comp.time, 1.25, "Composition time restored after apply");
assert.strictEqual(context.app.undoGroupOpen, false, "Undo group closed");
assert.strictEqual(context.app.undoGroupCount, 1, "Single undo group opened");

const keys = targetLayer._pos.keys;
assert.strictEqual(keys.length, 4, "Original 3 keys + 1 new = 4 keys (no extra or missing keys)");
const times = keys.map(function (k) { return Number(k.time.toFixed(4)); });
assert.deepStrictEqual(times, [0.2, 0.48, 0.8, 1.2], "Only expected key times present");
// Frame 5: src pos = [125, 215], sourcePointToComp = [250 + t, 430] where t = 0.2 => [250.2, 430], +offset(10,-20) => [260.2, 410]
assert.ok(Math.abs(keys[0].value[0] - 260.2) < 0.001 && Math.abs(keys[0].value[1] - 410) < 0.001, "New key position mapped to comp coordinates + offset");
assert.strictEqual(keys[0].inInterp, INTERP.LINEAR, "New key interpolation is LINEAR");
assert.strictEqual(keys[1].inInterp, INTERP.LINEAR, "Updated manual key interpolation becomes LINEAR");
assert.strictEqual(keys[2].inInterp, INTERP.BEZIER, "Unrelated existing key interpolation stays BEZIER");
assert.deepStrictEqual(keys[2].value, [333, 444], "Unrelated existing key value untouched");
assert.strictEqual(keys[3].inInterp, INTERP.BEZIER, "Later key interpolation untouched");

// Error: no selected layer
comp.selectedLayers = [];
const resNoSel = callApply({result: makeTrackResult(), frames: [5]});
assert.strictEqual(resNoSel.ok, false, "Fails without selected layer");
assert.ok(/слой/i.test(resNoSel.error), "Helpful Russian message when nothing selected");
assert.strictEqual(context.app.undoGroupOpen, false, "Undo group not left open on failure");

// Error: source video layer itself selected
comp.selectedLayers = [videoLayer];
const resSelf = callApply({result: makeTrackResult(), frames: [5]});
assert.strictEqual(resSelf.ok, false, "Refuses to write onto source video layer itself");

// 3D target layer keeps Z coordinate
comp.selectedLayers = [targetLayer];
targetLayer.threeDLayer = true;
targetLayer._pos.is3D = true;
const res3D = callApply({result: makeTrackResult(), frames: [10]});
assert.strictEqual(res3D.ok, true, res3D.error);
assert.strictEqual(targetLayer._pos.keys.length, 5);
const k10 = targetLayer._pos.keys.find(function (k) { return Math.abs(k.time - 0.4) < 0.0001; });
assert.strictEqual(k10.value.length, 3, "3D Position gets 3-component value");
assert.strictEqual(k10.value[2], 777, "3D Position preserves Z at key time");

// JSX entry creates a real Null with all keys (Create Null button path)
const items = [{
  name: "Obj A Null", label: 3,
  result: makeTrackResult(),
  props: {position: true, rotation: false, scale: false, hiddenMode: "model", opacity: false},
  offsetX: 0, offsetY: 0
}];
const nullExpr = "AIPT_applyTracksToNulls(" +
  JSON.stringify(JSON.stringify({layerId: 42, layerIndex: 1, sourcePath: sourcePath, sourceWidth: 1280, sourceHeight: 720, sourceFrameRate: 25, compId: 100})) + "," +
  JSON.stringify(JSON.stringify(items)) + ",\"ru\")";
const nullRes = JSON.parse(vm.runInContext(nullExpr, context));
assert.strictEqual(nullRes.ok, true, nullRes.error);
assert.strictEqual(nullRes.nullName, "Obj A Null", "Single-object Null uses active object name");
assert.strictEqual(nullRes.keyframes, 60, "All 60 track frames written to new Null");

/* 3) Panel glue logic in VM: frame filtering, JSX call payloads and status feedback */
function extractFunction(src, name) {
  const start = src.indexOf("  function " + name + "(");
  assert.ok(start >= 0, "Function found: " + name);
  const open = src.indexOf("{", start);
  let depth = 0, end = open;
  for (; end < src.length; end++) {
    if (src[end] === "{") depth++;
    else if (src[end] === "}") { depth--; if (depth === 0) { end++; break; } }
  }
  return src.slice(start, end);
}
const multiModuleCtx = {window: {}};
vm.runInNewContext(fs.readFileSync(path.join(root, "cep", "js", "multi-track.js"), "utf8"), multiModuleCtx);
const M = multiModuleCtx.window.AIPT_Multi;

const glueSrc = [
  "syncRefineApplyFeedback", "updateRefineApplyButtons", "collectRefineEditedFrames",
  "createNullFromRefineWindow", "applyManualKeysFromRefineWindow", "readOffsetValue"
].map(function (fn) { return extractFunction(panel, fn); }).join("\n\n");

async function runPanelGlue(withEdits) {
  const positions = [], occluded = [];
  for (let i = 0; i < 20; i++) { positions.push([100 + i * 4, 200 + i * 2]); occluded.push(false); }
  const group = {id: "g1", name: "Obj A", enabled: true, color: "#3B82F6", mode: "chain", manualPositions: withEdits ? {12: [155, 166]} : {}};
  const pt = {id: "p1", groupId: "g1", enabled: true, x: 100, y: 200, frame: 0, manualFrames: withEdits ? {12: true} : {}, result: {
    start_frame: 0, fps: 25, resolution: [1280, 720], tracks: [{positions, occluded}]
  }};
  const calls = [];
  const elements = {
    refineApplyStatus: {textContent: "", className: ""},
    refineApplyLayerButton: {disabled: false}, refineCreateNullButton: {disabled: false},
    nullOffsetX: {value: "0"}, nullOffsetY: {value: "0"}
  };
  const glueCtx = {
    state: {
      context: {layerId: 42, sourceWidth: 1280, sourceHeight: 720, sourceFrameRate: 25},
      groups: [group], points: [pt], process: null, updateProcess: null,
      refineApplyBusy: false, refineApplyFeedback: null, language: "ru"
    },
    elements, window: {AIPT_Multi: M}, console, JSON, Math, Number, String, isFinite,
    colorLabel: function () { return 8; },
    t: function (key, params) { return I18N.t("ru", key, params); },
    activeGroup: function () { return group; },
    pointsForGroup: function () { return [pt]; },
    updateButtons: function () {}, setMessage: function () {},
    evalHost: function (call) {
      calls.push(call);
      if (call.indexOf("AIPT_applyManualKeysToSelectedLayer(") === 0) {
        return Promise.resolve({ok: true, layerName: "Chosen Layer", keysAdded: 1, keysUpdated: 0, keysWritten: 1});
      }
      return Promise.resolve({ok: true, nullCount: 1, nullName: "Obj A", keyframes: 20, occludedFrames: 0});
    }
  };
  vm.createContext(glueCtx);
  vm.runInContext(glueSrc + "\nthis.api = {apply: applyManualKeysFromRefineWindow, createNull: createNullFromRefineWindow, updateButtons: updateRefineApplyButtons};", glueCtx);
  glueCtx.api.updateButtons();
  assert.strictEqual(elements.refineApplyLayerButton.disabled, false, "Buttons enabled when group has track result");
  glueCtx.api.apply();
  await new Promise(function (r) { setTimeout(r, 10); });
  return {calls, elements, state: glueCtx.state};
}

(async function () {
  const edited = await runPanelGlue(true);
  assert.strictEqual(edited.calls.length, 1, "Apply click makes one host call");
  assert.ok(edited.calls[0].indexOf("AIPT_applyManualKeysToSelectedLayer(") === 0, "Apply targets the selected-layer JSX function");
  function parseSecondArg(call) {
    let i = call.indexOf("(") + 1;
    for (let arg = 0; arg < 2; arg++) {
      const start = i;
      let inStr = false;
      for (; i < call.length; i++) {
        const ch = call[i];
        if (inStr) { if (ch === "\\") i++; else if (ch === '"') inStr = false; continue; }
        if (ch === '"') inStr = true;
        else if (ch === ",") break;
      }
      if (arg === 1) return JSON.parse(JSON.parse(call.slice(start, i)));
      i++; // skip comma
    }
  }
  const payloadStr = parseSecondArg(edited.calls[0]);
  assert.deepStrictEqual(payloadStr.frames, [12],
    "Only explicitly edited frame 12 sent (not chain anchor frame 0 or model frames): " + JSON.stringify(payloadStr.frames));
  assert.ok(Math.abs(payloadStr.result.tracks[0].positions[12][0] - 155) < 0.01, "Result carries manual position override");
  assert.ok(edited.elements.refineApplyStatus.textContent.includes("Chosen Layer"), "Success status names target layer");
  assert.strictEqual(edited.elements.refineApplyStatus.className, "refine-apply-status is-success", "Success styling applied");

  const clean = await runPanelGlue(false);
  assert.strictEqual(clean.calls.length, 0, "Apply without manual edits does NOT touch AE host");
  assert.ok(clean.elements.refineApplyStatus.textContent.includes("Obj A"), "No-edits message names current object");
  assert.strictEqual(clean.elements.refineApplyStatus.className, "refine-apply-status is-error", "No-edits status styled as warning/error");

  console.log("Refine window apply-to-layer & create-null smoke test: OK");
})().catch(function (err) { console.error(err); process.exit(1); });
