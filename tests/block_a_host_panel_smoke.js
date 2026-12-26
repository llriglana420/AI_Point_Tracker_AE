const { strictEqual } = require("assert");
function deepEq(a, b, msg) { require("assert").deepStrictEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)), msg); }
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
const createdNulls = [];

function ScalarProp() { this.numKeys = 0; this.times = []; this.values = []; }
ScalarProp.prototype.setValuesAtTimes = function (times, values) { this.times = times.slice(); this.values = values.slice(); this.numKeys = times.length; };
ScalarProp.prototype.setInterpolationTypeAtKey = function () {};
ScalarProp.prototype.valueAtTime = function () { return [0, 0]; };

const file = {fsName: path.join(root, "test.mp4"), exists: true};
const videoLayer = {
  id: 42, index: 1, name: "test.mp4",
  source: {file, width: 960, height: 540, duration: 4, frameDuration: 1 / 24},
  stretch: 100, startTime: 0, inPoint: 0, outPoint: 2, selected: true,
  sourcePointToComp(point) { return [point[0] + 100, point[1] + 50]; }
};

const comp = {
  name: "Comp", duration: 4, time: 0.3, numLayers: 1,
  layer() { return videoLayer; },
  layers: {
    addNull() {
      const props = {Position: new ScalarProp(), Rotation: new ScalarProp(), Scale: new ScalarProp(), Opacity: new ScalarProp()};
      const nullObj = {
        name: "", label: 0, comment: "", selected: false, props,
        property(group) { assert.strictEqual(group, "Transform"); return {property: (name) => props[name]}; },
        moveBefore() {}
      };
      createdNulls.push(nullObj);
      return nullObj;
    }
  }
};

function LocalFile(filePath) { this.path = filePath; this.exists = fs.existsSync(filePath); }
LocalFile.prototype.open = function () { return true; };
LocalFile.prototype.read = function () { return fs.readFileSync(this.path, "utf8"); };
LocalFile.prototype.close = function () {};

const hostCtx = {
  console, Math, Number, String, Array, Object, JSON, isFinite,
  CompItem: function () {}, KeyframeInterpolationType: {LINEAR: 6613},
  File: LocalFile,
  app: {
    project: {activeItem: comp},
    undoGroupOpen: false,
    beginUndoGroup(name) { this.undoGroupOpen = true; this.lastUndoName = name; },
    endUndoGroup() { this.undoGroupOpen = false; }
  }
};
hostCtx.CompItem = function () {};
// Force `instanceof CompItem` to succeed:
hostCtx.app.project.activeItem = new hostCtx.CompItem();
Object.assign(hostCtx.app.project.activeItem, comp);
const realComp = hostCtx.app.project.activeItem;

vm.createContext(hostCtx);
vm.runInContext(fs.readFileSync(path.join(root, "cep", "jsx", "hostscript.jsx"), "utf8"), hostCtx);

const contextArg = JSON.stringify({layerId: 42, layerIndex: 1, sourcePath: file.fsName, sourceWidth: 960, sourceHeight: 540, sourceFrameRate: 24});
const itemsArg = JSON.stringify([{
  name: "TwoPointObj", label: 5, offsetX: 20, offsetY: -15,
  props: {position: true, rotation: true, scale: false, hiddenMode: "hold", opacity: true},
  result: {
    start_frame: 0, fps: 24, resolution: [960, 540],
    tracks: [{
      positions: [[0, 0], [0, 0], [0, 0], [30, 30]],
      occluded: [false, true, true, false],
      manual: [false, false, false, false]
    }],
    rotation: [0, 15, 30, 45],
    scale: [[100, 100], null, null, [120, 120]]
  }
}]);

const hostRes = JSON.parse(vm.runInContext(`AIPT_applyTracksToNulls(${JSON.stringify(contextArg)}, ${JSON.stringify(itemsArg)}, "en")`, hostCtx));
assert.strictEqual(hostRes.ok, true, hostRes.error);
assert.strictEqual(hostRes.nullCount, 1);
assert.strictEqual(hostRes.opacityKeyframes, 4, "Four Opacity keys written (including occluded frames)");
assert.strictEqual(hostRes.occludedFrames, 0, "In hold mode occluded frames get Position keys, not skipped");
const n = createdNulls[0];
assert.strictEqual(n.props.Position.numKeys, 4, "hold hiddenMode writes Position keys on occluded frames too");
deepEq(n.props.Position.values[1], [100 + 20, 50 - 15], "Position converted via sourceToComp plus comp offset X/Y");
deepEq(n.props.Position.values[3], [130 + 20, 80 - 15], "Last position with offset");
deepEq(n.props.Rotation.values, [0, 15, 30, 45], "Filled Rotation keys written on hidden frames in hold mode");
assert.strictEqual(n.props.Scale.numKeys, 0, "Scale checkbox false -> no Scale keys written");
deepEq(n.props.Opacity.values, [100, 0, 0, 100], "Opacity 100 on visible frames and 0 on hidden frames");
n.props.Opacity.times.forEach((timeVal, idx) => assert.ok(Math.abs(timeVal - idx / 24) < 1e-9, "Opacity key time matches frame time"));
assert.strictEqual(realComp.time, 0.3, "Composition time restored");
assert.strictEqual(hostCtx.app.undoGroupOpen, false, "Undo group closed");

