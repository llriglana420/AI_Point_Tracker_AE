const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
const multiCtx = {window: {}};
vm.runInNewContext(fs.readFileSync(path.join(root, "cep", "js", "multi-track.js"), "utf8"), multiCtx);
const M = multiCtx.window.AIPT_Multi;

function makeResult(start, len, occFrames) {
  const positions = [], occluded = [];
  for (let i = 0; i < len; i++) {
    positions.push([100 + (start + i) * 2, 200 + (start + i)]);
    occluded.push(occFrames.indexOf(start + i) !== -1);
  }
  return {start_frame: start, fps: 24, resolution: [960, 540], tracks: [{point: 0, positions, occluded}]};
}

const group = {id: "g1", enabled: true, mode: "chain"};
const occP2 = [22, 23, 24, 25];
const occP3 = [];
for (let f = 60; f < 74; f++) occP3.push(f); // 14 occlusions

const p1 = {id: "p1", groupId: "g1", enabled: true, x: 100, y: 200, frame: 0, result: makeResult(0, 21, []), manualFrames: {}};
const p2 = {id: "p2", groupId: "g1", enabled: true, x: 140, y: 220, frame: 20, result: makeResult(0, 56, occP2), manualFrames: {}};
const p3 = {id: "p3", groupId: "g1", enabled: true, x: 210, y: 255, frame: 55, result: makeResult(55, 37, occP3), manualFrames: {}};
const points = [p1, p2, p3];

// Before partial retrack: badges and summary must agree on occlusions (4 + 14 = 18, disjoint intervals).
let diag = M.collectMemberDiagnostics(group, points, 960, 540);
assert.strictEqual(diag.p1.occludedCount, 0);
assert.strictEqual(diag.p2.occludedCount, 4);
assert.strictEqual(diag.p3.occludedCount, 14);
let summary = M.collectProblems(points, [group], 960, 540);
assert.strictEqual(summary.occludedCount, 18, "Summary occlusion count equals sum of point badge occlusions");

// Simulate user manual edits at 4 frames (outside query anchors).
group.manualPositions = {4: [105, 205], 14: [120, 210], 30: [160, 230], 62: [224, 262]};
summary = M.collectProblems(points, [group], 960, 540);
diag = M.collectMemberDiagnostics(group, points, 960, 540);
assert.strictEqual(summary.manualCount, 4);
assert.strictEqual(diag.p1.manualCount + diag.p2.manualCount + diag.p3.manualCount, 4, "Manual badge counts sum to summary manualCount");

// Simulate partial retrack forward from frame 20 on the chain group: payload is clean (no occlusions) for 20..130.
const partialLen = 111;
const payloadPositions = [], payloadOcc = [];
for (let i = 0; i < partialLen; i++) { payloadPositions.push([140 + i * 2, 220 + i]); payloadOcc.push(false); }
const baseChain = M.buildGroupResult(group, points);
const manualProtect = {};
Object.keys(group.manualPositions).forEach((k) => { manualProtect[Number(k)] = true; });
const merged = M.mergePartialTrack(baseChain, manualProtect, {start_frame: 20, tracks: [{point: 0, positions: payloadPositions, occluded: payloadOcc}]}, 0, 20, "forward");
group.customTrack = merged.result;
group.manualPositions[20] = merged.result.tracks[0].positions[0];

// Preview now draws clean customTrack: check occluded flags in chain itself.
const chainAfter = M.buildGroupResult(group, points);
const remainingOcc = chainAfter.tracks[0].occluded.filter(Boolean).length;
assert.strictEqual(remainingOcc, 0, "Effective preview chain has zero occlusions after clean retrack from frame 20");

diag = M.collectMemberDiagnostics(group, points, 960, 540);
summary = M.collectProblems(points, [group], 960, 540);
assert.strictEqual(diag.p1.occludedCount + diag.p2.occludedCount + diag.p3.occludedCount, 0, "Badges cleared stale occlusions after customTrack partial retrack");
assert.strictEqual(summary.occludedCount, 0, "Summary occlusion count cleared after customTrack partial retrack");

// Tail beyond original point results (frames 91..130) belongs to last anchor and is fully diagnosed.
const intervals = M.chainOwnerIntervals(group, points);
assert.strictEqual(intervals[intervals.length - 1].end, 131, "Last owner interval extends to customTrack end (20 + 111 = 131)");

console.log("Diagnostics after partial chain retrack smoke test: OK");
