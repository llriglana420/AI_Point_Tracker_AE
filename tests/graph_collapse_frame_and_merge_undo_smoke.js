const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
const panel = fs.readFileSync(path.join(root, "cep", "js", "panel.js"), "utf8");
const bigViewSrc = fs.readFileSync(path.join(root, "cep", "js", "patch-big-view.js"), "utf8");
const css = fs.readFileSync(path.join(root, "cep", "css", "panel.css"), "utf8");

/* 1) Static frame-number consistency checks (all user-facing numbers are relative to trim start) */
assert.ok(!panel.includes('setMessage("manualPointAdjusted", "success", {frame: state.currentFrame});'), "manualPointAdjusted no longer uses absolute source frame");
assert.ok(panel.includes('setMessage("manualPointAdjusted", "success", {frame: state.currentFrame - minFrame()});'), "manualPointAdjusted uses relative frame");
assert.ok(panel.includes('setMessage("manualEditRemovedToModel", "success", {frame: f - minFrame()});'), "manualEditRemovedToModel uses relative frame");
assert.ok(panel.includes('setMessage("pointAdded", "", {frame: frame - minFrame()});'), "pointAdded uses relative frame");
assert.ok(panel.includes("frame: point.frame - minFrame(), x: point.x.toFixed(0)"), "Point row F {frame} uses relative frame");
assert.ok(panel.includes("frame: frame - minFrame(), anchors: anchorsAt"), "Diagnostics hover tooltip uses relative frame");
assert.ok(css.includes(".patch-diag-graph-canvas[hidden] { display: none; }"), "CSS keeps hidden graph canvas display:none");

/* 2) Graph collapse toggle in patch-big-view (default expanded, persisted) */
function makeNode(tag) {
  const h = {};
  const set = new Set();
  return {
    tag, value: "", textContent: "", innerHTML: "", hidden: false, disabled: false, height: 112, width: 400,
    style: {}, children: [], attrs: {}, _h: h,
    classList: {
      toggle(n, v) { if (v === undefined ? !set.has(n) : v) set.add(n); else set.delete(n); },
      contains(n) { return set.has(n); }
    },
    appendChild(c) { this.children.push(c); return c; },
    addEventListener(ev, fn) { (h[ev] || (h[ev] = [])).push(fn); },
    emit(ev, obj) { (h[ev] || []).forEach((fn) => fn(Object.assign({preventDefault() {}}, obj || {}))); },
    blur() {}, setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return this.attrs[k] || null; },
    getContext() { return null; }, getBoundingClientRect() { return {left: 0, width: 434}; }
  };
}
function makeContainer() {
  const container = makeNode("div");
  let roles = {};
  Object.defineProperty(container, "innerHTML", {
    get() { return ""; },
    set(html) {
      roles = {};
      const re = /<(\w+)([^>]*?)data-role="([^"]+)"([^>]*)>/g;
      let m;
      while ((m = re.exec(html)) !== null) roles[m[3]] = makeNode(m[1]);
    }
  });
  container.querySelector = (sel) => {
    const m = sel.match(/\[data-role="([^"]+)"\]/);
    return m ? roles[m[1]] : null;
  };
  container.querySelectorAll = (sel) => sel === "[data-patch-big-mode]" ? [0, 1, 2].map((i) => {
    const b = makeNode("button"); b.getAttribute = () => ["side", "overlay", "diff"][i]; return b;
  }) : [];
  return {container, roles: () => roles};
}

const store = {};
const localStorageMock = {getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }};
const bigCtx = {
  window: {}, localStorage: localStorageMock,
  document: {createElement: (tag) => makeNode(tag)},
  Math
};
vm.createContext(bigCtx);
vm.runInContext(bigViewSrc, bigCtx);

let visCalls = [];
const a = makeContainer();
bigCtx.window.AIPT_PatchBigView.mount(a.container, "t1", {onDiagGraphVisibility: (open) => visCalls.push(open)});
assert.strictEqual(a.roles().diagGraphCanvas.hidden, false, "Diagnostics graph expanded by default");
assert.strictEqual(a.roles().diagGraphToggle.attrs["aria-expanded"], "true");
assert.strictEqual(a.roles().diagGraphCaret.textContent, "▾");

a.roles().diagGraphToggle.emit("click");
assert.strictEqual(a.roles().diagGraphCanvas.hidden, true, "Click collapses graph canvas");
assert.strictEqual(a.roles().diagGraphCaret.textContent, "▸");
assert.strictEqual(store["aipt.patchDiagGraphCollapsed"], "1");
assert.deepStrictEqual(visCalls, [false], "Visibility handler notified on collapse");

// Second mount with same storage remembers collapsed state
const b = makeContainer();
bigCtx.window.AIPT_PatchBigView.mount(b.container, "t2", {});
assert.strictEqual(b.roles().diagGraphCanvas.hidden, true, "Collapsed state persisted for next open");
b.roles().diagGraphToggle.emit("click");
assert.strictEqual(b.roles().diagGraphCanvas.hidden, false, "Click expands graph again");

