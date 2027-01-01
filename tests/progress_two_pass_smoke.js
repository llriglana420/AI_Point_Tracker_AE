const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const {execFileSync} = require("child_process");

const root = path.resolve(__dirname, "..");
const panel = fs.readFileSync(path.join(root, "cep", "js", "panel.js"), "utf8");
const tracker = fs.readFileSync(path.join(root, "cep", "backend", "tracker.py"), "utf8");

execFileSync("python", ["-m", "py_compile", path.join(root, "cep", "backend", "tracker.py")], {stdio: "pipe"});

/* 1) Backend emits phase tags and real work counts in pass 2 */
assert.ok(tracker.includes('phase="main"'), "Pass 1 progress emits phase='main'");
assert.ok(tracker.includes('current=processed_work, total=max(1, total_work)'), "Pass 2 emits real processed_work/total_work");
assert.ok(!tracker.includes("current=pct, total=100"), "Pass 2 no longer sends percent as current out of hardcoded 100");
const cropPhaseEmits = tracker.split('phase="crop_refine"').length - 1;
assert.ok(cropPhaseEmits >= 2, "crop_refine phase present on progress events and final completion event");

/* 2) Frontend buildTrackingProgressState behavior in VM */
const i18nCtx = {window: {}};
vm.runInNewContext(fs.readFileSync(path.join(root, "cep", "js", "i18n.js"), "utf8"), i18nCtx);
const I18N = i18nCtx.window.AIPT_I18N;

function extractFunction(src, name) {
  const s = src.indexOf("  function " + name + "(");
  assert.ok(s >= 0);
  const o = src.indexOf("{", s);
  let depth = 0, e = o;
  for (; e < src.length; e++) {
    if (src[e] === "{") depth++;
    else if (src[e] === "}") { depth--; if (depth === 0) { e++; break; } }
  }
  return src.slice(s, e);
}

const ctx = {t: (k, p) => I18N.t("ru", k, p), Number, Math};
vm.createContext(ctx);
vm.runInContext(extractFunction(panel, "buildTrackingProgressState"), ctx);
const build = ctx.buildTrackingProgressState;

// Single pass without crop refine
const onePass = build({phase: "main", percent: 50, current: 38, total: 76, frame: 50, direction: "forward"}, {
  batchIndex: 0, batchCount: 1, batchEst: 76, completedEstimatedFrames: 0, totalWorkFrames: 76, totalEstimatedFrames: 76,
  cropRefineEnabled: false, phase: "main", partialMode: false
});
assert.strictEqual(onePass.title, "Идёт отслеживание");
assert.strictEqual(onePass.overall, 50);
assert.strictEqual(onePass.detail, "Кадр 50 · обработано 38 из 76 шагов");

// Two-pass with crop refine: simulate full 1st pass then 2nd pass, checking monotonic bar & clear labels
const info = {
  batchIndex: 0, batchCount: 1, batchEst: 76, completedEstimatedFrames: 0, totalWorkFrames: 152, totalEstimatedFrames: 76,
  cropRefineEnabled: true, phase: "main", partialMode: false
};
let lastOverall = -1, lastFraction = -1, phaseNow = "main";
for (const pct of [0, 25, 50, 77.9, 100]) {
  const v = build({phase: "main", percent: pct, current: Math.round(pct / 100 * 77), total: 77, frame: 100, direction: "both"}, Object.assign({}, info, {phase: phaseNow}));
  phaseNow = v.phase;
  assert.ok(v.overall >= lastOverall, "overall never decreases during Pass 1");
  assert.ok(v.fraction >= lastFraction, "ETA fraction never decreases during Pass 1");
  lastOverall = v.overall; lastFraction = v.fraction;
  if (pct === 77.9) {
    assert.strictEqual(v.title, "Отслеживание · проход 1 из 2");
    assert.ok(v.detail.includes("обработано 60 из 77 шагов"), "Pass 1 detail shows real step counts: " + v.detail);
    assert.ok(v.overall > 30 && v.overall < 45, "Pass 1 maps into 0..50% band");
  }
  assert.strictEqual(v.overall, pct === 100 ? 50 : v.overall);
}

// Stage transition emits stage=crop_refine before first pass-2 progress -> panel sets info.phase
info.phase = "crop_refine";
const crop21 = build({phase: "crop_refine", percent: 21, current: 45, total: 100, frame: 56, direction: "backward"}, info);
phaseNow = crop21.phase;
assert.strictEqual(crop21.overall, 60.5, "Pass 2 at 21% maps to 60.5% overall — bar never drops back to 21% or 0%");
assert.ok(crop21.overall >= lastOverall, "Bar does not drop on transition from Pass 1 to Pass 2");
assert.ok(crop21.fraction > lastFraction, "ETA fraction advances into Pass 2 instead of restarting");
assert.strictEqual(crop21.title, "Уточнение на кропах (проход 2)", "Pass 2 title stays Crop refinement (not reset to generic Tracking)");
assert.strictEqual(crop21.detail, "Готовность прохода кропами: 21% · текущий кадр 56");
assert.ok(!crop21.detail.includes("из 100") && !crop21.detail.includes("шаг"), "Detail no longer says 'step 21 of 100'");
assert.strictEqual(crop21.msgKey, "progressCrop");

// Also works when only stage handler updated phase and event.phase missing (older payload compatibility)
const legacyCrop = build({percent: 40, current: 40, total: 100, frame: 60}, Object.assign({}, info, {phase: "crop_refine"}));
assert.strictEqual(legacyCrop.phase, "crop_refine", "info.phase fallback works");
assert.strictEqual(legacyCrop.overall, 70, "40% of pass 2 -> 70% overall");

// Partial retrack keeps its own title
const partial = build({phase: "crop_refine", percent: 10, frame: 12}, Object.assign({}, info, {partialMode: true}));
assert.strictEqual(partial.title, "Досчёт участка трека", "Partial mode title preserved");

console.log("Two-pass tracking progress smoke test: OK");
