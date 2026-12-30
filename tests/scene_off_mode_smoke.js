const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
const panel = fs.readFileSync(path.join(root, "cep", "js", "panel.js"), "utf8");

/* 1) renderSceneCutChips clears chips and summary immediately when mode is off */
const rStart = panel.indexOf("  function renderSceneCutChips() {");
const rEnd = panel.indexOf("  function updatePointModeHint()", rStart);
assert.ok(rStart > 0 && rEnd > rStart, "renderSceneCutChips slice located");

function makeChipEnv(mode, detected) {
  const appended = [];
  const chipEl = {
    innerHTML: "",
    appendChild(el) { appended.push(el); }
  };
  const ctx = {
    state: {sceneMode: mode, detectedCuts: detected.slice(), sceneScanDoneOnce: true, sceneScanning: false, currentFrame: 121},
    elements: {
      sceneCutChips: chipEl,
      sceneScanSummary: {textContent: "old summary"},
      sceneMode: {value: mode}
    },
    t: (k, p) => (p ? `${k}:${p.count}` : k),
    createElement: () => ({type: "", title: "", addEventListener() {}}),
    setCurrentFrame() {},
    minFrame: () => 0
  };
  vm.createContext(ctx);
  vm.runInContext(panel.slice(rStart, rEnd), ctx);
  ctx.renderSceneCutChips();
  return {chipEl, appended, ctx};
}

const offEnv = makeChipEnv("off", [119, 121, 123]);
assert.strictEqual(offEnv.chipEl.innerHTML, "");
assert.strictEqual(offEnv.appended.length, 0, "No chips rendered in off mode even with stale detectedCuts");
assert.strictEqual(offEnv.chipEl.innerHTML, "");
assert.strictEqual(offEnv.ctx.elements.sceneScanSummary.textContent, "", "Summary counter hidden in off mode");

const pauseEnv = makeChipEnv("pause", [119, 121]);
assert.strictEqual(pauseEnv.appended.length, 2, "Chips render normally in pause/auto mode");

/* 2) sceneMode change handler clears state, kills running scan, re-renders and notifies */
const hAnchor = panel.indexOf('if (elements.sceneMode) elements.sceneMode.addEventListener("change", function () {');
assert.ok(hAnchor > 0, "sceneMode change handler found");
const bodyStart = panel.indexOf("{", panel.indexOf('addEventListener("change", function ()', hAnchor)) + 1;
const bodyEnd = panel.indexOf("\n    });", bodyStart);
assert.ok(bodyEnd > bodyStart, "sceneMode change handler body bounds found");
const handlerBody = panel.slice(bodyStart, bodyEnd);

let killed = 0;
let resolvedPause = null;
let messages = [];
let chipsRendered = 0;
let overlayDrawn = 0;
let buttonsUpdated = 0;

const state = {
  sceneMode: "pause",
  sceneScanning: true,
  process: {kill() { killed++; }},
  scenePause: {manualAnchor: null},
  detectedCuts: [119, 121, 123],
  sceneScanDoneOnce: true,
  groups: [{id: "g1", sceneCuts: [119]}, {id: "g2", sceneCuts: [211]}]
};
const changeCtx = {
  state,
  elements: {sceneMode: {value: "off"}},
  localStorage: {setItem() {}},
  resolveScenePause(c) { resolvedPause = c; },
  renderSceneCutChips() { chipsRendered++; },
  drawOverlay() { overlayDrawn++; },
  setMessage(k) { messages.push(k); },
  updateButtons() { buttonsUpdated++; }
};
vm.createContext(changeCtx);
vm.runInContext("(function(){" + handlerBody + "})()", changeCtx);

assert.strictEqual(resolvedPause, "cancel", "Open scene pause is cancelled");
assert.strictEqual(killed, 1, "Active Python scan process killed on switching to off");
assert.strictEqual(state.detectedCuts.length, 0, "detectedCuts cleared");
assert.strictEqual(state.sceneScanDoneOnce, false, "sceneScanDoneOnce reset");
assert.strictEqual(state.sceneScanning, false, "sceneScanning reset");
assert.ok(state.groups.every((g) => g.sceneCuts === null), "group.sceneCuts cleared on all groups");
assert.strictEqual(chipsRendered, 1, "Chips re-rendered to clear UI");
assert.strictEqual(overlayDrawn, 1, "Preview overlay redrawn to remove CUT badge");
assert.strictEqual(buttonsUpdated, 1, "Buttons updated to disable scene scan controls");
assert.ok(messages.includes("sceneModeDisabledHint"), "User gets clear disabled confirmation");

/* 3) Static checks: tracking and draw paths ignore cuts in off mode */
assert.ok(panel.includes('if (!partialMode && (sceneSetting === "auto" || sceneSetting === "pause"))'),
  "runTracking routes off mode straight to normal tracking without scene scan");
assert.ok(panel.includes('if (state.sceneMode !== "off" && state.detectedCuts && state.detectedCuts.indexOf(state.currentFrame) !== -1)'),
  "Preview CUT badge suppressed in off mode");
assert.ok(panel.includes('var sceneControlsOff = sceneModeNow === "off";'),
  "Scene scan/threshold controls disabled when mode is off");

console.log("Scene off mode smoke test: OK");