// position:false (only Rotation) + skip mode
const rotOnlyItems = JSON.stringify([{
  name: "RotOnly", props: {position: false, rotation: true, hiddenMode: "skip"},
  result: {start_frame: 0, fps: 24, resolution: [960, 540], tracks: [{positions: [[1, 1], [2, 2]], occluded: [false, true]}], rotation: [10, null]}
}]);
const hostRes2 = JSON.parse(vm.runInContext(`AIPT_applyTracksToNulls(${JSON.stringify(contextArg)}, ${JSON.stringify(rotOnlyItems)}, "en")`, hostCtx));
assert.strictEqual(hostRes2.ok, true, hostRes2.error);
const n2 = createdNulls[1];
assert.strictEqual(hostRes2.occludedFrames, 1, "In skip mode occluded frames without Position keys are reported");
assert.strictEqual(n2.props.Position.numKeys, 0, "position:false writes no Position keys");
assert.strictEqual(n2.props.Rotation.numKeys, 1, "Rotation-only track writes Rotation keys");
assert.strictEqual(n2.props.Opacity.numKeys, 0, "Opacity not written unless requested");

/* Panel applyToNull payload + Quality preset functions in VM. */
const panelSource = fs.readFileSync(path.join(root, "cep", "js", "panel.js"), "utf8");
const multiCtx = {window: {}};
vm.runInNewContext(fs.readFileSync(path.join(root, "cep", "js", "multi-track.js"), "utf8"), multiCtx);
const M = multiCtx.window.AIPT_Multi;

let capturedCall = "";
const localStore = {};
const qualityButtons = [
  {attrs: {"data-quality": "256"}, classes: {}, getAttribute(k) { return this.attrs[k]; }, setAttribute(k, v) { this.attrs[k] = v; }, classList: {toggle(c, on) { qualityButtons[0].classes[c] = on; }}},
  {attrs: {"data-quality": "512"}, classes: {}, getAttribute(k) { return this.attrs[k]; }, setAttribute(k, v) { this.attrs[k] = v; }, classList: {toggle(c, on) { qualityButtons[1].classes[c] = on; }}}
];
const groupForApply = {
  id: "g1", name: "Obj 1", label: 1, enabled: true, mode: "twoPoint",
  transform: {position: true, rotation: true, scale: false}, whenHidden: "interpolate", writeOpacity: true
};
const pt = {id: "p1", groupId: "g1", enabled: true, x: 5, y: 5, frame: 0, manualFrames: {}, result: {start_frame: 0, fps: 24, resolution: [960, 540], tracks: [{positions: [[5, 5], [6, 6]], occluded: [false, false]}]}};

const pCtx = {
  console, Math, Number, String, Array, Object, JSON, isFinite,
  state: {
    process: null, updateProcess: null, context: {layerId: 42, sourceWidth: 960, sourceHeight: 540, sourceFrameRate: 24},
    groups: [groupForApply], points: [pt], language: "en"
  },
  elements: {
    nullOffsetX: {value: "12.5"}, nullOffsetY: {value: "-8"},
    resolution: {value: "512"}, pythonPath: {value: ""}, checkpointPath: {value: ""}, ffmpegPath: {value: ""}, device: {value: "auto"},
    applyButton: {disabled: false}
  },
  localStorage: {getItem: (k) => localStore[k] || null, setItem: (k, v) => { localStore[k] = String(v); }},
  window: {AIPT_Multi: M},
  t: (k) => k,
  setMessage() {}, updateButtons() {},
  evalHost: (call) => { capturedCall = call; return Promise.resolve({ok: true, nullCount: 1, keyframes: 2, occludedFrames: 0}); }
};
vm.createContext(pCtx);

