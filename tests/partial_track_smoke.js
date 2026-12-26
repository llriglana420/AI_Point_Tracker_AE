const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const EventEmitter = require("events");

const root = path.resolve(__dirname, "..");
const multiSource = fs.readFileSync(path.join(root, "cep", "js", "multi-track.js"), "utf8");
const multiContext = {window: {}};
vm.runInNewContext(multiSource, multiContext);
const M = multiContext.window.AIPT_Multi;
function assertJsonEqual(actual, expected) { assert.strictEqual(JSON.stringify(actual), JSON.stringify(expected)); }

function makeOldResult() {
  const positions = [];
  const occluded = [];
  for (let f = 10; f < 30; f++) { positions.push([f, f * 2]); occluded.push(false); }
  return {start_frame: 10, frame_count: 20, fps: 24, tracks: [{point: 0, positions, occluded}]};
}

/* Pure merge tests with non-zero start_frame. */
const old = makeOldResult();
const manual = {12: true, 22: true};
const forwardNew = {start_frame: 15, fps: 24, tracks: [{positions: Array.from({length: 15}, (_, i) => [900 + i, 500 - i]), occluded: Array(15).fill(false)}]};
const fwd = M.mergePartialTrack(old, manual, forwardNew, 0, 15, "forward");
assert.strictEqual(fwd.result.start_frame, 10);
assert.strictEqual(fwd.result.frame_count, 20);
assertJsonEqual(fwd.result.tracks[0].positions[0], [10, 20], "Frames before anchor kept from old track");
assertJsonEqual(fwd.result.tracks[0].positions[2], [12, 24], "Other manual frame 12 not overwritten");
assertJsonEqual(fwd.result.tracks[0].positions[6], [901, 499], "Non-manual frame 16 after anchor replaced");
assert.strictEqual(fwd.manualFrames[15], true);
assert.strictEqual(fwd.manualFrames[22], true);

const backNew = {start_frame: 10, fps: 24, tracks: [{positions: Array.from({length: 6}, (_, i) => [100 + i, 200]), occluded: Array(6).fill(false)}]};
const bwd = M.mergePartialTrack(old, manual, backNew, 0, 15, "backward");
assertJsonEqual(bwd.result.tracks[0].positions[0], [100, 200], "Backward replaces frames before anchor");
assertJsonEqual(bwd.result.tracks[0].positions[2], [12, 24], "Backward preserves manual frame 12");
assertJsonEqual(bwd.result.tracks[0].positions[8], [18, 36], "Backward keeps frames after anchor");

/* End-to-end panel partial run with mocked child process + undo. */
const panelSource = fs.readFileSync(path.join(root, "cep", "js", "panel.js"), "utf8");
const start = panelSource.indexOf("  function trackingArguments(");
const end = panelSource.indexOf("  function loadSettings() {", start);
const tempRoot = path.join(root, "tests", `partial-track-${process.pid}`);
fs.mkdirSync(tempRoot, {recursive: true});
const spawnArgsList = [];
const messages = [];

