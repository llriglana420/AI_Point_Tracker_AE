const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
const panel = fs.readFileSync(path.join(root, "cep", "js", "panel.js"), "utf8");
const jsxSource = fs.readFileSync(path.join(root, "cep", "jsx", "hostscript.jsx"), "utf8");

const multiCtx = {window: {}};
vm.runInNewContext(fs.readFileSync(path.join(root, "cep", "js", "multi-track.js"), "utf8"), multiCtx);
const M = multiCtx.window.AIPT_Multi;

function json(v) { return JSON.parse(JSON.stringify(v)); }

/* ---------- 1) multi-track.js: manual R/S overrides & Guided reanchor ---------- */
(function testModelRSAndReanchor() {
  const positions = [], occluded = [];
  for (let f = 0; f < 60; f++) { positions.push([100 + f * 5, 200 + f * 2]); occluded.push(false); }
  const pt = {
    id: "p1", groupId: "g1", enabled: true, frame: 0, x: 100, y: 200, manualFrames: {},
    result: {start_frame: 0, fps: 25, resolution: [1920, 1080], tracks: [{point: 0, positions, occluded, manual: positions.map(() => false)}]}
  };
  const group = {
    id: "g1", mode: "chain", enabled: true,
    manualPositions: {5: [999, 888]},
    manualRotations: {10: 45.678},
    manualScales: {12: [130, 130]}
  };
  const res = M.buildGroupResult(group, [pt]);
  assert.strictEqual(res.rotation[10], 45.68, "Manual rotation rounded to 0.01 deg");
  assert.strictEqual(res.rotation[5], null, "Sparse rotation is null on non-manual frame");
  assert.deepStrictEqual(json(res.scale[12]), [130, 130], "Manual scale stored on its frame");
  assert.strictEqual(res.scale[11], null, "Sparse scale null elsewhere");
  assert.strictEqual(res.tracks[0].manual[10], true, "Manual rotation frame flagged manual in diagnostics");
  assert.deepStrictEqual(json(res.tracks[0].positions[5]), [999, 888], "Manual position still applied");

  const raw = M.buildRawModelResult(group, [pt]);
  assert.ok(!raw.rotation || !raw.rotation.length, "Raw model result has no manual rotation");
  assert.deepStrictEqual(json(raw.tracks[0].positions[5]), [125, 210], "Raw model ignores manual position");

  /* Dense computed channel overridden only at manual frame */
  group.mode = "twoPoint";
  const pt2 = Object.assign({}, pt, {id: "p2", x: 200, y: 220});
  const baseTwo = M.buildBaseGroupResult(group, [pt, pt2]);
  const baseRot10 = baseTwo.rotation[10];
  const baseRot11 = baseTwo.rotation[11];
  const resTwo = M.buildGroupResult(group, [pt, pt2]);
  assert.ok(resTwo.rotation[10] !== baseRot10 || baseRot10 === 45.68, "Manual rotation replaces computed");
  assert.strictEqual(resTwo.rotation[10], 45.68);
  assert.strictEqual(resTwo.rotation[11], baseRot11, "Neighbour computed rotation untouched");

  /* Guided reanchor: no position jump at handoff and local velocity preserved */
  const seg1Pos = [], seg2Pos = [];
  for (let f = 0; f < 80; f++) {
    seg1Pos.push([100 + f * 10, 300 + f * 2]); // moves +10x, +2y per frame
    seg2Pos.push([500 + (f - 30) * 12, 600 + (f - 30) * 4]); // new texture point: offset jump at frame 30, own velocity +12x, +4y
  }
  const a1 = {id: "p1", groupId: "gc", enabled: true, frame: 10, x: 200, y: 320, manualFrames: {}, result: {start_frame: 0, fps: 25, resolution: [1920, 1080], tracks: [{positions: seg1Pos, occluded: seg1Pos.map(() => false)}]}};
  const a2 = {id: "p2", groupId: "gc", enabled: true, frame: 30, x: 500, y: 600, manualFrames: {}, reanchorOffset: true, result: {start_frame: 0, fps: 25, resolution: [1920, 1080], tracks: [{positions: seg2Pos, occluded: seg2Pos.map(() => false)}]}};
  const chainGroup = {id: "gc", mode: "chain", enabled: true, manualPositions: {}};
  const allPts = [a1, a2];

  const plain = M.buildBaseGroupResult(chainGroup, [a1, Object.assign({}, a2, {reanchorOffset: false})]);
  const p29plain = plain.tracks[0].positions[29];
  const p30plain = plain.tracks[0].positions[30];
  assert.ok(Math.abs(p30plain[0] - p29plain[0]) > 100, "Without reanchor handoff jumps to new texture point");

  const stitched = M.buildGroupResult(chainGroup, allPts);
  const tr = stitched.tracks[0];
  const p28 = tr.positions[28], p29 = tr.positions[29], p30 = tr.positions[30], p31 = tr.positions[31], p45 = tr.positions[45];
  assert.ok(Math.abs((p30[0] - p29[0]) - (p29[0] - p28[0])) < 1e-6, "Boundary velocity smooth in X with reanchor");
  assert.ok(Math.abs((p30[1] - p29[1]) - (p29[1] - p28[1])) < 1e-6, "Boundary velocity smooth in Y with reanchor");
  assert.ok(Math.abs((p31[0] - p30[0]) - 12) < 1e-6, "Segment 2 keeps its local X velocity after offset");
  assert.ok(Math.abs((p31[1] - p30[1]) - 4) < 1e-6, "Segment 2 keeps its local Y velocity after offset");
  assert.ok(Math.abs((p45[0] - p30[0]) - 12 * 15) < 1e-6, "Constant reanchor offset across whole segment");

  /* Manual position edit inside reanchored segment still wins exactly */
  chainGroup.manualPositions[35] = [777, 888];
  const withManual = M.buildGroupResult(chainGroup, allPts);
  assert.deepStrictEqual(json(withManual.tracks[0].positions[35]), [777, 888], "Manual override beats reanchor offset");

  /* Raw model view ignores reanchor offset */
  const rawChain = M.buildRawModelResult(chainGroup, allPts);
  assert.deepStrictEqual(json(rawChain.tracks[0].positions[30]), [500, 600], "Raw chain starts segment at raw anchor position");

  console.log("  multi-track model R/S + reanchor OK");
})();

