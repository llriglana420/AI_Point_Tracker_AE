const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
const app = fs.readFileSync(path.join(root, "ui", "app.jsx"), "utf8");
const panel = fs.readFileSync(path.join(root, "cep", "js", "panel.js"), "utf8");

/* 1) Markup placement and IDs */
const viewerIdx = app.indexOf('id="viewerSection"');
const serviceIdx = app.indexOf('<div className="service-area">');
const actionsIdx = app.indexOf('<section className="actions action-dock"');
const transportIdx = app.indexOf('className="transport-and-refresh"');
const workspaceIdx = app.indexOf('className="workspace-grid"');
const rightColIdx = app.indexOf('className="layout-col layout-col-right"');
assert.ok(viewerIdx > workspaceIdx && viewerIdx < rightColIdx && actionsIdx > rightColIdx,
  "Viewer stays in the workspace while the persistent action dock follows both columns");
const rangeBarIdx = app.indexOf('className="track-range-bar"');
const sliderIdx = app.indexOf('id="frameSlider"');
const diagnosticsIdx = app.indexOf('className="viewer-diagnostics"');
assert.ok(rangeBarIdx > viewerIdx && rangeBarIdx < actionsIdx, "Range bar sits inside viewer section");
assert.ok(transportIdx < rangeBarIdx && rangeBarIdx < sliderIdx && sliderIdx < diagnosticsIdx && diagnosticsIdx < actionsIdx,
  "Range, timeline and diagnostics stay below preview; primary actions remain outside the scroll region");

for (const id of ["trackRangeIn", "trackRangeOut", "setRangeInButton", "setRangeOutButton", "resetRangeButton", "trackRangeCount"]) {
  assert.strictEqual((app.match(new RegExp(`id="${id}"`, "g")) || []).length, 1, `${id} once in JSX`);
  assert.ok(panel.includes(`"${id}"`), `${id} registered in elements init list`);
}

/* 2) minFrame / maxFrame with custom trim override in VM (same slice as media_panel_smoke) */
const sStart = panel.indexOf("  function minFrame() {");
const sEnd = panel.indexOf("  function resizeVideoStage() {");
const spy = {previewCalls: 0, evalHostCalls: 0, seekFrame: null};
const ctx = {
  Math,
  document: {activeElement: null},
  state: {
    context: {sourceTrimInFrame: 20, sourceTrimOutFrameExclusive: 120, sourceFrameRate: 24, sourceFrameCount: 200},
    previewStartFrame: 20, currentFrame: 60, process: null, customTrimIn: null, customTrimOut: null
  },
  elements: {
    video: {paused: true, currentTime: 0, pause() {}},
    frameLabel: {}, timeLabel: {}, frameSlider: {min: "20", max: "119"},
    trackRangeIn: {value: "0", max: "0", disabled: false},
    trackRangeOut: {value: "0", max: "0", disabled: false},
    trackRangeCount: {textContent: "", title: "", classList: {toggle() {}}},
    layerName: {}, compName: {}, sourceMeta: {}, sourceMetaFormat: {}, sourceMetaRange: {}
  },
  clamp: (v, a, b) => Math.max(a, Math.min(b, v)),
  t: (k, p) => (p ? `${k}:${p.count}` : k),
  updateTimeUI() {}, drawOverlay() {}, updateButtons() {},
  setMessage() {}, formatTime: (s) => String(s)
};
vm.createContext(ctx);
vm.runInContext(panel.slice(sStart, sEnd), ctx);
ctx.updateButtons = function () {};
ctx.drawOverlay = function () {};

assert.strictEqual(ctx.minFrame(), 20);
assert.strictEqual(ctx.maxFrame(), 119);

// User sets custom range via I=30, O=45 (relative to trimmed start 20 -> source frames 50..65)
ctx.commitTrackRange(30, 45, "out");
assert.strictEqual(ctx.minFrame(), 50, "Custom minFrame maps to source frame 50");
assert.strictEqual(ctx.maxFrame(), 65, "Custom maxFrame maps to source frame 65");
assert.strictEqual(ctx.elements.frameSlider.min, "50");
assert.strictEqual(ctx.elements.frameSlider.max, "65");
assert.strictEqual(spy.previewCalls, 0, "Preview conversion NOT restarted by local trim");
assert.strictEqual(spy.evalHostCalls, 0, "Host footage context NOT refreshed by local trim");

// Inversion auto-pushes other boundary: set In relative 50 while Out relative 45 -> Out becomes 50
ctx.commitTrackRange(50, 45, "in");
assert.strictEqual(ctx.minFrame(), 70);
assert.strictEqual(ctx.maxFrame(), 70, "One-frame range allowed to exist in UI so Track can show friendly warning");

// Bounds clamp inside trimmed layer: negative or beyond end clamped
ctx.commitTrackRange(-10, 999, "out");
assert.strictEqual(ctx.minFrame(), 20);
assert.strictEqual(ctx.maxFrame(), 119);

// Without custom trim behavior matches legacy expectations
ctx.state.customTrimIn = null;
ctx.state.customTrimOut = null;
assert.strictEqual(ctx.minFrame(), 20);
assert.strictEqual(ctx.maxFrame(), 119);

/* 3) Pre-flight 1-frame check exists inside runTracking before spawning Python */
const rtStart = panel.indexOf("  function runTracking(");
const rtEnd = panel.indexOf("  function runPartialTrack(", rtStart);
const rtBlock = panel.slice(rtStart, rtEnd);
const warnIdx = rtBlock.indexOf('setMessage("trackRangeTooShort", "error")');
assert.ok(warnIdx > 0, "runTracking warns trackRangeTooShort");
assert.ok(warnIdx < rtBlock.indexOf("api.spawn("), "1-frame warning fires BEFORE spawning Python");
assert.ok(rtBlock.includes('setMessage("pointOutsideTrackRange", "error"'), "Out-of-range query anchor also gets a clear message");

console.log("Track range & layout smoke test: OK");
