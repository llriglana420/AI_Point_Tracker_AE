const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
const panel = fs.readFileSync(path.join(root, "cep", "js", "panel.js"), "utf8");
const app = fs.readFileSync(path.join(root, "ui", "app.jsx"), "utf8");
const css = fs.readFileSync(path.join(root, "cep", "css", "panel.css"), "utf8");

/* 1) Markup & CSS contracts */
const creditsButtonIdx = app.indexOf('id="creditsButton"');
assert.ok(creditsButtonIdx > app.indexOf("function SettingsModal()") && creditsButtonIdx < app.indexOf("function CreditsModal()"), "Compact credits trigger lives inside settings, not header");
for (const id of ["settingsGearButton", "gearUpdateDot", "creditsButton", "creditsModalClose", "tabPointsButton", "tabGraphButton", "trajectoryGraphPanel", "trajectoryCanvas", "graphEditButton"]) {
  assert.strictEqual((app.match(new RegExp(`id="${id}"`, "g")) || []).length, 1, `ID ${id} must appear once in app.jsx`);
}
assert.ok(!app.includes("uiModeSimpleButton") && !app.includes('className="ui-mode-switch"'), "Simple/Advanced switch removed");
assert.ok(!css.includes("body.ui-simple"), "body.ui-simple rules removed");
assert.ok(css.includes(".object-card:not(.is-expanded) .object-mode-row"), "Collapsed card hides mode settings via CSS");
assert.ok(css.includes(".object-card:not(.is-expanded) .member-coordinates"), "Collapsed card hides coordinates (revealed on expand)");
assert.ok(css.includes("body.settings-open #settingsModal"), "Settings modal opens as overlay via body class");
assert.ok(css.includes("body.graph-tab-active #pointList"), "Graph tab hides point list via CSS");
const actionRulesCss = (css.match(/[^{}]*\.actions\s*\{[^}]*\}/g) || []).join("\n");
assert.ok(!actionRulesCss.includes("position: fixed"), "Action bar uses no position:fixed");

/* Lightweight mock DOM for executing renderPointList and graph functions */
function makeElement(tag) {
  const listeners = {};
  const classes = new Set();
  const el = {
    tagName: String(tag || "div").toUpperCase(),
    children: [], style: {setProperty() {}, backgroundColor: "", borderColor: ""},
    textContent: "", _innerHTML: "", disabled: false, hidden: false, title: "", type: "",
    get innerHTML() { return this._innerHTML; },
    set innerHTML(v) { this._innerHTML = v; if (v === "") this.children = []; },
    classList: {
      add(c) { classes.add(c); },
      remove(c) { classes.delete(c); },
      toggle(c, force) { const on = force === undefined ? !classes.has(c) : !!force; if (on) classes.add(c); else classes.delete(c); return on; },
      contains(c) { return classes.has(c); }
    },
    get className() { return Array.from(classes).join(" "); },
    set className(v) { classes.clear(); String(v || "").split(/\s+/).filter(Boolean).forEach((c) => classes.add(c)); },
    appendChild(child) { this.children.push(child); return child; },
    setAttribute() {}, removeAttribute() {},
    addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
    fire(type, event = {target: el}) { (listeners[type] || []).forEach((fn) => fn(Object.assign({stopPropagation() {}, preventDefault() {}}, event))); },
    closest() { return null; }
  };
  return el;
}

function findAllByClass(rootEl, cls) {
  const out = [];
  for (const ch of rootEl.children || []) {
    if (ch.classList && ch.classList.contains(cls)) out.push(ch);
    out.push(...findAllByClass(ch, cls));
  }
  return out;
}

