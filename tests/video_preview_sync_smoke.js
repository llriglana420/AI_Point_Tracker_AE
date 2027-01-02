const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const {EventEmitter} = require("events");

const root = path.resolve(__dirname, "..");
const panel = fs.readFileSync(path.join(root, "cep", "js", "panel.js"), "utf8");
const appJsx = fs.readFileSync(path.join(root, "ui", "app.jsx"), "utf8");
const css = fs.readFileSync(path.join(root, "cep", "css", "panel.css"), "utf8");
const mediaPy = fs.readFileSync(path.join(root, "cep", "backend", "media.py"), "utf8");

/* 1) Static wiring */
assert.ok(appJsx.includes('id="exactVideoCanvas"'), "exactVideoCanvas is rendered inside video stage");
assert.ok(appJsx.indexOf('id="exactVideoCanvas"') < appJsx.indexOf('id="overlay"'), "exact canvas sits below #overlay");
assert.ok(css.includes(".video-stage .exact-video-canvas"), "exact canvas CSS present");
assert.ok(mediaPy.includes('"frame-server"') && mediaPy.includes("def run_frame_server("), "frame-server mode implemented in media.py");
assert.ok(panel.includes('"video", "exactVideoCanvas", "overlay"'), "exactVideoCanvas registered in init element list");
assert.ok(!panel.includes("function alignEditFrameToVideo("), "old currentTime-based alignEditFrameToVideo removed");
assert.ok(panel.includes("installExactFramePreviewLifecycle();"), "lifecycle cleanup installed");

/* RVFC loop still installed alongside seeked */
assert.ok(/installPatchVideoFrameSync\(\)/.test(panel.slice(panel.indexOf("elements.video.addEventListener(\"seeked\""))),
  "installPatchVideoFrameSync is invoked alongside video seeked wiring");

/* 2) drawPatchCrop works with a <canvas> source (no videoWidth) */
const dcStart = panel.indexOf("  function drawPatchCrop(");
const dcEnd = panel.indexOf("  function clearPatchCanvas(", dcStart);
const drawCalls = [];
const drawEnv = {
  state: {context: {sourceWidth: 1280, sourceHeight: 720}},
  Math, Number
};
vm.createContext(drawEnv);
vm.runInContext(panel.slice(dcStart, dcEnd), drawEnv);
const mockCropCanvas = {
  width: 256, height: 256,
  getContext() {
    return {
      clearRect() {}, fillRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {},
      drawImage(src, sx, sy, sw, sh) { drawCalls.push({src, sx, sy, sw, sh}); }
    };
  }
};
const exactSourceCanvas = {width: 960, height: 540};
assert.strictEqual(drawEnv.drawPatchCrop(mockCropCanvas, exactSourceCanvas, [640, 360], 128), true);
assert.strictEqual(drawCalls.length, 1);
assert.strictEqual(drawCalls[0].src, exactSourceCanvas);
assert.ok(Math.abs(drawCalls[0].sw - 96) < 1e-6, "crop width scaled from 1280 to 960 canvas");

/* 3) Exact frame module end-to-end in VM with a fake worker process */
const mStart = panel.indexOf("  /* EXACT_FRAME_PREVIEW_START */");
const mEnd = panel.indexOf("  /* EXACT_FRAME_PREVIEW_END */");
assert.ok(mStart > 0 && mEnd > mStart);

function makeFakeChild(spawnLog, written) {
  const child = new EventEmitter();
  child.stdout = new EventEmitter();
  child.stdout.setEncoding = function () {};
  child.stderr = new EventEmitter();
  child.stderr.setEncoding = function () {};
  child.killed = false;
  child.stdin = {
    write(str) { written.push(JSON.parse(str)); return true; },
    end() {}
  };
  child.kill = function () { this.killed = true; this.emit("exit", 0); };
  child.sendFrame = function (frame) {
    child.stdout.emit("data", JSON.stringify({
      type: "frame", id: frame, frame: frame,
      width: 960, height: 540,
      data: Buffer.from(String(frame), "utf8").toString("base64")
    }) + "\n");
  };
  spawnLog.push(child);
  return child;
}

