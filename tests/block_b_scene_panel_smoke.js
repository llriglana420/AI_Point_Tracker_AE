const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const EventEmitter = require("events");

const root = path.resolve(__dirname, "..");
const multiSource = fs.readFileSync(path.join(root, "cep", "js", "multi-track.js"), "utf8");
const multiCtx = {window: {}};
vm.runInNewContext(multiSource, multiCtx);
const M = multiCtx.window.AIPT_Multi;
function assertJsonEqual(actual, expected, msg) {
  assert.strictEqual(JSON.stringify(actual), JSON.stringify(expected), msg);
}

/* 1) Pure interval planning & assembly */
const fwdPlan = M.planCutIntervals("forward", 10, 0, 50, [20, 35]);
assert.strictEqual(fwdPlan.length, 3);
assertJsonEqual(fwdPlan.map((i) => [i.pieceFrom, i.pieceToExclusive]), [[10, 20], [20, 35], [35, 50]], "Forward cut intervals");
assert.strictEqual(fwdPlan[0].nextAnchorFrame, 20);
assert.strictEqual(fwdPlan[0].refFrame, 19);

const bwdPlan = M.planCutIntervals("backward", 40, 0, 50, [20, 35]);
assert.strictEqual(bwdPlan.length, 3);
assertJsonEqual(bwdPlan.map((i) => [i.pieceFrom, i.pieceToExclusive]), [[35, 41], [20, 35], [0, 20]], "Backward cut intervals");
assert.strictEqual(bwdPlan[0].nextAnchorFrame, 34);
assert.strictEqual(bwdPlan[0].refFrame, 35);

const assembled = M.assembleCutTrack(0, 6, [
  {from: 0, toExclusive: 3, positions: [[10, 10], [11, 10], [12, 10]], occluded: [false, false, false]},
  {from: 3, toExclusive: 6, positions: [[90, 90], [91, 90], [92, 90]], occluded: [false, false, false]}
], [{frame: 3, x: 88, y: 77, manual: false}]);
assert.strictEqual(assembled.positions.length, 6);
assertJsonEqual(assembled.positions[3], [88, 77], "Pin overrides position at cut anchor");
assert.strictEqual(assembled.manual[3], false, "pin.manual=false must not mark manual frame");
assembled && null;
const assembledManual = M.assembleCutTrack(0, 4, [], [{frame: 1, x: 5, y: 6}]);
assert.strictEqual(assembledManual.manual[1], true, "Default pin marks manual frame");

/* 2) VM slice of trackingArguments + runTracking + scene helpers */
const panelSource = fs.readFileSync(path.join(root, "cep", "js", "panel.js"), "utf8");
const sStart = panelSource.indexOf("  function trackingArguments(");
const sEnd = panelSource.indexOf("  function loadSettings() {", sStart);
const slice = panelSource.slice(sStart, sEnd);

const tempRoot = path.join(root, "tests", `block-b-${process.pid}`);
fs.mkdirSync(tempRoot, {recursive: true});

function makeMockApi(onSpawn) {
  return {
    fs, path,
    os: {tmpdir: () => tempRoot},
    process: {platform: "win32", env: {}},
    spawn: (exe, args) => onSpawn(exe, args),
    spawnSync: () => ({status: 0})
  };
}

function fakeChild() {
  const child = new EventEmitter();
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  child.stdout.setEncoding = () => child.stdout;
  child.stderr.setEncoding = () => child.stderr;
  child.kill = () => process.nextTick(() => child.emit("close", 1));
  return child;
}

