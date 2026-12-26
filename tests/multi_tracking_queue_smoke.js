const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const EventEmitter = require("events");

const root = path.resolve(__dirname, "..");
const source = fs.readFileSync(path.join(root, "cep", "js", "panel.js"), "utf8");
const start = source.indexOf("  function trackingArguments(");
const end = source.indexOf("  function loadSettings() {", start);
assert.ok(start >= 0 && end > start);

const tempRoot = path.join(root, "tests", `multi-queue-${process.pid}`);
fs.mkdirSync(tempRoot, {recursive: true});
const spawnCalls = [];
const messages = [];

const state = {
  context: {
    sourceMediaPath: path.join(root, "clip.mp4"), sourcePath: path.join(root, "clip.mp4"),
    requiresFFmpegPreview: false, sourceKind: "movie", sourceWidth: 640, sourceHeight: 360
  },
  points: [], groups: [], process: null, updateProcess: null, previewProcess: null,
  direction: "forward", cancelRequested: false, adjustPointId: "p1", extensionPath: ""
};

function groupEnabled(groupId) {
  return state.groups.some((group) => group.id === groupId && group.enabled);
}

const context = {
  console, Math, Number, String, Array, Object, JSON, Date, setTimeout,
  window: {AIPT_Multi: {}},
  state,
  elements: {
    resolution: {value: "512"}, device: {value: "cpu"}, ffmpegPath: {value: ""}, checkpointPath: {value: ""},
    video: {paused: true, pause() {}}
  },
  minFrame: () => 0,
  maxFrame: () => 99,
  t: (key) => key,
  findGroup: (id) => state.groups.find((g) => g.id === id) || null,
  trackablePoints: (ids) => state.points.filter((p) => p.enabled && groupEnabled(p.groupId) && (!ids || ids.includes(p.id))),
  getNode: () => ({
    fs: fs,
    path: path,
    os: {tmpdir: () => tempRoot},
    process: {platform: "win32", env: {}},
    spawn: (pythonPath, args) => {
      const child = new EventEmitter();
      child.stdout = new EventEmitter();
      child.stderr = new EventEmitter();
      child.stdout.setEncoding = () => child.stdout;
      child.stderr.setEncoding = () => child.stderr;
      child.kill = () => process.nextTick(() => child.emit("close", 1));
      spawnCalls.push(args);
      const outputPath = args[args.indexOf("--json-out") + 1];
      const pointCount = args[args.indexOf("--points") + 1].split(";").length;
      const tracks = Array.from({length: pointCount}, (_, index) => ({
        point: index,
        positions: [[index * 10 + 1, 2], [index * 10 + 3, 4]],
        occluded: [false, false]
      }));
      fs.writeFileSync(outputPath, JSON.stringify({start_frame: 0, fps: 24, tracks}));
      process.nextTick(() => child.emit("close", 0));
      return child;
    }
  }),
  resolveBackend: () => ({scriptPath: path.join(root, "cep", "backend", "tracker.py"), root: path.join(root, "cep"), attempts: []}),
  resolvePython: () => "mock-python",
  setProgress: () => {},
  setMessage: (key) => messages.push(key),
  setRawMessage: (text) => messages.push(text),
  updateButtons: () => {},
  drawOverlay: () => {}
};
const multiContext = {window: {}};
vm.runInNewContext(fs.readFileSync(path.join(root, "cep", "js", "multi-track.js"), "utf8"), multiContext);
context.window.AIPT_Multi = multiContext.window.AIPT_Multi;

vm.createContext(context);
vm.runInContext(source.slice(start, end), context);

state.groups.push({id: "g1", enabled: true}, {id: "g2", enabled: true}, {id: "g3", enabled: true});
state.points.push(
  {id: "p1", groupId: "g1", enabled: true, x: 10, y: 20, frame: 10, result: null},
  {id: "p2", groupId: "g2", enabled: true, x: 30, y: 40, frame: 10, result: null},
  {id: "p3", groupId: "g3", enabled: true, x: 50, y: 60, frame: 20, result: null}
);

function waitUntil(predicate, timeoutMs = 2000) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const timer = setInterval(() => {
      if (predicate()) { clearInterval(timer); resolve(); }
      else if (Date.now() - started > timeoutMs) { clearInterval(timer); reject(new Error("Timed out waiting for tracking queue")); }
    }, 15);
  });
}

(async () => {
  try {
    context.runTracking();
    await waitUntil(() => spawnCalls.length === 2 && state.points.every((p) => p.result) && !state.process);
    assert.strictEqual(spawnCalls.length, 2, "Two query frames require two model passes");
    assert.strictEqual(spawnCalls[0][spawnCalls[0].indexOf("--points") + 1].split(";").length, 2, "Same query frame shares one --points call");
    assert.notStrictEqual(state.points[0].result.tracks[0].positions[0][0], state.points[1].result.tracks[0].positions[0][0], "Result tracks map back to their own points");
    assert.strictEqual(state.adjustPointId, null);

    const preservedSecond = state.points[1].result;
    const preservedThird = state.points[2].result;
    context.runTracking([state.points[0].id]);
    await waitUntil(() => spawnCalls.length === 3 && !state.process);
    assert.strictEqual(state.points[1].result, preservedSecond, "Retracking one object preserves other object result references");
    assert.strictEqual(state.points[2].result, preservedThird);
    assert.strictEqual(spawnCalls[2][spawnCalls[2].indexOf("--start-frame") + 1], "10");
    console.log("Multi tracking queue smoke test: OK (batched query frames, sequential runs, point mapping, isolated retrack)");
  } finally {
    fs.rmSync(tempRoot, {recursive: true, force: true});
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
