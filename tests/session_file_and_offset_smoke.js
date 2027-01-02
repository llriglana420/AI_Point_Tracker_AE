const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
const panel = fs.readFileSync(path.join(root, "cep", "js", "panel.js"), "utf8");
const host = fs.readFileSync(path.join(root, "cep", "jsx", "hostscript.jsx"), "utf8");

const multiCtx = {window: {}};
vm.runInNewContext(fs.readFileSync(path.join(root, "cep", "js", "multi-track.js"), "utf8"), multiCtx);
const M = multiCtx.window.AIPT_Multi;
assert.strictEqual(typeof M.buildBaseGroupResult, "function", "buildBaseGroupResult exported");
assert.strictEqual(typeof M.applyTrackOffset, "function", "applyTrackOffset exported");

/* 1) multi-track offset: applies to model and manual positions, does not mutate source results */
const positions = [], occluded = [];
for (let f = 0; f < 20; f++) {
  positions.push([100 + f * 4, 200 + f * 2]);
  occluded.push(false);
}
const point = {
  id: "p1", groupId: "g1", enabled: true, x: positions[0][0], y: positions[0][1], frame: 0,
  result: {start_frame: 0, fps: 25, resolution: [1280, 720], tracks: [{point: 0, positions, occluded}]},
  manualFrames: {}
};
const group = {
  id: "g1", enabled: true, mode: "chain", trackOffset: {x: 25, y: -40},
  manualPositions: {5: [300, 400]}
};
const finalRes = M.buildGroupResult(group, [point]);
assert.deepStrictEqual(JSON.parse(JSON.stringify(finalRes.tracks[0].positions[0])), [125, 160], "model frame 0 shifted by trackOffset");
assert.deepStrictEqual(JSON.parse(JSON.stringify(finalRes.tracks[0].positions[5])), [325, 360], "manual frame 5 shifted by trackOffset exactly once");
assert.deepStrictEqual(point.result.tracks[0].positions[5], [120, 210], "point.result positions not mutated");
assert.deepStrictEqual(JSON.parse(JSON.stringify(group.manualPositions[5])), [300, 400], "manualPositions stored in base coordinates");
const baseRes = M.buildBaseGroupResult(group, [point]);
assert.deepStrictEqual(JSON.parse(JSON.stringify(baseRes.tracks[0].positions[5])), [300, 400], "buildBaseGroupResult keeps chain manual positions without trackOffset");
const rawModel = M.buildRawModelResult(group, [point]);
assert.deepStrictEqual(JSON.parse(JSON.stringify(rawModel.tracks[0].positions[5])), [120, 210], "buildRawModelResult strips manualPositions and trackOffset");
assert.deepStrictEqual(M.applyTrackOffset(finalRes, null), finalRes, "applyTrackOffset tolerates null offset");

/* 2) panel.js position helpers: groupPositionAtFrame & applyManualPositionAtFrame round-trip with offset */
function sliceFn(src, startMarker, endMarker) {
  const a = src.indexOf(startMarker);
  assert.ok(a >= 0, "Found " + startMarker);
  const b = src.indexOf(endMarker, a);
  assert.ok(b > a, "Found end marker " + endMarker);
  return src.slice(a, b);
}

const state = {
  context: {sourceWidth: 1920, sourceHeight: 1080},
  currentFrame: 5,
  points: [point],
  groups: [group],
  activeGroupId: "g1",
  direction: "forward"
};
const mathCtx = {
  window: {AIPT_Multi: M}, state, Number, Math, JSON, Object, Array,
  clamp: (v, lo, hi) => Math.min(hi, Math.max(lo, v)),
  groupOffsetXY: (g) => (g && g.trackOffset ? [Number(g.trackOffset.x) || 0, Number(g.trackOffset.y) || 0] : [0, 0]),
  pointsForGroup: (gid) => state.points.filter((p) => p.groupId === gid),
  activeGroup: () => state.groups.find((g) => g.id === state.activeGroupId) || null,
  pushPatchManualUndo: () => {},
  setMessage: () => {},
  updatePointDisplay: () => {},
  updateButtons: () => {},
  drawOverlay: () => {},
  drawCurrentPatch: () => {},
  patchCachePlayer: {active: false}
};
vm.createContext(mathCtx);
vm.runInContext(sliceFn(panel, "  function groupPositionAtFrame(", "  function computeLockedPan("), mathCtx);
vm.runInContext(sliceFn(panel, "  function applyManualPositionAtFrame(", "  function undoLastPatchManual("), mathCtx);

