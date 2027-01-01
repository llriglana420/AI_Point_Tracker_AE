const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
const panel = fs.readFileSync(path.join(root, "cep", "js", "panel.js"), "utf8");
const app = fs.readFileSync(path.join(root, "ui", "app.jsx"), "utf8");
const css = fs.readFileSync(path.join(root, "cep", "css", "panel.css"), "utf8");

/* 1) Markup placement and unique IDs */
assert.strictEqual((app.match(/id="lockViewButton"/g) || []).length, 1, "lockViewButton once in JSX");
assert.ok(panel.includes('"lockViewButton"'), "lockViewButton resolved in panel init");
assert.ok(app.indexOf('id="lockViewButton"') > app.indexOf('className="viewer-toolbar"') && app.indexOf('id="lockViewButton"') < app.indexOf('id="videoStage"'));
for (const gone of ["patchPanel", "patchExpandButton", "patchReferenceCanvas", "patchCurrentCanvas"]) {
  assert.strictEqual(app.indexOf('id="' + gone + '"'), -1, gone + " removed from inline layout");
}
for (const kept of ["adjustModeButton", "patchLargeModal", "patchBackButton"]) {
  assert.strictEqual((app.match(new RegExp('id="' + kept + '"', "g")) || []).length, 1, kept + " once in JSX");
}
assert.ok(panel.includes('elements.adjustModeButton.addEventListener("click", function () { openPatchLarge(); })'), "Top Edit Track button opens large window");
assert.ok(panel.includes("toggleAdjustMode(group.id, point.id);"), "Per-point quick Edit button still uses quick adjust mode");
assert.ok(css.includes(".patch-opacity-row[hidden]") && !css.includes("content: \"▸\""), "Native details marker retained; overlay slider hides in side mode");

/* 2) Lock View pans the viewport, not source coordinates */
const result = {
  start_frame: 0,
  tracks: [{positions: [[50, 250], [700, 250], [950, 250]], occluded: [false, false, false]}]
};
const state = {
  context: {sourceWidth: 1000, sourceHeight: 500}, currentFrame: 1, zoom: 1, panX: 0, panY: 0,
  lockView: false, activeGroupId: "g1",
  groups: [{id: "g1", name: "Глаз", result}], points: [{id: "p1", groupId: "g1", x: 50, y: 250, frame: 0, result}]
};
const transforms = [];
const lockElements = {
  videoStage: {getBoundingClientRect: () => ({width: 500, height: 250})},
  video: {style: {}}, overlay: {style: {}}, resetZoomButton: {},
  lockViewButton: {disabled: true, classList: {toggle() {}}, attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }}
};
const lockCtx = {
  Math, window: {AIPT_Multi: {buildGroupResult: (g) => g.result, positionIndex: (r, f) => Math.round(f) - r.start_frame}},
  state, elements: lockElements,
  pointsForGroup: () => state.points,
  activeGroup: () => state.groups[0] || null,
  clamp: (v, min, max) => Math.max(min, Math.min(max, v)),
  applyZoom: function () {
    transforms.push([state.panX, state.panY, state.zoom]);
    const minX = Math.min(0, 500 - 500 * state.zoom);
    const minY = Math.min(0, 250 - 250 * state.zoom);
    state.panX = lockCtx.clamp(state.panX, minX, 0);
    state.panY = lockCtx.clamp(state.panY, minY, 0);
    state.videoTransform = `translate(${state.panX}px,${state.panY}px) scale(${state.zoom})`;
  }
};
vm.createContext(lockCtx);
const l0 = panel.indexOf("  function groupPositionAtFrame(group, frame)");
const l1 = panel.indexOf("  function patchCropSize()", l0);
assert.ok(l0 > 0 && l1 > l0);
vm.runInContext(panel.slice(l0, l1), lockCtx);

