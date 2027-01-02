const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
const panel = fs.readFileSync(path.join(root, "cep", "js", "panel.js"), "utf8");
const app = fs.readFileSync(path.join(root, "ui", "app.jsx"), "utf8");
const css = fs.readFileSync(path.join(root, "cep", "css", "panel.css"), "utf8");

/* 1) Static layout & wiring */
assert.ok((app.match(/id="diagObjectSelect"/g) || []).length === 1, "diagObjectSelect present once");
assert.ok((app.match(/id="diagEditObjectButton"/g) || []).length === 1, "diagEditObjectButton present once");
assert.ok(app.indexOf('id="timeLabel"') < app.indexOf('id="rawModelSwitch"') && app.indexOf('id="rawModelSwitch"') < app.indexOf('id="diagnosticTimeline"'),
  "Model/Final sits after timecode in transport and before diagnostics card");
assert.ok(app.indexOf('id="diagnosticTimelineCanvas"') < app.indexOf('id="diagObjectSelect"') &&
  app.indexOf('id="diagObjectSelect"') < app.indexOf('id="diagEditObjectButton"') &&
  app.indexOf('id="diagEditObjectButton"') < app.indexOf('id="previousProblemButton"'),
  "Object selector and Edit button sit in diagnostics footer before problem navigation");
assert.ok(css.includes(".transport-raw-switch") && css.includes(".diag-object-tools") && css.includes(".diag-edit-object-btn.is-active"), "new CSS classes present");
assert.ok(panel.includes('"diagObjectSelect", "diagEditObjectButton"'), "new element IDs registered in init list");

const i18nCtx = {window: {}};
vm.runInNewContext(fs.readFileSync(path.join(root, "cep", "js", "i18n.js"), "utf8"), i18nCtx);
for (const lang of ["ru", "en"]) {
  for (const k of ["diagObjectSelectLabel", "diagObjectSelectTitle", "diagEditObjectButtonTitle", "adjustPointActiveExitTitle"]) {
    assert.ok(i18nCtx.window.AIPT_I18N.has(lang, k), `${lang} has ${k}`);
  }
}

/* 2) Functional VM test: diagnostics scoped to chosen object */
const g1 = {id: "g1", name: "Рука", enabled: true, number: 1, color: "#3b8bff", manualPositions: {50: [10, 20]}, sceneCuts: []};
const g2 = {id: "g2", name: "Фон", enabled: true, number: 2, color: "#59d6a3", manualPositions: {60: [30, 40], 62: [31, 41]}, sceneCuts: []};
const p1 = {id: "p1", groupId: "g1", enabled: true, frame: 48};
const p2 = {id: "p2", groupId: "g2", enabled: true, frame: 55};

const selectHandlers = {};
const diagSelect = {
  value: "", innerHTML: "", disabled: false, options: [], __otBound: false,
  appendChild(opt) { this.options.push(opt); },
  addEventListener(ev, fn) { selectHandlers[ev] = fn; }
};
const editHandlers = {};
const diagEditBtn = {
  disabled: true, title: "", cls: {},
  classList: {toggle(name, val) { diagEditBtn.cls[name] = !!val; }},
  attrs: {},
  setAttribute(k, v) { this.attrs[k] = v; },
  getAttribute(k) { return this.attrs[k]; },
  addEventListener(ev, fn) { editHandlers[ev] = fn; }
};
const chip = () => ({textContent: "", disabled: false, title: "", querySelector: () => null});

function fakeCanvasContext() {
  return {
    fillRect() {}, clearRect() {}, save() {}, restore() {}, scale() {}, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, fill() {}, drawImage() {}
  };
}
const timelineCanvas = {
  clientWidth: 400, width: 400, height: 52,
  getContext: fakeCanvasContext,
  getBoundingClientRect: () => ({left: 0, width: 400}),
  addEventListener(ev, fn) { (this._h || (this._h = {}))[ev] = fn; },
  setPointerCapture() {}, releasePointerCapture() {}
};

