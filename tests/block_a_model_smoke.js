const { strictEqual } = require("assert");
function deepEq(a, b, msg) { require("assert").deepStrictEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)), msg); }
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const EventEmitter = require("events");

const root = path.resolve(__dirname, "..");
const multiCtx = {window: {}};
vm.runInNewContext(fs.readFileSync(path.join(root, "cep", "js", "multi-track.js"), "utf8"), multiCtx);
const M = multiCtx.window.AIPT_Multi;

function point(id, groupId, x, y, frame, positions, occluded, manualMap) {
  const start = 0;
  return {
    id, groupId, x, y, frame, enabled: true, manualFrames: manualMap || {},
    result: {start_frame: start, fps: 24, resolution: [960, 540], tracks: [{point: 0, positions, occluded: occluded || positions.map(() => false)}]}
  };
}

/* ---------- A1. Two-point Rotation & Scale ---------- */
// Reference frame = 10. P1=(100,100), P2=(150,100) -> vector (50,0), dist=50.
const positionsP1 = [
  [10, 10],   // f0
  [50, 50],   // f1
  [100, 100], // f2
  [100, 100], // f3..f9 unused baseline
  [100, 100], [100, 100], [100, 100], [100, 100], [100, 100], [100, 100],
  [100, 100], // f10 ref: rot=0 scale=100
  [150, 150], // f11 rot=90 scale=100
  [200, 200], // f12 rot=180 (unwrap check next)
  [180, 250], // f13 rot ~ -150? compute below
  [0, 0],     // f14 P1 still visible, P2 occluded -> rotation null
  [50, 50]    // f15
];
const positionsP2 = positionsP1.map((p) => [p[0] + 50, p[1]]);
// Explicit geometry at specific frames:
positionsP1[0] = [100, 100]; positionsP2[0] = [150, 100]; // rot 0 deg, scale 100
positionsP1[1] = [0, 0]; positionsP2[1] = [0, 0];
positionsP1[10] = [100, 100]; positionsP2[10] = [150, 100];
// f11: rotate vector +90 deg around P1 -> P1=(150,150), P2=(150,200) -> vector (0,50) -> rot=90
positionsP1[11] = [150, 150]; positionsP2[11] = [150, 200];
// f12: vector rotated +135 deg from ref, length doubled: unit (cos135, sin135) = (-0.7071, 0.7071) -> dx=-70.71, dy=70.71
positionsP1[12] = [200, 200]; positionsP2[12] = [200 - 70.710678, 200 + 70.710678];
// f13: vector at +195 deg from ref -> must unwrap to +195, NOT -165
const a195 = 195 * Math.PI / 180;
positionsP1[13] = [300, 300]; positionsP2[13] = [300 + Math.cos(a195) * 50, 300 + Math.sin(a195) * 50];
// f14: P1 visible, P2 occluded
positionsP1[14] = [310, 310];
// f15: scale 200% along original axis (vector 100,0) -> rot back near 0, scale 200
positionsP1[15] = [400, 400]; positionsP2[15] = [500, 400];

const occ1 = positionsP1.map(() => false);
const occ2 = positionsP2.map(() => false);
occ2[14] = true;

const p1 = point("pA", "gTwo", 100, 100, 10, positionsP1, occ1, {13: true});
const p2 = point("pB", "gTwo", 150, 100, 10, positionsP2, occ2, {});
const twoGroup = {id: "gTwo", enabled: true, mode: "twoPoint", point1Id: "pA", point2Id: "pB", referenceFrame: 10, transform: {position: true, rotation: true, scale: true}};

const twoResult = M.buildTwoPointResult(twoGroup, [p1, p2]);
assert.ok(twoResult, "Two-point result built");
deepEq(twoResult.tracks[0].positions[11], [150, 150], "Position follows P1, not centroid");
assert.strictEqual(twoResult.rotation[10], 0, "Rotation is exactly 0 at reference frame");
assert.strictEqual(twoResult.scale[10][0], 100, "Scale is exactly 100% at reference frame");
assert.ok(Math.abs(twoResult.rotation[11] - 90) < 1e-6, "90 deg rotation computed from vector P2-P1");
assert.ok(Math.abs(twoResult.rotation[12] - 135) < 1e-6, "135 deg rotation");
assert.ok(Math.abs(twoResult.rotation[13] - 195) < 1e-6, "Angle unwraps past 180 deg to +195 instead of -165");
assert.strictEqual(twoResult.rotation[14], null, "Rotation is null on frames where P2 is occluded");
assert.strictEqual(twoResult.tracks[0].occluded[14], false, "Position visibility follows P1 when P1 is visible");
assert.ok(Math.abs(twoResult.scale[15][0] - 200) < 1e-6, "Scale 200% from doubled vector length");
assert.strictEqual(twoResult.tracks[0].manual[13], true, "Manual edit on P2 or P1 marks frame manual");

