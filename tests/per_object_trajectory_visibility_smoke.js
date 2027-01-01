const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
const panel = fs.readFileSync(path.join(root, "cep", "js", "panel.js"), "utf8");
const app = fs.readFileSync(path.join(root, "ui", "app.jsx"), "utf8");
const css = fs.readFileSync(path.join(root, "cep", "css", "panel.css"), "utf8");
const i18nSrc = fs.readFileSync(path.join(root, "cep", "js", "i18n.js"), "utf8");
const i18nCtx = {window: {}};
vm.createContext(i18nCtx);
vm.runInContext(i18nSrc, i18nCtx);
const i18n = i18nCtx.window.AIPT_I18N;

/* Markup placement and unique IDs */
const overlayComp = app.slice(app.indexOf("function ViewerOverlaySettings()"), app.indexOf("function App()"));
const settingsComp = app.slice(app.indexOf("function SettingsModal()"), app.indexOf("function CreditsModal()"));
const creditsComp = app.slice(app.indexOf("function CreditsModal()"), app.indexOf("function ViewerOverlaySettings()"));
assert.ok(overlayComp.includes('id="showPathsCheckbox"') && overlayComp.includes('id="overlayObjectPathsList"'));
assert.ok(!overlayComp.includes("overlayOpacitySlider") && !overlayComp.includes("overlayThicknessSlider"));
assert.ok(settingsComp.includes('id="overlayOpacitySlider"') && settingsComp.includes('id="overlayThicknessSlider"'));
assert.ok(settingsComp.includes('id="creditsButton"') && !settingsComp.includes('id="creditsList"'));
assert.ok(creditsComp.includes('id="creditsList"') && creditsComp.includes('id="creditsModal"'));
assert.strictEqual((app.match(/id="creditsList"/g) || []).length, 1);
assert.ok(css.includes(".overlay-settings-popover[hidden]") && css.includes(".overlay-paths-empty[hidden]"));

/* Per-object preview state and tri-state master */
function makeElement(tag) {
  const attrs = {};
  const classes = new Set();
  return {
    tagName: String(tag || "div").toUpperCase(), type: "", checked: false, disabled: false, indeterminate: false,
    hidden: false, title: "", textContent: "", _innerHTML: "", style: {}, children: [],
    get innerHTML() { return this._innerHTML; },
    set innerHTML(value) { this._innerHTML = value; if (value === "") this.children = []; },
    classList: {
      add(c) { classes.add(c); }, remove(c) { classes.delete(c); },
      toggle(c, force) { const on = force === undefined ? !classes.has(c) : !!force; if (on) classes.add(c); else classes.delete(c); return on; },
      contains(c) { return classes.has(c); }
    },
    appendChild(child) { this.children.push(child); return child; },
    setAttribute(k, v) { attrs[k] = String(v); },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(attrs, k) ? attrs[k] : null; },
    querySelectorAll(selector) {
      if (selector === "input[data-path-group-id]") return this.children.map((row) => row.children[0]).filter((el) => el && el.getAttribute("data-path-group-id"));
      return [];
    }
  };
}

const master = makeElement("input");
const list = makeElement("div");
const empty = makeElement("div");
const eyeButton = makeElement("button");
const state = {
  showTrajectories: true,
  groups: [
    {id: "g1", number: 1, name: "Объект 1", color: "#3b8bff", enabled: true},
    {id: "g2", number: 2, name: "Объект 2", color: "#59d6a3", enabled: true}
  ]
};
let redraws = 0;
const ctx = {
  console, state, TRACK_COLORS: ["#3b8bff", "#59d6a3"],
  elements: {showPathsCheckbox: master, overlayObjectPathsList: list, overlayPathsEmpty: empty, overlaySettingsButton: eyeButton},
  createElement: (tag, cls, text) => {
    const el = makeElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined) el.textContent = text;
    return el;
  },
  findGroup: (id) => state.groups.find((g) => g.id === id) || null,
  t: (key, params) => i18n.t("ru", key, params),
  drawOverlay: () => { redraws++; }
};
vm.createContext(ctx);
const h0 = panel.indexOf('  var overlayPathListSignature = "";');
const h1 = panel.indexOf("  function syncCardSelectionClasses()", h0);
assert.ok(h0 > 0 && h1 > h0);
vm.runInContext(panel.slice(h0, h1), ctx);

