const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
const panel = fs.readFileSync(path.join(root, "cep", "js", "panel.js"), "utf8");
const appJsx = fs.readFileSync(path.join(root, "ui", "app.jsx"), "utf8");
const css = fs.readFileSync(path.join(root, "cep", "css", "panel.css"), "utf8");

/* 0) Markup & CSS presence */
assert.ok(appJsx.indexOf('id="frameSlider"') < appJsx.indexOf('id="diagnosticTimeline"'), "Diagnostic strip placed right below frameSlider");
assert.ok(appJsx.indexOf('id="diagnosticTimeline"') < appJsx.indexOf('id="problemSummary"'), "Diagnostic strip sits above problem summary row");
assert.strictEqual((appJsx.match(/id="diagnosticTimelineCanvas"/g) || []).length, 1);
assert.strictEqual((appJsx.match(/id="diagnosticTimelineToggle"/g) || []).length, 1);
assert.ok(css.includes(".diagnostic-timeline-canvas"), "Canvas CSS rule exists");
assert.ok(css.includes(".diagnostic-timeline-body[hidden]"), "Hidden body CSS rule exists");

const i18nCtx = {window: {}};
vm.runInNewContext(fs.readFileSync(path.join(root, "cep", "js", "i18n.js"), "utf8"), i18nCtx);
const I18N = i18nCtx.window.AIPT_I18N;
["diagTimelineTitle", "diagTimelineToggleTitle", "diagLaneAnchorShort", "diagLaneOccShort", "diagLaneJumpShort", "diagLaneManualShort", "diagTimelineTip"].forEach(function (k) {
  assert.ok(I18N.has("ru", k) && I18N.has("en", k), "i18n key present: " + k);
});

function makeClassList() {
  const set = new Set();
  return {
    toggle(cls, force) { const on = force === undefined ? !set.has(cls) : !!force; if (on) set.add(cls); else set.delete(cls); return on; },
    add(cls) { set.add(cls); }, remove(cls) { set.delete(cls); }, contains(cls) { return set.has(cls); }
  };
}

const allCanvases = [];
function makeCanvas(tag) {
  const ops = [];
  const ctx = {
    fillStyle: "", lineWidth: 1,
    fillRect(x, y, w, h) { ops.push({op: "rect", color: this.fillStyle, x, y, w, h}); },
    clearRect() { ops.push({op: "clear"}); },
    drawImage(img) { ops.push({op: "drawImage", source: img}); },
    save() {}, restore() {}, scale() {}, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, fill() { ops.push({op: "fill", color: this.fillStyle}); }
  };
  const c = {
    tag, width: 320, height: 52, clientWidth: 320, title: "", _ops: ops, _ctx: ctx, _handlers: {},
    getContext() { return ctx; },
    getBoundingClientRect() { return {left: 0, top: 0, width: 320, height: 52}; },
    addEventListener(ev, fn) { (this._handlers[ev] = this._handlers[ev] || []).push(fn); },
    setPointerCapture() {}, releasePointerCapture() {},
    emit(ev, obj) { (this._handlers[ev] || []).forEach((fn) => fn(obj)); }
  };
  allCanvases.push(c);
  return c;
}