assert.deepStrictEqual(JSON.parse(JSON.stringify(mathCtx.groupPositionAtFrame(group, 5))), [325, 360], "manualPositions branch includes offset once");
assert.deepStrictEqual(JSON.parse(JSON.stringify(mathCtx.groupPositionAtFrame(group, 0))), [125, 160], "buildGroupResult branch not double-shifted");
const applied = mathCtx.applyManualPositionAtFrame(500, 600, true, false);
assert.strictEqual(applied, true, "manual edit applied");
assert.deepStrictEqual(JSON.parse(JSON.stringify(group.manualPositions[5])), [475, 640], "stored manualPosition subtracts trackOffset");
assert.deepStrictEqual(JSON.parse(JSON.stringify(mathCtx.groupPositionAtFrame(group, 5))), [500, 600], "groupPositionAtFrame returns displayed cursor position");
const rebuilt = M.buildGroupResult(group, [point]);
assert.deepStrictEqual(JSON.parse(JSON.stringify(rebuilt.tracks[0].positions[5])), [500, 600], "export result matches cursor without double offset");
assert.strictEqual(point.x, 100, "anchor on frame 0 is not moved by edit on frame 5");

/* 3) JSX dialogs: cancellation, extension append, open dialog */
function runJsxDialogs(saveTarget, openTarget) {
  const ctx = {
    File: {
      saveDialog: () => saveTarget,
      openDialog: () => openTarget
    },
    AIPT_setLanguage: () => {},
    AIPT_result: (ok, payload) => Object.assign({ok: ok}, payload || {})
  };
  vm.createContext(ctx);
  const a = host.indexOf("function AIPT_sessionSaveFileDialog(");
  const b = host.indexOf("function AIPT_revalidateSessionContext(", a);
  vm.runInContext(host.slice(a, b), ctx);
  return ctx;
}
const dCancel = runJsxDialogs(null, null);
assert.deepStrictEqual(JSON.parse(JSON.stringify(dCancel.AIPT_sessionSaveFileDialog("test.json", "ru"))), {ok: true, cancelled: true});
assert.deepStrictEqual(JSON.parse(JSON.stringify(dCancel.AIPT_sessionOpenFileDialog("ru"))), {ok: true, cancelled: true});
const dSave = runJsxDialogs({fsName: "C:/tmp/my_session"}, {fsName: "C:/tmp/open.json"});
assert.deepStrictEqual(JSON.parse(JSON.stringify(dSave.AIPT_sessionSaveFileDialog("test", "en"))), {ok: true, path: "C:/tmp/my_session.json"}, ".json appended when missing");
assert.deepStrictEqual(JSON.parse(JSON.stringify(dSave.AIPT_sessionOpenFileDialog("en"))), {ok: true, path: "C:/tmp/open.json"});

/* 4) Session JSON export/import: diagnostic report, validation, safe import without mutation on bad file */
const fileBlock = sliceFn(panel, "  function buildSessionDiagnosticReport(", "  function bind1019bFeatureEvents()");
const writtenFiles = {};
let dialogMode = "export";
const fakeApi = {
  fs: {
    writeFileSync: (p, content) => { writtenFiles[p] = content; },
    readFileSync: (p) => {
      if (!(p in writtenFiles)) throw new Error("ENOENT: " + p);
      return writtenFiles[p];
    }
  }
};
const importStatus = {restored: null, errors: [], msg: []};
const exportState = {
  context: {sourcePath: "C:/clip.mp4", sourceWidth: 1920, sourceHeight: 1080, sourceFrameRate: 25, layerName: "Car/A1"},
  groups: JSON.parse(JSON.stringify([group])),
  points: JSON.parse(JSON.stringify([point])),
  direction: "both", currentFrame: 5, activeGroupId: "g1",
  zoom: 1, panX: 0, panY: 0, language: "ru", sessionFileBusy: false
};
const els = {
  resolution: {value: "512"}, device: {value: "cuda"}, frameEngine: {value: "ffmpeg"},
  cropRefineCheckbox: {checked: true}, smoothStartCheckbox: {checked: true}, driftSensitivity: {value: "high"},
  sessionFileStatus: {textContent: "", className: ""},
  exportSessionFileButton: {disabled: false}, importSessionFileButton: {disabled: false}
};
const vmCtx = {
  window: {AIPT_Multi: M}, navigator: {userAgent: "test-agent"}, console, JSON, Number, String, Math, Date, Object, Array, Error,
  Promise, isFinite,
  state: exportState, elements: els, CURRENT_VERSION: "1.0.19b", isCEP: true,
  t: (key, params) => key + (params ? ":" + JSON.stringify(params) : ""),
  countSessionManualEdits: () => 2,
  minFrame: () => 0, maxFrame: () => 19,
  buildSessionPayload: () => ({
    format: 1, context: exportState.context, groups: JSON.parse(JSON.stringify(exportState.groups)),
    points: JSON.parse(JSON.stringify(exportState.points)), savedAt: 1
  }),
  getNode: () => fakeApi,
  evalHost: () => Promise.resolve(dialogMode === "export" ? {ok: true, path: "C:/tmp/exported.json"} : {ok: true, path: "C:/tmp/exported.json"}),
  restoreSessionDataCore: (data, opts) => {
    importStatus.restored = data;
    if (opts.onSuccess) opts.onSuccess(data.groups.length);
    return Promise.resolve(true);
  },
  setMessage: (k) => { importStatus.msg.push(k); },
  setRawMessage: (m) => { importStatus.errors.push(m); }
};
vm.createContext(vmCtx);
vm.runInContext(fileBlock, vmCtx);