lockCtx.setLockView(true);
assert.strictEqual(state.lockView, true);
assert.strictEqual(state.zoom, 2.5, "Lock View activates useful magnification");
assert.ok(Math.abs(state.panX - (-625)) < 1e-6, `Expected locked panX -625, got ${state.panX}`);
assert.ok(Math.abs(state.panY - (-187.5)) < 1e-6, `Expected locked panY -187.5, got ${state.panY}`);
assert.strictEqual(lockElements.lockViewButton.attrs["aria-pressed"], "true");
assert.strictEqual(state.points[0].x, 50, "Source point x never changes");
assert.strictEqual(result.tracks[0].positions[1][0], 700, "Track result coordinates never change");

state.currentFrame = 2;
lockCtx.applyLockViewPosition();
assert.ok(state.panX <= 0 && state.panY <= 0, "Next frame recomputes pan within stage bounds");
lockCtx.setLockView(false);
assert.strictEqual(state.lockView, false);
assert.strictEqual(lockElements.lockViewButton.attrs["aria-pressed"], "false");

/* Automatic disengagement guards on point placement/editing */
for (const fnName of ["setAddMode", "adjustPointAt", "handleVideoClick"]) {
  const start = panel.indexOf(`  function ${fnName}(`);
  const end = panel.indexOf("\n  function ", start + 10);
  assert.ok(panel.slice(start, end).includes("setLockView(false)"), `${fnName} disengages Lock View`);
}
const adjustStart = panel.indexOf("  function toggleAdjustMode(");
const adjustEnd = panel.indexOf("\n  function ", adjustStart + 10);
assert.ok(panel.slice(adjustStart, adjustEnd).includes("setLockView(false)"), "Entering adjust mode disengages Lock View");

/* 3) Crop uses original-coordinate mapping and never seeks the main video */
const cropCalls = [];
const mainVideo = {
  currentTime: 12.345, videoWidth: 500, videoHeight: 250,
  getContext: undefined
};
const canvasCalls = [];
const canvasCtx = {
  fillStyle: "", strokeStyle: "", lineWidth: 1,
  clearRect() {}, fillRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {},
  drawImage(...args) { canvasCalls.push(args); }
};
const cropCanvas = {width: 128, height: 128, getContext: () => canvasCtx};
const cropCtx = {Math, state: {context: {sourceWidth: 1000, sourceHeight: 500}}};
vm.createContext(cropCtx);
const c0 = panel.indexOf("  function patchCropSize()");
const c1 = panel.indexOf("  function clearPatchCanvas(", c0);
vm.runInContext(panel.slice(c0, c1), cropCtx);
assert.strictEqual(cropCtx.drawPatchCrop(cropCanvas, mainVideo, [500, 250], 100), true);
const drawArgs = canvasCalls[0];
// Half-resolution proxy: source center (500,250) maps to proxy (250,125), crop source 100 -> proxy 50x50.
assert.strictEqual(drawArgs[1], 225);
assert.strictEqual(drawArgs[2], 100);
assert.strictEqual(drawArgs[3], 50);
assert.strictEqual(drawArgs[4], 50);
assert.strictEqual(drawArgs[5], 0);
assert.strictEqual(drawArgs[7], 128);
assert.strictEqual(mainVideo.currentTime, 12.345, "Drawing a current patch never changes main video time");

const dStart = panel.indexOf("  function drawCurrentPatch()");
const dEnd = panel.indexOf("  function scheduleCurrentPatchUpdate()", dStart);
assert.ok(!/elements\.video\.currentTime\s*=/.test(panel.slice(dStart, dEnd)), "Current patch never seeks main video");
const lRefStart = panel.indexOf("  function loadReferencePatch(point)");
const lRefEnd = panel.indexOf("  function selectedPatchPoint(", lRefStart);
assert.ok(panel.slice(lRefStart, lRefEnd).includes("var video = ensurePatchVideo()"), "Reference uses its own secondary video element");

