const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
const multiCtx = {window: {}};
vm.runInNewContext(fs.readFileSync(path.join(root, "cep", "js", "multi-track.js"), "utf8"), multiCtx);
const M = multiCtx.window.AIPT_Multi;
const panel = fs.readFileSync(path.join(root, "cep", "js", "panel.js"), "utf8");
const host = fs.readFileSync(path.join(root, "cep", "jsx", "hostscript.jsx"), "utf8");

function pointResult(start, positions, occluded) {
  return {start_frame: start, fps: 25, resolution: [1280, 720], tracks: [{point: 0, positions, occluded}]};
}

/* 1) "model" mode keeps raw model positions at occluded frames and leaves occluded flags for Opacity */
const positions = [], occluded = [];
for (let f = 0; f < 30; f++) {
  // Curved sinusoidal path
  positions.push([200 + f * 12, 300 - Math.sin(f / 4) * 40]);
  occluded.push(f >= 8 && f <= 18);
}
const p = {id: "p1", groupId: "g1", enabled: true, color: "#3B82F6", x: positions[0][0], y: positions[0][1], frame: 0, result: pointResult(0, positions, occluded), manualFrames: {}};
const group = {id: "g1", enabled: true, mode: "chain", whenHidden: "model"};
const modelRes = M.buildGroupResult(group, [p]);
assert.strictEqual(modelRes.tracks[0].positions[12][1], positions[12][1], "model mode keeps exact model Y on occluded frame");
assert.strictEqual(modelRes.tracks[0].positions[12][0], positions[12][0], "model mode keeps exact model X on occluded frame");
assert.strictEqual(modelRes.tracks[0].occluded[12], true, "model mode preserves occluded flag for Opacity keys and diagnostics");
assert.ok(panel.includes('["model", t("hiddenModel")]'), "Dropdown exposes model option");
assert.ok(!panel.includes('t("hiddenHold")') && !panel.includes('["hold",'), "Hold mode removed from dropdown and UI");
const i18nSrc = fs.readFileSync(path.join(root, "cep", "js", "i18n.js"), "utf8");
assert.ok(i18nSrc.includes('hiddenModel: "По модели (авто)"'), "Russian label is По модели (авто)");
assert.ok(i18nSrc.includes('hiddenModel: "By model (auto)"'), "English label is By model (auto)");
assert.ok(!i18nSrc.includes("hiddenHold:"), "hiddenHold key removed from i18n");
const gDefault = {id: "g1", enabled: true, mode: "chain"};
const defaultRes = M.buildGroupResult(gDefault, [p]);
assert.strictEqual(defaultRes.tracks[0].positions[12][1], positions[12][1], "Default whenHidden (model) keeps raw model positions on occluded frames");
const gLegacyHold = {id: "g1", enabled: true, mode: "chain", whenHidden: "hold"};
const legacyHoldRes = M.buildGroupResult(gLegacyHold, [p]);
assert.strictEqual(legacyHoldRes.tracks[0].positions[12][1], positions[12][1], "Legacy hold falls back to model positions safely");
assert.ok(panel.includes('group.whenHidden === "skip" || group.whenHidden === "interpolate" || group.whenHidden === "model") ? group.whenHidden : "model"'), "Dropdown normalizes legacy hold/undefined to model");
assert.ok(panel.includes('props.hiddenMode = group.whenHidden || "model";'), "Null payload defaults hiddenMode to model");
assert.ok(host.includes('if (isOccluded && hiddenMode === "skip")'), "hostscript skips keys ONLY for skip mode, so model/interpolate/hold get keys on hidden frames");

/* 2) "interpolate" mode uses smooth curve instead of straight linear chords on curved motion */
const arcPos = [], arcOcc = [];
for (let f = 0; f <= 24; f++) {
  // Quarter circle arc: x = cos(theta)*R, y = -sin(theta)*R
  const th = (f / 24) * (Math.PI / 2);
  arcPos.push([500 + Math.cos(th) * 100, 400 - Math.sin(th) * 100]);
  arcOcc.push(f >= 3 && f <= 21); // only f=0,1,2 and f=22,23,24 visible -> long occluded arc gap
}
const gp = {id: "p2", groupId: "g2", enabled: true, color: "#3B82F6", x: arcPos[0][0], y: arcPos[0][1], frame: 0, result: pointResult(0, arcPos, arcOcc), manualFrames: {}};
const gInter = {id: "g2", enabled: true, mode: "chain", whenHidden: "interpolate"};
const interpRes = M.buildGroupResult(gInter, [gp]);
assert.deepStrictEqual(JSON.parse(JSON.stringify(interpRes.tracks[0].positions[0])), arcPos[0], "Visible anchor frame 0 unchanged");
assert.deepStrictEqual(JSON.parse(JSON.stringify(interpRes.tracks[0].positions[2])), arcPos[2], "Visible anchor frame 2 unchanged");
const mid = interpRes.tracks[0].positions[12];
const linearMidY = (arcPos[2][1] + arcPos[22][1]) / 2;
const trueMidY = arcPos[12][1];
assert.ok(Math.abs(mid[1] - trueMidY) < Math.abs(linearMidY - trueMidY) * 0.5,
  `Smooth interpolation follows arc curvature better than linear chord (spline err=${Math.abs(mid[1] - trueMidY).toFixed(2)} vs linear err=${Math.abs(linearMidY - trueMidY).toFixed(2)})`);