function makeEnv() {
  allCanvases.length = 0;
  function btn(id) {
    return {
      id, disabled: false, clicks: 0, _handlers: {}, attrs: {},
      click() { if (!this.disabled) { this.clicks++; (this._handlers.click || []).forEach((f) => f({target: this, preventDefault() {}})); } },
      addEventListener(ev, fn) { (this._handlers[ev] = this._handlers[ev] || []).push(fn); },
      setAttribute(k, v) { this.attrs[k] = v; }, getAttribute(k) { return this.attrs[k]; }
    };
  }
  const canvas = makeCanvas("main");
  const toggleBtn = btn("diagnosticTimelineToggle");
  const elements = {
    diagnosticTimeline: {classList: makeClassList()},
    diagnosticTimelineBody: {hidden: false},
    diagnosticTimelineToggle: toggleBtn,
    diagnosticTimelineCanvas: canvas,
    playButton: btn("playButton"), previousProblemButton: btn("prevP"), nextProblemButton: btn("nextP"),
    setRangeInButton: btn("inB"), setRangeOutButton: btn("outB"), addPointModeButton: btn("addB"), adjustModeButton: btn("adjB"),
    video: {paused: false, pausedAfter: null, pause() { this.paused = true; }}
  };

  const docListeners = {};
  const bodyClassList = makeClassList();
  const localStore = {};
  const frameCalls = [];
  const state = {
    context: {sourceWidth: 1280, sourceHeight: 720, sourceFrameRate: 25},
    groups: [{id: "g1", enabled: true, color: "#3b8bff", sceneCuts: [12]}, {id: "g2", enabled: true, color: "#59d6a3", sceneCuts: []}],
    points: [{id: "p1", groupId: "g1", frame: 8, enabled: true}, {id: "p2", groupId: "g2", frame: 30, enabled: true}],
    process: null, currentFrame: 15, patchLargeOpen: false, diagTimelineCollapsed: false, diagTimelineDragging: false,
    adjustPointId: null, addTargetGroupId: null
  };

  const env = {
    console, Math, JSON, Object, Array, Number, String, Boolean, Error, setTimeout, clearTimeout,
    window: {devicePixelRatio: 1, AIPT_Multi: {collectProblems: () => ({occludedMap: {}, jumpMap: {}, manualMap: {}})}},
    document: {
      body: {classList: bodyClassList},
      createElement(tag) { return makeCanvas("offscreen-" + tag); },
      getElementById() { return null; },
      addEventListener(ev, fn) { (docListeners[ev] = docListeners[ev] || []).push(fn); }
    },
    localStorage: {getItem: (k) => (k in localStore ? localStore[k] : null), setItem: (k, v) => { localStore[k] = String(v); }},
    state, elements, isCEP: true,
    t: (k, p) => I18N.t("ru", k, p),
    clamp: (v, a, b) => Math.max(a, Math.min(b, v)),
    minFrame: () => 0, maxFrame: () => 99,
    pointsForGroup: (gid) => state.points.filter((p) => p.groupId === gid),
    setCurrentFrame: (f) => { state.currentFrame = f; frameCalls.push(f); },
    updatePointDisplay() {}, updateButtons() {}, drawOverlay() {},
    localStorageRef: localStore,
    requestAnimationFrame: (fn) => fn()
  };
  vm.createContext(env);
  const start = panel.indexOf("  /* Unified diagnostic timeline */");
  const end = panel.indexOf("  function init() {", start);
  assert.ok(start > 0 && end > start);
  vm.runInContext(panel.slice(start, end) + "\nthis.__api = {installMainPanelHotkeys, drawDiagnosticTimeline, clearDiagnosticTimeline, updateDiagnosticTimelineCollapseUI, bindDiagnosticTimelineEvents};", env);
  return {env, state, elements, docListeners, bodyClassList, frameCalls, canvas, localStore};
}

/* 1) Hotkeys behavior */
const h = makeEnv();
h.env.__api.installMainPanelHotkeys();
assert.strictEqual(h.docListeners.keydown.length, 1, "One main keydown listener installed");
const onKey = h.docListeners.keydown[0];

function press(key, opts) {
  const ev = Object.assign({key, code: "", ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, repeat: false, target: {tagName: "DIV"}, prevented: false}, opts || {});
  ev.preventDefault = function () { this.prevented = true; };
  onKey(ev);
  return ev;
}

let e = press(" ", {code: "Space"});
assert.strictEqual(h.elements.playButton.clicks, 1, "Space clicks play");
assert.strictEqual(e.prevented, true, "Space preventDefault avoids double button activation");
press(" ", {code: "Space", repeat: true});
assert.strictEqual(h.elements.playButton.clicks, 1, "Key repeat ignored for Space");
press(" ", {code: "Space", target: {tagName: "INPUT", type: "text"}});
assert.strictEqual(h.elements.playButton.clicks, 1, "Space ignored inside text input");
h.state.process = {pid: 1};
press(" ", {code: "Space"});
assert.strictEqual(h.elements.playButton.clicks, 1, "Space ignored during tracking process");
h.state.process = null;
h.bodyClassList.add("settings-open");
press(" ", {code: "Space"});
assert.strictEqual(h.elements.playButton.clicks, 1, "Space ignored when settings modal open");
h.bodyClassList.remove("settings-open");
h.state.patchLargeOpen = true;
press(" ", {code: "Space"});
assert.strictEqual(h.elements.playButton.clicks, 1, "Space ignored while Refine Track window open (its own keys work)");
h.state.patchLargeOpen = false;
press(" ", {code: "Space", ctrlKey: true});
assert.strictEqual(h.elements.playButton.clicks, 1, "Ctrl+Space not hijacked");

h.state.currentFrame = 50;
press("ArrowRight", {key: "ArrowRight"});
assert.strictEqual(h.state.currentFrame, 51, "Right arrow steps 1 frame");
press("ArrowRight", {key: "ArrowRight", shiftKey: true});
assert.strictEqual(h.state.currentFrame, 61, "Shift+Right steps 10 frames");
press("ArrowLeft", {key: "ArrowLeft"});
assert.strictEqual(h.state.currentFrame, 60, "Left arrow steps back 1 frame");
// On focused range slider without Shift, native range handling steps 1 frame (we don't double-step)
const before = h.state.currentFrame;
press("ArrowLeft", {key: "ArrowLeft", target: {tagName: "INPUT", type: "range"}});
assert.strictEqual(h.state.currentFrame, before, "Plain arrow on range slider left to native control");