const ctx = vm.createContext({
  console, Math, Object, Array, String, Number, isFinite, JSON, localStorage: {getItem: () => null, setItem() {}},
  document: {body: makeElement("body"), createElement: (tag) => makeElement(tag)},
  window: {AIPT_Multi: {
    positionIndex: (res, abs) => Math.round(abs) - res.start_frame,
    buildGroupResult: (group) => group.customTrack || null,
    chainOwnerIntervals: () => [],
    collectMemberDiagnostics: () => ({}),
    isJumpAt: () => false
  }},
  state: {
    context: {sourceWidth: 1920, sourceHeight: 1080, sourceFrameRate: 25},
    currentFrame: 10, minFrame: 0,
    points: [], groups: [], groupSelection: [], expandedGroups: {},
    activeGroupId: "g1", addTargetGroupId: null, adjustPointId: null, graphPointId: null,
    process: null, updateProcess: null, sceneSessionActive: false
  },
  elements: {
    pointList: makeElement("div"), pointLabel: makeElement("strong"), clearPointButton: makeElement("button"), mergeGroupsButton: makeElement("button"),
    addPointModeButton: makeElement("button"), adjustModeButton: makeElement("button")
  },
  t: (key, params) => params && params.count !== undefined ? `${key}:${params.count}` : key,
  createElement: (tag, cls, text) => { const e = makeElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; },
  createActionButton: (text, cls, handler, title) => {
    const b = makeElement("button"); b.textContent = text; b.className = cls; if (title) b.title = title;
    b.addEventListener("click", (ev) => { ev.stopPropagation(); handler(); });
    return b;
  },
  findGroup: (id) => ctx.state.groups.find((g) => g.id === id) || null,
  findPoint: (id) => ctx.state.points.find((p) => p.id === id) || null,
  pointsForGroup: (id) => ctx.state.points.filter((p) => p.groupId === id),
  activeGroup: () => ctx.state.groups.find((g) => g.id === ctx.state.activeGroupId) || null,
  trackablePoints: () => ctx.state.points,
  TRACK_COLORS: ["#ff0000", "#00ff00", "#0000ff"],
  colorLabel: () => 1,
  pointColor: (p, g) => p.color || (g && g.color) || "#ffffff",
  updatePointModeHint() {}, updatePartialButtons() {}, updateSmoothButtons() {},
  updatePointDisplay: () => {}, updateButtons() {}, drawOverlay: () => {},
  setCurrentFrame() {}, minFrame: () => 0, maxFrame: () => 40, clamp: (v, a, b) => Math.max(a, Math.min(b, v)),
  deleteGroup() {}, deletePoint() {}, runTracking() {}
});
vm.createContext(ctx);

// Stub renderPointList to refresh DOM synchronously so click tests see re-rendered list
const rStart = panel.indexOf("  function effectiveTwoPointIds(");
const rEnd = panel.indexOf("  function updatePartialButtons()", rStart);
assert.ok(rStart > 0 && rEnd > rStart);
vm.runInContext(panel.slice(rStart, rEnd), ctx);
const origRender = ctx.renderPointList;
ctx.renderPointList = function () { origRender(); };
ctx.updatePointDisplay = function () { origRender(); };

// Load modal & panel-tab functions block (toggleSettingsPanel ... drawTrajectoryGraph)
const wStart = panel.indexOf("  function toggleSettingsPanel(forceOpen) {");
const wEnd = panel.indexOf("  function pointDisplayPosition(", wStart);
assert.ok(wStart > 0 && wEnd > wStart);
// drawOverlay inside startGraphPointEdit is stubbed above; load block
vm.runInContext(panel.slice(wStart, wEnd), ctx);
ctx.toggleSettingsPanel(true);
assert.strictEqual(ctx.document.body.classList.contains("settings-open"), true, "Settings modal applies body.settings-open");
ctx.toggleSettingsPanel(false);
assert.strictEqual(ctx.document.body.classList.contains("settings-open"), false, "Settings modal closes cleanly");

// Build 3 groups: 1 single point, 1 twoPoint (P1, P2), 1 multi-point group (3 points)
ctx.state.groups = [
  {id: "g1", name: "Obj1", color: "#f00", enabled: true, mode: "chain", number: 1},
  {id: "g2", name: "Obj2", color: "#0f0", enabled: true, mode: "twoPoint", point1Id: "p2", point2Id: "p3", transform: {position: true}, number: 2},
  {id: "g3", name: "Obj3", color: "#00f", enabled: true, mode: "chain", number: 3}
];
ctx.state.points = [
  {id: "p1", groupId: "g1", x: 10, y: 20, frame: 0, enabled: true, manualFrames: {}},
  {id: "p2", groupId: "g2", x: 30, y: 40, frame: 0, enabled: true, manualFrames: {}},
  {id: "p3", groupId: "g2", x: 50, y: 60, frame: 0, enabled: true, manualFrames: {}},
  {id: "p4", groupId: "g3", x: 70, y: 80, frame: 0, enabled: true, manualFrames: {}},
  {id: "p5", groupId: "g3", x: 90, y: 100, frame: 0, enabled: true, manualFrames: {}},
  {id: "p6", groupId: "g3", x: 110, y: 120, frame: 0, enabled: true, manualFrames: {}}
];
ctx.state.expandedGroups = {};
origRender();

