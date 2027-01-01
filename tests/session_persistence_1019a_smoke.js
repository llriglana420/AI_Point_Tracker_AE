const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
const panel = fs.readFileSync(path.join(root, "cep", "js", "panel.js"), "utf8");
const jsxSource = fs.readFileSync(path.join(root, "cep", "jsx", "hostscript.jsx"), "utf8");
const appJsx = fs.readFileSync(path.join(root, "ui", "app.jsx"), "utf8");

/* 0) Static UI placement */
assert.strictEqual((appJsx.match(/id="sessionBanner"/g) || []).length, 1, "Session banner exists once");
assert.ok(appJsx.indexOf('id="footageLoadingPanel"') < appJsx.indexOf('id="sessionBanner"') &&
  appJsx.indexOf('id="sessionBanner"') < appJsx.indexOf('id="viewerSection"'), "Session banner sits between footage loader and viewer");

/* 1) JSX AIPT_revalidateSessionContext without touching selection or comp time */
function CompItem(name) {
  this.name = name; this.id = 77; this.width = 1920; this.height = 1080; this.duration = 10;
  this.time = 2.25; this.selectedLayers = []; this.layersList = []; this.numLayers = 0;
}
CompItem.prototype.layer = function (i) { return this.layersList[i - 1]; };

const comp = new CompItem("Session Comp");
const srcPath = path.join(root, "shot_a.mp4");
const videoLayer = {
  id: 31, index: 1, name: "ShotA.mp4", stretch: 100, startTime: -0.4, inPoint: 0, outPoint: 6.0,
  timeRemapEnabled: false, threeDLayer: false,
  source: {file: {fsName: srcPath}, name: "shot_a.mp4", width: 1920, height: 1080, duration: 12, frameDuration: 0.04, pixelAspect: 1},
  property: function () { return {property: function () { return {valueAtTime: function () { return [0, 0]; }}; }}; }
};
const otherLayer = {id: 32, index: 2, name: "Null1", property: function () { return {property: function () {}}; }};
comp.layersList = [videoLayer, otherLayer];
comp.numLayers = 2;
comp.selectedLayers = [otherLayer];

const jsxCtx = {console, Math, CompItem, app: {project: {activeItem: comp, numItems: 0}}};
vm.createContext(jsxCtx);
vm.runInContext(jsxSource, jsxCtx);

const savedCtx = {
  layerId: 31, layerIndex: 1, compId: 77, compName: "Session Comp", sourcePath: srcPath,
  sourceWidth: 1920, sourceHeight: 1080, sourceFrameRate: 25
};
function revalidate(ctxObj) {
  const call = "AIPT_revalidateSessionContext(" + JSON.stringify(JSON.stringify(ctxObj)) + ",\"ru\")";
  return JSON.parse(vm.runInContext(call, jsxCtx));
}
const okVal = revalidate(savedCtx);
assert.strictEqual(okVal.ok, true, okVal.error);
assert.strictEqual(okVal.context.layerId, 31);
assert.strictEqual(okVal.context.layerName, "ShotA.mp4");
assert.strictEqual(okVal.context.sourceTrimInFrame, 10, "startTime -0.4 -> trim in frame 10");
assert.strictEqual(okVal.context.sourceTrimOutFrameExclusive, 160, "outPoint 6.0 from startTime -0.4 -> 6.4s -> 160 frames");
assert.strictEqual(comp.time, 2.25, "comp.time untouched by revalidate");
assert.deepStrictEqual(comp.selectedLayers, [otherLayer], "AE selection untouched by revalidate");

const missingLayer = revalidate(Object.assign({}, savedCtx, {sourcePath: path.join(root, "other.mp4")}));
assert.strictEqual(missingLayer.ok, false, "Wrong source path fails revalidation");