const passedGroupsCalls = [];
const sandbox = {
  state: {
    context: {sourceWidth: 1280, sourceHeight: 720}, currentFrame: 54, activeGroupId: "g1", process: null,
    groups: [g1, g2], points: [p1, p2], diagTimelineCollapsed: false, adjustPointId: null
  },
  elements: {
    problemSummary: chip(), previousProblemButton: chip(), nextProblemButton: chip(),
    legendOccludedButton: chip(), legendJumpButton: chip(), legendManualButton: chip(),
    diagAnchorCount: chip(), diagObjectSelect: diagSelect, diagEditObjectButton: diagEditBtn,
    diagnosticTimeline: {classList: {toggle() {}}}, diagnosticTimelineBody: {hidden: false},
    diagnosticTimelineToggle: null, diagnosticTimelineCanvas: timelineCanvas
  },
  document: {
    createElement(tag) { return tag === "option" ? {value: "", textContent: ""} : {getContext: fakeCanvasContext}; },
    addEventListener() {}
  },
  window: {
    devicePixelRatio: 1,
    AIPT_Multi: {
      collectProblems(points, groups) {
        passedGroupsCalls.push(groups.map((g) => g.id));
        const manualMap = {};
        groups.forEach((g) => { Object.keys(g.manualPositions || {}).forEach((k) => { manualMap[k] = true; }); });
        const frames = Object.keys(manualMap).map(Number).sort((a, b) => a - b);
        return {frames, problemCount: frames.length, occludedCount: 0, jumpCount: 0, manualCount: frames.length, occludedMap: {}, jumpMap: {}, manualMap};
      },
      positionIndex: () => 0
    }
  },
  t: (k, p) => {
    const dict = {problemSummaryTotal: `Проблем: ${p ? p.count : 0}`, adjustPointAction: "Правка", finishQuickEditLabel: "Завершить правку", diagEditObjectButtonTitle: "Правка объекта"};
    return dict[k] || k;
  },
  clamp: (v, a, b) => Math.max(a, Math.min(b, v)),
  minFrame: () => 40, maxFrame: () => 80,
  setCurrentFrame() {},
  clearManualEditsAtFrameAllGroups(frame, onlyId) { sandbox.__cleared.push([frame, onlyId]); },
  __cleared: [],
  pointsForGroup: (gid) => sandbox.state.points.filter((p) => p.groupId === gid),
  findPoint: (id) => sandbox.state.points.find((p) => p.id === id) || null,
  findGroup: (id) => sandbox.state.groups.find((g) => g.id === id) || null,
  syncCardSelectionClasses() {}, updatePointDisplay() {}, updateButtons() {}, drawOverlay() {},
  toggleAdjustMode(gid, pid) { sandbox.state.adjustPointId = pid; },
  localStorage: {getItem: () => null, setItem() {}},
  setTimeout, clearTimeout
};
vm.createContext(sandbox);
const s1 = panel.indexOf("  function firstProblemFrame(");
const s2 = panel.indexOf("  function updateEmptyPrompt()", s1);
const u1 = panel.indexOf("  /* Unified diagnostic timeline */");
const u2 = panel.indexOf("  function init() {", u1);
vm.runInContext(panel.slice(s1, s2) + "\n" + panel.slice(u1, u2) +
  "\nthis.__test = {updateDiagnosticsUI, bindDiagnosticTimelineEvents, diagnosticScopeGroups};", sandbox);

sandbox.__test.bindDiagnosticTimelineEvents();
sandbox.__test.updateDiagnosticsUI();
assert.deepStrictEqual(JSON.parse(JSON.stringify(passedGroupsCalls[passedGroupsCalls.length - 1])), ["g1"], "Diagnostics initially scopes collectProblems to active object g1");
assert.strictEqual(sandbox.elements.problemSummary.textContent, "Проблем: 1", "Only g1's single manual edit counted");
assert.strictEqual(sandbox.elements.diagAnchorCount.textContent, "1", "Only g1's anchor counted");
assert.strictEqual(diagSelect.options.length, 2, "Dropdown lists both objects");
assert.strictEqual(diagSelect.value, "g1", "Dropdown shows active object g1");
assert.strictEqual(diagEditBtn.disabled, false, "Edit button enabled when object has points");

/* Switch dropdown to g2 */
diagSelect.value = "g2";
selectHandlers.change();
assert.strictEqual(sandbox.state.activeGroupId, "g2", "Selecting object in dropdown selects that group globally");
assert.deepStrictEqual(JSON.parse(JSON.stringify(passedGroupsCalls[passedGroupsCalls.length - 1])), ["g2"], "Diagnostics now scopes to g2");
assert.strictEqual(sandbox.elements.problemSummary.textContent, "Проблем: 2", "g2's two manual edits counted, g1 excluded");

/* Click «Правка» next to selector -> nearest anchor to current frame 54 is p2 at 55 */
sandbox.state.currentFrame = 54;
editHandlers.click();
assert.strictEqual(sandbox.state.adjustPointId, "p2", "Edit button starts quick adjust on nearest anchor of chosen object");
assert.strictEqual(diagEditBtn.cls["is-active"], true, "Edit button shows active state");
assert.strictEqual(diagEditBtn.textContent, "Завершить правку", "Button text switches to Finish edit while active");
assert.strictEqual(diagEditBtn.attrs["data-i18n"], "finishQuickEditLabel");

/* Second click exits edit mode */
editHandlers.click();
assert.strictEqual(sandbox.state.adjustPointId, null, "Second Edit click exits quick adjust");
assert.strictEqual(diagEditBtn.textContent, "Правка", "Button text returns to Edit after exiting");

/* Right-click on timeline removes manual edit only for scoped object g2 */
const ctxHandler = timelineCanvas._h.contextmenu;
ctxHandler({clientX: 80, preventDefault() {}});
assert.strictEqual(sandbox.__cleared.length, 1);
assert.strictEqual(sandbox.__cleared[0][1], "g2", "Right-click passes g2 scope so other objects' edits are untouched");

console.log("Diagnostics object scope & transport switch smoke test: OK");
