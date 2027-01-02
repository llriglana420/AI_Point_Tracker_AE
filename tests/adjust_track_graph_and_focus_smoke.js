const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
const panel = fs.readFileSync(path.join(root, "cep", "js", "panel.js"), "utf8");
const bigViewSrc = fs.readFileSync(path.join(root, "cep", "js", "patch-big-view.js"), "utf8");
const app = fs.readFileSync(path.join(root, "ui", "app.jsx"), "utf8");
const i18nSrc = fs.readFileSync(path.join(root, "cep", "js", "i18n.js"), "utf8");
const multiSrc = fs.readFileSync(path.join(root, "cep", "js", "multi-track.js"), "utf8");

/* 1) Compact arrows + EN naming consistency */
assert.ok(app.includes('id="previousProblemButton"') && !app.includes('data-i18n="prevProblem"'), "prevProblemButton uses title/aria, not text i18n");
assert.ok(app.includes('disabled>←</button>') && app.includes('disabled>→</button>'), "Problem navigation buttons render single arrows");

const i18nCtx = {window: {}};
vm.runInNewContext(i18nSrc, i18nCtx);
const I18N = i18nCtx.window.AIPT_I18N;
assert.strictEqual(I18N.t("en", "patchLargeTitle"), "Adjust track", "EN modal title is Adjust track");
assert.ok(I18N.t("en", "refineEntryTitle").includes("Adjust track"), "EN entry tooltip mentions Adjust track");
assert.ok(I18N.t("en", "refineEntryHint").includes("“Adjust track”") && !I18N.t("en", "refineEntryHint").includes("Edit track"), "EN entry hint uses Adjust track consistently");
assert.ok(I18N.t("en", "refineOpenHint").includes("Adjust track") && !I18N.t("en", "refineOpenHint").includes("Refine Track"), "EN open hint uses Adjust track");
assert.strictEqual(I18N.t("ru", "finishQuickEditLabel"), "Завершить правку");
assert.strictEqual(I18N.t("ru", "finishAdjust"), "Закончить правку");
assert.strictEqual(I18N.t("en", "finishQuickEditLabel"), "Finish edit");

/* 2) Mount patch-big-view with a minimal fake DOM and verify blur() on selectors and graph click seek */
function makeNode(tag, extra) {
  const handlers = {};
  const classes = new Set();
  const node = {
    tag, value: "", textContent: "", innerHTML: "", hidden: false, disabled: false,
    width: 320, height: 112, style: {}, children: [], attrs: {}, blurred: 0,
    _handlers: handlers,
    classList: {
      toggle(n, val) { if (val === undefined ? !classes.has(n) : val) classes.add(n); else classes.delete(n); },
      add(n) { classes.add(n); }, remove(n) { classes.delete(n); }, contains(n) { return classes.has(n); }
    },
    appendChild(c) { this.children.push(c); return c; },
    addEventListener(ev, fn) { (handlers[ev] || (handlers[ev] = [])).push(fn); },
    emit(ev, obj) {
      (handlers[ev] || []).forEach((fn) => fn(Object.assign({target: this, currentTarget: this, preventDefault() {}}, obj || {})));
    },
    blur() { this.blurred++; },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return this.attrs[k] !== undefined ? this.attrs[k] : null; },
    getContext() { return null; },
    getBoundingClientRect() { return {left: 0, width: 434}; }
  };
  return Object.assign(node, extra || {});
}

const container = makeNode("div");
let roleNodes = {};
let modeButtons = [];
Object.defineProperty(container, "innerHTML", {
  get() { return this._html || ""; },
  set(html) {
    this._html = html;
    roleNodes = {};
    modeButtons = [];
    const re = /<(\w+)([^>]*?)data-role="([^"]+)"([^>]*)>/g;
    let m;
    while ((m = re.exec(html)) !== null) {
      const allAttrs = m[2] + m[4];
      const hm = allAttrs.match(/height="(\d+)"/);
      const vm2 = allAttrs.match(/value="([^"]+)"/);
      roleNodes[m[3]] = makeNode(m[1], {
        height: hm ? Number(hm[1]) : 112,
        value: vm2 ? vm2[1] : ""
      });
    }
    const mr = /data-patch-big-mode="([^"]+)"/g;
    while ((m = mr.exec(html)) !== null) {
      modeButtons.push(makeNode("button", {mode: m[1], getAttribute(k) { return k === "data-patch-big-mode" ? this.mode : null; }}));
    }
  }
});
container.querySelector = (sel) => {
  const m = sel.match(/\[data-role="([^"]+)"\]/);
  return m ? roleNodes[m[1]] : null;
};
container.querySelectorAll = (sel) => sel === "[data-patch-big-mode]" ? modeButtons : [];

const calls = {obj: [], ref: [], refSrc: [], seek: []};
const handlers = {
  onSelectObject(id) { calls.obj.push(id); },
  onReference(id) { calls.ref.push(id); },
  onRefSource(v) { calls.refSrc.push(v); },
  onDiagGraphSeek(f) { calls.seek.push(f); }
};
const bigCtx = {
  window: {},
  document: {createElement: (tag) => makeNode(tag)},
  Math
};
vm.createContext(bigCtx);
vm.runInContext(bigViewSrc, bigCtx);
const view = bigCtx.window.AIPT_PatchBigView.mount(container, "test", handlers);

