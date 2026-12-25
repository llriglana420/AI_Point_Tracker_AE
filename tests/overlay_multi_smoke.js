const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
const source = fs.readFileSync(path.join(root, "cep", "js", "panel.js"), "utf8");
const multiContext = {window: {}};
vm.runInNewContext(fs.readFileSync(path.join(root, "cep", "js", "multi-track.js"), "utf8"), multiContext);

const calls = {stroke: 0, fill: 0, clear: 0};
const canvasContext = new Proxy({}, {
  get: (target, prop) => {
    if (prop === "stroke") return () => { calls.stroke++; };
    if (prop === "fill") return () => { calls.fill++; };
    if (prop === "clearRect") return () => { calls.clear++; };
    return () => {};
  },
  set: (target, prop, value) => { target[prop] = value; return true; }
});
const canvas = {width: 640, height: 360, getContext: () => canvasContext, getBoundingClientRect: () => ({left: 0, top: 0, width: 320, height: 180})};

const result = {start_frame: 10, fps: 24, tracks: [{positions: [[10, 20], [40, 50], [600, 50]], occluded: [false, false, true]}]};
const state = {
  context: {sourceWidth: 640, sourceHeight: 360}, showTrajectories: true, activeGroupId: "g1",
  currentFrame: 11, process: null, previewProcess: null, adjustPointId: null,
  groups: [{id: "g1", enabled: true, color: "#3b8bff"}, {id: "g2", enabled: true, color: "#59d6a3"}],
  points: [
    {id: "p1", groupId: "g1", enabled: true, x: 12, y: 20, frame: 10, result, manualFrames: {11: true}},
    {id: "p2", groupId: "g2", enabled: true, x: 80, y: 90, frame: 10, result: null, manualFrames: {}}
  ]
};
const context = {
  Math, window: {AIPT_Multi: multiContext.window.AIPT_Multi}, state, MANUAL_COLOR: "#ffd166",
  OCCLUDED_COLOR: "#ff5964", JUMP_COLOR: "#ff9f43",
  elements: {overlay: canvas}, pointsForGroup: (id) => state.points.filter((p) => p.groupId === id),
  clamp: (v, a, b) => Math.max(a, Math.min(b, v)),
  added: [], adjusted: [], setMessage: () => {}, updatePointDisplay: () => {}, updateButtons: () => {}, clearResult: () => {}
};
context.drawOverlay = function () {};
vm.createContext(context);
vm.runInContext(source.slice(source.indexOf("  function drawCircle("), source.indexOf("  function setDirection(")), context);
context.drawOverlay();
assert.ok(calls.clear > 0 && calls.stroke > 0 && calls.fill > 0, "Overlay draws paths, problems, manual edits and markers without errors");

context.handleVideoClick = undefined;
vm.runInContext(source.slice(source.indexOf("  function handleVideoClick("), source.indexOf("  function filePathFromURL(")), context);
context.addPointAt = (x, y, frame) => context.added.push({x, y, frame});
context.adjustPointAt = (x, y) => context.adjusted.push({x, y});
context.elements.video = {paused: true, pause() {}};
context.elements.videoStage = {classList: {contains: () => false}};
context.handleVideoClick({clientX: 160, clientY: 90});
assert.strictEqual(context.added.length, 1);
assert.strictEqual(context.added[0].x, 320);
context.state.adjustPointId = "p1";
context.handleVideoClick({clientX: 80, clientY: 45});
assert.strictEqual(context.adjusted.length, 1, "Adjust mode updates an existing track instead of adding a point");
assert.strictEqual(context.added.length, 1);

const menuContext = {
  Math, window: context.window,
  state: {
    context: {sourceWidth: 640, sourceHeight: 360}, currentFrame: 10, process: null, previewProcess: null,
    groups: [{id: "g", enabled: true}],
    points: [
      {id: "a", groupId: "g", x: 10, y: 20, frame: 10, result: null},
      {id: "b", groupId: "g", x: 300, y: 200, frame: 10, result: null}
    ]
  },
  elements: {
    overlay: {getBoundingClientRect: () => ({left: 0, top: 0, width: 320, height: 180})},
    video: {paused: true, pause() {}}, videoStage: {classList: {contains: () => false}}
  },
  findGroup: (id) => menuContext.state.groups.find((g) => g.id === id),
  window: {AIPT_Multi: multiContext.window.AIPT_Multi},
  setMessage: () => {}
};
menuContext.deletePoint = (id) => { menuContext.state.points = menuContext.state.points.filter((p) => p.id !== id); };
vm.createContext(menuContext);
vm.runInContext(source.slice(source.indexOf("  function pointDisplayPosition("), source.indexOf("  function handleVideoClick(")), menuContext);
let prevented = false;
menuContext.handleVideoContextMenu({clientX: 5, clientY: 10, preventDefault: () => { prevented = true; }});
assert.ok(prevented);
assert.deepStrictEqual(menuContext.state.points.map((p) => p.id), ["b"], "Right click on nearest point deletes only that point");
menuContext.handleVideoContextMenu({clientX: 80, clientY: 90, preventDefault() {}});
assert.strictEqual(menuContext.state.points.length, 1, "Right click away from markers does not delete points");
console.log("Multi overlay smoke test: OK (paths, markers, add/adjust routing, right-click point deletion)");
