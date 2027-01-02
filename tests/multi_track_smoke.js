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

const plain = (value) => JSON.parse(JSON.stringify(value));
/* Chain mode stitches temporal anchors instead of averaging overlapping tracks. */
const chainGroup = {id: "g1", enabled: true, mode: "chain"};
const chainPoints = [
  {id: "p1", groupId: "g1", enabled: true, x: 0, y: 0, frame: 5, result: pointResult(5, [[0, 0], [10, 10], [20, 20]], [false, false, false]), manualFrames: {}},
  {id: "p2", groupId: "g1", enabled: true, x: 40, y: 40, frame: 7, result: pointResult(7, [[40, 40], [50, 50]], [false, false]), manualFrames: {}}
];
const chain = multi.buildGroupResult(chainGroup, chainPoints);
assert.strictEqual(chain.start_frame, 5);
assert.deepStrictEqual(plain(chain.tracks[0].positions), [[0, 0], [10, 10], [40, 40], [50, 50]], "Chain intervals are half-open with exact anchor at anchor frame");
assert.strictEqual(chain.tracks[0].manual[2], true, "Anchor frame marked manual");

/* Transform mode averages consensus positions for Position while keeping marker tracks. */
const group = {id: "g1", enabled: true, mode: "transform", referenceFrame: 5};
const points = [
  {id: "p1", groupId: "g1", enabled: true, x: 0, y: 0, frame: 5, result: pointResult(5, [[0, 0], [10, 10], [20, 20]], [false, false, true]), manualFrames: {"6": true}},
  {id: "p2", groupId: "g1", enabled: true, x: 20, y: 20, frame: 6, result: pointResult(6, [[20, 20], [40, 40]], [false, false]), manualFrames: {}},
  {id: "p3-disabled", groupId: "g1", enabled: false, result: pointResult(5, [[999, 999], [999, 999], [999, 999]], [false, false, false]), manualFrames: {}}
];
const merged = multi.buildGroupResult(group, points);
assert.strictEqual(merged.start_frame, 5);
assert.deepStrictEqual(plain(merged.tracks[0].positions[0]), [0, 0]);
assert.deepStrictEqual(plain(merged.tracks[0].positions[1]), [15, 15], "Visible marker positions averaged for transform position");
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


const clickStart = panel.indexOf('card.addEventListener("click"');
const clickEnd = panel.indexOf("});", clickStart);
const clickBlock = panel.slice(clickStart, clickEnd);
assert.ok(clickBlock.includes('"SELECT"') && clickBlock.includes('"OPTION"'), "Card click must ignore native select interactions");
assert.ok(!clickBlock.includes("renderPointList()"), "Card click must not destroy and recreate select DOM");
const appendOrder = panel.indexOf("memberActionsGroup.appendChild(rowAdjustButton)") < panel.indexOf("memberActionsGroup.appendChild(removeButton)") &&
  panel.indexOf("memberActionsGroup.appendChild(rowAdjustButton)") >= 0 && !panel.includes("memberActionsGroup.appendChild(addHereButton)");
assert.ok(appendOrder && panel.includes('createElement("div", "object-group-tools")') && panel.indexOf("card.appendChild(groupToolsBar);") >= 0 && panel.indexOf("card.appendChild(groupToolsBar);") < panel.indexOf("card.appendChild(membersList);"),
  "Group-level tools bar sits above member rows and row actions hold only Edit/Delete");

console.log("Multi-track smoke test: OK (grouping, aligned centroids, visibility, jumps, manual edits, batch UI)");
