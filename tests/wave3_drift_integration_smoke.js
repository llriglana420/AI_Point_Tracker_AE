const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
const multiSource = fs.readFileSync(path.join(root, "cep", "js", "multi-track.js"), "utf8");
const panel = fs.readFileSync(path.join(root, "cep", "js", "panel.js"), "utf8");
const app = fs.readFileSync(path.join(root, "ui", "app.jsx"), "utf8");

const ctx = {window: {}};
vm.runInNewContext(multiSource, ctx);
const M = ctx.window.AIPT_Multi;

// 1) isJumpAt flags drift frames via existing jump mechanism (respecting occlusion)
const positions = Array.from({length: 20}, (_, i) => [100 + i, 50 + i]);
const drift = positions.map((_, i) => i >= 6 && i <= 12);
const track = {positions, occluded: positions.map((_, i) => i === 15), drift};
const res = {start_frame: 0, tracks: [track]};
assert.strictEqual(M.isJumpAt(res, 5, 1920, 1080), false);
assert.strictEqual(M.isJumpAt(res, 6, 1920, 1080), true, "Drift frame must be flagged as existing jump warning");
assert.strictEqual(M.isJumpAt(res, 15, 1920, 1080), false, "Occluded frame stays occluded, not double flagged");

// 2) collectProblems counts drift in jumpCount/jumpMap (no 4th badge)
const point = {id: "p1", groupId: "g1", enabled: true, x: 100, y: 50, frame: 0, result: res, manualFrames: {}};
const groupSingle = {id: "g1", name: "G1", enabled: true, mode: "transform", manualPositions: {}};
const probs = M.collectProblems([point], [groupSingle], 1920, 1080);
for (let f = 6; f <= 12; f++) {
  assert.strictEqual(probs.jumpMap[f], true, `Frame ${f} must appear in jumpMap`);
}
assert.ok(probs.jumpCount >= 7, "Drift frames counted in jumpCount");

// 3) Chain build preserves drift and clears it on group manual override
const gChain = {id: "gc", name: "Chain", enabled: true, mode: "chain", manualPositions: {4: [222, 333]}};
const pChain = {id: "pc", groupId: "gc", enabled: true, x: 100, y: 50, frame: 0, result: res, manualFrames: {}};
const chainRes = M.buildGroupResult(gChain, [pChain]);
assert.ok(Array.isArray(chainRes.tracks[0].drift), "Chain result carries drift array");
assert.strictEqual(chainRes.tracks[0].drift[6], true, "Chain drift flag preserved at frame 6");
assert.strictEqual(chainRes.tracks[0].drift[4], undefined !== false ? false : true, "Manual override frame has drift cleared");
assert.strictEqual(chainRes.tracks[0].drift[4], false);

// 4) mergePartialTrack merges drift and pins anchor clean
const oldRes = JSON.parse(JSON.stringify(res));
const payload = {start_frame: 8, tracks: [{positions: [[300, 300], [301, 301], [302, 302]], occluded: [false, false, false], drift: [true, true, false]}]};
const merged = M.mergePartialTrack(oldRes, {}, payload, 0, 8, "forward");
assert.ok(merged && Array.isArray(merged.result.tracks[0].drift), "Partial merge keeps drift array");
assert.strictEqual(merged.result.tracks[0].drift[8], false, "Anchor frame drift cleared after manual anchor");

// 5) trackingArguments flags
const sStart = panel.indexOf("  function trackingArguments(");
const sEnd = panel.indexOf("  function estimateBatchFrames(", sStart);
const argCtx = {
  String, Number,
  state: {context: {sourceMediaPath: "clip.mp4", sourcePath: "clip.mp4", sourceWidth: 1920, sourceHeight: 1080, sourceFrameRate: 25, sourceFrameCount: 100, requiresFFmpegPreview: false, sourceKind: "movie"}, direction: "both", language: "ru"},
  elements: {resolution: {value: "512"}, device: {value: "cpu"}, ffmpegPath: {value: ""}, checkpointPath: {value: ""}, smoothStartCheckbox: {checked: true}, cropRefineCheckbox: {checked: true}, driftSensitivity: {value: "high"}},
  minFrame: () => 0, maxFrame: () => 99
};
vm.createContext(argCtx);
vm.runInContext(panel.slice(sStart, sEnd), argCtx);
const argsOn = argCtx.trackingArguments("tracker.py", "out.json", {frame: 10, points: [{x: 10, y: 20}]});
assert.ok(argsOn.includes("--crop-refine"), "--crop-refine passed when enabled");
const di = argsOn.indexOf("--drift-sensitivity");
assert.ok(di >= 0 && argsOn[di + 1] === "high", "--drift-sensitivity high passed");
argCtx.elements.cropRefineCheckbox.checked = false;
const argsOff = argCtx.trackingArguments("tracker.py", "out.json", {frame: 10, points: [{x: 10, y: 20}]});
assert.ok(!argsOff.includes("--crop-refine"), "--crop-refine omitted when disabled");

// 6) Markup & adjustPointAt clearing drift
for (const id of ["driftSensitivity", "cropRefineCheckbox"]) {
  assert.strictEqual((app.match(new RegExp(`id="${id}"`, "g")) || []).length, 1, `${id} present once`);
  assert.ok(panel.includes(`"${id}"`), `${id} registered in elements init`);
}
assert.ok(panel.includes("if (track.drift) track.drift[index] = false;"), "Manual point correction clears drift flag");

console.log("Wave 3 drift integration smoke test: OK");
