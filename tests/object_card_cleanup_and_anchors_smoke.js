const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
const panel = fs.readFileSync(path.join(root, "cep", "js", "panel.js"), "utf8");

/* 1) Static cleanup checks */
const rStart = panel.indexOf("  function renderPointList() {");
const rEnd = panel.indexOf("  function updatePartialButtons()", rStart);
const renderSrc = panel.slice(rStart, rEnd);
assert.ok(!renderSrc.includes('t("jumpShort")') && !renderSrc.includes("jumpButton"), "«Кадр» jump button removed from point row");
assert.ok(!renderSrc.includes('className", "object-actions"') && !renderSrc.includes('"object-actions"'), "Bottom object-actions footer removed");
assert.ok(!renderSrc.includes("retrackObject") && !renderSrc.includes("opacityLabel"), "Retrack card button and Opacity keys checkbox removed");
assert.ok(renderSrc.includes("object-group-tools") && renderSrc.includes("group-add-point") && renderSrc.includes("group-merge-check"), "Object group tools bar classes present");
assert.ok(!renderSrc.includes("member-add-point") && !renderSrc.includes("member-merge-check"), "No per-point duplicate +Point or merge checkbox classes");
assert.ok(renderSrc.includes("setCurrentFrame(point.frame, true);"), "Row Edit jumps to anchor point frame");
assert.ok(renderSrc.includes("when-hidden-select"), "Hidden-frame mode dropdown preserved");

/* 2) Execute renderPointList with a 2-point group: +Point on rows, one merge checkbox, toggle handlers work */
function makeEl(tag, cls, text) {
  const listeners = {};
  const el = {
    tagName: String(tag || "div").toUpperCase(), className: cls || "", textContent: text || "",
    children: [], type: "", disabled: false, checked: false, value: "", title: "",
    _listeners: listeners,
    style: {setProperty() {}, backgroundColor: "", borderColor: ""},
    classList: {
      _set: new Set((cls || "").split(/\s+/).filter(Boolean)),
      toggle(c, f) { if (f === undefined ? !this._set.has(c) : f) this._set.add(c); else this._set.delete(c); },
      add(c) { this._set.add(c); }, remove(c) { this._set.delete(c); }
    },
    appendChild(ch) { this.children.push(ch); return ch; },
    setAttribute() {}, getAttribute() { return null; }, closest() { return null; },
    addEventListener(ev, fn) { (listeners[ev] || (listeners[ev] = [])).push(fn); },
    fire(ev) { (listeners[ev] || []).forEach((fn) => fn({target: el})); }
  };
  return el;
}
function findByClass(rootEl, cls, out) {
  out = out || [];
  (rootEl.children || []).forEach((c) => {
    if (c.className && c.className.split(/\s+/).indexOf(cls) !== -1) out.push(c);
    findByClass(c, cls, out);
  });
  return out;
}