const spawnLog = [];
const written = [];
const fakeChildren = [];
const fakeSpawn = function (pythonPath, args) {
  assert.ok(args.includes("frame-server"), "spawned with frame-server mode");
  assert.ok(args.includes("C:/footage/test.mp4"), "reads original sourceInputPath, not converted preview");
  const child = makeFakeChild(spawnLog, written);
  fakeChildren.push(child);
  return child;
};

class FakeImage {
  constructor() { this.width = 960; this.height = 540; this.naturalWidth = 960; this.naturalHeight = 540; }
  set src(val) {
    const b64 = val.slice(val.indexOf(",") + 1);
    this.frameTag = Number(Buffer.from(b64, "base64").toString("utf8"));
    if (this.onload) this.onload();
  }
}

const paintedTags = [];
const exactCanvas = {
  hidden: true, width: 0, height: 0, style: {},
  getContext() {
    return {drawImage(img) { paintedTags.push(img.frameTag); }};
  }
};
const fakeVideo = {paused: true, currentTime: 4.0, addEventListener() {}, requestVideoFrameCallback() { return 1; }};
const group = {id: "g1", enabled: true, mode: "chain", manualPositions: {}};
const point = {id: "p1", groupId: "g1", enabled: true, x: 700, y: 300, frame: 50, manualFrames: {}, result: {start_frame: 50, tracks: [{positions: [], occluded: []}]}};
const ctxState = {
  context: {
    sourceInputPath: "C:/footage/test.mp4", sourcePath: "C:/footage/test.mp4", sourceMediaPath: "C:/footage/test.mp4",
    sourceKind: "movie", sourceFrameRate: 25, sourceWidth: 1280, sourceHeight: 720,
    sourceFrameCount: 522, sourceTrimInFrame: 50, sourceTrimOutFrameExclusive: 126
  },
  currentFrame: 100, previewStartFrame: 0, exactFrameDisplayed: null,
  patchLargeOpen: false, groups: [group], points: [point], activeGroupId: "g1"
};
const multiCtx = {window: {}};
vm.runInNewContext(fs.readFileSync(path.join(root, "cep", "js", "multi-track.js"), "utf8"), multiCtx);

const aStart = panel.indexOf("  function applyManualPositionAtFrame(");
const aEnd = panel.indexOf("  function undoLastPatchManual(", aStart);

const sandbox = {
  state: ctxState,
  elements: {exactVideoCanvas: exactCanvas, video: fakeVideo, ffmpegPath: {value: ""}},
  isCEP: true,
  window: {AIPT_Multi: multiCtx.window.AIPT_Multi, addEventListener() {}},
  Image: FakeImage,
  setTimeout, clearTimeout,
  console,
  getNode() {
    return {
      spawn: fakeSpawn,
      fs: {existsSync: () => true},
      path: {join: (...parts) => parts.join("/"), dirname: (p) => p.split("/").slice(0, -1).join("/")},
      process: {env: {PATH: "C:/Windows"}}
    };
  },
  resolveBackend: () => ({root: "C:/ext", scriptPath: "C:/ext/backend/tracker.py"}),
  resolvePython: () => "C:/python/python.exe",
  applyZoom() {},
  drawOverlay() {},
  drawCurrentPatch() {},
  renderExternalPatchViews() {},
  activeGroup: () => group,
  pointsForGroup: () => [point],
  clamp: (v, a, b) => Math.max(a, Math.min(b, v)),
  pushPatchManualUndo() {}, pushManualEditHistory() {},
  setMessage() {}, updatePointDisplay() {}, updateButtons() {},
  patchCachePlayer: {active: false}
};
vm.createContext(sandbox);
vm.runInContext(panel.slice(mStart, mEnd) + "\n" + panel.slice(aStart, aEnd), sandbox);

