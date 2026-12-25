const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
const context = {window: {}, Math, Object, Array, Number};
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(root, "cep", "js", "multi-track.js"), "utf8"), context);
const multi = context.window.AIPT_Multi;

function pointResult(start, positions, occluded) {
  return {start_frame: start, fps: 24, resolution: [640, 360], tracks: [{positions, occluded}]};
}

const group = {id: "g1", enabled: true};
const points = [
  {id: "p1", groupId: "g1", enabled: true, result: pointResult(5, [[0, 0], [10, 10], [20, 20]], [false, false, true]), manualFrames: {"6": true}},
  {id: "p2", groupId: "g1", enabled: true, result: pointResult(6, [[20, 20], [40, 40]], [false, false]), manualFrames: {}},
  {id: "p3-disabled", groupId: "g1", enabled: false, result: pointResult(5, [[999, 999], [999, 999], [999, 999]], [false, false, false]), manualFrames: {}}
];
const merged = multi.buildGroupResult(group, points);
assert.strictEqual(merged.start_frame, 5);
const plain = (value) => JSON.parse(JSON.stringify(value));
assert.deepStrictEqual(plain(merged.tracks[0].positions[0]), [0, 0]);
assert.deepStrictEqual(plain(merged.tracks[0].positions[1]), [15, 15], "Occluded member is excluded from centroid");
assert.deepStrictEqual(plain(merged.tracks[0].positions[2]), [40, 40], "Two different start frames align by absolute source frame");
assert.strictEqual(merged.tracks[0].occluded[2], false, "Group remains visible while at least one member is visible");
assert.strictEqual(merged.tracks[0].manual[1], true, "Manual correction marker is preserved in combined result");

const groups = [{id: "g1", enabled: true}, {id: "g2", enabled: true}];
const diagnosticPoints = [
  {id: "jump", groupId: "g1", enabled: true, result: pointResult(10, [[0, 0], [500, 0], [500, 0]], [false, false, true]), manualFrames: {11: true}},
  {id: "off", groupId: "g2", enabled: false, result: pointResult(10, [[0, 0], [999, 0]], [false, false]), manualFrames: {}}
];
const problems = multi.collectProblems(diagnosticPoints, groups, 640, 360);
assert.strictEqual(problems.jumpCount, 1);
assert.strictEqual(problems.occludedCount, 1);
assert.strictEqual(problems.manualCount, 1);
assert.deepStrictEqual(plain(problems.frames), [11, 12], "Problem navigation contains union of sorted source frames");

const panel = fs.readFileSync(path.join(root, "cep", "js", "panel.js"), "utf8");
const html = fs.readFileSync(path.join(root, "cep", "index.html"), "utf8");
assert.ok(html.includes('js/multi-track.js'));
assert.ok(panel.includes('.join(";")'), "Batch points must use backend x,y;x,y format");
assert.ok(panel.includes('AIPT_applyTracksToNulls('));
assert.ok(panel.includes('point.manualFrames[state.currentFrame] = true'));
assert.ok(panel.includes('window.AIPT_Multi.isJumpAt'));

console.log("Multi-track smoke test: OK (grouping, aligned centroids, visibility, jumps, manual edits, batch UI)");
