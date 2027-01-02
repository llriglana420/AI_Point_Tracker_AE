const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const EventEmitter = require("events");

const root = path.resolve(__dirname, "..");
const multiCtx = {window: {}};
vm.runInNewContext(fs.readFileSync(path.join(root, "cep", "js", "multi-track.js"), "utf8"), multiCtx);
const M = multiCtx.window.AIPT_Multi;
const j = (v) => JSON.parse(JSON.stringify(v));
function assertJsonEqual(a, b) { assert.strictEqual(JSON.stringify(a), JSON.stringify(b)); }

/* 1. Chain segment plan: non-overlapping half-open intervals. */
const group = {id: "g1", enabled: true, mode: "chain"};
const p1 = {id: "p1", groupId: "g1", enabled: true, x: 100, y: 100, frame: 10, result: null, manualFrames: {}};
const p2 = {id: "p2", groupId: "g1", enabled: true, x: 300, y: 200, frame: 40, result: null, manualFrames: {}};
const p3 = {id: "p3", groupId: "g1", enabled: true, x: 500, y: 400, frame: 90, result: null, manualFrames: {}};
const points = [p1, p2, p3];
const segments = M.buildChainSegments(group, points, 0, 144);
assert.strictEqual(segments.length, 3);
assertJsonEqual(j(segments.map((s) => [s.direction, s.frame, s.trimStart, s.trimEnd])), [
  ["both", 10, 0, 41],
  ["forward", 40, 40, 91],
  ["forward", 90, 90, 145]
]);

/* 2. End-to-end chain run in panel: 3 model calls with custom trims, one stitched group track. */
const panelSource = fs.readFileSync(path.join(root, "cep", "js", "panel.js"), "utf8");
const start = panelSource.indexOf("  function trackingArguments(");
const end = panelSource.indexOf("  function loadSettings() {", start);
const tempRoot = path.join(root, "tests", `chain-${process.pid}`);
fs.mkdirSync(tempRoot, {recursive: true});
const spawnCalls = [];

function makeChainContext() {
  const state = {
    context: {sourceMediaPath: "clip.mp4", sourcePath: "clip.mp4", sourceWidth: 960, sourceHeight: 540},
    points: points.map((pt) => Object.assign({}, pt)), groups: [group],
    process: null, updateProcess: null, previewProcess: null, probeProcess: null,
    direction: "both", cancelRequested: false, adjustPointId: null, extensionPath: ""
  };
  return {
    console, Math, Number, String, Array, Object, JSON, Date, setTimeout,
    window: {AIPT_Multi: M},
    state,
    elements: {
      resolution: {value: "512"}, device: {value: "cpu"}, ffmpegPath: {value: ""}, checkpointPath: {value: ""},
      video: {paused: true, pause() {}}
    },
    minFrame: () => 0,
    maxFrame: () => 144,
    findGroup: (id) => state.groups.find((g) => g.id === id) || null,
    findPoint: (id) => state.points.find((pt) => pt.id === id) || null,
    pointsForGroup: (id) => state.points.filter((pt) => pt.groupId === id),
    t: (key) => key,
    trackablePoints: (ids) => state.points.filter((pt) => pt.enabled && (!ids || ids.includes(pt.id))),
    getNode: () => ({
      fs, path, os: {tmpdir: () => tempRoot}, process: {platform: "win32", env: {}},
      spawn: (exe, args) => {
        spawnCalls.push(args);
        const child = new EventEmitter();
        child.stdout = new EventEmitter(); child.stderr = new EventEmitter();
        child.stdout.setEncoding = () => child.stdout; child.stderr.setEncoding = () => child.stderr;
        const seed = args[args.indexOf("--points") + 1].split(",").map(Number);
        const startFrame = Number(args[args.indexOf("--start-frame") + 1]);
        const direction = args[args.indexOf("--direction") + 1];
        const trimStart = Number(args[args.indexOf("--trim-start") + 1]);
        const trimEnd = Number(args[args.indexOf("--trim-end") + 1]);
        // Simulate two branches clearly: forward moves +3/frame from seed, backward moves -5/frame.
        const positions = [];
        const first = direction === "forward" ? startFrame : trimStart;
        for (let f = first; f < trimEnd; f++) {
          if (direction === "backward" || (direction === "both" && f < startFrame)) {
            positions.push([seed[0] + (f - startFrame) * 5, seed[1] + (f - startFrame) * 5]);
          } else {
            positions.push([seed[0] + (f - startFrame) * 3, seed[1] + (f - startFrame) * 3]);
          }
        }
        const outputPath = args[args.indexOf("--json-out") + 1];
        fs.writeFileSync(outputPath, JSON.stringify({start_frame: first, fps: 24, resolution: [960, 540], tracks: [{point: 0, positions, occluded: positions.map(() => false)}]}));
        process.nextTick(() => child.emit("close", 0));
        return child;
      }
    }),
    resolveBackend: () => ({scriptPath: path.join(root, "cep", "backend", "tracker.py"), root: path.join(root, "cep")}),
    resolvePython: () => "python",
    setProgress() {}, setMessage() {}, setRawMessage() {}, updateButtons() {}, drawOverlay() {}, updatePointDisplay() {}
  };
}

