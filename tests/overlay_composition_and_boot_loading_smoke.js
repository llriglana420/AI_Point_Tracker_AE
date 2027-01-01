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

/* 1) Overlay reference wrapper must never mask Current with an opaque background */
assert.ok(css.includes(".patch-stage.is-overlay .patch-reference-item .patch-canvas-frame { background: transparent; }"),
  "Reference canvas wrapper is transparent in overlay mode");
assert.ok(css.includes(".patch-stage.is-overlay .patch-current-item { z-index: 1; }") &&
  css.includes(".patch-stage.is-overlay .patch-reference-item { z-index: 2; pointer-events: none; }"), "Current is base, Reference is overlay");

/* 2) Explicit loading panel markup */
for (const id of ["footageLoadingPanel", "footageLoadingDetail", "footageStepLayer", "footageStepCodec", "footageStepPreview", "footageStepVideo"]) {
  assert.strictEqual((app.match(new RegExp(`id="${id}"`, "g")) || []).length, 1, `${id} once`);
  assert.ok(panel.includes(`"${id}"`), `${id} resolved`);
}
assert.ok(app.indexOf('id="footageLoadingPanel"') > app.indexOf('</section>', app.indexOf('className="source-card"')) &&
  app.indexOf('id="footageLoadingPanel"') < app.indexOf('id="viewerSection"'), "Loading panel sits between source card and viewer");

/* 3) Manual Refresh is not disabled by background codec/preview work */
assert.ok(panel.includes("elements.refreshButton.disabled = running || updating || extraBusy;"), "Refresh disabled only by real export/update/AE work");
const refreshStart = panel.indexOf("  function refreshFootage() {");
const refreshEnd = panel.indexOf("  function ", refreshStart + 10);
const refreshSlice = panel.slice(refreshStart, refreshEnd);
assert.ok(refreshSlice.indexOf("cancelPreview();") < refreshSlice.indexOf('setFootageLoading("layer")'), "Refresh cancels background preview before starting a new load");

/* 4) Loading stage state machine */
function step() {
  const classes = new Set();
  return {classList: {toggle(c, on) { if (on) classes.add(c); else classes.delete(c); }, contains: (c) => classes.has(c)}};
}
const steps = [step(), step(), step(), step()];
const panelEl = {hidden: true};
const ctx = {
  state: {footageLoadingStage: "", footageLoadingDetail: ""},
  elements: {footageLoadingPanel: panelEl, footageLoadingDetail: {textContent: ""},
    footageStepLayer: steps[0], footageStepCodec: steps[1], footageStepPreview: steps[2], footageStepVideo: steps[3]},
  t: (k) => i18n.t("ru", k)
};
vm.createContext(ctx);
const s0 = panel.indexOf("  function setFootageLoading(stage, detail) {");
const s1 = panel.indexOf("  function setProgress(", s0);
vm.runInContext(panel.slice(s0, s1), ctx);

ctx.setFootageLoading("codec", "");
assert.strictEqual(panelEl.hidden, false);
assert.strictEqual(ctx.elements.footageLoadingDetail.textContent, i18n.t("ru", "bootLoadingCodecDetail"));
assert.strictEqual(steps[0].classList.contains("is-done"), true, "Layer step done at codec stage");
assert.strictEqual(steps[1].classList.contains("is-active"), true, "Codec step active");
ctx.setFootageLoading("preview", i18n.t("ru", "previewProgress", {percent: 40}));
assert.strictEqual(ctx.elements.footageLoadingDetail.textContent.includes("40"), true, "Preview percent reaches detail line");
ctx.setFootageLoading("");
assert.strictEqual(panelEl.hidden, true, "Panel hides when loading completes");
assert.strictEqual(ctx.state.footageLoadingStage, "");

for (const key of ["bootLoadingTitle", "bootLoadingLayerDetail", "bootLoadingCodecDetail", "bootLoadingPreviewDetail", "bootLoadingVideoDetail", "bootLoadingManualHint"]) {
  assert.ok(i18n.has("ru", key) && i18n.has("en", key), `RU/EN key: ${key}`);
}

console.log("Overlay DOM composition & explicit boot loading smoke test: OK");