/* 2) Session logic in shared VM slice from panel.js */
function extractBlock(src, startMarker, endMarker) {
  const a = src.indexOf(startMarker);
  const b = src.indexOf(endMarker, a);
  assert.ok(a >= 0 && b > a, "Block markers found");
  return src.slice(a, b);
}
const block = extractBlock(panel,
  "  /* Session persistence, main panel hotkeys and unified diagnostic timeline */",
  "  function init() {");

const i18nCtx = {window: {}};
vm.runInNewContext(fs.readFileSync(path.join(root, "cep", "js", "i18n.js"), "utf8"), i18nCtx);
const I18N = i18nCtx.window.AIPT_I18N;

function makeMemFs() {
  const files = {};
  const mtimes = {};
  let tick = 1000;
  const norm = (p) => String(p).replace(/\\/g, "/");
  const parentOf = (p) => norm(p).slice(0, norm(p).lastIndexOf("/"));
  return {
    files, mtimes,
    existsSync(p) {
      p = norm(p);
      return Object.prototype.hasOwnProperty.call(files, p) || Object.keys(files).some((f) => f.startsWith(p + "/"));
    },
    readFileSync(p) { p = norm(p); if (!Object.prototype.hasOwnProperty.call(files, p)) throw new Error("ENOENT " + p); return files[p]; },
    mkdirSync() {}, // flat virtual dirs
    writeFileSync(p, data) { p = norm(p); files[p] = String(data); mtimes[p] = ++tick; },
    renameSync(a, b) {
      a = norm(a); b = norm(b);
      assert.ok(Object.prototype.hasOwnProperty.call(files, a), "rename source exists");
      files[b] = files[a]; mtimes[b] = ++tick; delete files[a]; delete mtimes[a];
    },
    copyFileSync(a, b) { a = norm(a); b = norm(b); files[b] = files[a]; mtimes[b] = ++tick; },
    unlinkSync(p) { p = norm(p); delete files[p]; },
    readdirSync(dir) {
      dir = norm(dir).replace(/\/$/, "") + "/";
      return Object.keys(files).filter((p) => p.startsWith(dir) && !p.slice(dir.length).includes("/")).map((p) => p.slice(dir.length));
    },
    statSync(p) { return {mtimeMs: mtimes[norm(p)] || 0}; }
  };
}

function makeClassList() {
  const set = new Set();
  return {
    toggle(cls, force) { const on = force === undefined ? !set.has(cls) : !!force; if (on) set.add(cls); else set.delete(cls); return on; },
    add(cls) { set.add(cls); }, remove(cls) { set.delete(cls); }, contains(cls) { return set.has(cls); }
  };
}

function makeMockCtx2D() {
  const fills = [];
  return {
    fills, ops: [],
    fillStyle: "", strokeStyle: "", lineWidth: 1,
    fillRect(x, y, w, h) { this.ops.push({op: "rect", color: this.fillStyle, x, y, w, h}); fills.push(this.fillStyle); },
    clearRect() { this.ops.push({op: "clear"}); },
    drawImage() { this.ops.push({op: "drawImage"}); },
    save() {}, restore() {}, scale() {}, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, fill() { this.ops.push({op: "fill", color: this.fillStyle}); }
  };
}