/* 3) Merge undo/redo interleaved with manual position edits */
const sStart = panel.indexOf("  /* Manual edit removal (back to model)");
const sEnd = panel.indexOf("  /* Unified diagnostic timeline */", sStart);
const mStart = panel.indexOf("  function mergeSelectedGroups() {");
const mEnd = panel.indexOf("  function effectiveTwoPointIds(", mStart);
assert.ok(sStart > 0 && sEnd > sStart && mStart > 0 && mEnd > mStart);

const g1 = {id: "g1", name: "A", enabled: true, mode: "chain", manualPositions: {}, color: "#111"};
const g2 = {id: "g2", name: "B", enabled: true, mode: "chain", manualPositions: {}, color: "#222"};
const g3 = {id: "g3", name: "C", enabled: true, mode: "chain", manualPositions: {}, color: "#333"};
const p1 = {id: "p1", groupId: "g1", enabled: true, x: 100, y: 200, frame: 55, manualFrames: {}};
const p2 = {id: "p2", groupId: "g2", enabled: true, x: 150, y: 220, frame: 60, manualFrames: {}};
const p3 = {id: "p3", groupId: "g3", enabled: true, x: 300, y: 250, frame: 55, manualFrames: {}};

const state = {
  context: {sourceWidth: 1280, sourceHeight: 720}, currentFrame: 60, activeGroupId: "g1",
  groupSelection: ["g1", "g2"], groups: [g1, g2, g3], points: [p1, p2, p3], process: null
};
const env = {
  state, window: {AIPT_Multi: {positionIndex: () => 0}},
  Math, Number, String, Boolean, Object, Array, JSON, Date, isFinite,
  clamp: (v, a, b) => Math.max(a, Math.min(b, v)), minFrame: () => 50, maxFrame: () => 125,
  findGroup: (id) => state.groups.find((g) => g.id === id) || null,
  pointsForGroup: (gid) => state.points.filter((p) => p.groupId === gid),
  activeGroup: () => state.groups.find((g) => g.id === state.activeGroupId) || null,
  setMessage() {}, updateTimeUI() {}, updatePointDisplay() {}, updateButtons() {}, drawOverlay() {},
  drawCurrentPatch() {}, updatePatchControls() {}, scheduleSessionSave() {},
  patchCachePlayer: {active: false}, pushPatchManualUndo() {}
};
vm.createContext(env);
vm.runInContext(panel.slice(sStart, sEnd) + "\n" + panel.slice(mStart, mEnd), env);

// Merge g1+g2 -> 2 groups, p2 moves into g1
env.mergeSelectedGroups();
assert.strictEqual(state.groups.length, 2, "Two groups remain after merging g1+g2");
assert.strictEqual(p2.groupId, "g1", "p2 moved to merged target group g1");
assert.deepStrictEqual(JSON.parse(JSON.stringify(state.groupSelection)), ["g1"]);

// Undo merge -> 3 groups restored with exact point assignments and colors
assert.strictEqual(env.undoManualEditHistory(), true, "Ctrl+Z undoes merge");
assert.strictEqual(state.groups.length, 3, "Undo restores all three groups");
assert.strictEqual(state.points.find((p) => p.id === "p2").groupId, "g2", "Undo restores p2 to original group g2");
assert.ok(state.groups.some((g) => g.id === "g2" && g.color === "#222"), "Merged-away group restored with its color");
assert.deepStrictEqual(JSON.parse(JSON.stringify(state.groupSelection)), ["g1", "g2"], "Undo restores selection");

// Redo merge -> merged again
assert.strictEqual(env.redoManualEditHistory(), true);
assert.strictEqual(state.groups.length, 2, "Redo re-applies merge");

// Chronology: merge -> manual edit -> undo (edit only) -> undo (merge) -> redo (merge) -> redo (edit)
env.pushStructureUndoSnapshot ? null : null;
// Make sure another merge happens on fresh selection
state.groupSelection = ["g3"];
state.groupSelection.push("g1");
env.mergeSelectedGroups(); // merges g1,g3 into g1
assert.strictEqual(state.groups.length, 1);
// Manual edit on merged group
state.points[0].x = 999;
env.pushManualEditHistory(0);
state.points[0].x = 555;

assert.strictEqual(env.undoManualEditHistory(), true);
assert.strictEqual(state.points[0].x, 999, "First undo reverts the later manual edit, keeping merge");
assert.strictEqual(state.groups.length, 1, "Merge still intact after first undo");

assert.strictEqual(env.undoManualEditHistory(), true);
assert.strictEqual(state.groups.length, 2, "Second undo reverts the second merge (back to 2 groups from first merge)");
assert.strictEqual(state.points.find((p) => p.id === "p3").groupId, "g3", "g3 point restored to g3");
assert.strictEqual(state.points[0].x, 100, "Pre-merge point position intact");

assert.strictEqual(env.redoManualEditHistory(), true);
assert.strictEqual(state.groups.length, 1, "First redo re-applies merge");
assert.strictEqual(env.redoManualEditHistory(), true);
assert.strictEqual(state.points[0].x, 555, "Second redo re-applies manual edit on merged group");

console.log("Graph collapse, unified frame numbering & merge undo smoke test: OK");