const positions = Array.from({length: 40}, (_, i) => [100 + i, 200]);
const result = {start_frame: 10, tracks: [{positions, occluded: positions.map(() => false)}]};
const group = {id: "g1", name: "Obj", number: 1, color: "#3b8bff", enabled: true, mode: "chain", manualPositions: {}};
const pts = [
  {id: "p1", groupId: "g1", enabled: true, frame: 12, x: 102, y: 202, result, manualFrames: {}},
  {id: "p2", groupId: "g2".replace("2", "1"), enabled: true, frame: 30, x: 120, y: 220, result: null, manualFrames: {}}
];
const pointList = makeEl("div");
const state = {
  process: null, updateProcess: null, sceneSessionActive: false,
  groupSelection: [], groups: [group], points: pts, activeGroupId: "g1", currentFrame: 12,
  adjustPointId: null, addTargetGroupId: null, expandedGroups: {}, context: {sourceWidth: 640, sourceHeight: 360}
};
const toggles = [];
const seeks = [];
const adjustCalls = [];
const env = {
  state,
  elements: {pointList, pointLabel: makeEl(), clearPointButton: makeEl(), mergeGroupsButton: makeEl(), addPointModeButton: makeEl(), adjustModeButton: makeEl()},
  createElement: (tag, cls, text) => makeEl(tag, cls, text),
  createActionButton: (text, cls, onClick, title) => {
    const b = makeEl("button", cls, text);
    b.title = title || "";
    if (onClick) b.addEventListener("click", onClick);
    return b;
  },
  t: (k) => k,
  findGroup: (id) => (id === "g1" ? group : null),
  findPoint: (id) => pts.find((p) => p.id === id) || null,
  activeGroup: () => group,
  pointsForGroup: (gid) => pts.filter((p) => p.groupId === gid),
  minFrame: () => 0,
  pointColor: () => "#3b8bff", trackablePoints: () => [], updatePointModeHint() {},
  toggleAddTargetGroup: (gid) => { toggles.push(gid); state.addTargetGroupId = gid; },
  setCurrentFrame: (f, pause) => { seeks.push(f); state.currentFrame = f; },
  toggleAdjustMode: (gid, pid) => { adjustCalls.push([gid, pid]); state.adjustPointId = pid; },
  updateButtons: () => { env.__buttonsUpdated = (env.__buttonsUpdated || 0) + 1; },
  renderOverlayObjectPathToggles() {}, scheduleSessionSave() {},
  updatePointDisplay() {}, drawOverlay() {},
  window: {AIPT_Multi: {
    collectMemberDiagnostics: () => ({}), buildGroupResult: () => result, chainOwnerIntervals: () => []
  }},
  syncCardSelectionClasses() {}
};
vm.createContext(env);
vm.runInContext(renderSrc, env);
env.renderPointList();

const card = pointList.children[0];
assert.strictEqual(findByClass(card, "object-actions").length, 0, "No bottom action footer rendered");
assert.strictEqual(findByClass(card, "opacity-key-label").length, 0, "No opacity checkbox rendered");
assert.strictEqual(findByClass(card, "when-hidden-select").length, 1, "Hidden mode dropdown rendered once");
assert.strictEqual(findByClass(card, "group-tools-bar").length, 0);
const bars = findByClass(card, "object-group-tools");
assert.strictEqual(bars.length, 1, "Exactly one group-level tools bar per card");
const addBtns = findByClass(bars[0], "group-add-point");
assert.strictEqual(addBtns.length, 1, "Only ONE +Point button per object, not duplicated per point");
assert.strictEqual(findByClass(card, "member-add-point").length, 0, "No +Point buttons on point rows");
const mergeChecks = findByClass(bars[0], "group-merge-check");
assert.strictEqual(mergeChecks.length, 1, "Merge checkbox lives in the group tools bar once per object");

// Group tools bar sits directly before members list and is NOT inside hidden object-actions
const barIdx = card.children.indexOf(bars[0]);
const membersIdx = card.children.findIndex((ch) => ch.className === "object-members");
assert.ok(barIdx >= 0 && membersIdx === barIdx + 1, "Group tools bar is placed directly above point rows");

// Merge checkbox works
const mergeInput = mergeChecks[0].children[0];
mergeInput.checked = true;
mergeInput.fire("change");
assert.deepStrictEqual(JSON.parse(JSON.stringify(state.groupSelection)), ["g1"], "Merge checkbox adds group to selection");

// +Point button works from group bar
addBtns[0].fire("click");
assert.deepStrictEqual(toggles, ["g1"], "+Point in group bar activates add-to-group for this object");

// Row Edit jumps to anchor frame before entering adjust mode:
// p2 is at frame 30, currentFrame is 20 -> clicking Edit on row 2 seeks to 30 then starts adjust on p2
state.currentFrame = 20;
state.addTargetGroupId = null;
state.adjustPointId = null;
const rows = findByClass(card, "object-member");
const row2EditBtns = findByClass(rows[1], "member-action").filter((b) => b.textContent === "adjustPointAction");
assert.strictEqual(row2EditBtns.length, 1, "Point row still has its own Edit button");
row2EditBtns[0].fire("click");
assert.deepStrictEqual(seeks, [30], "Row Edit seeks to the anchor's frame 30 before editing");
assert.deepStrictEqual(JSON.parse(JSON.stringify(adjustCalls[0])), ["g1", "p2"], "Adjust mode targets exact point p2");
assert.strictEqual(state.currentFrame, 30, "Current frame moved to anchor frame 30");