function waitDone(state) {
  return new Promise((resolve, reject) => {
    const t0 = Date.now();
    const timer = setInterval(() => {
      if (spawnCalls.length >= 3 && !state.process) {
        clearInterval(timer);
        setTimeout(() => (state.process ? waitDone(state) : Promise.resolve()).then(resolve), 120);
      } else if (Date.now() - t0 > 3000) { clearInterval(timer); reject(new Error("chain tracking timeout, spawns=" + spawnCalls.length)); }
    }, 10);
  });
}

/* 3. Transform math: exact rotation/scale on 2 markers + outlier resistance on 3 markers. */
const tg = {id: "gt", enabled: true, mode: "transform", referenceFrame: 0, transform: {position: true, rotation: true, scale: true}};
function tfPoint(id, rx, ry, curFn) {
  const positions = [];
  for (let f = 0; f < 4; f++) positions.push(f === 0 ? [rx, ry] : curFn(f));
  return {id, groupId: "gt", enabled: true, x: rx, y: ry, frame: 0, result: {start_frame: 0, fps: 24, resolution: [1920, 1080], tracks: [{positions, occluded: [false, false, false, false]}]}, manualFrames: {}};
}
const twoPts = [
  tfPoint("a", 0, 0, () => [0, -10]),   // relative to center (5,0)? Use exact pair around center (5,5):
];
// Pair around reference center (5,5): A(0,0) -> C(10,0)? Rotate 90 and scale 2: dx=-5,dy=-5 -> (10,-10)+center = (15,-5)
const pairA = tfPoint("a", 0, 0, () => [15, -5]);
const pairB = tfPoint("b", 10, 0, () => [15, 15]);
const twoRes = M.buildGroupResult(tg, [pairA, pairB]);
assert.ok(Math.abs(twoRes.rotation[1] - 90) < 1e-6, "2-marker rotation is 90 deg");
assert.ok(Math.abs(twoRes.scale[1][0] - 200) < 1e-6, "2-marker uniform scale is 200%");

const badC = tfPoint("c", 0, 10, () => [900, 900]);
const threeRes = M.buildGroupResult(tg, [pairA, pairB, badC]);
assert.ok(Math.abs(threeRes.rotation[2] - 90) < 1e-4, "Outlier marker rejected: rotation stays 90 deg");
assert.ok(Math.abs(threeRes.scale[2][0] - 200) < 1e-4, "Outlier marker rejected: scale stays 200%");