/* 3) drawOverlayTrack connects through hidden positions in model/interpolate modes and always draws current marker */
const sStart = panel.indexOf("  function drawCircle(");
const sEnd = panel.indexOf("  function drawQueryCrosshair(", sStart);
assert.ok(sStart > 0 && sEnd > sStart);

function runDraw(hiddenMode, currentFrame) {
  const lineSegs = [], texts = [], circles = [], strokeColors = [], fillColors = [];
  let dashCalls = 0;
  const ctx2d = {
    strokeStyle: "", fillStyle: "", globalAlpha: 1, lineWidth: 1, lineCap: "round", lineJoin: "round", font: "",
    beginPath() {}, moveTo(x, y) { this._mx = x; this._my = y; },
    lineTo(x, y) { lineSegs.push({from: [this._mx, this._my], to: [x, y], alpha: this.globalAlpha, color: this.strokeStyle}); },
    arc(x, y, r) { circles.push({x, y, r, alpha: this.globalAlpha}); },
    clearRect() {}, fill() { fillColors.push(this.fillStyle); }, stroke() { strokeColors.push(this.strokeStyle); },
    fillText(t, x, y) { texts.push({t, x, y}); }, strokeText() {},
    setLineDash(arr) { if (arr && arr.length) dashCalls++; }
  };
  const canvas = {width: 1280, height: 720, getContext: () => ctx2d};
  const vmCtx = {
    Math, window: {AIPT_Multi: M},
    state: {currentFrame, context: {sourceWidth: 1280, sourceHeight: 720}},
    MANUAL_COLOR: "#ffd166", OCCLUDED_COLOR: "#ff5964", JUMP_COLOR: "#ff9f43",
    elements: {overlay: canvas},
    drawCircle(x, y, color, r) { ctx2d.arc(x, y, r); }
  };
  // Use real drawCircle from slice, don't override
  delete vmCtx.drawCircle;
  vm.createContext(vmCtx);
  vm.runInContext(panel.slice(sStart, sEnd), vmCtx);
  // Simple 5-frame result with frame 2 occluded, currentFrame = 2
  const pos = [[10, 10], [20, 20], [30, 15], [40, 5], [50, 0]];
  const occ = [false, false, true, false, false];
  const res = {start_frame: 0, tracks: [{positions: pos, occluded: occ}]};
  vmCtx.drawOverlayTrack(res, null, "#3B82F6", true, "1", 1280, 14, null, hiddenMode);
  return {lineSegs, texts, circles, dashCalls, strokeColors, fillColors};
}

const drawModel = runDraw("model", 2);
assert.strictEqual(drawModel.lineSegs.length, 4, "model mode draws all 4 connecting line segments including across hidden frames");
assert.ok(drawModel.texts.some((t) => t.t === "1"), "Current frame label drawn even on occluded frame");

const drawSkip = runDraw("skip", 2);
assert.strictEqual(drawSkip.lineSegs.length, 4, "skip mode draws faint bridge segments across gaps too so curve is visible");
assert.ok(drawSkip.dashCalls >= 1, "skip mode marks bridges with dashed style");
assert.ok(drawSkip.texts.some((t) => t.t === "1"), "Current marker never disappears on hidden frame");
assert.ok(drawModel.lineSegs.some((s) => s.color === "#ff5964"), "model mode draws occluded segment in coral OCCLUDED_COLOR dashed style");
assert.ok(drawModel.lineSegs.some((s) => s.color === "#3B82F6"), "model mode keeps visible segments in group color");
assert.ok(drawModel.fillColors[0] === "#ff5964", "Current frame marker on occluded frame uses coral color");
const drawModelVis = runDraw("model", 0);
assert.ok(drawModelVis.fillColors[0] === "#3B82F6", "Current frame marker on visible frame uses group color");

/* 4) Chain anchor rings only drawn on their anchor frame (static guard) */
const chainRingIdx = panel.indexOf("context.arc(point.x, point.y, Math.max(5, width / 230)");
const guardIdx = panel.lastIndexOf("if (!chainResult || state.currentFrame === point.frame)", chainRingIdx);
assert.ok(guardIdx > 0 && chainRingIdx - guardIdx < 200, "Chain anchor ring is inside anchor-frame-only guard");

console.log("When-hidden model mode & overlay smoke test: OK");
