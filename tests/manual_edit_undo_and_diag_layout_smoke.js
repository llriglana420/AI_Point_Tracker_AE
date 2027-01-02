const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
const panel = fs.readFileSync(path.join(root, "cep", "js", "panel.js"), "utf8");
const app = fs.readFileSync(path.join(root, "ui", "app.jsx"), "utf8");

/* 1) Markup: unified diagnostics card layout */
assert.strictEqual((app.match(/id="frameLabel"/g) || []).length, 1, "frameLabel present once");
assert.strictEqual((app.match(/id="rawModelSwitch"/g) || []).length, 1, "rawModelSwitch present once");
assert.ok(!app.includes('className="frame-row"'), "Old standalone frame-row removed");
assert.ok(!app.includes('className="viewer-diagnostics"'), "Old viewer-diagnostics wrapper removed");
assert.ok(!app.includes('className="legend-chip'), "Old colored legend chips removed");
const diagStart = app.indexOf('id="diagnosticTimeline"');
const toggleIdx = app.indexOf('id="diagnosticTimelineToggle"');
const frameLabelIdx = app.indexOf('id="frameLabel"');
const occLegendIdx = app.indexOf('id="legendOccludedButton"');
const summaryIdx = app.indexOf('id="problemSummary"');
const canvasIdx = app.indexOf('id="diagnosticTimelineCanvas"');
const rawSwitchIdx = app.indexOf('id="rawModelSwitch"');
const prevBtnIdx = app.indexOf('id="previousProblemButton"');
const rightColIdx = app.indexOf('className="layout-col layout-col-right"');
assert.ok(toggleIdx < frameLabelIdx, "Frame number sits to the right of the Diagnostics title");
assert.ok(frameLabelIdx < occLegendIdx, "Legend sits after title and frame number");
assert.ok(occLegendIdx < summaryIdx && summaryIdx < canvasIdx, "Total problem count sits after legend labels inside diagnostics header");
const timeLabelIdx = app.indexOf('id="timeLabel"');
const diagObjectSelectIdx = app.indexOf('id="diagObjectSelect"');
const diagEditBtnIdx = app.indexOf('id="diagEditObjectButton"');
assert.ok(timeLabelIdx < rawSwitchIdx && rawSwitchIdx < diagStart, "Model/Final switch lives in the transport bar right after the timecode");
assert.ok(canvasIdx < diagObjectSelectIdx && diagObjectSelectIdx < diagEditBtnIdx && diagEditBtnIdx < prevBtnIdx && prevBtnIdx < rightColIdx,
  "Object selector and Edit button sit in the diagnostics footer before problem navigation");

/* 2) Undo/Redo history + right-click removal logic in VM */
const sStart = panel.indexOf("  /* Manual edit removal (back to model)");
const sEnd = panel.indexOf("  /* Unified diagnostic timeline */", sStart);
assert.ok(sStart > 0 && sEnd > sStart, "Manual edit history block found");

function makeState() {
  const pos = [];
  const occ = [];
  for (let f = 0; f < 20; f++) { pos.push([100 + f * 5, 200 + f]); occ.push(false); }
  const point = {
    id: "p1", groupId: "g1", enabled: true, x: 100, y: 200, frame: 0,
    manualFrames: {},
    result: {start_frame: 0, fps: 25, tracks: [{point: 0, positions: pos, occluded: occ, manual: pos.map(() => false)}]}
  };
  const group = {id: "g1", enabled: true, mode: "chain", manualPositions: {}, smoothedResult: null};
  return {state: {context: {sourceWidth: 1920, sourceHeight: 1080}, currentFrame: 10, activeGroupId: "g1", process: null, groups: [group], points: [point]}, point, group};
}

const {state, point, group} = makeState();
const messages = [];
const multiCtx = {window: {}};
vm.runInNewContext(fs.readFileSync(path.join(root, "cep", "js", "multi-track.js"), "utf8"), multiCtx);
const M = multiCtx.window.AIPT_Multi;

