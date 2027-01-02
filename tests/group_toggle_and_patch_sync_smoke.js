const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
const panel = fs.readFileSync(path.join(root, "cep", "js", "panel.js"), "utf8");
const multiContext = {window: {}, Math, Object, Array, Number};
vm.createContext(multiContext);
vm.runInContext(fs.readFileSync(path.join(root, "cep", "js", "multi-track.js"), "utf8"), multiContext);
const multi = multiContext.window.AIPT_Multi;

/* 1) customTrack with zero enabled owners must never dereference allEnabled[0] */
const customTrack = {start_frame: 0, tracks: [{positions: [[10, 10], [20, 20], [30, 30]], occluded: [false, false, false]}]};
const group = {id: "g1", enabled: false, mode: "chain", customTrack};
const points = [{id: "p1", groupId: "g1", enabled: false, x: 10, y: 10, frame: 0, result: customTrack, manualFrames: {}}];
assert.strictEqual(multi.chainOwnerIntervals(group, points).length, 0, "No intervals without enabled owners");
const diagnostics = multi.collectMemberDiagnostics(group, points, 640, 360);
assert.strictEqual(typeof diagnostics, "object", "Member diagnostics returns safely when all points are disabled");
group.enabled = true;
assert.doesNotThrow(() => multi.collectMemberDiagnostics(group, points, 640, 360));

/* 2) renderPointList commits atomically: an exception cannot wipe existing cards */
function makeEl(tag) {
  const attrs = {};
  const classes = new Set();
  const el = {
    tagName: String(tag || "div").toUpperCase(), children: [], _innerHTML: "", textContent: "", className: "",
    style: {setProperty() {}, backgroundColor: "", borderColor: ""}, type: "", disabled: false, checked: false, value: "", title: "",
    get innerHTML() { return this._innerHTML; },
    set innerHTML(v) { this._innerHTML = v; if (v === "") this.children = []; },
    classList: {add(c) { classes.add(c); }, remove(c) { classes.delete(c); }, toggle(c, f) { const on = f === undefined ? !classes.has(c) : !!f; if (on) classes.add(c); else classes.delete(c); return on; }},
    appendChild(ch) { el.children.push(ch); return ch; },
    setAttribute(k, v) { attrs[k] = String(v); },
    getAttribute(k) { return attrs[k]; },
    addEventListener() {},
    closest() { return null; }
  };
  return el;
}
const oldCard = makeEl("div");
oldCard.id = "old-card";
const pointList = makeEl("div");
pointList.appendChild(oldCard);
const renderState = {
  process: null, updateProcess: null, sceneSessionActive: false, groupSelection: [], points: [],
  groups: [{id: "g1", number: 1, name: "One", color: "#3b8bff", enabled: false, mode: "chain", customTrack, transform: {position: true}}],
  activeGroupId: "g1", currentFrame: 0, adjustPointId: null, addTargetGroupId: null, expandedGroups: {}, context: {sourceWidth: 640, sourceHeight: 360}
};
let forceFailure = true;
const renderCtx = {
  state: renderState,
  elements: {
    pointList, pointLabel: makeEl(), clearPointButton: makeEl(), mergeGroupsButton: makeEl(),
    addPointModeButton: makeEl(), adjustModeButton: makeEl()
  },
  createElement: (tag, cls, text) => { const e = makeEl(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; },
  createActionButton: (text, cls) => { const e = makeEl("button"); e.textContent = text || ""; e.className = cls || ""; return e; },
  t: (key) => key,
  minFrame: () => 0,
  findGroup: (id) => renderState.groups.find((g) => g.id === id) || null,
  findPoint: () => null,
  activeGroup: () => renderState.groups[0],
  pointsForGroup: (id) => [{id: "p1", groupId: id, enabled: false, x: 10, y: 10, frame: 0, result: customTrack, manualFrames: {}}],
  pointColor: () => "#3b8bff",
  trackablePoints: () => [],
  updatePointModeHint() {},
  window: {AIPT_Multi: Object.assign({}, multi, {
    collectMemberDiagnostics() {
      if (forceFailure) throw new Error("forced diagnostic failure");
      return {};
    }
  })}
};
vm.createContext(renderCtx);
const r0 = panel.indexOf("  function renderPointList() {");
const r1 = panel.indexOf("  function updatePartialButtons()", r0);
vm.runInContext(panel.slice(r0, r1), renderCtx);
assert.throws(() => renderCtx.renderPointList(), /forced diagnostic failure/);
assert.strictEqual(pointList.children.length, 1, "Existing card list survives a failed rebuild");
assert.strictEqual(pointList.children[0], oldCard, "Old DOM is only replaced after a complete rebuild");
forceFailure = false;
renderCtx.renderPointList();
assert.strictEqual(pointList.children.length, 1, "Valid rebuild renders the object card");
assert.notStrictEqual(pointList.children[0], oldCard, "Successful rebuild commits new cards");

/* 3) Patch Current scheduling never postpones an already queued draw */
const rafCallbacks = [];
let draws = 0;
const schedState = {patchLargeOpen: true, patchCurrentScheduled: false};
const sCtx = {
  state: schedState,
  requestAnimationFrame: (fn) => { rafCallbacks.push(fn); return rafCallbacks.length; },
  setTimeout: (fn) => { rafCallbacks.push(fn); return rafCallbacks.length; },
  drawCurrentPatch: () => { draws++; }
};
vm.createContext(sCtx);
const s0 = panel.indexOf("  function scheduleCurrentPatchUpdate()");
const s1 = panel.indexOf("  function updatePatchControls()", s0);
vm.runInContext(panel.slice(s0, s1), sCtx);
sCtx.scheduleCurrentPatchUpdate();
sCtx.scheduleCurrentPatchUpdate();
sCtx.scheduleCurrentPatchUpdate();
assert.strictEqual(rafCallbacks.length, 1, "Repeated timeupdate events coalesce into one queued frame");
assert.strictEqual(draws, 0);
rafCallbacks.shift()();
assert.strictEqual(draws, 1, "Queued frame actually runs instead of being rescheduled forever");
sCtx.scheduleCurrentPatchUpdate();
assert.strictEqual(rafCallbacks.length, 1, "Next frame can be queued immediately after the draw");

console.log("Group toggle atomic render & patch sync smoke test: OK");