// nullAnchor = p2 moves Position source to P2 without changing physical rotation
twoGroup.nullAnchor = "p2";
const anchorP2 = M.buildTwoPointResult(twoGroup, [p1, p2]);
deepEq(JSON.parse(JSON.stringify(anchorP2.tracks[0].positions[11])), [150, 200], "nullAnchor p2 moves Position source to P2");
assert.ok(Math.abs(anchorP2.rotation[11] - 90) < 1e-6, "Rotation unchanged by nullAnchor choice");
// Role swap P1<->P2 keeps physical rotation invariant (reference vector reverses too)
twoGroup.point1Id = "pB";
twoGroup.point2Id = "pA";
const swapped = M.buildTwoPointResult(twoGroup, [p1, p2]);
assert.ok(Math.abs(swapped.rotation[11] - 90) < 1e-6, "Physical rotation invariant under P1/P2 role swap");

// Missing second point -> Position still works, rotation null
const singleGroup = {id: "gTwo", enabled: true, mode: "twoPoint", point1Id: "pA", transform: {position: true, rotation: true, scale: true}};
const singleRes = M.buildTwoPointResult(singleGroup, [p1]);
assert.ok(singleRes && singleRes.rotation[11] === null, "Single point gives position but no rotation");

/* Tracking queue: twoPoint points at same frame batch together (not chain segments). */
const panelSource = fs.readFileSync(path.join(root, "cep", "js", "panel.js"), "utf8");
const startSlice = panelSource.indexOf("  function trackingArguments(");
const endSlice = panelSource.indexOf("  function loadSettings() {", startSlice);
const spawnCalls = [];
const tempRoot = path.join(root, "tests", `blocka-${process.pid}`);
fs.mkdirSync(tempRoot, {recursive: true});
const qp1 = Object.assign({}, p1, {result: null});
const qp2 = Object.assign({}, p2, {result: null});
const qGroup = {id: "gTwo", enabled: true, mode: "twoPoint", point1Id: "pA", point2Id: "pB", transform: {position: true, rotation: true, scale: true}};
const qState = {
  context: {sourceMediaPath: "clip.mp4", sourcePath: "clip.mp4", sourceWidth: 960, sourceHeight: 540},
  points: [qp1, qp2], groups: [qGroup], process: null, updateProcess: null, previewProcess: null, probeProcess: null,
  direction: "both", cancelRequested: false, adjustPointId: null, extensionPath: "", language: "en"
};
const qMessages = [];
const qCtx = {
  console, Math, Number, String, Array, Object, JSON, Date, setTimeout,
  window: {AIPT_Multi: M},
  state: qState,
  elements: {
    resolution: {value: "256"}, device: {value: "cuda"}, ffmpegPath: {value: ""}, checkpointPath: {value: ""},
    video: {paused: true, pause() {}}
  },
  minFrame: () => 0, maxFrame: () => 20,
  findGroup: (id) => qState.groups.find((g) => g.id === id) || null,
  findPoint: (id) => qState.points.find((pt) => pt.id === id) || null,
  pointsForGroup: (id) => qState.points.filter((pt) => pt.groupId === id),
  t: (key) => key,
  resolveBackend: () => ({scriptPath: path.join(root, "cep", "backend", "tracker.py"), root}),
  resolvePython: () => "python.exe",
  trackablePoints: (ids) => qState.points.filter((pt) => pt.enabled && (!ids || ids.includes(pt.id))),
  getNode: () => ({
    fs, path, os: {tmpdir: () => tempRoot}, process: {platform: "win32", env: {}},
    spawn: (exe, args) => {
      spawnCalls.push(args);
      const child = new EventEmitter();
      child.stdout = new EventEmitter(); child.stderr = new EventEmitter();
      child.stdout.setEncoding = () => child.stdout; child.stderr.setEncoding = () => child.stderr;
      setTimeout(() => {
        const count = args[args.indexOf("--points") + 1].split(";").length;
        const positions = Array.from({length: 21}, (_, i) => [i * 2, i * 3]);
        const tracks = Array.from({length: count}, (_, k) => ({point: k, positions, occluded: positions.map(() => false)}));
        fs.writeFileSync(args[args.indexOf("--json-out") + 1], JSON.stringify({start_frame: 0, fps: 24, resolution: [960, 540], tracks}));
        child.emit("close", 0);
      }, 5);
      return child;
    }
  }),
  setProgress() {}, setMessage() {}, setRawMessage() {}, updateButtons() {}, drawOverlay() {}, updatePointDisplay() {}
};
vm.createContext(qCtx);
vm.runInContext(panelSource.slice(startSlice, endSlice), qCtx);