(async () => {
  try {
    const ctx = makeChainContext();
    vm.createContext(ctx);
    vm.runInContext(panelSource.slice(start, end), ctx);
    ctx.runTracking();
    await waitDone(ctx.state);
    assert.strictEqual(spawnCalls.length, 3, "Three anchors run as three ordered model passes");
    const firstArgs = spawnCalls[0];
    assert.strictEqual(firstArgs[firstArgs.indexOf("--direction") + 1], "both");
    assert.strictEqual(firstArgs[firstArgs.indexOf("--start-frame") + 1], "10");
    assert.strictEqual(firstArgs[firstArgs.indexOf("--trim-start") + 1], "0");
    assert.strictEqual(firstArgs[firstArgs.indexOf("--trim-end") + 1], "41");
    assert.ok(!firstArgs[firstArgs.indexOf("--points") + 1].includes(";"), "Each chain segment seeds its own anchor point");

    const res = M.buildGroupResult(group, ctx.state.points);
    assert.strictEqual(res.start_frame, 0);
    assert.strictEqual(res.tracks[0].positions.length, 145, "Stitched chain covers the whole trimmed layer once");
    assertJsonEqual(j(res.tracks[0].positions[10]), [100, 100], "Anchor 1 exact at frame 10");
    assertJsonEqual(j(res.tracks[0].positions[40]), [300, 200], "Anchor 2 exact at frame 40");
    assertJsonEqual(j(res.tracks[0].positions[90]), [500, 400], "Anchor 3 exact at frame 90");
    assertJsonEqual(j(res.tracks[0].positions[5]), [100 - 25, 100 - 25], "Before first anchor uses backward pass of segment 1");
    assertJsonEqual(j(res.tracks[0].positions[20]), [100 + 30, 100 + 30], "Interval 10..40 comes from segment 1 forward pass");
    assertJsonEqual(j(res.tracks[0].positions[60]), [300 + 60, 200 + 60], "Interval 40..90 comes from segment 2 forward pass");
    assertJsonEqual(j(res.tracks[0].positions[120]), [500 + 90, 400 + 90], "Tail after last anchor comes from segment 3 forward pass");
    group.manualPositions = {60: [1111, 2222]};
    const manualRes = M.buildGroupResult(group, ctx.state.points);
    assertJsonEqual(j(manualRes.tracks[0].positions[60]), [1111, 2222], "Group manual override applies on top of chain");
    assert.strictEqual(manualRes.tracks[0].manual[60], true, "Group manual override is flagged manual");
    assertJsonEqual(j(manualRes.tracks[0].positions[40]), [300, 200], "Group manual override does not move anchors");
    delete group.manualPositions;
    /* Group partial forward retrack from manual edit on frame 60 merges instead of restarting from scratch. */
    ctx.state.adjustPointId = ctx.state.points[0].id;
    ctx.state.currentFrame = 60;
    group.manualPositions = {60: [777, 555]};
    const beforePartial = M.buildGroupResult(group, ctx.state.points).tracks[0].positions.map((p) => p.slice());
    ctx.runPartialTrack("forward");
    await waitDone(ctx.state);
    assert.strictEqual(spawnCalls.length, 4, "One partial pass, not full chain re-run");
    const pArgs = spawnCalls[3];
    assert.strictEqual(pArgs[pArgs.indexOf("--direction") + 1], "forward");
    assert.strictEqual(pArgs[pArgs.indexOf("--start-frame") + 1], "60");
    assert.strictEqual(pArgs[pArgs.indexOf("--points") + 1], "777,555", "Partial pass seeds from manual position at frame 60");
    const mergedChain = M.buildGroupResult(group, ctx.state.points).tracks[0].positions;
    assertJsonEqual(j(mergedChain[60]), [777, 555], "Manual position at frame 60 kept");
    assertJsonEqual(j(mergedChain[65]), [792, 570], "Frames after 60 recomputed from manual seed");
    assertJsonEqual(j(mergedChain[30]), beforePartial[30], "Frames before 60 untouched");
    assertJsonEqual(j(mergedChain[90]), [500, 400], "Later manual anchor at 90 protected from partial overwrite");

    ctx.undoPartialTrack();
    const undoneChain = M.buildGroupResult(group, ctx.state.points).tracks[0].positions;
    assertJsonEqual(j(undoneChain[65]), beforePartial[65], "Undo restores pre-partial track");

    /* "Готово" exits adjust mode. */
    vm.runInContext(panelSource.slice(panelSource.indexOf("  function setAddMode("), panelSource.indexOf("  function adjustPointAt(")), ctx);
    ctx.toggleAdjustMode("g1");
    assert.ok(ctx.state.adjustPointId, "Enter adjust mode");
    ctx.toggleAdjustMode();
    assert.strictEqual(ctx.state.adjustPointId, null, "No-arg toggleAdjustMode (Готово) exits adjust mode");
    assert.ok(!panelSource.includes("if (groupInAdjust) toggleAdjustMode();") && panelSource.includes("toggleAdjustMode(group.id, point.id)"), "Duplicate bottom card adjust removed; row toggleAdjustMode used");
    console.log("Chain and transform smoke test: OK (plan, stitch, chain partial merge+undo, exact anchors, Готово exit, rotation/scale, outliers)");
  } finally {
    fs.rmSync(tempRoot, {recursive: true, force: true});
  }
})().catch((e) => { console.error(e); process.exitCode = 1; });