// Each group card has expand button and member rows with Edit button (member-action with text adjustPointAction)
const cards = ctx.elements.pointList.children;
assert.strictEqual(cards.length, 3, "Three group cards rendered");
cards.forEach((card) => {
  const expanders = findAllByClass(card, "object-expand-toggle");
  assert.strictEqual(expanders.length, 1, "Every card has expand toggle");
  assert.ok(!card.classList.contains("is-expanded"), "Cards collapsed by default in Simple");
});

// Test Edit button for P2 (not P1) inside P1+P2 group card
let adjustedArgs = [];
ctx.toggleAdjustMode = (groupId, pointId) => { adjustedArgs.push([groupId, pointId]); ctx.state.adjustPointId = pointId; ctx.state.activeGroupId = groupId; };
const g2Card = cards[1];
const memberRows = findAllByClass(g2Card, "object-member");
assert.strictEqual(memberRows.length, 2, "TwoPoint group shows two member rows");
const p2RowButtons = findAllByClass(memberRows[1], "member-action").filter((b) => b.textContent === "adjustPointAction");
assert.strictEqual(p2RowButtons.length, 1, "P2 member row has Edit button even in collapsed Simple card");
p2RowButtons[0].fire("click");
assert.deepStrictEqual(adjustedArgs[0], ["g2", "p3"], "Edit button on second row edits exact point P2 (id p3), not P1");

// Expand g1 via expander button and verify is-expanded class + coordinates visible (DOM element still present)
const g1Expander = findAllByClass(cards[0], "object-expand-toggle")[0];
g1Expander.fire("click");
assert.strictEqual(ctx.state.expandedGroups.g1, true, "Expand click stores expanded state");
const cardsAfter = ctx.elements.pointList.children;
assert.ok(cardsAfter[0].classList.contains("is-expanded"), "Expanded card gets is-expanded class for CSS reveal");
assert.ok(findAllByClass(cardsAfter[0], "object-mode-select").length === 1, "Mode select stays in DOM for handlers");

// Graph tab + edit selected point via startGraphPointEdit
ctx.elements.trajectoryGraphPanel = makeElement("div"); ctx.elements.trajectoryGraphPanel.hidden = true;
ctx.elements.tabPointsButton = makeElement("button"); ctx.elements.tabGraphButton = makeElement("button");
ctx.elements.graphPointChips = makeElement("div"); ctx.elements.graphEditButton = makeElement("button");

// Mock canvas context to record stroke colors
const strokeColors = [];
const ctx2d = {
  setTransform() {}, clearRect() {}, fillRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, fillText() {},
  stroke() { strokeColors.push(this.strokeStyle); },
  set fillStyle(v) {}, set strokeStyle(v) { this._s = v; }, get strokeStyle() { return this._s; },
  set lineWidth(v) {}, set globalAlpha(v) {}, set font(v) {}
};
const canvas = makeElement("canvas");
canvas.width = 640; canvas.height = 210; canvas.clientWidth = 380;
canvas.getContext = () => ctx2d;
ctx.elements.trajectoryCanvas = canvas;

const posA = Array.from({length: 41}, (_, i) => [100 + i * 3, 200 + Math.sin(i / 3) * 20]);
const posB = Array.from({length: 41}, (_, i) => [300 + i * 2, 150 + i]);
ctx.state.points[1].result = {start_frame: 0, tracks: [{positions: posB, occluded: posB.map(() => false)}]};
ctx.state.points[2].result = {start_frame: 0, tracks: [{positions: posA, occluded: posA.map(() => false)}]};

ctx.setPointPanelTab("graph");
assert.strictEqual(ctx.elements.trajectoryGraphPanel.hidden, false, "Graph panel visible on Graph tab");
assert.strictEqual(ctx.document.body.classList.contains("graph-tab-active"), true, "graph-tab-active class applied");

ctx.state.graphPointId = "p3"; // P2 point in twoPoint group
ctx.startGraphPointEdit();
assert.strictEqual(ctx.state.adjustPointId, "p3", "startGraphPointEdit targets selected P2 point exactly");
ctx.drawTrajectoryGraph();
assert.ok(strokeColors.includes("#ff6b6b") && strokeColors.includes("#5fd97a"), "Graph draws Position X (red) and Y (green) curves");

ctx.setPointPanelTab("points");
assert.strictEqual(ctx.elements.trajectoryGraphPanel.hidden, true, "Graph panel hidden back on Points tab");

console.log("Wave 2 UI + graph smoke test: OK");