(async () => {
  qCtx.runTracking([qp1.id, qp2.id]);
  const t0 = Date.now();
  while (qState.process || spawnCalls.length === 0) {
    await new Promise((r) => setTimeout(r, 15));
    if (Date.now() - t0 > 2000) throw new Error("twoPoint queue timeout");
  }
  assert.strictEqual(spawnCalls.length, 1, "Two points of a twoPoint group at same query frame run in ONE model batch");
  assert.strictEqual(spawnCalls[0][spawnCalls[0].indexOf("--points") + 1].split(";").length, 2, "Both points passed via --points");
  assert.strictEqual(spawnCalls[0][spawnCalls[0].indexOf("--res") + 1], "256", "Quality preset 256 passes --res 256 to backend");
  assert.ok(M.buildGroupResult(qGroup, qState.points), "Group result built from batched twoPoint track");

  /* ---------- A2. Smooth Track ---------- */
  // Noisy trajectory around x=i*10 with big spikes at 5, 12; manual edit at frame 8; start frames 0..2 must stay when includeStart=false.
  const basePositions = Array.from({length: 21}, (_, i) => {
    const spike = i === 5 ? 80 : (i === 12 ? -70 : (i % 2 ? 15 : -15));
    return [i * 10 + spike, i * 5 + (i % 2 ? -20 : 20)];
  });
  const baseManual = basePositions.map((_, i) => i === 8 || i === 18);
  const baseRes = {
    start_frame: 0, fps: 24, resolution: [960, 540],
    tracks: [{positions: basePositions.map((p) => p.slice()), occluded: basePositions.map(() => false), manual: baseManual}]
  };
  const smGroup = {id: "gSm", enabled: true, mode: "chain", customTrack: baseRes, manualPositions: {}};
  const rawBefore = M.buildGroupResult(smGroup, []).tracks[0].positions.map((p) => p.slice());
  const smoothed = M.smoothGroupTrack(smGroup, [], {radius: 4, position: true, includeStart: false});
  assert.ok(smoothed && smoothed.smoothed, "Smooth group produced smoothed result");
  for (const mf of [8, 18]) {
    deepEq(smoothed.tracks[0].positions[mf], rawBefore[mf], `Manual frame ${mf} position unchanged by smoothing`);
  }
  for (let i = 0; i < 4; i++) {
    deepEq(smoothed.tracks[0].positions[i], rawBefore[i], `Leading frame ${i} untouched when includeStart=false`);
  }
  function roughness(pos) {
    let sum = 0;
    for (let i = 1; i < pos.length - 1; i++) {
      const ddx = pos[i + 1][0] - 2 * pos[i][0] + pos[i - 1][0];
      const ddy = pos[i + 1][1] - 2 * pos[i][1] + pos[i - 1][1];
      sum += ddx * ddx + ddy * ddy;
    }
    return sum;
  }
  assert.ok(roughness(smoothed.tracks[0].positions) < roughness(rawBefore) * 0.35, "Smoothing substantially reduces trajectory jitter");
  // buildGroupResult returns smoothed preview result; manual override added AFTER smoothing still wins
  smGroup.manualPositions = {12: [999, 888]};
  deepEq(M.buildGroupResult(smGroup, []).tracks[0].positions[12], [999, 888], "Manual edit after smoothing overrides smoothed point");
  delete smGroup.manualPositions[12];
  assert.strictEqual(M.undoSmoothGroup(smGroup), true, "Undo smoothing works");
  const afterUndo = M.buildGroupResult(smGroup, []).tracks[0].positions;
  deepEq(afterUndo, rawBefore, "Undo restores exact original unsmoothed trajectory");
  assert.strictEqual(M.undoSmoothGroup(smGroup), false, "No extra undo steps left");

  // includeStart=true smooths leading non-manual frames
  const smStart = M.smoothTrackResult(baseRes, {radius: 4, position: true, includeStart: true});
  assert.notDeepStrictEqual(smStart.tracks[0].positions[0], rawBefore[0], "includeStart=true smooths first frame");

  /* ---------- A3. When Hidden ---------- */
  const occRes = {
    start_frame: 0, fps: 24, resolution: [960, 540],
    tracks: [{positions: [[0, 0], [999, 999], [999, 999], [10, 20], [999, 999]], occluded: [false, true, true, false, true], manual: [false, false, false, false, false]}]
  };
  const legacyHold = M.applyWhenHidden(occRes, "hold");
  deepEq(legacyHold.tracks[0].positions[1], [999, 999], "Removed legacy hold mode safely falls back to model positions");
  deepEq(legacyHold.tracks[0].positions[4], [999, 999], "Removed legacy hold trailing frame falls back to model positions");
  assert.strictEqual(legacyHold.tracks[0].occluded[1], true, "Occlusion flags preserved for legacy hold fallback");
  const interp = M.applyWhenHidden(occRes, "interpolate");
  assert.ok(Math.abs(interp.tracks[0].positions[1][0] - 10 / 3) < 1e-9 && Math.abs(interp.tracks[0].positions[1][1] - 20 / 3) < 1e-9, "Interpolate first gap frame (t=1/3)");
  assert.ok(Math.abs(interp.tracks[0].positions[2][0] - 20 / 3) < 1e-9, "Interpolate second gap frame (t=2/3)");
  const skip = M.applyWhenHidden(occRes, "skip");
  deepEq(skip.tracks[0].positions[1], [999, 999], "Skip leaves occluded positions untouched");


  // When Hidden fills Rotation & Scale alongside Position
  const rsBase = {
    start_frame: 0, fps: 24, resolution: [960, 540],
    tracks: [{positions: [[0, 0], [5, 5], [8, 8], [10, 10]], occluded: [false, true, true, false], manual: [false, false, false, false]}],
    rotation: [10, null, null, 50],
    scale: [[100, 100], null, null, [200, 200]]
  };
  const rsModel = M.applyWhenHidden(rsBase, "model");
  deepEq(rsModel.rotation.slice(0, 4), [10, null, null, 50], "Model mode leaves Rotation array untouched");
  deepEq(rsModel.scale[2], null, "Model mode leaves Scale array untouched");
  const rsInterp = M.applyWhenHidden(rsBase, "interpolate");
  assert.ok(Math.abs(rsInterp.rotation[1] - 23.3333333) < 1e-5 && Math.abs(rsInterp.rotation[2] - 36.6666666) < 1e-5, "Interpolate fills hidden Rotation linearly");
  assert.ok(Math.abs(rsInterp.scale[1][0] - 100 / 0.75) < 1e-9 && Math.abs(rsInterp.scale[2][0] - 500 / 3) < 1e-9, "Interpolate fills hidden Scale linearly");
  const wrapInterp = M.applyWhenHidden({start_frame: 0, tracks: [{positions: [[0, 0], [0, 0], [0, 0]], occluded: [false, true, false]}], rotation: [170, null, -170]}, "interpolate");
  assert.ok(Math.abs(wrapInterp.rotation[1] - 180) < 1e-9, "Angle interpolation uses shortest path across 180/-170");
  assert.strictEqual(rsBase.rotation[1], null, "Original result arrays are not mutated");

  /* ---------- A5. ETA tracker ---------- */
  const etaT = M.createEtaTracker();
  assert.strictEqual(M.updateEtaTracker(etaT, 0.05, 1000), null, "ETA null on very first sample");
  assert.strictEqual(M.updateEtaTracker(etaT, 0.06, 1100), null, "ETA null while dt too small");
  // Simulate 10% progress per second from t=2000 (fraction 0.1) to t=7000 (fraction 0.6) -> remaining 4s
  M.updateEtaTracker(etaT, 0.1, 2000);
  M.updateEtaTracker(etaT, 0.2, 3000);
  M.updateEtaTracker(etaT, 0.3, 4000);
  M.updateEtaTracker(etaT, 0.4, 5000);
  const eta5 = M.updateEtaTracker(etaT, 0.5, 6000);
  assert.strictEqual(eta5, 5, `ETA ~5s at 50% with 10%/s speed, got ${eta5}`);
  assert.strictEqual(M.updateEtaTracker(etaT, 1, 7000), 0, "ETA 0 at completion");

  fs.rmSync(tempRoot, {recursive: true, force: true});
  console.log("Block A model smoke test: OK (A1 two-point+unwrap, A2 smoothing+undo, A3 hidden modes, A5 ETA, queue --res)");
})().catch((err) => { try { fs.rmSync(tempRoot, {recursive: true, force: true}); } catch (e) {} console.error(err); process.exit(1); });
