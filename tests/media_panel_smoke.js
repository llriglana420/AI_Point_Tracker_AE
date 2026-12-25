const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
const source = fs.readFileSync(path.join(root, "cep", "js", "panel.js"), "utf8");
const start = source.indexOf("  function minFrame() {");
const end = source.indexOf("  function resizeVideoStage() {");
assert.ok(start >= 0 && end > start, "Frame navigation functions must be present");

const context = {
  console,
  Math,
  state: {
    context: {
      sourceTrimInFrame: 24,
      sourceTrimOutFrameExclusive: 45,
      sourceFrameRate: 24
    },
    previewStartFrame: 24,
    currentFrame: 36,
    process: null,
    showTrajectories: false
  },
  elements: {
    video: {
      paused: true,
      currentTime: 0,
      pause: function () { this.paused = true; }
    },
    frameLabel: {},
    timeLabel: {},
    frameSlider: {}
  },
  clamp: function (value, minimum, maximum) {
    return Math.max(minimum, Math.min(maximum, value));
  },
  updateTimeUI: function () {},
  drawOverlay: function () {},
  formatTime: function (seconds) { return String(seconds); }
};
vm.createContext(context);
vm.runInContext(source.slice(start, end), context);
vm.runInContext("setCurrentFrame(36, true)", context);
assert.strictEqual(context.state.currentFrame, 36);
assert.ok(Math.abs(context.elements.video.currentTime - 0.50001) < 1e-9);

const timeupdate = source.match(
  /elements\.video\.addEventListener\("timeupdate", (function \(\) \{[\s\S]*?\n    \})\);/
);
assert.ok(timeupdate, "The video timeupdate handler must be present");
vm.runInContext("onTimeUpdate = " + timeupdate[1], context);
context.elements.video.currentTime = 0.50001;
context.state.currentFrame = 24;
context.onTimeUpdate();
assert.strictEqual(context.state.currentFrame, 36);

context.elements.video.currentTime = 21 / 24;
context.onTimeUpdate();
assert.strictEqual(context.state.currentFrame, 44);

const videoError = source.match(
  /elements\.video\.addEventListener\("error", (function \(\) \{[\s\S]*?\n    \})\);/
);
assert.ok(videoError, "The video error handler must be present");
vm.runInContext("onVideoError = " + videoError[1], context);
context.elements.video.src = "file:///hevc.mp4";
context.elements.video.getAttribute = function (name) {
  return name === "src" ? this.src : null;
};
let emptyClass = false;
context.elements.videoStage = {classList: {add: function (name) {
  if (name === "is-empty") emptyClass = true;
}}};
context.state.context.requiresFFmpegPreview = false;
context.state.previewProcess = null;
context.state.previewError = false;
const fallbackCalls = [];
const messages = [];
context.preparePreview = function (footage, automaticFallback) {
  fallbackCalls.push({footage, automaticFallback});
};
context.updateEmptyPrompt = function () {};
context.setMessage = function (key) { messages.push(key); };
context.fallbackToFFmpegPreview = function () {
  context.state.context.requiresFFmpegPreview = true;
  context.state.previewError = false;
  context.preparePreview(context.state.context, true);
};
context.onVideoError();
assert.strictEqual(fallbackCalls.length, 1);
assert.strictEqual(fallbackCalls[0].automaticFallback, true);
assert.strictEqual(context.state.context.requiresFFmpegPreview, true);

context.state.previewProcess = {};
context.onVideoError();
assert.strictEqual(fallbackCalls.length, 1, "An active conversion must not be restarted");

context.state.previewProcess = null;
context.onVideoError();
assert.strictEqual(fallbackCalls.length, 1, "A converted preview must not loop back into FFmpeg");
assert.strictEqual(emptyClass, true);
assert.strictEqual(context.state.previewError, true);
assert.strictEqual(messages[messages.length - 1], "decodeError");
assert.ok(source.includes("state.context.requiresFFmpegPreview || state.context.sourceKind"));
assert.ok(source.includes('"--video", state.context.sourceMediaPath || state.context.sourcePath'));
assert.ok(source.includes('"--cache-source", context.sourceMediaPath || context.sourcePath'));
assert.ok(source.includes('mediaPath, "probe", "--input"'));
assert.ok(source.includes('elements.video.addEventListener("loadeddata"'));
assert.ok(source.includes('setTimeout(function () { fallbackToFFmpegPreview(); }, 7000)'));

const mediaErrorStart = source.indexOf("  function mediaErrorText(payload) {");
const mediaErrorEnd = source.indexOf("  function attachPreview", mediaErrorStart);
assert.ok(mediaErrorStart >= 0 && mediaErrorEnd > mediaErrorStart);
context.t = function (key) { return key; };
vm.runInContext(source.slice(mediaErrorStart, mediaErrorEnd), context);
assert.strictEqual(context.mediaErrorText({code: "dependencies_missing"}), "dependenciesMissing");
assert.ok(source.includes('backendErrorCode === "dependencies_missing"'));
assert.ok(source.includes('"AI_Point_Tracker", "venv", "Scripts", "python.exe"'));

console.log("Media panel smoke test: OK (timing, codec fallback, runtime diagnostics and paths)");