function makeSceneSandbox(sceneMode, direction) {
  const point = {id: "p1", groupId: "g1", enabled: true, x: 100, y: 200, frame: 10, result: null, manualFrames: {}};
  const group = {id: "g1", name: "Объект 1", enabled: true, mode: "chain", manualPositions: {}};
  const state = {
    context: {sourceMediaPath: "clip.mp4", sourcePath: "clip.mp4", sourceWidth: 640, sourceHeight: 360, sourceFrameRate: 25},
    currentFrame: 10, points: [point], groups: [group],
    process: null, updateProcess: null, previewProcess: null, probeProcess: null,
    direction: direction || "both", cancelRequested: false, adjustPointId: null,
    sceneMode, scenePause: null, sceneSessionActive: false, aeRenderBusy: false,
    detectedCuts: [], language: "ru"
  };
  const spawnedArgs = [];
  const messages = [];
  const sandbox = {
    console, Math, Number, String, Array, Object, JSON, Date, Promise, setTimeout, isFinite, parseFloat, parseInt,
    window: {AIPT_Multi: M},
    state,
    elements: {
      resolution: {value: "512"}, device: {value: "cpu"}, ffmpegPath: {value: ""}, checkpointPath: {value: ""},
      sceneMode: {value: sceneMode}, patchMinScore: {value: "0.45"}, sceneThreshold: {value: "normal"},
      frameEngine: {value: "ffmpeg"},
      video: {paused: true, pause() {}}
    },
    minFrame: () => 0,
    maxFrame: () => 49,
    findGroup: (id) => state.groups.find((g) => g.id === id) || null,
    pointsForGroup: (id) => state.points.filter((p) => p.groupId === id),
    t: (key, params) => key + (params ? JSON.stringify(params) : ""),
    trackablePoints: (ids) => state.points.filter((p) => p.enabled && (!ids || ids.includes(p.id))),
    resolveBackend: () => ({scriptPath: path.join(root, "cep", "backend", "tracker.py"), root: path.join(root, "cep"), attempts: []}),
    resolvePython: () => "python",
    setCurrentFrame: (f) => { state.currentFrame = f; },
    setProgress() {}, setMessage: (k, type, params) => messages.push({key: k, type, params}), setRawMessage() {},
    updateButtons() {}, drawOverlay() {}, updatePointDisplay() {}
  };
  const spawnImpl = (exe, args) => {
    spawnedArgs.push(args);
    const child = fakeChild();
    process.nextTick(() => {
      if (args.includes("scenes")) {
        child.stdout.emit("data", JSON.stringify({type: "scenes", cuts: [20, 35], details: []}) + "\n");
        child.emit("close", 0);
        return;
      }
      if (args.includes("match-patch")) {
        const jobsPath = args[args.indexOf("--jobs") + 1];
        const outPath = args[args.indexOf("--json-out") + 1];
        const jobs = JSON.parse(fs.readFileSync(jobsPath, "utf8"));
        const target = jobs.jobs[0].targetFrame;
        /* Simulate weak patch at cut 35 (target frame 35), good match at cut 20. */
        const ok = target !== 35;
        fs.writeFileSync(outPath, JSON.stringify({threshold: 0.45, results: [{
          key: jobs.jobs[0].key, frame: target, refFrame: jobs.jobs[0].refFrame,
          x: target * 2 + 1, y: 100 + target, score: ok ? 0.8 : 0.2, ok, reason: ok ? "ok" : "low_score"
        }]}), "utf8");
        child.emit("close", 0);
        return;
      }
      /* tracker.py segment */
      const scriptCount = args.filter((a) => /tracker\.py$/.test(String(a))).length;
      assert.strictEqual(scriptCount, 1, "tracker.py script path must appear exactly once in python argv");
      assert.ok(/tracker\.py$/.test(String(args[0])), "First python argument must be tracker.py script path, got: " + args.slice(0, 3).join(" "));
      const trimStart = Number(args[args.indexOf("--trim-start") + 1]);
      const trimEnd = Number(args[args.indexOf("--trim-end") + 1]);
      const startFrame = Number(args[args.indexOf("--start-frame") + 1]);
      const isBackward = args[args.indexOf("--direction") + 1] === "backward";
      const ptsArg = args[args.indexOf("--points") + 1].split(",")[0];
      void ptsArg;
      const positions = [];
      if (isBackward) {
        for (let f = trimStart; f < trimEnd; f++) positions.push([f * 10 + 1, f * 10 + 2]);
      } else {
        for (let f = trimStart; f < trimEnd; f++) positions.push([f * 10 + 1, f * 10 + 2]);
      }
      void startFrame;
      const outJson = args[args.indexOf("--json-out") + 1];
      fs.writeFileSync(outJson, JSON.stringify({start_frame: trimStart, fps: 25, tracks: [{point: 0, positions, occluded: positions.map(() => false)}]}), "utf8");
      child.stdout.emit("data", JSON.stringify({type: "progress", percent: 100, current: 1, total: 1, frame: startFrame, direction: "forward"}) + "\n");
      child.emit("close", 0);
    });
    return child;
  };
  sandbox.getNode = () => makeMockApi(spawnImpl);
  vm.createContext(sandbox);
  vm.runInContext(slice, sandbox);
  return {sandbox, state, group, spawnedArgs, messages};
}