function makeEnv(savedFilesSeed) {
  const memFs = makeMemFs();
  if (savedFilesSeed) Object.assign(memFs.files, savedFilesSeed);
  const nodeMock = {
    fs: memFs, os: {tmpdir: () => "/tmp"}, process: {env: {LOCALAPPDATA: "C:/Users/Test/AppData/Local"}},
    path: {
      join: (...parts) => parts.map(String).join("/").replace(/\/+/g, "/").replace(/:\//, ":/").replace(/\//g, "/")
    }
  };
  // simple path.join via posix
  const pathPosix = require("path").posix;
  nodeMock.path = pathPosix;

  const baseContext = Object.assign({}, savedCtx, {sourceTrimInFrame: 0, sourceTrimOutFrameExclusive: 200});
  const state = {
    context: JSON.parse(JSON.stringify(baseContext)),
    groups: [], points: [], process: null, updateProcess: null, sceneSessionActive: false,
    customTrimIn: null, customTrimOut: null, direction: "forward", currentFrame: 40,
    activeGroupId: null, groupSelection: [], zoom: 1, panX: 0, panY: 0,
    restoringSession: false, sessionSaveTimer: null, sessionDirty: false,
    lastSessionCoreJson: "", sessionCandidate: null, sessionBannerDismissed: false,
    adjustPointId: null, addTargetGroupId: null, patchLargeOpen: false,
    diagTimelineCollapsed: false, diagTimelineDragging: false, nextGroupId: 1, nextPointId: 1,
    language: "ru", lockView: false, scenePause: null, sessionPauseReason: null
  };

  function el(id) {
    return {
      id, hidden: false, textContent: "", disabled: false, title: "", value: "",
      width: 320, height: 52, clientWidth: 320, className: "",
      classList: makeClassList(), _handlers: {}, _attrs: {},
      setAttribute(k, v) { this._attrs[k] = v; }, getAttribute(k) { return this._attrs[k]; },
      addEventListener(ev, fn) { (this._handlers[ev] = this._handlers[ev] || []).push(fn); },
      click() { (this._handlers.click || []).forEach((f) => f({target: this, preventDefault() {}})); },
      getContext() { return this._ctx || (this._ctx = makeMockCtx2D()); },
      getBoundingClientRect() { return {left: 0, top: 0, width: 320, height: 52}; },
      setPointerCapture() {}, releasePointerCapture() {},
      pause() { this.paused = true; }, paused: true
    };
  }
  const ids = ["sessionBanner", "sessionBannerText", "sessionBannerSub", "sessionRestoreButton", "sessionDismissButton",
    "sessionDeleteButton", "diagnosticTimeline", "diagnosticTimelineToggle", "diagnosticTimelineBody",
    "diagnosticTimelineCanvas", "playButton", "previousProblemButton", "nextProblemButton", "setRangeInButton",
    "setRangeOutButton", "addPointModeButton", "adjustModeButton", "video"];
  const elements = {};
  ids.forEach((id) => { elements[id] = el(id); });
  elements.video = elements.video || el("video");

  const docListeners = {};
  const localStore = {};
  const calls = {evalHost: [], prepareSourcePreview: 0, setCurrentFrame: [], messages: [], lastRaw: null, cancelPreview: 0};

  const env = {
    console, Math, JSON, Object, Array, Number, String, Boolean, RegExp, Error, isFinite, parseInt, Date,
    setTimeout, clearTimeout, Promise,
    window: {devicePixelRatio: 1, addEventListener() {}},
    document: {
      createElement(tag) { return el("dyn-" + tag); },
      getElementById() { return null; },
      body: {classList: makeClassList()},
      addEventListener(ev, fn) { (docListeners[ev] = docListeners[ev] || []).push(fn); }
    },
    localStorage: {getItem: (k) => (k in localStore ? localStore[k] : null), setItem: (k, v) => { localStore[k] = String(v); }},
    state, elements, isCEP: true, CURRENT_VERSION: "1.0.19a",
    t: (k, p) => I18N.t("ru", k, p),
    getNode: () => nodeMock,
    pointsForGroup: (gid) => state.points.filter((p) => p.groupId === gid),
    clamp: (v, a, b) => Math.max(a, Math.min(b, v)),
    minFrame: () => state.customTrimIn !== null ? state.customTrimIn : (state.context ? state.context.sourceTrimInFrame : 0),
    maxFrame: () => state.customTrimOut !== null ? state.customTrimOut : (state.context ? state.context.sourceTrimOutFrameExclusive - 1 : 199),
    setMessage(key, type, params) { calls.messages.push({key, type, params}); },
    setRawMessage(text, type) { calls.lastRaw = {text, type}; },
    evalHost(call) { calls.evalHost.push(call); return env.nextEvalHostResult; },
    cancelPreview() { calls.cancelPreview++; },
    resizeVideoStage() {},
    resetZoom() { state.zoom = 1; state.panX = 0; state.panY = 0; },
    applyZoom() {},
    syncLockViewButton() {},
    updateSourceDisplay() {}, syncTrackRangeUI() {}, updatePointDisplay() {}, updatePointModeHint() {},
    updateButtons() {}, updateTimeUI() {}, drawOverlay() {},
    prepareSourcePreview() { calls.prepareSourcePreview++; },
    setCurrentFrame(frame) { state.currentFrame = frame; calls.setCurrentFrame.push(frame); },
    requestAnimationFrame: (fn) => setTimeout(fn, 0)
  };
  vm.createContext(env);
  vm.runInContext(block + "\nthis.__api = {buildSessionPayload, saveSessionNow, scheduleSessionSave, listSessionCandidates, sessionFilePathForContext, sessionMatchesCurrentContext, renderSessionBanner, maybeOfferSessionRestore, restoreSessionFromBanner, installSessionPersistence, installMainPanelHotkeys, bindDiagnosticTimelineEvents, drawDiagnosticTimeline, updateDiagnosticTimelineCollapseUI, clearDiagnosticTimeline};", env);
  env.__api.__test = {calls, memFs, docListeners, elements, state, nodeMock};
  return env;
}

function sampleGroup(id, manualFrame) {
  return {
    id, name: "Объект " + id, color: "#3b8bff", label: 8, enabled: true, pathVisible: false, mode: "chain",
    manualPositions: manualFrame ? {[manualFrame]: [111, 222]} : {},
    smoothedResult: {start_frame: 0, tracks: [{positions: [[1, 2]], occluded: [false]}]},
    smoothHistory: [{dummy: 1}, {dummy: 2}], partialBackup: {heavy: true},
    customTrack: {start_frame: 0, tracks: [{positions: [[5, 5]]}]}
  };
}
function samplePoint(id, gid, frame) {
  return {
    id, groupId: gid, x: 10, y: 20, frame, enabled: true, manualFrames: {},
    result: {start_frame: 0, tracks: [{positions: [[10, 20]], occluded: [false]}]}, partialBackup: {x: 1}
  };
}

const e1 = makeEnv();
e1.__api;
// 1. Empty state never overwrites disk
assert.strictEqual(e1.__api.saveSessionNow(), false, "Empty session is not saved");
const savedDir = "C:/Users/Test/AppData/Local/OpenTrack/sessions";
assert.strictEqual(e1.__api.__test.memFs.readdirSync(savedDir).length, 0, "No session file written for empty panel");

// 2. Non-empty state saves atomically, strips heavy histories, keeps edits/settings
e1.state.groups = [sampleGroup("g3", 55), sampleGroup("g1", 12)];
e1.state.points = [samplePoint("p4", "g3", 10), samplePoint("p2", "g1", 5)];
e1.state.activeGroupId = "g3";
e1.state.customTrimIn = 20; e1.state.customTrimOut = 120;
e1.state.direction = "both"; e1.state.zoom = 2.5; e1.state.panX = -40; e1.state.panY = -15;
assert.strictEqual(e1.__api.saveSessionNow(), true, "Non-empty session saved");
const dirFiles = e1.__api.__test.memFs.readdirSync(savedDir);
assert.strictEqual(dirFiles.length, 1, "Exactly one session json written");
assert.ok(!dirFiles.some((n) => n.endsWith(".tmp")), "No leftover .tmp files (atomic write)");
const fileOnDisk = dirFiles[0];
const savedJson = JSON.parse(e1.__api.__test.memFs.files[savedDir + "/" + fileOnDisk]);
assert.strictEqual(savedJson.appVersion, "1.0.19a");
assert.strictEqual(savedJson.direction, "both");
assert.strictEqual(savedJson.groups[0].pathVisible, false, "Per-object line visibility saved");
assert.strictEqual(savedJson.groups[0].smoothHistory, undefined, "smoothHistory stripped");
assert.strictEqual(savedJson.groups[0].partialBackup, undefined, "partialBackup stripped");
assert.ok(savedJson.groups[0].smoothedResult, "smoothedResult preserved");
assert.deepStrictEqual(JSON.parse(JSON.stringify(savedJson.groups[0].manualPositions)), {"55": [111, 222]});

// 3. Corrupted file skipped by candidate loader; maybeOfferSessionRestore picks valid candidate
e1.__api.__test.memFs.writeFileSync(savedDir + "/session_broken.json", "{broken json");
e1.__api.maybeOfferSessionRestore();
assert.ok(e1.state.sessionCandidate, "Session candidate found");
assert.strictEqual(e1.state.sessionCandidate.data.groups.length, 2, "Candidate contains both groups");
assert.strictEqual(e1.elements.sessionBanner.hidden, false, "Banner becomes visible");
assert.ok(e1.elements.sessionBannerText.textContent.includes("2"), "Banner shows object count");

// 4. Restore into same context (evalHost revalidate -> state populated, next IDs safe, manualPositions preserved)
e1.nextEvalHostResult = new Promise((resolve) => { e1.__resolveEval = resolve; });
e1.__api.restoreSessionFromBanner();
assert.strictEqual(e1.state.restoringSession, true, "Restore starts in busy state");
e1.__resolveEval({ok: true, context: Object.assign({}, savedCtx, {sourceTrimInFrame: 0, sourceTrimOutFrameExclusive: 200})});

setTimeout(function () {
  try {
    assert.strictEqual(e1.state.restoringSession, false, "Restore finished without error: " + JSON.stringify(e1.__api.__test && e1.__api.__test.calls.lastRaw));
    assert.strictEqual(e1.state.groups.length, 2, "Groups restored");
    assert.strictEqual(e1.state.points.length, 2, "Points restored");
    assert.deepStrictEqual(JSON.parse(JSON.stringify(e1.state.groups[0].manualPositions)), {"55": [111, 222]}, "Manual positions restored");
    assert.strictEqual(e1.state.customTrimIn, 20, "Trim in restored");
    assert.strictEqual(e1.state.customTrimOut, 120, "Trim out restored");
    assert.strictEqual(e1.state.direction, "both", "Direction restored without clearing manualPositions");
    assert.ok(e1.state.nextGroupId >= 4, "nextGroupId advanced beyond g3 (got " + e1.state.nextGroupId + ")");
    assert.ok(e1.state.nextPointId >= 5, "nextPointId advanced beyond p4 (got " + e1.state.nextPointId + ")");
    assert.strictEqual(e1.state.activeGroupId, "g3", "Active group restored");
    assert.strictEqual(e1.state.sessionCandidate, null, "Banner candidate cleared after restore");
    assert.strictEqual(e1.elements.sessionBanner.hidden, true, "Banner hidden after restore");

    // 5. Non-empty session on disk is NOT overwritten by an empty panel on subsequent startup
    const fileContentsBefore = Object.keys(e1.__api.__test.memFs.files).filter((k) => !k.includes("broken")).map((k) => e1.__api.__test.memFs.files[k])[0];
    e1.state.groups = []; e1.state.points = []; e1.state.lastSessionCoreJson = "";
    e1.__api.saveSessionNow();
    const realFiles = Object.keys(e1.__api.__test.memFs.files).filter((k) => k.includes("session_") && !k.includes("broken") && k.endsWith(".json"));
    assert.strictEqual(realFiles.length, 1, "Existing session file preserved, not deleted by empty state");
    assert.strictEqual(e1.__api.__test.memFs.files[realFiles[0]], fileContentsBefore, "Existing session file bytes unchanged after empty save attempt");

    console.log("Session persistence & revalidation smoke test: OK");
  } catch (err) {
    console.error(err);
    process.exit(1);
  }
}, 50);