/* Step A: move to frame 100, exact frame not loaded yet -> manual click is deferred, not written blindly */
sandbox.requestExactFrameForPreview();
assert.strictEqual(fakeChildren.length, 1, "one frame-server worker spawned");
assert.strictEqual(exactCanvas.hidden, true, "exact canvas stays hidden until exact frame arrives");
assert.strictEqual(written.length, 1, "requested frame 100");
assert.strictEqual(written[0].frame, 100);

sandbox.applyManualPositionAtFrame(795, 243, false, true);
assert.deepStrictEqual(group.manualPositions, {}, "edit deferred while exact frame 100 is not on screen");

/* Step B: user scrubs to 101 before response; stale response 99 arrives -> must NOT paint 99 */
ctxState.currentFrame = 101;
sandbox.requestExactFrameForPreview();
fakeChildren[0].sendFrame(99);
assert.strictEqual(ctxState.exactFrameDisplayed, null, "stale frame 99 not painted over frame 101");
assert.strictEqual(exactCanvas.hidden, true);
assert.strictEqual(written[written.length - 1].frame, 101, "requested current frame 101 after stale response");
assert.strictEqual(group.manualPositions[101], undefined, "frame 100 edit never leaks into frame 101");

/* Step C: exact frame 101 arrives -> painted on exact canvas */
fakeChildren[0].sendFrame(101);
assert.strictEqual(paintedTags[paintedTags.length - 1], 101, "painted frame 101 pixels");
assert.strictEqual(ctxState.exactFrameDisplayed, 101);
assert.strictEqual(exactCanvas.hidden, false, "exact canvas visible over <video>");
assert.strictEqual(sandbox.currentPatchVideoSource(), exactCanvas, "patch crops read exact canvas when visible");
assert.strictEqual(group.manualPositions[101], undefined, "deferred edit for frame 100 dropped when user moved to 101");

/* Step D: back to frame 100 -> exact frame 100 loads -> deferred edit executes in frame 100 */
ctxState.currentFrame = 100;
sandbox.requestExactFrameForPreview();
sandbox.applyManualPositionAtFrame(795, 243, false, true);
assert.strictEqual(group.manualPositions[100], undefined, "still deferred until exact frame 100 painted");
fakeChildren[0].sendFrame(100);
assert.strictEqual(ctxState.exactFrameDisplayed, 100);
assert.deepStrictEqual(JSON.parse(JSON.stringify(group.manualPositions[100])), [795, 243],
  "manual edit applied to frame 100 once exact frame 100 is displayed");

/* Step E: cached frame 101 paints synchronously without hitting worker again */
const writesBeforeCache = written.length;
ctxState.currentFrame = 101;
sandbox.requestExactFrameForPreview();
assert.strictEqual(ctxState.exactFrameDisplayed, 101, "cached frame 101 shown immediately");
assert.strictEqual(paintedTags[paintedTags.length - 1], 101);
assert.strictEqual(written.length, writesBeforeCache, "cache hit avoids worker round-trip");

/* Step F: Play hides exact canvas and disables deferral; Pause re-enables it */
fakeVideo.paused = false;
sandbox.requestExactFrameForPreview();
assert.strictEqual(exactCanvas.hidden, true, "exact canvas hidden during Play");
assert.strictEqual(sandbox.currentPatchVideoSource(), fakeVideo, "patch reads <video> during Play");
assert.strictEqual(sandbox.shouldDeferEditForExactFrame(), false, "no deferral during Play");
fakeVideo.paused = true;
sandbox.requestExactFrameForPreview();
assert.strictEqual(exactCanvas.hidden, false, "cached exact frame shown again after Pause");

/* Step G: worker process killed on stop */
const child0 = fakeChildren[0];
sandbox.stopExactFrameServer();
assert.strictEqual(child0.killed, true, "frame-server process killed on stop");
assert.strictEqual(exactCanvas.hidden, true, "exact canvas hidden after server stop");

console.log("Video preview exact-frame sync smoke test: OK");
