const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
const multiCtx = {window: {}};
vm.runInNewContext(fs.readFileSync(path.join(root, "cep", "js", "multi-track.js"), "utf8"), multiCtx);
const M = multiCtx.window.AIPT_Multi;

function pointResult(start, positions, occluded) {
  return {start_frame: start, fps: 24, resolution: [960, 540], tracks: [{point: 0, positions, occluded}]};
}

const group = {id: "g1", enabled: true, mode: "chain"};
const ptsA = [], ptsB = [], occA = [], occB = [];
for (let f = 0; f < 41; f++) { ptsA.push([10 + f, 20]); occA.push(false); }
for (let f = 40; f < 101; f++) { ptsB.push([200 + f, 50]); occB.push(f === 45 || f === 46); }
// Anchor 10 at (100, 20), anchor 40 at (400, 50)
ptsA[10] = [100, 20];
const p1 = {id: "p1", groupId: "g1", enabled: true, color: "#111111", x: 100, y: 20, frame: 10, result: pointResult(0, ptsA, occA), manualFrames: {}};
const p2 = {id: "p2", groupId: "g1", enabled: true, color: "#222222", x: 400, y: 50, frame: 40, result: pointResult(40, ptsB, occB), manualFrames: {}};
const p3 = {id: "p3", groupId: "g1", enabled: true, color: "#333333", x: 500, y: 60, frame: 90, result: pointResult(90, [[500, 60], [501, 60]], [false, false]), manualFrames: {}};
const points = [p1, p2, p3];

const intervals = M.chainOwnerIntervals(group, points);
assert.deepStrictEqual(JSON.parse(JSON.stringify(intervals)), [
  {pointId: "p1", start: 0, end: 40},
  {pointId: "p2", start: 40, end: 90},
  {pointId: "p3", start: 90, end: 101}
], "Half-open owner intervals match stitch ownership (tail extends to shared end 101)");

group.manualPositions = {22: [123, 45], 62: [222, 33]};
const diag = M.collectMemberDiagnostics(group, points, 960, 540);
assert.strictEqual(diag.p1.occludedCount, 0);
assert.strictEqual(diag.p1.manualCount, 1, "Manual override at 22 counted for owner p1");
assert.strictEqual(diag.p1.firstManualFrame, 22);
assert.strictEqual(diag.p2.occludedCount, 2, "Occlusions at 45 and 46 counted inside p2's [40,90) interval");
assert.strictEqual(diag.p2.firstOccludedFrame, 45);
assert.strictEqual(diag.p2.manualCount, 1, "Manual override at 62 counted for p2");
assert.strictEqual(diag.p2.manualCount + diag.p1.manualCount, 2, "Anchor frames themselves are NOT counted as manual edits");
assert.strictEqual(diag.p3.manualCount, 0);

const globalProblems = M.collectProblems(points, [group], 960, 540);
assert.ok(globalProblems.manualMap[22] && globalProblems.manualMap[62], "Group manual overrides appear in global problem navigation");

// Verify drawOverlay actually strokes different segment colors on the canvas.
const panelSource = fs.readFileSync(path.join(root, "cep", "js", "panel.js"), "utf8");
const strokes = [];
let currentStroke = "";
const canvasCtx = {
  strokeStyle: "", fillStyle: "", globalAlpha: 1, lineWidth: 1, lineCap: "round", lineJoin: "round", font: "",
  beginPath() {}, moveTo() {}, lineTo() {}, clearRect() {}, arc() {}, fill() {}, strokeText() {}, fillText() {},
  stroke() { strokes.push(this.strokeStyle); }
};
const canvas = {width: 960, height: 540, getContext: () => canvasCtx, getBoundingClientRect: () => ({left: 0, top: 0, width: 480, height: 270})};
const drawCtx = {
  Math, window: {AIPT_Multi: M},
  state: {context: {sourceWidth: 960, sourceHeight: 540}, currentFrame: 20, showTrajectories: true, activeGroupId: "g1", groups: [group], points},
  MANUAL_COLOR: "#ffd166", OCCLUDED_COLOR: "#ff5964", JUMP_COLOR: "#ff9f43",
  elements: {overlay: canvas},
  pointsForGroup: (id) => points.filter((p) => p.groupId === id)
};
vm.createContext(drawCtx);
vm.runInContext(panelSource.slice(panelSource.indexOf("  function drawCircle("), panelSource.indexOf("  function setDirection(")), drawCtx);
drawCtx.drawOverlay();
assert.ok(strokes.includes("#111111"), "Segment 1 is stroked in point 1 color");
assert.ok(strokes.includes("#222222"), "Segment 2 is stroked in point 2 color");
assert.ok(strokes.includes("#333333"), "Tail segment [90,101) is stroked in point 3 color");

// UI behavior guards: color picker input does not rebuild DOM; badges jump to first issue frame.
assert.ok(/memberColorInput\.addEventListener\("input", function \(\) \{\s*point\.color = memberColorInput\.value;[\s\S]{0,120}?drawOverlay\(\);\s*\}\)/.test(panelSource));
const rowOrder = panelSource.indexOf("memberRow.appendChild(memberColorInput)") < panelSource.indexOf("memberRow.appendChild(info)") &&
  panelSource.indexOf("memberRow.appendChild(info)") < panelSource.indexOf("memberRow.appendChild(diagWrap)");
assert.ok(rowOrder, "Row layout: toggle, color swatch, coords, diagnostic badges");
assert.ok(panelSource.includes("setCurrentFrame(clamp(target, minFrame(), maxFrame()), true)") && panelSource.includes("if (frameList[bi] > state.currentFrame) { target = frameList[bi]; break; }"), "Badge click jumps and cycles through issue frames");

console.log("Segment color and per-point diagnostics smoke test: OK");