ctx.renderOverlayObjectPathToggles();
assert.strictEqual(list.children.length, 2, "Two object rows are rendered");
assert.strictEqual(master.checked, true);
assert.strictEqual(master.indeterminate, false);
assert.strictEqual(empty.hidden, true);

ctx.setGroupTrajectoryLineVisible("g1", false);
assert.strictEqual(state.groups[0].pathVisible, false, "First line hidden");
assert.strictEqual(state.groups[1].pathVisible, true, "Second line stays visible");
assert.strictEqual(master.checked, false, "Partial selection is not fully checked");
assert.strictEqual(master.indeterminate, true, "Master exposes indeterminate state");
assert.strictEqual(state.showTrajectories, false, "Legacy aggregate flag follows partial state");
assert.strictEqual(state.groups[0].enabled, true, "Hiding a preview line never disables the tracked object");
assert.strictEqual(redraws, 1, "Line toggle redraws preview immediately");

ctx.setGroupTrajectoryLineVisible("g2", false);
assert.strictEqual(master.indeterminate, false);
assert.strictEqual(master.checked, false);
assert.strictEqual(eyeButton.classList.contains("has-visible-paths"), false, "Eye indicator is muted when all lines are hidden");

ctx.setAllTrajectoryLinesVisible(true);
assert.strictEqual(master.checked, true);
assert.strictEqual(master.indeterminate, false);
assert.strictEqual(state.showTrajectories, true);
assert.strictEqual(list.querySelectorAll("input[data-path-group-id]")[0].checked, true, "Existing row checkboxes sync without losing focus");

state.groups = [];
ctx.renderOverlayObjectPathToggles();
assert.strictEqual(list.children.length, 0, "Deleted objects disappear from popover");
assert.strictEqual(master.disabled, true, "Master is disabled with no objects");
assert.strictEqual(empty.hidden, false, "Empty state is visible with no objects");

/* drawLine=false suppresses trajectory segments but keeps current marker and label */
const metrics = {lineTo: 0, fillText: 0, stroke: 0};
const canvasContext = {
  globalAlpha: 1, lineWidth: 1, lineCap: "round", lineJoin: "round", font: "", fillStyle: "", strokeStyle: "",
  beginPath() {}, moveTo() {}, lineTo() { metrics.lineTo++; }, setLineDash() {}, stroke() { metrics.stroke++; },
  arc() {}, fill() {}, strokeText() {}, fillText() { metrics.fillText++; }, clearRect() {}
};
const result = {start_frame: 10, tracks: [{positions: [[10, 10], [40, 40], [60, 50]], occluded: [false, false, false]}]};
const drawCtx = {
  Math, state: {context: {sourceHeight: 360}, currentFrame: 11, overlayLineScale: 1},
  window: {AIPT_Multi: {isJumpAt: () => false, positionIndex: (r, frame) => frame - r.start_frame}},
  elements: {overlay: {width: 640, height: 360, getContext: () => canvasContext}},
  MANUAL_COLOR: "#ffd166", OCCLUDED_COLOR: "#ff5964", JUMP_COLOR: "#ff9f43"
};
vm.createContext(drawCtx);
const d0 = panel.indexOf("  function drawCircle(");
const d1 = panel.indexOf("  function drawQueryCrosshair(", d0);
vm.runInContext(panel.slice(d0, d1), drawCtx);

drawCtx.drawOverlayTrack(result, null, "#3b8bff", true, "1", 640, 12, null, "model", false);
assert.strictEqual(metrics.lineTo, 0, "Hidden trajectory draws zero line segments");
assert.strictEqual(metrics.fillText, 1, "Current object label remains visible");
assert.ok(metrics.stroke >= 1, "Current marker stroke remains visible");

metrics.lineTo = 0;
drawCtx.drawOverlayTrack(result, null, "#3b8bff", true, "1", 640, 12, null, "model", true);
assert.ok(metrics.lineTo >= 2, "Visible trajectory draws line segments");
assert.ok(panel.includes("drawOverlayTrack(chainResult, null, group.color, isActive, label, width, cross, chainColors, group.whenHidden || \"model\", group.pathVisible !== false)"));
assert.ok(!panel.includes("if (!state.showTrajectories) return;"), "Global path flag never suppresses markers and labels");

console.log("Per-object trajectory visibility smoke test: OK");