// addPointToGroup: chain moves same-frame anchor; twoPoint/transform add a second point on same frame
const apStart = panelSource.indexOf("  function addPointToGroup(");
const apEnd = panelSource.indexOf("  function deleteGroup(", apStart);
const gChain = {id: "gc", mode: "chain", enabled: true, name: "Chain"};
const gTwo = {id: "gt", mode: "twoPoint", enabled: true, name: "Two"};
const stateAdd = {
  points: [{id: "c1", groupId: "gc", x: 10, y: 10, frame: 10, enabled: true, result: {a: 1}, manualFrames: {}}, {id: "t1", groupId: "gt", x: 50, y: 50, frame: 10, enabled: true, result: {a: 1}, manualFrames: {}}],
  groups: [gChain, gTwo], nextPointId: 100, activeGroupId: null, adjustPointId: "x"
};
const addCtx = {
  state: stateAdd,
  findGroup: (id) => stateAdd.groups.find((g) => g.id === id) || null,
  pointsForGroup: (id) => stateAdd.points.filter((p) => p.groupId === id),
  addPointAt() {}, nextPointColor: () => "#fff", t: (k) => k,
  updatePointDisplay() {}, updateButtons() {}, drawOverlay() {}, setMessage() {}
};
vm.createContext(addCtx);
vm.runInContext(panelSource.slice(apStart, apEnd), addCtx);
addCtx.addPointToGroup("gc", 99, 88, 10);
assert.strictEqual(stateAdd.points.filter((p) => p.groupId === "gc").length, 1, "Chain + Point on same frame still moves the anchor");
assert.strictEqual(stateAdd.points[0].x, 99);
addCtx.addPointToGroup("gt", 80, 90, 10);
assert.strictEqual(stateAdd.points.filter((p) => p.groupId === "gt").length, 2, "twoPoint + Point on same frame creates second point (P2)");
assert.strictEqual(stateAdd.points.find((p) => p.groupId === "gt" && p.id !== "t1").x, 80, "Original P1 was not moved by adding P2");
assert.ok(panelSource.includes('"addTargetMultiHint"'), "Non-chain add target hint key is used");

const applyStart = panelSource.indexOf("  function applyToNull() {");
const loadEnd = panelSource.indexOf("  function saveSettings()", applyStart);
assert.ok(applyStart > 0 && loadEnd > applyStart);
vm.runInContext(panelSource.slice(applyStart, loadEnd), pCtx);

// Slice needs applySmooth helpers? applyToNull..loadSettings slice starts at applyToNull so helper functions are self-contained.
pCtx.applyToNull();
setTimeout(() => {
  assert.ok(capturedCall.includes("AIPT_applyTracksToNulls"), "applyToNull called host");
  const argsMatch = capturedCall.match(/AIPT_applyTracksToNulls\((.*)\);/s);
  const callArgs = JSON.parse("[" + argsMatch[1] + "]");
  const payloadItems = JSON.parse(callArgs[1]);
  assert.strictEqual(payloadItems[0].offsetX, 12.5);
  assert.strictEqual(payloadItems[0].offsetY, -8);
  deepEq(payloadItems[0].props, {position: true, rotation: true, scale: false, hiddenMode: "interpolate", opacity: true});

  pCtx.setQuality("256");
  assert.strictEqual(pCtx.elements.resolution.value, "256", "setQuality 256 updates resolution select");
  assert.strictEqual(localStore["aipt.resolution"], "256", "Quality choice persisted immediately");
  pCtx.loadSettings();
  assert.strictEqual(pCtx.elements.resolution.value, "256", "loadSettings restores 256 preset");

  const appJsx = fs.readFileSync(path.join(root, "ui", "app.jsx"), "utf8");
  const css = fs.readFileSync(path.join(root, "cep", "css", "panel.css"), "utf8");
  assert.ok(appJsx.includes('data-quality="256"') && appJsx.includes('data-quality="512"'), "Quality buttons exist in UI");
  assert.ok(appJsx.includes('id="nullOffsetX"') && appJsx.includes('id="nullOffsetY"'), "Offset inputs exist in UI");
  assert.ok(appJsx.includes('id="smoothApplyButton"') && appJsx.includes('id="smoothUndoButton"') && appJsx.includes('id="smoothIncludeStart"'), "Smooth controls exist in UI");
  assert.ok(appJsx.includes('id="etaLabel"'), "ETA label exists in React progress");
  assert.ok(css.includes(".quality-control") && css.includes(".smooth-panel") && css.includes(".eta-label"), "Block A styles present");

  console.log("Block A host/panel smoke test: OK (Position/Rotation/Opacity keys, Offset, hidden modes, applyToNull payload, Quality presets)");
}, 30);
