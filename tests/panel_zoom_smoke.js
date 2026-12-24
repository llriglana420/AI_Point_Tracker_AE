const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const source = fs.readFileSync(path.resolve(__dirname, "../cep/js/panel.js"), "utf8");
const start = source.indexOf("  function resizeVideoStage");
const end = source.indexOf("  function drawCircle");
assert.ok(start >= 0 && end > start, "Zoom helper block must exist");
const helpers = source.slice(start, end);

const stageRect = {left: 100, top: 50, width: 400, height: 200};
const stageClasses = new Set();
const context = {
  Math,
  state: {context: {sourceWidth: 960, sourceHeight: 544}, zoom: 1, panX: 0, panY: 0},
  clamp: (value, minimum, maximum) => Math.max(minimum, Math.min(maximum, value)),
  elements: {
    viewerSection: {clientWidth: 800},
    videoStage: {
      style: {},
      getBoundingClientRect: () => stageRect,
      classList: {
        contains: (name) => stageClasses.has(name),
        add: (name) => stageClasses.add(name),
        remove: (name) => stageClasses.delete(name)
      }
    },
    video: {style: {}},
    overlay: {style: {}},
    resetZoomButton: {textContent: ""}
  }
};
vm.createContext(context);
vm.runInContext(helpers, context);

context.resizeVideoStage();
assert.strictEqual(context.elements.videoStage.style.width, "512px");
assert.strictEqual(context.elements.videoStage.style.height, "290px");
context.state.context = {sourceWidth: 2160, sourceHeight: 3840};
context.resizeVideoStage();
assert.strictEqual(context.elements.videoStage.style.width, "288px");
assert.strictEqual(context.elements.videoStage.style.height, "512px");
context.state.context = {sourceWidth: 960, sourceHeight: 544};

let prevented = false;
const pointer = {clientX: 300, clientY: 150, deltaY: -100, deltaMode: 0};
context.handleVideoWheel({
  ...pointer,
  target: null,
  preventDefault: () => { prevented = true; }
});
assert.strictEqual(prevented, true);
assert.ok(context.state.zoom > 1);
assert.strictEqual(context.elements.video.style.transform, context.elements.overlay.style.transform);

const baseBefore = (pointer.clientX - stageRect.left) / 1;
const baseAfter = (pointer.clientX - stageRect.left - context.state.panX) / context.state.zoom;
assert.ok(Math.abs(baseBefore - baseAfter) < 1e-9, "Zoom must remain focused under the cursor");

const transformedCanvasRect = {
  left: stageRect.left + context.state.panX,
  width: stageRect.width * context.state.zoom
};
const sourceX = (pointer.clientX - transformedCanvasRect.left) * 960 / transformedCanvasRect.width;
assert.ok(Math.abs(sourceX - 480) < 1e-9, "Click must map to the same source pixel while zoomed");

context.state.zoom = 2;
context.state.panX = -100;
context.state.panY = -50;
context.applyZoom();
context.handlePanStart({
  button: 1,
  clientX: 300,
  clientY: 150,
  preventDefault: () => {},
  stopPropagation: () => {}
});
assert.strictEqual(context.state.isPanning, true);
context.handlePanMove({clientX: 330, clientY: 170, preventDefault: () => {}});
assert.strictEqual(context.state.panX, -70);
assert.strictEqual(context.state.panY, -30);
assert.strictEqual(context.elements.video.style.transform, context.elements.overlay.style.transform);
context.handlePanEnd({type: "mouseup", button: 1});
assert.strictEqual(context.state.isPanning, false);
assert.strictEqual(stageClasses.has("is-panning"), false);

context.resetZoom();
assert.strictEqual(context.state.zoom, 1);
assert.strictEqual(context.state.panX, 0);
assert.strictEqual(context.state.panY, 0);
assert.strictEqual(context.elements.resetZoomButton.textContent, "100%");

console.log("Panel zoom smoke test: OK (512px preview, cursor focus, middle-button pan, source coordinates)");