const env = {
  window: {AIPT_Multi: M},
  state,
  Math, Number, String, Boolean, Object, Array, JSON, Date, isFinite,
  clamp: (v, a, b) => Math.max(a, Math.min(b, v)),
  minFrame: () => 0, maxFrame: () => 19,
  updateTimeUI: () => {}, updatePointDisplay: () => {}, updateButtons: () => {}, drawOverlay: () => {},
  drawCurrentPatch: () => {}, updatePatchControls: () => {}, scheduleSessionSave: () => {},
  setMessage: (key, type, params) => { messages.push({key, params}); }
};
vm.createContext(env);
vm.runInContext(panel.slice(sStart, sEnd), env);

// Apply manual edit on frame 10 (as applyManualPositionAtFrame does)
env.pushManualEditHistory(0);
group.manualPositions[10] = [500, 600];
point.manualFrames[10] = true;
assert.deepStrictEqual(JSON.parse(JSON.stringify(M.buildGroupResult(group, [point]).tracks[0].positions[10])), [500, 600], "Manual edit present at frame 10");

// Clear via right-click removal helper
const removed = env.clearManualEditsAtFrameAllGroups(10);
assert.strictEqual(removed, true, "clearManualEditsAtFrameAllGroups removes manual edit");
assert.strictEqual(group.manualPositions[10], undefined, "manualPositions entry deleted");
assert.strictEqual(point.manualFrames[10], undefined, "manualFrames flag deleted");
const backToModel = M.buildGroupResult(group, [point]).tracks[0].positions[10];
assert.deepStrictEqual(JSON.parse(JSON.stringify(backToModel)), [150, 210], "Position restored to exact model output at frame 10");

// Right-click on frame without edit is a no-op
assert.strictEqual(env.clearManualEditsAtFrameAllGroups(11), false, "Right-click on non-edited frame does nothing");

// Ctrl+Z restores removed edit
assert.strictEqual(env.undoManualEditHistory(), true, "Undo succeeds after removal");
assert.deepStrictEqual(JSON.parse(JSON.stringify(M.buildGroupResult(group, [point]).tracks[0].positions[10])), [500, 600], "Undo restores deleted manual position");
assert.strictEqual(point.manualFrames[10], true, "Undo restores manualFrames flag");

// Ctrl+Shift+Z redoes removal
assert.strictEqual(env.redoManualEditHistory(), true, "Redo succeeds");
assert.strictEqual(group.manualPositions[10], undefined, "Redo removes edit again");
assert.deepStrictEqual(JSON.parse(JSON.stringify(M.buildGroupResult(group, [point]).tracks[0].positions[10])), [150, 210], "Model position restored after redo");

// Coalescing: rapid consecutive edits on same frame merge into one undo step
env.manualEditHistory.lastTime = 0;
env.pushManualEditHistory(800);
group.manualPositions[12] = [300, 300];
env.pushManualEditHistory(800); // should coalesce within 800ms on same frame
group.manualPositions[12] = [310, 310];
assert.strictEqual(env.undoManualEditHistory(), true);
assert.strictEqual(group.manualPositions[12], undefined, "Coalesced edit undone in a single step back to pre-drag state");

/* 3) Wiring checks for hotkeys and contextmenu */
assert.ok(panel.includes('canvas.addEventListener("contextmenu"'), "Diagnostic canvas has contextmenu handler");
assert.ok(panel.includes('hk === "KeyZ"'), "Main hotkeys handle physical KeyZ");
assert.ok(panel.includes('typeof undoManualEditHistory === "function"'), "Hotkeys guard undoManualEditHistory via typeof");
assert.ok(panel.includes('"diagAnchorCount"'), "diagAnchorCount registered in init element list");

const i18nCtx = {window: {}};
vm.runInNewContext(fs.readFileSync(path.join(root, "cep", "js", "i18n.js"), "utf8"), i18nCtx);
const I18N = i18nCtx.window.AIPT_I18N;
for (const k of ["diagLaneAnchorTitle", "diagLaneOccTitle", "diagLaneJumpTitle", "diagLaneManualTitle", "diagManualPcmTipShort", "diagTimelineManualHint", "manualEditRemovedToModel", "manualUndoDone", "manualRedoDone", "nothingToUndoManual", "nothingToRedoManual"]) {
  assert.ok(I18N.has("ru", k) && I18N.has("en", k), "i18n key exists in RU and EN: " + k);
}

console.log("Manual edit undo and diagnostics layout smoke test: OK");