// Russian keyboard layout: event.key is Cyrillic, event.code is physical KeyI/KeyO/KeyN/KeyA/KeyE
press("ш", {key: "ш", code: "KeyI"});
assert.strictEqual(h.elements.setRangeInButton.clicks, 1, "KeyI works with Russian layout ('ш')");
press("щ", {key: "щ", code: "KeyO"});
assert.strictEqual(h.elements.setRangeOutButton.clicks, 1, "KeyO works with Russian layout ('щ')");
press("т", {key: "т", code: "KeyN"});
assert.strictEqual(h.elements.nextProblemButton.clicks, 1, "KeyN next problem with Russian layout");
press("т", {key: "т", code: "KeyN", shiftKey: true});
assert.strictEqual(h.elements.previousProblemButton.clicks, 1, "Shift+KeyN previous problem");
h.elements.nextProblemButton.disabled = true;
press("n", {code: "KeyN"});
assert.strictEqual(h.elements.nextProblemButton.clicks, 1, "Disabled problem button not clicked via hotkey");
h.elements.nextProblemButton.disabled = false;
press("ф", {key: "ф", code: "KeyA"});
assert.strictEqual(h.elements.addPointModeButton.clicks, 1, "KeyA add point with Russian layout");
press("у", {key: "у", code: "KeyE"});
assert.strictEqual(h.elements.adjustModeButton.clicks, 1, "KeyE opens Refine Track with Russian layout");

h.state.adjustPointId = "p1"; h.state.addTargetGroupId = "g1";
press("Escape", {key: "Escape"});
assert.strictEqual(h.state.adjustPointId, null, "Esc exits point adjust mode");
assert.strictEqual(h.state.addTargetGroupId, null, "Esc exits add-target mode");
assert.strictEqual(h.elements.video.paused, true, "Esc pauses playing preview");

/* 2) Diagnostic timeline drawing, caching, scrubbing & collapse */
const d = makeEnv();
const problems = {
  occludedMap: {10: true, 11: true}, occludedCount: 2,
  jumpMap: {20: true}, jumpCount: 1,
  manualMap: {15: true, 16: true}, manualCount: 2
};
const canvasesBefore = allCanvases.length;
d.env.__api.drawDiagnosticTimeline(problems);
const offscreenCount1 = allCanvases.length - canvasesBefore;
assert.strictEqual(offscreenCount1, 1, "One offscreen static canvas allocated for cache");

const offCtx = d.env.__api && allCanvases[allCanvases.length - 1]._ops;
const colors = offCtx.filter((o) => o.op === "rect").map((o) => o.color);
assert.ok(colors.includes("#ff5964"), "Occlusion lane drawn in coral #ff5964");
assert.ok(colors.includes("#ff9f43"), "Jump lane drawn in orange #ff9f43");
assert.ok(colors.includes("#ffd166"), "Manual edits lane drawn in gold #ffd166");
assert.ok(colors.includes("#3b8bff") && colors.includes("#59d6a3"), "Anchor ticks drawn in group colors");
assert.ok(colors.includes("rgba(110, 168, 255, 0.75)"), "Scene cut marker drawn");

const mainColors = d.canvas._ops.map((o) => o.color);
assert.ok(mainColors.includes("#ffffff"), "White playhead line drawn on visible canvas");

// Second draw with same problems but different currentFrame reuses offscreen cache
const offCountBeforeSecond = allCanvases.length;
d.state.currentFrame = 40;
d.env.__api.drawDiagnosticTimeline(problems);
assert.strictEqual(allCanvases.length, offCountBeforeSecond, "Static cache reused on playhead move (no offscreen realloc)");

// Click on canvas scrubs to middle frame
d.env.__api.bindDiagnosticTimelineEvents();
d.canvas.emit("pointerdown", {clientX: 160, pointerId: 1, preventDefault() {}});
assert.ok(d.state.currentFrame >= 45 && d.state.currentFrame <= 55, "Click at center scrubs near middle frame (got " + d.state.currentFrame + ")");
d.canvas.emit("pointerup", {pointerId: 1});

// Hover sets localized tooltip with frame and lane details
d.canvas.emit("pointermove", {clientX: 35, pointerId: 1});
assert.ok(/Кадр /.test(d.canvas.title) && d.canvas.title.includes("скрытие"), "Hover title shows frame and lane info: " + d.canvas.title);

// Collapse toggle hides body and persists preference
d.elements.diagnosticTimelineToggle.click();
assert.strictEqual(d.state.diagTimelineCollapsed, true, "Toggle sets collapsed state");
assert.strictEqual(d.elements.diagnosticTimelineBody.hidden, true, "Body hidden when collapsed");
assert.strictEqual(d.localStore["aipt.diagTimelineCollapsed"], "1", "Collapse state persisted in localStorage");
d.elements.diagnosticTimelineToggle.click();
assert.strictEqual(d.state.diagTimelineCollapsed, false, "Second toggle expands timeline");
assert.strictEqual(d.elements.diagnosticTimelineBody.hidden, false, "Body visible after expand");

console.log("Main hotkeys & diagnostic timeline smoke test: OK");