assert.strictEqual(exportState.groups[0].trackOffset.x, 25, "trackOffset present on group for session persistence");

(async () => {
  const rep = vmCtx.buildSessionDiagnosticReport();
  assert.strictEqual(rep.panelVersion, "1.0.19b");
  assert.strictEqual(rep.settings.resolution, "512");
  assert.strictEqual(rep.settings.cropRefine, true);
  assert.strictEqual(rep.counts.groups, 1);
  assert.strictEqual(rep.counts.manualEdits, 2);
  assert.ok(rep.problems && typeof rep.problems.occludedCount === "number");

  // Export empty guard
  const savedGroups = exportState.groups;
  exportState.groups = [];
  assert.strictEqual(await vmCtx.exportSessionToJsonFile(), false);
  assert.ok(els.sessionFileStatus.textContent.includes("sessionExportEmpty"));
  exportState.groups = savedGroups;

  // Export success writes JSON with diagnosticReport
  assert.strictEqual(await vmCtx.exportSessionToJsonFile(), true);
  assert.ok(writtenFiles["C:/tmp/exported.json"], "session file written");
  const saved = JSON.parse(writtenFiles["C:/tmp/exported.json"]);
  assert.strictEqual(saved.format, 1);
  assert.strictEqual(saved.diagnosticReport.panelVersion, "1.0.19b");
  assert.ok(els.sessionFileStatus.textContent.includes("sessionExportDone"));

  // Import invalid JSON string must not touch current groups
  writtenFiles["C:/tmp/bad.json"] = "{not valid json";
  const beforeGroups = JSON.stringify(exportState.groups);
  exportState.sessionFileBusy = false;
  // Test importSessionFromJsonFile via openDialog mock pointing to bad.json
  const origEval = vmCtx.evalHost;
  vmCtx.evalHost = () => Promise.resolve({ok: true, path: "C:/tmp/bad.json"});
  exportState.sessionFileBusy = false;
  const badResult = await vmCtx.importSessionFromJsonFile();
  assert.strictEqual(badResult, false, "bad JSON rejected");
  assert.strictEqual(JSON.stringify(exportState.groups), beforeGroups, "bad import leaves current groups untouched");
  assert.ok(els.sessionFileStatus.textContent.includes("sessionImportBadFile"));

  // Import foreign format rejected
  writtenFiles["C:/tmp/foreign.json"] = JSON.stringify({format: 99, groups: [1]});
  vmCtx.evalHost = () => Promise.resolve({ok: true, path: "C:/tmp/foreign.json"});
  exportState.sessionFileBusy = false;
  assert.strictEqual(await vmCtx.importSessionFromJsonFile(), false, "foreign format rejected");
  assert.strictEqual(JSON.stringify(exportState.groups), beforeGroups);

  // Import valid session restores via shared core
  vmCtx.evalHost = origEval;
  exportState.sessionFileBusy = false;
  assert.strictEqual(await vmCtx.importSessionFromJsonFile(), true, "valid session imported");
  assert.ok(importStatus.restored && importStatus.restored.groups.length === 1, "restoreSessionDataCore received parsed payload");
  assert.ok(els.sessionFileStatus.textContent.includes("sessionImportDone"));

  console.log("Session file and track offset smoke test: OK");
})().catch((err) => { console.error(err); process.exit(1); });