// Clicking Edit again exits adjust mode without jumping away from current frame
state.currentFrame = 35;
row2EditBtns[0].fire("click");
assert.strictEqual(state.currentFrame, 35, "Exiting Edit mode stays on current frame (no jump)");
assert.strictEqual(state.adjustPointId, null, "Second Edit click exits adjust mode");

/* 3) Graph marks real manual edits gold, never pinned anchor frames */
const gPositions = [], gOcc = [];
for (let i = 0; i < 60; i++) { gPositions.push([100 + i * 2, 200]); gOcc.push(false); }
// Anchor point at frame 10: chain sets manual=true at anchor internally
const anchorPoint = {id: "ap1", groupId: "ag1", enabled: true, frame: 10, x: 100, y: 200, manualFrames: {},
  result: {start_frame: 10, tracks: [{positions: gPositions, occluded: gOcc}]}};
const chainGroup = {id: "ag1", enabled: true, mode: "chain", color: "#3b8bff", manualPositions: {}, sceneCuts: []};

const mtCtx = {window: {}};
vm.runInNewContext(fs.readFileSync(path.join(root, "cep", "js", "multi-track.js"), "utf8"), mtCtx);
const M = mtCtx.window.AIPT_Multi;
const built = M.buildGroupResult(chainGroup, [anchorPoint]);
assert.strictEqual(built.tracks[0].manual[0], true, "Precondition: chain result marks anchor index 0 as manual=true internally");

const sStart = panel.indexOf("  function drawPatchDiagGraph(");
const sEnd = panel.indexOf("  function refreshPatchDiagGraph()", sStart);
function renderGraphOps(manualPos) {
  const ops = {fills: []};
  chainGroup.manualPositions = manualPos;
  const ctx2d = {
    fillStyle: "", strokeStyle: "", lineWidth: 1, font: "",
    setTransform() {}, clearRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, fillText() {},
    fillRect() { ops.fills.push(this.fillStyle); }
  };
  const gEnv = {
    state: {context: {sourceWidth: 1280, sourceHeight: 720}, currentFrame: 20, patchLargeOpen: true, points: [anchorPoint], groups: [chainGroup]},
    window: {devicePixelRatio: 1, AIPT_Multi: M},
    activeGroup: () => chainGroup,
    pointsForGroup: () => [anchorPoint],
    minFrame: () => 10, maxFrame: () => 69,
    clamp: (v, a, b) => Math.max(a, Math.min(b, v)), isFinite, Math, Number, String,
    t: (k) => k
  };
  vm.createContext(gEnv);
  vm.runInContext(panel.slice(sStart, sEnd), gEnv);
  const canvas = {width: 0, height: 0, clientWidth: 400, getContext: () => ctx2d};
  gEnv.drawPatchDiagGraph(canvas);
  return ops.fills;
}

const anchorOnlyFills = renderGraphOps({});
assert.ok(!anchorOnlyFills.includes("#ffd166"), "Anchor frame is NOT painted as gold manual edit");
assert.ok(anchorOnlyFills.includes("#3b8bff"), "Anchor tick drawn in group color");
const realManualFills = renderGraphOps({40: [200, 210]});
assert.ok(realManualFills.includes("#ffd166"), "Real manual edit frame IS painted gold");


// Label switches to finishAdjust when this point is being adjusted
state.adjustPointId = "p2";
env.renderPointList();
const cardActive = pointList.children[pointList.children.length - 1];
const row2ActiveBtns = findByClass(cardActive, "object-member")[1];
const finishBtns = findByClass(row2ActiveBtns, "member-action").filter((b) => b.textContent === "finishAdjust");
assert.strictEqual(finishBtns.length, 1, "Active point row button text switches to finishAdjust («Закончить правку»)");
assert.ok(finishBtns[0].className.indexOf("is-active") !== -1, "Active finish button carries is-active green style class");
const row1Btns = findByClass(cardActive, "object-member")[0];
const row1Edit = findByClass(row1Btns, "member-action").filter((b) => b.textContent === "adjustPointAction");
assert.strictEqual(row1Edit.length, 1, "Other point rows still show «Правка»");

console.log("Object card cleanup & anchor-vs-manual graph smoke test: OK");