/* ---------- 2) panel.js functions in VM ---------- */
function extractFunction(src, name) {
  const marker = "function " + name + "(";
  const start = src.indexOf(marker);
  assert.ok(start >= 0, "Function found: " + name);
  let i = src.indexOf("{", start), depth = 0, end = i;
  for (; end < src.length; end++) {
    if (src[end] === "{") depth++;
    else if (src[end] === "}") { depth--; if (depth === 0) { end++; break; } }
  }
  return src.slice(start, end);
}

(function testPanelEditAndUndo() {
  const multiCtx2 = {window: {}};
  vm.runInNewContext(fs.readFileSync(path.join(root, "cep", "js", "multi-track.js"), "utf8"), multiCtx2);
  const M2 = multiCtx2.window.AIPT_Multi;
  const positions = [], occluded = [];
  for (let i = 0; i < 30; i++) { positions.push([100 + i * 5, 200 + i * 3]); occluded.push(false); }
  const group = {id: "g1", name: "Box", enabled: true, color: "#3B82F6", mode: "chain", manualPositions: {}, smoothedResult: null};
  const pt = {id: "p1", groupId: "g1", enabled: true, x: 100, y: 200, frame: 0, manualFrames: {}, result: {
    start_frame: 0, fps: 25, resolution: [1280, 720], tracks: [{positions, occluded, manual: positions.map(() => false)}]
  }};
  const store = {};
  const localStorage = {getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }};

  const editSlice = panel.slice(
    panel.indexOf("  function pushPatchManualUndo("),
    panel.indexOf("  function installPatchEditInteraction(")
  );
  const histSlice = panel.slice(
    panel.indexOf("  /* Manual edit removal (back to model)"),
    panel.indexOf("  /* Unified diagnostic timeline */", panel.indexOf("  /* Manual edit removal (back to model)"))
  );
  const glue = ["syncRefineApplyFeedback", "updateRefineApplyButtons", "collectRefineEditedFrames",
    "createNullFromRefineWindow", "applyManualKeysFromRefineWindow", "readOffsetValue"].map((fn) => extractFunction(panel, fn)).join("\n\n");

  const calls = [];
  const elements = {
    refineApplyStatus: {textContent: "", className: ""},
    refineApplyLayerButton: {disabled: false}, refineCreateNullButton: {disabled: false},
    applyChannelPosition: {checked: true}, applyChannelRotation: {checked: true}, applyChannelScale: {checked: true},
    nullOffsetX: {value: "0"}, nullOffsetY: {value: "0"}
  };
  const env = {
    window: {AIPT_Multi: M2}, localStorage, patchLargeView: null, console, JSON, Math, Object, Array, Number, String, Boolean, Date, isFinite,
    state: {
      currentFrame: 10, context: {sourceWidth: 1280, sourceHeight: 720, sourceFrameRate: 25},
      groups: [group], points: [pt], activeGroupId: "g1", patchEditChannel: "pos", patchEditMode: false, patchEditDragging: false,
      process: null, updateProcess: null, refineApplyBusy: false, refineApplyFeedback: null, language: "ru", direction: "both"
    },
    patchManualUndoStack: [], patchCachePlayer: null,
    elements,
    clamp: (v, a, b) => Math.max(a, Math.min(b, v)),
    minFrame: () => 0, maxFrame: () => 29,
    activeGroup: () => group, findGroup: (id) => (id === group.id ? group : null),
    pointsForGroup: () => [pt],
    updatePatchControls() {}, updatePointDisplay() {}, updateButtons() {}, updateTimeUI() {}, drawOverlay() {}, drawCurrentPatch() {},
    setMessage() {}, colorLabel: () => 8, t: (k) => k,
    evalHost(call) { calls.push(call); return Promise.resolve({ok: true, keysWritten: 1, keysAdded: 1, keysUpdated: 0, layerName: "TargetNull"}); }
  };
  vm.createContext(env);
  vm.runInContext(editSlice + "\n\n" + histSlice + "\n\n" + glue, env);

  assert.strictEqual(env.setPatchEditChannel("rot"), undefined);
  assert.strictEqual(env.state.patchEditChannel, "rot");
  assert.strictEqual(env.applyManualRotationAtFrame(32.345, false, true), true);
  assert.strictEqual(group.manualRotations[10], 32.35, "Rotation rounded to 0.01");
  assert.strictEqual(group.manualPositions[10], undefined, "Rotation edit does not touch position");

  env.setPatchEditChannel("scale");
  assert.strictEqual(env.applyManualScaleAtFrame(125.04, false, true), true);
  assert.deepStrictEqual(json(group.manualScales[10]), [125, 125], "Scale rounded to 0.1");

  /* Ctrl+Z / Ctrl+Y restore R/S chronologically */
  env.undoManualEditHistory();
  assert.strictEqual(group.manualScales[10], undefined, "Undo removes scale edit first");
  assert.strictEqual(group.manualRotations[10], 32.35, "Rotation edit still intact");
  env.undoManualEditHistory();
  assert.strictEqual(group.manualRotations[10], undefined, "Second undo removes rotation edit");
  env.redoManualEditHistory();
  assert.strictEqual(group.manualRotations[10], 32.35, "Redo restores rotation");

  /* Reset frame in scale channel only resets scale */
  env.setPatchEditChannel("scale");
  env.applyManualScaleAtFrame(150, false, true);
  env.resetPatchManualAtFrame();
  assert.strictEqual(group.manualScales[10], undefined, "Reset frame removed scale edit");
  assert.strictEqual(group.manualRotations[10], 32.35, "Reset frame in scale mode keeps rotation edit");

  /* Apply to layer channel routing: only Rotation + Scale checked */
  env.applyManualRotationAtFrame(40, false, true);
  env.applyManualScaleAtFrame(180, false, true);
  elements.applyChannelPosition.checked = false;
  env.applyManualKeysFromRefineWindow();
  return (async () => {
    await new Promise((r) => setTimeout(r, 15));
    const applyCall = calls.find((c) => c.indexOf("AIPT_applyManualKeysToSelectedLayer(") === 0);
    assert.ok(applyCall, "Apply call sent to host");
    const argsMatch = applyCall.slice("AIPT_applyManualKeysToSelectedLayer(".length, -2);
    const parsedArgs = JSON.parse("[" + argsMatch + "]");
    const payload = JSON.parse(parsedArgs[1]);
    assert.deepStrictEqual(json(payload.channels), {position: false, rotation: true, scale: true});
    assert.deepStrictEqual(json(payload.frames), [], "Position frames empty when unchecked");
    assert.deepStrictEqual(json(payload.rotationFrames), [10]);
    assert.deepStrictEqual(json(payload.scaleFrames), [10]);
    assert.strictEqual(payload.result.rotation[10], 40, "Resolved result carries manual rotation for host");

    /* Clear all manual edits in one Undo */
    env.state.currentFrame = 14;
    env.applyManualPositionAtFrame(555, 666, false, true);
    assert.ok(group.manualPositions[14], "Manual position present before reset all");
    assert.strictEqual(env.clearAllManualEditsForGroup(group), true);
    assert.strictEqual(Object.keys(group.manualPositions).length, 0);
    assert.strictEqual(Object.keys(group.manualRotations).length, 0);
    assert.strictEqual(Object.keys(group.manualScales).length, 0);
    assert.strictEqual(Object.keys(pt.manualFrames).length, 0);
    env.undoManualEditHistory();
    assert.ok(group.manualPositions[14], "Single Ctrl+Z restores manual positions after Reset all");
    assert.strictEqual(group.manualRotations[10], 40, "Single Ctrl+Z restores manual rotation after Reset all");
    assert.deepStrictEqual(json(group.manualScales[10]), [180, 180], "Single Ctrl+Z restores manual scale after Reset all");
    console.log("  panel R/S edits, channel apply, Undo/Redo + Reset all OK");
  })();
})().then(runHostTests).catch((e) => { console.error(e); process.exit(1); });

