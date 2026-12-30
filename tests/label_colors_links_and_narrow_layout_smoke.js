const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
const panel = fs.readFileSync(path.join(root, "cep", "js", "panel.js"), "utf8");
const app = fs.readFileSync(path.join(root, "ui", "app.jsx"), "utf8");
const css = fs.readFileSync(path.join(root, "cep", "css", "panel.css"), "utf8");
const host = fs.readFileSync(path.join(root, "cep", "jsx", "hostscript.jsx"), "utf8");

/* 1) Object palette maps to canonical After Effects label indices (1 Red, 2 Yellow, 3 Green, 4 Cyan, 5 Blue, 6 Magenta, 7 Orange) */
const varsStart = panel.indexOf("  var TRACK_COLORS = [");
const varsEnd = panel.indexOf("  var csInterface", varsStart);
const varsSrc = panel.slice(varsStart, varsEnd);
const fnStart = panel.indexOf("  function colorLabel(color) {");
const fnEnd = panel.indexOf("  function nextPointColor(", fnStart);
assert.ok(varsEnd > 0 && fnStart > 0 && fnEnd > fnStart);
const ctxColors = {String, Object, Math, parseInt, Infinity, Number};
vm.createContext(ctxColors);
vm.runInContext(varsSrc + "\n" + panel.slice(fnStart, fnEnd), ctxColors);

const expected = {
  "#3b8bff": 8,  // blue -> Blue (8)
  "#59d6a3": 9,  // mint -> Green (9)
  "#f59e0b": 11, // amber -> Orange (11, NOT 7 Sea Foam!)
  "#e879f9": 13, // orchid -> Fuchsia (13)
  "#22d3ee": 14, // cyan -> Cyan (14)
  "#fb7185": 1,  // coral -> Red (1)
  "#a3e635": 2   // lime -> Yellow (2)
};
for (const hex of ctxColors.TRACK_COLORS) {
  assert.strictEqual(ctxColors.colorLabel(hex), expected[hex], `Color ${hex} maps to AE label ${expected[hex]}`);
}
assert.strictEqual(ctxColors.colorLabel("#3b8bff".toUpperCase()), 8, "Case-insensitive hex match");
assert.strictEqual(ctxColors.colorLabel("unknown"), 8, "Fallback label is Blue (8)");
// Verify custom orange near #f59e0b maps to 11 Orange and NOT 7 Sea Foam
assert.strictEqual(ctxColors.colorLabel("#ff9500"), 11, "Pure orange maps to AE 11 Orange, never 7 Sea Foam");

/* applyToNull uses current group color via colorLabel */
assert.ok(panel.includes('label: (group.color && typeof colorLabel === "function") ? colorLabel(group.color)'), "applyToNull computes label from group.color");
assert.ok(!host.includes("nullLayer.label = 9;") && !host.includes("entry.item.label || 9"), "Host fallback never uses non-canonical label 9");

/* 2) openExternalLink opens URL via OS default browser handler (works for Chrome, Opera, Yandex, Firefox, Edge alike) */
const oStart = panel.indexOf("  function openExternalLink(url, event) {");
const oEnd = panel.indexOf("  function ensureMinimumWindowWidth()", oStart);
assert.ok(oStart > 0 && oEnd > oStart);
const openSrc = panel.slice(oStart, oEnd);

// Windows Node path -> rundll32 FileProtocolHandler (OS default browser)
let spawned = [];
const winCtx = {
  process: {platform: "win32"}, navigator: {platform: "Win32"}, isCEP: true,
  csInterface: {openURLInDefaultBrowser() { throw new Error("should not be called when node works"); }},
  window: {cep_node: {require: () => ({spawn: (cmd, args) => { spawned.push([cmd, args]); return {unref() {}}; }})}}
};
vm.createContext(winCtx);
vm.runInContext(openSrc, winCtx);
assert.strictEqual(winCtx.openExternalLink("https://example.com/profile", {preventDefault() {}}), true);
assert.strictEqual(spawned.length, 1);
assert.strictEqual(spawned[0][0], "rundll32.exe");
assert.strictEqual(spawned[0][1][0], "url.dll,FileProtocolHandler");
assert.strictEqual(spawned[0][1][1], "https://example.com/profile");

// CEP bridge fallback when Node unavailable -> openURLInDefaultBrowser
let bridgeUrl = null;
const cepCtx = {
  process: undefined, navigator: {platform: "Win32"}, isCEP: true,
  csInterface: {openURLInDefaultBrowser: (u) => { bridgeUrl = u; }},
  window: {}
};
vm.createContext(cepCtx);
vm.runInContext(openSrc, cepCtx);
assert.strictEqual(cepCtx.openExternalLink("https://t.me/example", {preventDefault() {}}), true);
assert.strictEqual(bridgeUrl, "https://t.me/example", "CEP fallback opens in system default browser");

/* 3) Narrow layout: no sticky overlap of tracking actions; predictable vertical order */
const narrowStart = css.indexOf("@media (max-width: 899px)");
const narrowEnd = css.indexOf("@media (min-width: 900px)");
const narrowActionRules = (css.match(/\.workspace-grid \.actions\s*\{[^}]*\}/g) || []).join("\n");
assert.ok(narrowActionRules && !/position:\s*sticky/.test(narrowActionRules), "Tracking buttons are not sticky over cards in narrow mode");
assert.ok(/order:\s*7/.test(narrowActionRules), "Actions have narrow order 7 (after diagnostics order 6, before cards order 9)");
assert.ok(/\.multi-point-card #pointList\s*\{[^}]*overflow-y:\s*auto/.test(css.slice(narrowStart, narrowEnd)), "Point list scrolls internally in narrow mode");

/* Wide DOM order inside viewerSection: range & timeline above actions */
const rangeIdx = app.indexOf('className="track-range-bar"');
const sliderIdx = app.indexOf('id="frameSlider"');
const diagIdx = app.indexOf('className="viewer-diagnostics"');
const actIdx = app.indexOf('<section className="actions"');
assert.ok(rangeIdx < sliderIdx && sliderIdx < diagIdx && diagIdx < actIdx, "In DOM range -> slider -> diagnostics -> actions");

console.log("Label colors, external links & narrow layout smoke test: OK");