const p = {id: "p1", groupId: "g1", enabled: true, x: 5, y: 6, frame: 5, result: makeOldResult(), manualFrames: {12: true}, partialBackup: null};
const state = {
  context: {sourceMediaPath: "clip.mp4", sourcePath: "clip.mp4", sourceWidth: 1920, sourceHeight: 1080},
  currentFrame: 15,
  points: [p], groups: [{id: "g1", enabled: true}],
  process: null, updateProcess: null, previewProcess: null, probeProcess: null,
  direction: "both", cancelRequested: false, adjustPointId: "p1", extensionPath: ""
};
const context = {
  console, Math, Number, String, Array, Object, JSON, Date, setTimeout,
  window: {AIPT_Multi: M},
  state,
  elements: {
    resolution: {value: "512"}, device: {value: "cpu"}, ffmpegPath: {value: ""}, checkpointPath: {value: ""},
    video: {paused: true, pause() {}}
  },
  minFrame: () => 10,
  maxFrame: () => 29,
  findPoint: (id) => state.points.find((pt) => pt.id === id) || null,
  findGroup: (id) => state.groups.find((g) => g.id === id) || null,
  pointsForGroup: (id) => state.points.filter((pt) => pt.groupId === id),
  t: (key) => key,
  trackablePoints: (ids) => state.points.filter((pt) => pt.enabled && (!ids || ids.includes(pt.id))),
  getNode: () => ({
    fs, path,
    os: {tmpdir: () => tempRoot},
    process: {platform: "win32", env: {}},
    spawn: (exe, args) => {
      spawnArgsList.push(args);
      const child = new EventEmitter();
      child.stdout = new EventEmitter(); child.stderr = new EventEmitter();
      child.stdout.setEncoding = () => child.stdout; child.stderr.setEncoding = () => child.stderr;
      const trimStart = Number(args[args.indexOf("--trim-start") + 1]);
      const trimEnd = Number(args[args.indexOf("--trim-end") + 1]);
      const startFrame = Number(args[args.indexOf("--start-frame") + 1]);
      const rangeStart = args.includes("forward") ? startFrame : trimStart;
      const positions = [];
      for (let f = rangeStart; f < trimEnd; f++) positions.push([f * 3 + 1, f * 3 + 2]);
      const outputPath = args[args.indexOf("--json-out") + 1];
      fs.writeFileSync(outputPath, JSON.stringify({start_frame: rangeStart, fps: 24, tracks: [{point: 0, positions, occluded: positions.map(() => false)}]}));
      process.nextTick(() => child.emit("close", 0));
      return child;
    }
  }),
  resolveBackend: () => ({scriptPath: path.join(root, "cep", "backend", "tracker.py"), root: path.join(root, "cep")}),
  resolvePython: () => "python",
  setProgress() {}, setMessage: (k) => messages.push(k), setRawMessage() {},
  updateButtons() {}, drawOverlay() {}, updatePointDisplay() {}
};
vm.createContext(context);
vm.runInContext(panelSource.slice(start, end), context);

function waitIdle() {
  return new Promise((resolve, reject) => {
    const t0 = Date.now();
    const timer = setInterval(() => {
      if (!state.process && spawnArgsList.length) { clearInterval(timer); setTimeout(resolve, 30); }
      else if (Date.now() - t0 > 2000) { clearInterval(timer); reject(new Error("partial timeout")); }
    }, 10);
  });
}

(async () => {
  try {
    const beforeLeft = p.result.tracks[0].positions[0].slice();
    context.runPartialTrack("forward");
    await waitIdle();
    const args = spawnArgsList[0];
    assert.strictEqual(args[args.indexOf("--direction") + 1], "forward");
    assert.strictEqual(args[args.indexOf("--start-frame") + 1], "15");
    assert.strictEqual(args[args.indexOf("--trim-start") + 1], "15");
    assert.strictEqual(args[args.indexOf("--trim-end") + 1], "30");
    assert.strictEqual(args[args.indexOf("--points") + 1], "15,30", "Seed uses corrected position on frame 15 from existing track");
    assert.strictEqual(state.direction, "both", "Global direction selector is untouched");
    assertJsonEqual(p.result.tracks[0].positions[0], beforeLeft, "Left side before frame 15 preserved");
    assert.strictEqual(p.manualFrames[12], true);
    assert.strictEqual(p.manualFrames[15], true);
    assert.ok(p.partialBackup, "Backup saved for undo");
    assert.strictEqual(state.adjustPointId, "p1", "Stay in adjust mode after partial retrack");

    context.undoPartialTrack();
    assert.strictEqual(p.result.frame_count, 20);
    assertJsonEqual(p.result.tracks[0].positions[10], [20, 40], "Undo restores old track");
    assert.strictEqual(p.manualFrames[15], undefined);
    assert.strictEqual(p.partialBackup, null);
    console.log("Partial track smoke test: OK (pure merge, panel args, seed position, direction isolation, undo)");
  } finally {
    fs.rmSync(tempRoot, {recursive: true, force: true});
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