/* 4) Patch controls: anchor selection and side/overlay modes */
function mockEl(tag) {
  const classes = new Set();
  return {
    tagName: String(tag || "div").toUpperCase(), value: "", textContent: "", innerHTML: "", disabled: false, hidden: false,
    children: [], style: {}, attrs: {},
    classList: {toggle(c, on) { if (on) classes.add(c); else classes.delete(c); }},
    setAttribute(k, v) { this.attrs[k] = v; },
    appendChild(ch) { this.children.push(ch); return ch; }
  };
}
const patchState = {
  lockView: false, patchLargeOpen: false, patchReferencePointId: null, patchMode: "side", patchOpacity: 0.5,
  patchSelectSignature: "", patchRequestedReferenceKey: "", context: {sourceWidth: 1000, sourceHeight: 500},
  groups: [{id: "g1", name: "Глаз"}], activeGroupId: "g1"
};
const patchElements = {
  patchSummaryStatus: mockEl(), patchReferenceSelect: mockEl(), patchModeSideButton: mockEl(), patchModeOverlayButton: mockEl(),
  patchStage: mockEl(), patchReferenceCanvas: mockEl(), patchCurrentCanvas: mockEl(), patchOpacityRow: mockEl(),
  patchOpacitySlider: mockEl(), patchOpacityValue: mockEl(), patchStatus: mockEl()
};
patchElements.patchStage.classList = {toggle() {}};
const pCtx = {
  Math, console, localStorage: {setItem() {}}, document: {createElement: () => mockEl("option")},
  state: patchState, elements: patchElements,
  activeGroup: () => patchState.groups[0],
  pointsForGroup: () => [
    {id: "p1", frame: 10, enabled: true}, {id: "p2", frame: 20, enabled: true}
  ],
  minFrame: () => 10,
  t: (k, p) => p ? `${k}:${p.index}@${p.frame}` : k,
  clamp: (v, a, b) => Math.max(a, Math.min(b, v)),
  syncLockViewButton() {}, drawCurrentPatch() {}, setTimeout: () => 1, clearTimeout() {},
  loadReferencePatch() {}, scheduleCurrentPatchUpdate() {}, clearPatchCanvas() {}, patchReferenceKey: (p) => p.id,
  selectedPatchPoint: (group) => {
    if (!group) return null;
    const members = [{id: "p1", frame: 10, enabled: true}, {id: "p2", frame: 20, enabled: true}];
    let found = members.find((item) => item.id === patchState.patchReferencePointId);
    if (!found) { found = members[0]; patchState.patchReferencePointId = found.id; }
    return found;
  }
};
vm.createContext(pCtx);
const u0 = panel.indexOf("  function updatePatchControls()");
const u1 = panel.indexOf("  function setCurrentFrame(frame, pause)", u0);
vm.runInContext(panel.slice(u0, u1), pCtx);

pCtx.updatePatchControls();
assert.strictEqual(patchElements.patchReferenceSelect.children.length, 2, "Both reference points appear in selector");
assert.strictEqual(patchElements.patchReferenceSelect.value, "p1", "First enabled point selected by default");
assert.strictEqual(patchElements.patchSummaryStatus.textContent, "Глаз");
assert.strictEqual(patchElements.patchOpacityRow.hidden, true, "Visibility slider hidden in side mode");

pCtx.applyPatchMode("overlay");
assert.strictEqual(patchState.patchMode, "overlay");
assert.strictEqual(patchElements.patchOpacityRow.hidden, false, "Visibility slider shown in overlay mode");
assert.strictEqual(patchElements.patchReferenceCanvas.style.opacity, "0.5");
patchState.patchOpacity = 0.8;
pCtx.updatePatchControls();
assert.strictEqual(patchElements.patchOpacityValue.textContent, "80%");
patchState.patchReferencePointId = "p2";
pCtx.updatePatchControls();
assert.strictEqual(patchElements.patchReferenceSelect.value, "p2");

console.log("Lock View and Reference / Current Patch smoke test: OK");