function waitFor(cond, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const tick = () => {
      if (cond()) return resolve();
      if (Date.now() - start > timeoutMs) return reject(new Error("Timed out waiting for condition"));
      setTimeout(tick, 20);
    };
    tick();
  });
}

(async function main() {
  /* A. Pause mode: pauses on cut, manual click continues into new anchor, backwards runs to trim start */
  const A = makeSceneSandbox("pause", "both");
  A.state.currentFrame = 10;
  A.sandbox.runTracking([A.state.points[0].id]);
  await waitFor(() => !!A.state.scenePause);
  assert.strictEqual(A.state.scenePause.cutFrame, 20, "First pause must be on cut frame 20 (backward from 10 has no cuts)");
  /* Simulate clicking object at frame 21, coords (333, 222) */
  A.state.currentFrame = 21;
  A.state.scenePause.manualAnchor = {frame: 21, x: 333, y: 222};
  A.sandbox.resolveScenePause("continue");
  await waitFor(() => !!A.state.scenePause);
  assert.strictEqual(A.state.scenePause.cutFrame, 35, "Second pause on next cut frame 35");
  /* Skip new anchor on second cut */
  A.sandbox.resolveScenePause("skip");
  await waitFor(() => !A.state.sceneSessionActive && !A.state.scenePause);

  const ct = A.group.customTrack;
  assert.ok(ct && ct.tracks[0].positions.length === 50, "Assembled customTrack covers full trim 0..49");
  assertJsonEqual(ct.tracks[0].positions[15], [151, 152], "Forward segment 1 positions present");
  assertJsonEqual(ct.tracks[0].positions[21], [333, 222], "Manual anchor position applied on frame 21");
  assert.strictEqual(ct.tracks[0].manual[21], true, "Manual cut anchor marked as manual");
  assert.strictEqual(ct.tracks[0].manual[35], false, "Skipped cut anchor is not marked manual");
  assertJsonEqual(ct.tracks[0].positions[5], [51, 52], "Backward segment reaches early frames");
  assert.strictEqual(A.group.cutAnchors.length, 1, "Only manual continued cut anchor recorded in cutAnchors");
  assert.strictEqual(A.state.process, null, "No lingering process after pause session");

  /* B. Auto mode: matches cut 20 automatically, pauses on weak match at cut 35, cancel keeps partial */
  const B = makeSceneSandbox("auto", "forward");
  B.sandbox.runTracking([B.state.points[0].id]);
  await waitFor(() => !!B.state.scenePause);
  assert.strictEqual(B.state.scenePause.cutFrame, 35, "Auto mode pauses only on weak patch at cut 35");
  assert.strictEqual(B.state.scenePause.autoFailed, true);
  B.sandbox.resolveScenePause("cancel");
  await waitFor(() => !B.state.sceneSessionActive);
  assert.ok(B.group.customTrack, "Partial pieces committed on scene cancel");
  assertJsonEqual(B.group.customTrack.tracks[0].positions[12], [121, 122], "Segment before weak cut is preserved on cancel");

  /* C. trackingArguments with imageManifest uses --image-manifest and never --use-ffmpeg */
  const C = makeSceneSandbox("off", "both");
  assert.strictEqual(C.sandbox.sceneCutThresholdValue(), 0.11, "Default normal cut threshold must catch moderate-palette cuts (0.163)");
  C.sandbox.elements.sceneThreshold.value = "sensitive";
  assert.strictEqual(C.sandbox.sceneCutThresholdValue(), 0.08, "Sensitive preset stays above typical camera-motion noise (~0.055)");
  C.state.context.requiresFFmpegPreview = true; /* Even if codec needs FFmpeg, AE manifest wins. */
  const args = C.sandbox.trackingArguments("tracker.py", "out.json", {frame: 5, seedPoints: [{x: 1, y: 2}], imageManifest: "D:/tmp/manifest.json"});
  assert.ok(args.includes("--image-manifest"), "Passes --image-manifest");
  assert.ok(!args.includes("--use-ffmpeg"), "Does not pass --use-ffmpeg with AE manifest");

  /* D. B3 non-scene path with frameEngine = ae renders via host and cleans temp folder */
  const D = makeSceneSandbox("off", "both");
  D.sandbox.elements.frameEngine.value = "ae";
  const aeDir = path.join(tempRoot, "ae-rendered-test");
  fs.mkdirSync(aeDir, {recursive: true});
  fs.writeFileSync(path.join(aeDir, "frame_0001.png"), "fake-png");
  const manifestPath = path.join(aeDir, "manifest.json");
  fs.writeFileSync(manifestPath, "{}");
  D.sandbox.evalHost = (call) => {
    assert.ok(call.includes("AIPT_renderLayerFramesToPng"), "Calls AIPT_renderLayerFramesToPng host function");
    return Promise.resolve({ok: true, manifestPath, dir: aeDir, frameCount: 50});
  };
  const trackerCalls = [];
  D.sandbox.getNode = () => makeMockApi((exe, spawnArgs) => {
    const child = fakeChild();
    trackerCalls.push(spawnArgs);
    process.nextTick(() => {
      const trimStart = Number(spawnArgs[spawnArgs.indexOf("--trim-start") + 1]);
      const trimEnd = Number(spawnArgs[spawnArgs.indexOf("--trim-end") + 1]);
      const outJson = spawnArgs[spawnArgs.indexOf("--json-out") + 1];
      const positions = [];
      for (let f = trimStart; f < trimEnd; f++) positions.push([f, f + 1]);
      fs.writeFileSync(outJson, JSON.stringify({start_frame: trimStart, fps: 25, tracks: positions.map((_, i) => ({point: i, positions, occluded: positions.map(() => false)}))}), "utf8");
      child.emit("close", 0);
    });
    return child;
  });
  D.sandbox.runTracking([D.state.points[0].id]);
  await waitFor(() => trackerCalls.length > 0 && D.state.process === null);
  assert.ok(trackerCalls[0].includes("--image-manifest"), "AE frame engine passes manifest to tracker.py");
  assert.ok(!trackerCalls[0].includes("--use-ffmpeg"), "AE frame engine does not pass --use-ffmpeg");
  await waitFor(() => !fs.existsSync(aeDir));
  assert.ok(!fs.existsSync(aeDir), "Temporary AE render folder removed after tracking");

  /* E. handleVideoClick routes click into scenePause.manualAnchor without adding a point */
  const clickCtx = {
    Math,
    state: {context: {sourceWidth: 640, sourceHeight: 360}, currentFrame: 0, process: null, previewProcess: null, scenePause: {cutFrame: 20, manualAnchor: null}, points: [], adjustPointId: null},
    elements: {
      overlay: {getBoundingClientRect: () => ({left: 0, top: 0, width: 320, height: 180})},
      video: {paused: true, pause() {}}, videoStage: {classList: {contains: () => false}}
    },
    clamp: (v, a, b) => Math.max(a, Math.min(b, v)),
    updateScenePausePanel: () => { clickCtx.panelUpdated = true; },
    drawOverlay: () => { clickCtx.overlayDrawn = true; },
    findGroup: () => null
  };
  vm.createContext(clickCtx);
  vm.runInContext(panelSource.slice(panelSource.indexOf("  function handleVideoClick("), panelSource.indexOf("  function filePathFromURL(")), clickCtx);
  clickCtx.handleVideoClick({clientX: 160, clientY: 90});
  assert.strictEqual(clickCtx.state.points.length, 0, "Scene pause click does not create a point object");
  assertJsonEqual(clickCtx.state.scenePause.manualAnchor, {frame: 0, x: 320, y: 180}, "Scene pause click stores source-pixel anchor");
  assert.ok(clickCtx.panelUpdated && clickCtx.overlayDrawn);

  fs.rmSync(tempRoot, {recursive: true, force: true});
  console.log("Block B scene/AE panel smoke test: OK (intervals, pause/continue/skip/cancel, auto patch + fallback, AE manifest + cleanup, click routing)");
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
