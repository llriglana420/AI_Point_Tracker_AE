const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
const panel = fs.readFileSync(path.join(root, "cep", "js", "panel.js"), "utf8");
const app = fs.readFileSync(path.join(root, "ui", "app.jsx"), "utf8");
const css = fs.readFileSync(path.join(root, "cep", "css", "panel.css"), "utf8");
const dictionarySource = fs.readFileSync(path.join(root, "cep", "js", "i18n.js"), "utf8");
const backend = fs.readFileSync(path.join(root, "cep", "backend", "tracker.py"), "utf8");

const ctx = { window: {} };
vm.createContext(ctx);
vm.runInContext(dictionarySource, ctx);
const i18n = ctx.window.AIPT_I18N;

assert.strictEqual((app.match(/id="smoothStartCheckbox"/g) || []).length, 1, "Checkbox must exist once");
const optionsStart = app.indexOf('<section className="track-options"');
const optionsEnd = app.indexOf("</section>", optionsStart);
assert.ok(app.indexOf('id="smoothStartCheckbox"') > optionsStart && app.indexOf('id="smoothStartCheckbox"') < optionsEnd,
  "Checkbox lives in the track options section outside the persistent action dock");
assert.ok(app.indexOf('id="smoothStartCheckbox"') > app.indexOf('id="cropRefineCheckbox"') && app.indexOf('id="smoothStartCheckbox"') - app.indexOf('id="cropRefineCheckbox"') < 600,
  "Checkbox sits right next to crop refinement");
const settingsSlice = app.slice(app.indexOf("function SettingsModal()"), app.indexOf("function ViewerOverlaySettings()"));
assert.ok(!settingsSlice.includes('id="smoothStartCheckbox"'), "Checkbox removed from engine settings modal");
assert.ok(app.includes('data-i18n="smoothStart"') && app.includes('data-i18n-title="smoothStartTitle"'));
assert.ok(css.includes(".track-smooth-start-row input[type=\"checkbox\"]"),
  "Checkbox has explicit sizing in tracking actions CSS");

assert.strictEqual(i18n.t("ru", "smoothStart"), "Сглаживать старт трека");
assert.strictEqual(i18n.t("en", "smoothStart"), "Smooth track start");
assert.ok(i18n.has("ru", "smoothStartTitle") && i18n.has("en", "smoothStartTitle"));

assert.ok(backend.includes('"--smooth-start"') && backend.includes('"default": 0') || backend.includes("default=0"),
  "Backend must declare --smooth-start with default=0");
assert.ok(backend.includes('if hasattr(model, "warmup"):'), "Backend must call model.warmup() guarded by hasattr");

assert.ok(panel.includes('"smoothStartCheckbox"'), "init() must resolve smoothStartCheckbox element");
assert.ok(panel.includes('localStorage.getItem("aipt.smoothStart") !== "0"'),
  "Setting must default to enabled in loadSettings");
assert.ok(panel.includes('localStorage.setItem("aipt.smoothStart"'),
  "Setting must persist to localStorage");

// Evaluate the trackingArguments slice with mocked DOM elements.
const start = panel.indexOf("  function trackingArguments(");
const end = panel.indexOf("  function loadSettings() {", start);
assert.ok(start > 0 && end > start, "trackingArguments slice must exist");

function argsFor(elements) {
  const sandbox = {
    elements: Object.assign({
      resolution: { value: "512" },
      device: { value: "auto" },
      checkpointPath: { value: "" },
      ffmpegPath: { value: "" }
    }, elements || {}),
    state: {
      context: { sourcePath: "S:/clip.mp4", sourceMediaPath: "S:/clip.mp4" },
      direction: "both",
      language: "ru"
    },
    minFrame: () => 0,
    maxFrame: () => 99
  };
  vm.createContext(sandbox);
  vm.runInContext(panel.slice(start, end), sandbox);
  return Array.from(sandbox.trackingArguments("S:/tracker.py", "S:/out.json", { points: [{ x: 10, y: 20 }], frame: 5, direction: "both" }));
}

const onArgs = argsFor({ smoothStartCheckbox: { checked: true } });
const offArgs = argsFor({ smoothStartCheckbox: { checked: false } });
const legacyArgs = argsFor({});

assert.strictEqual(onArgs[onArgs.indexOf("--smooth-start") + 1], "14", "Checked checkbox passes --smooth-start 14");
assert.strictEqual(offArgs[offArgs.indexOf("--smooth-start") + 1], "0", "Unchecked checkbox passes --smooth-start 0");
assert.ok(!legacyArgs.includes("--smooth-start"), "Legacy mocks without checkbox omit the flag");

console.log("smooth_start_panel_smoke: OK");
