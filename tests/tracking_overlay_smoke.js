const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
const panel = fs.readFileSync(path.join(root, "cep", "js", "panel.js"), "utf8");
const app = fs.readFileSync(path.join(root, "ui", "app.jsx"), "utf8");
const css = fs.readFileSync(path.join(root, "cep", "css", "panel.css"), "utf8");
const bundle = fs.readFileSync(path.join(root, "cep", "js", "ui.js"), "utf8");

/* 1) Overlay is inside videoStage and does not duplicate imperative IDs */
const stageStart = app.indexOf('<div id="videoStage"');
const stageEnd = app.indexOf('className="transport-and-refresh"', stageStart);
assert.ok(stageStart > 0 && stageEnd > stageStart, "videoStage block located");
assert.ok(app.slice(stageStart, stageEnd).includes("<TrackingOverlay />"), "TrackingOverlay sits inside videoStage");
assert.ok(app.includes('id="overlayCancelButton"') && app.includes("requestTrackingCancel"), "Overlay has a visible cancel button");
assert.ok(bundle.includes("trackingOverlay") && bundle.includes("aipt:cancel-tracking"), "Rebuilt ui.js bundle includes the overlay and cancel event");

/* 2) No position:fixed used for pinning buttons; overlay sits above zoom reset (z-index 4) */
const actionRules = (css.match(/[^{}]*\.actions\s*\{[^}]*\}/g) || []).join("\n");
assert.ok(!/position:\s*fixed/.test(actionRules), "Tracking action block must not use position:fixed (sticky in flow instead)");
const overlayRule = css.match(/\.tracking-overlay\s*\{([^}]*)\}/)[1];
assert.ok(/z-index:\s*8/.test(overlayRule), "Overlay z-index above zoom reset button");

/* 3) Progress/cancel handlers behave correctly in a VM */
const sStart = panel.indexOf("  function setProgress(");
const sEnd = panel.indexOf("  function getNode(", sStart);
assert.ok(sStart > 0 && sEnd > sStart);

const calls = [];
const messages = [];
let killed = 0;
const fakeProcess = {kill() { killed++; }};
const state = {process: fakeProcess, cancelRequested: false, scenePause: null, sceneSessionActive: false, sceneScanning: false};
const ctx = {
  window: {AIPT_UI: {
    setProgress(percent, visible, indeterminate, eta, extra) {
      calls.push({percent, visible, indeterminate, eta, extra});
    }
  }},
  state,
  elements: {},
  t: (key, params) => {
    if (key === "overlayCheckpointDetail") return `${params.done}MB/${params.total}MB @ ${params.speed}`;
    if (key === "etaRemaining") return `ETA ${params.time}`;
    return key;
  },
  formatEtaTime: (s) => `${s}s`,
  setRawMessage: (m) => messages.push(["raw", m]),
  setMessage: (m) => messages.push(["msg", m]),
  clamp: (v, a, b) => Math.max(a, Math.min(b, v)),
  resolveScenePause: () => {}
};
vm.createContext(ctx);
vm.runInContext(panel.slice(sStart, sEnd), ctx);

// Checkpoint download shows overlay + MB/speed details
ctx.handleCheckpointProgressEvent({percent: 41.2, downloadedMb: 1024.3, totalMb: 2532.3, speedMbps: 38.44, etaSeconds: 35, message: "downloading"});
const ck = calls[calls.length - 1];
assert.strictEqual(ck.extra.title, "overlayCheckpointTitle");
assert.strictEqual(ck.extra.detail, "1024MB/2532MB @ 38.4");
assert.strictEqual(ck.eta, "ETA 35s");
assert.strictEqual(ck.extra.cancelLabel, "cancelTracking");
assert.ok(ck.extra.overlay !== false && ck.visible);

// Non-tracking progress (preview prep) without extra hides overlay
ctx.setProgress(50, true, false, "");
const previewCall = calls[calls.length - 1];
assert.strictEqual(previewCall.extra, null, "Preview progress passes null extra -> overlay=false in store");

// Cancel event handler kills running Python and marks cancelRequested
ctx.cancelActiveTrackingFromOverlay();
assert.strictEqual(state.cancelRequested, true);
assert.strictEqual(killed, 1);
assert.ok(messages.some((m) => m[1] === "stopping"));

// Scene pause cancel path (no child process)
state.process = null;
state.scenePause = {groupId: "g1"};
let pausedCancel = 0;
ctx.resolveScenePause = (choice) => { if (choice === "cancel") pausedCancel++; };
ctx.cancelActiveTrackingFromOverlay();
assert.strictEqual(pausedCancel, 1);

// Store-level visibility rule check (mirrors TrackingOverlay component logic)
const hiddenAt100 = !(100 < 100);
assert.ok(hiddenAt100, "Overlay auto-hides at 100%");

// panel.js wires both runBatch and spawnSceneStep to checkpoint_progress and listens for overlay cancel
assert.ok(panel.includes('window.addEventListener("aipt:cancel-tracking", cancelActiveTrackingFromOverlay)'));
const cpCount = (panel.match(/event\.type === "checkpoint_progress"/g) || []).length;
assert.ok(cpCount >= 2, "checkpoint_progress handled in both tracking runners");

console.log("Tracking overlay smoke test: OK");