/* ---------- 3) JSX AIPT_applyManualKeysToSelectedLayer for P/R/S channels ---------- */
async function runHostTests() {
  const INTERP = {LINEAR: 6613, BEZIER: 6612};
  function Prop(initialKeys) {
    this.keys = initialKeys.map((k) => ({time: k.time, value: Array.isArray(k.value) ? k.value.slice() : k.value, inInterp: INTERP.BEZIER, outInterp: INTERP.BEZIER}));
  }
  Object.defineProperty(Prop.prototype, "numKeys", {get() { return this.keys.length; }});
  Prop.prototype.nearestKeyIndex = function (time) {
    if (!this.keys.length) return 1;
    let best = 1, bd = Infinity;
    for (let i = 0; i < this.keys.length; i++) { const d = Math.abs(this.keys[i].time - time); if (d < bd - 1e-9) { bd = d; best = i + 1; } }
    return best;
  };
  Prop.prototype.keyTime = function (i) { return this.keys[i - 1].time; };
  Prop.prototype.valueAtTime = function (t) {
    const k = this.keys.length ? this.keys[this.nearestKeyIndex(t) - 1].value : [0, 0, 0];
    return Array.isArray(k) ? k.slice() : k;
  };
  Prop.prototype.setValueAtTime = function (t, v) {
    for (let i = 0; i < this.keys.length; i++) if (Math.abs(this.keys[i].time - t) < 1e-5) { this.keys[i].value = Array.isArray(v) ? v.slice() : v; return; }
    this.keys.push({time: t, value: Array.isArray(v) ? v.slice() : v, inInterp: INTERP.BEZIER, outInterp: INTERP.BEZIER});
    this.keys.sort((a, b) => a.time - b.time);
  };
  Prop.prototype.setInterpolationTypeAtKey = function (i, a, b) { this.keys[i - 1].inInterp = a; this.keys[i - 1].outInterp = b; };
  Prop.prototype.setValuesAtTimes = function (times, values) {
    this.keys = times.map((t, i) => ({time: t, value: Array.isArray(values[i]) ? values[i].slice() : values[i], inInterp: INTERP.BEZIER, outInterp: INTERP.BEZIER}));
  };

  const sourcePath = path.join(root, "src.mp4");
  const posProp = new Prop([{time: 0.4, value: [111, 222]}]);
  const rotProp = new Prop([{time: 0.4, value: 12}]);
  const scProp = new Prop([{time: 0.4, value: [100, 100, 250]}]);
  const propMap = {Position: posProp, Rotation: rotProp, Scale: scProp};
  const targetLayer = {
    id: 77, name: "Target Layer", selected: true, threeDLayer: true,
    property: function (name) { return {property: function (n2) { return propMap[n2]; }}; }
  };
  const sourceLayer = {
    id: 42, name: "Src", stretch: 100, startTime: 0, inPoint: 0, outPoint: 9.9, selected: false,
    source: {file: {fsName: sourcePath, exists: true}, width: 1280, height: 720, duration: 10, frameDuration: 0.04},
    sourcePointToComp: function (pt) { return [pt[0] + 10, pt[1] + 20]; },
    property: function () { return {property: function () { return {valueAtTime: () => [0, 0]}; }}; }
  };
  function CompItem() {}
  const comp = new CompItem();
  Object.assign(comp, {
    id: 555, name: "Comp", width: 1280, height: 720, duration: 10, time: 1.25, numLayers: 2,
    layersList: [sourceLayer, targetLayer], selectedLayers: [targetLayer],
    layer: function (i) { return this.layersList[i - 1]; },
    layers: {addNull: function () { throw new Error("unused"); }}
  });
  const ctx = {
    console, Math, JSON, CompItem, KeyframeInterpolationType: INTERP,
    File: function () { this.exists = false; },
    app: {project: {activeItem: comp, numItems: 1}, beginUndoGroup() {}, endUndoGroup() {}}
  };
  vm.createContext(ctx);
  vm.runInContext(jsxSource, ctx);

  const positions = [], rotation = [], scale = [], occluded = [];
  for (let f = 0; f < 25; f++) {
    positions.push([100 + f, 200 + f]);
    rotation.push(f === 10 ? 45 : f === 11 ? 46 : null);
    scale.push(f === 10 ? [140, 140] : f === 11 ? [141, 141] : null);
    occluded.push(false);
  }
  const result = {start_frame: 0, fps: 25, resolution: [1280, 720], rotation, scale, tracks: [{positions, occluded, manual: []}]};

  /* Apply Rotation + Scale on frame 10 only (time 10/25 = 0.4s — coincides with preexisting Bezier key!) */
  const out = JSON.parse(ctx.AIPT_applyManualKeysToSelectedLayer(
    JSON.stringify({layerId: 42, layerIndex: 1, sourcePath, sourceWidth: 1280, sourceHeight: 720, sourceFrameRate: 25}),
    JSON.stringify({
      result, frames: [10], rotationFrames: [10, 11], scaleFrames: [10],
      channels: {position: false, rotation: true, scale: true}, offsetX: 0, offsetY: 0
    }), "en"
  ));
  assert.strictEqual(out.ok, true, "Host apply P/R/S ok: " + out.error);
  assert.strictEqual(posProp.keys.length, 1, "Position key count unchanged when position channel off");
  assert.strictEqual(JSON.stringify(posProp.keys[0].value), "[111,222]", "Position key value untouched when position channel off");
  assert.strictEqual(posProp.keys[0].inInterp, INTERP.BEZIER, "Position Bezier untouched when off");
  assert.strictEqual(rotProp.keys.length, 2, "Rotation: 1 updated at 0.4s + 1 new at 0.44s");
  assert.strictEqual(rotProp.keys[0].value, 45);
  assert.strictEqual(rotProp.keys[0].inInterp, INTERP.LINEAR, "Written rotation key set to Linear");
  assert.strictEqual(rotProp.keys[1].value, 46);
  assert.strictEqual(scProp.keys.length, 1, "Scale: only requested frame 10 key written");
  assert.strictEqual(JSON.stringify(scProp.keys[0].value), "[140,140,250]", "Scale Z preserved from target layer");
  assert.strictEqual(scProp.keys[0].inInterp, INTERP.LINEAR);
  console.log("  host channel apply (Position off untouched, Rotation & Scale manual keys + Z preserved) OK");
}