roleNodes.objectSelect.value = "g2";
roleNodes.objectSelect.emit("change");
assert.deepStrictEqual(calls.obj, ["g2"], "objectSelect change forwarded");
assert.strictEqual(roleNodes.objectSelect.blurred, 1, "objectSelect blurred after change so arrows move timeline");

roleNodes.refSourceSelect.value = "anchor";
roleNodes.refSourceSelect.emit("change");
assert.deepStrictEqual(calls.refSrc, ["anchor"]);
assert.strictEqual(roleNodes.refSourceSelect.blurred, 1, "refSourceSelect blurred after change");

roleNodes.refSelect.value = "p2";
roleNodes.refSelect.emit("change");
assert.deepStrictEqual(calls.ref, ["p2"]);
assert.strictEqual(roleNodes.refSelect.blurred, 1, "refSelect blurred after change");

roleNodes.timelineSlider.emit("pointerup", {});
assert.strictEqual(roleNodes.timelineSlider.blurred, 1, "timeline slider blurred after pointer release");

view.update({
  mode: "side", refSource: "model", opacity: 0.5, diffGain: 3,
  members: [{id: "p1", label: "A1"}, {id: "p2", label: "A2"}],
  objects: [{id: "g1", label: "Obj1"}, {id: "g2", label: "Obj2"}],
  activeObjectId: "g2", referencePointId: "p2", minFrame: 50, maxFrame: 150, currentFrame: 100,
  canvasSize: 256
}, (k) => k);
assert.strictEqual(view.diagCanvas, roleNodes.diagGraphCanvas, "view exposes diagCanvas for panel drawing");
assert.strictEqual(roleNodes.diagGraphTitle.textContent, "patchDiagGraphTitle", "Graph title rendered via i18n");
assert.strictEqual(roleNodes.dgOccLabel.textContent, "graphLegendOcc", "Occlusion legend label set");

// Click near horizontal center of graph (padL=34, innerW=434-44=390) -> ratio 0.5 -> frame = 50 + 0.5*100 = 100
roleNodes.diagGraphCanvas.emit("click", {clientX: 34 + 390 * 0.5});
assert.strictEqual(calls.seek.length, 1);
assert.ok(Math.abs(calls.seek[0] - 100) <= 1, `Graph click seeks near frame 100 (got ${calls.seek[0]})`);

/* 3) drawPatchDiagGraph draws X/Y curves and status lane (occlusion, jump, manual) for active object */
const mtCtx = {window: {}};
vm.runInNewContext(multiSrc, mtCtx);
const M = mtCtx.window.AIPT_Multi;
const positions = [], occ = [];
for (let i = 0; i < 100; i++) { positions.push([100 + i * 3, 200 - i]); occ.push(i === 5); }
const point = {id: "p1", groupId: "g1", enabled: true, frame: 50, x: 100, y: 200, manualFrames: {},
  result: {start_frame: 50, fps: 25, tracks: [{point: 0, positions, occluded: occ}]}};
const group = {id: "g1", enabled: true, mode: "chain", manualPositions: {70: [190, 160]}, sceneCuts: []};

const ops = {strokes: [], fills: [], texts: []};
const mockGraphCtx = {
  fillStyle: "", strokeStyle: "", lineWidth: 1, font: "", globalAlpha: 1,
  setTransform() {}, clearRect() {}, save() {}, restore() {}, beginPath() {}, closePath() {}, fill() {},
  moveTo() {}, lineTo() {}, stroke() { ops.strokes.push(this.strokeStyle); },
  fillRect() { ops.fills.push(this.fillStyle); },
  fillText(txt) { ops.texts.push(String(txt)); }
};
const gCanvas = {width: 0, height: 0, clientWidth: 440, getContext: () => mockGraphCtx};
const sStart = panel.indexOf("  function drawPatchDiagGraph(");
const sEnd = panel.indexOf("  function pointDisplayPosition(", sStart);
const gEnv = {
  state: {
    context: {sourceWidth: 1280, sourceHeight: 720}, currentFrame: 60, patchLargeOpen: true,
    points: [point], groups: [group], activeGroupId: "g1"
  },
  window: {devicePixelRatio: 1, AIPT_Multi: {
    buildGroupResult: M.buildGroupResult, positionIndex: M.positionIndex,
    isJumpAt: (res, si) => si === 10
  }},
  activeGroup: () => group,
  minFrame: () => 50, maxFrame: () => 149,
  clamp: (v, a, b) => Math.max(a, Math.min(b, v)),
  isFinite, Math, Number, String,
  t: (k) => k
};
vm.createContext(gEnv);
vm.runInContext(panel.slice(sStart, sEnd), gEnv);
gEnv.drawPatchDiagGraph(gCanvas);
assert.ok(ops.strokes.includes("#ff6b6b") && ops.strokes.includes("#5fd97a"), "X and Y curves drawn");
assert.ok(ops.strokes.includes("#ffd24d"), "Playhead drawn");
assert.ok(ops.fills.includes("#e5484d"), "Occlusion status segment drawn");
assert.ok(ops.fills.includes("#f5a524"), "Jump status segment drawn");
assert.ok(ops.fills.includes("#ffd166"), "Manual edit status segment drawn in gold");

console.log("Adjust track diag graph, selector blur & EN naming smoke test: OK");
