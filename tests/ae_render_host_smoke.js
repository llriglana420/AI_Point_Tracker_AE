const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
const outDir = path.join(root, "tests", `ae-render-mock-${process.pid}`);
fs.mkdirSync(outDir, {recursive: true});

function MockFile(filePath) {
  this.fsName = filePath;
  this.name = path.basename(filePath);
  this.encoding = "";
  this.content = "";
}
MockFile.prototype.exists = true;
MockFile.prototype.open = function (mode) { this.mode = mode; return true; };
MockFile.prototype.write = function (text) { this.content = text; this.savedOnDisk = true; fs.writeFileSync(this.fsName, text, "utf8"); };
MockFile.prototype.close = function () {};
MockFile.prototype.remove = function () {};

let lastWrittenManifest = "";
const pngNames = [];

function MockFolder(folderPath) {
  this.fsName = folderPath;
  this.exists = fs.existsSync(folderPath);
}
MockFolder.prototype.create = function () { fs.mkdirSync(this.fsName, {recursive: true}); this.exists = true; return true; };
MockFolder.prototype.getFiles = function (pattern) {
  // Simulate AE returning unsorted file list with arbitrary zero padding
  const names = pngNames.slice().reverse();
  return names.map((n) => {
    const f = new MockFile(path.join(this.fsName, n));
    f.name = n;
    return f;
  });
};

function makeWorld(failRender) {
  const tempComps = [];
  const userItems = [
    {render: true, removed: false, outputModule: () => ({file: null})},
    {render: true, removed: false, outputModule: () => ({file: null})}
  ];
  const items = [];
  let addedOurItem = null;

  const renderQueue = {
    rendering: false,
    get numItems() { return items.length; },
    item(index) { return items[index - 1]; },
    items: {
      add(comp) {
        const om = {format: "default", template: "", file: null, applyTemplate(name) { this.template = name; }};
        const rq = {
          comp, render: true, removed: false, timeSpanStart: 0, timeSpanDuration: 0,
          outputModule: () => om,
          remove() {
            this.removed = true;
            const idx = items.indexOf(this);
            if (idx >= 0) items.splice(idx, 1);
          }
        };
        addedOurItem = rq;
        items.push(rq);
        return rq;
      }
    },
    render() {
      this.renderedWithFlags = items.map((i) => i.render);
      this.renderedCount = items.filter((i) => i.render).length;
      if (failRender) throw new Error("Simulated AE render failure");
      // Simulate AE output filenames with non-sequential-looking prefix digits and mixed padding
      pngNames.length = 0;
      const startF = Math.round(this.renderTimeSpanStart * 24);
      const cnt = Math.round(this.renderTimeSpanDuration * 24);
      // Deliberately varied filename patterns like AE sequence output (prefix letters shouldn't confuse trailing digits)
      for (let i = cnt - 1; i >= 0; i--) pngNames.push(`opentrack_frame_${String(startF + i).padStart(4, "0")}.png`);
    }
  };
  Object.defineProperty(renderQueue, "renderTimeSpanStart", {get() { return addedOurItem ? addedOurItem.timeSpanStart : 0; }});
  Object.defineProperty(renderQueue, "renderTimeSpanDuration", {get() { return addedOurItem ? addedOurItem.timeSpanDuration : 0; }});

  const itemsApi = {
    addComp(name, w, h, par, duration, fps) {
      const layers = [];
      const comp = {
        name, width: w, height: h, pixelAspect: par, duration, frameRate: fps, removed: false,
        workAreaStart: 0, workAreaDuration: 0,
        layers: {add(src) { const l = {source: src, stretch: 0, startTime: -99}; layers.push(l); return l; }},
        remove() {
          this.removed = true;
          const idx = tempComps.indexOf(this);
          if (idx >= 0) tempComps.splice(idx, 1);
        }
      };
      tempComps.push(comp);
      return comp;
    }
  };
  // Add two pre-existing user render queue items into items array
  userItems.forEach((u) => items.push(u));

  const sourceFile = path.join(root, "test.mp4");
  const videoLayer = {
    id: 77, index: 1, source: {file: {fsName: sourceFile, exists: true}, frameDuration: 1 / 24, duration: 10, width: 1280, height: 720}
  };
  const activeComp = {
    duration: 20, time: 1.25, numLayers: 1,
    layer() { return videoLayer; }
  };

  const project = {
    activeItem: activeComp,
    renderQueue,
    items: itemsApi
  };
  const ctx = {
    console, Math, Number, String, Array, Object, JSON, parseInt, isFinite,
    File: MockFile, Folder: MockFolder,
    CompItem: function () {},
    KeyframeInterpolationType: {LINEAR: 6613},
    app: {project}
  };
  ctx.CompItem = function () {};
  const inst = new ctx.CompItem();
  Object.assign(inst, activeComp);
  project.activeItem = inst;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(root, "cep", "jsx", "hostscript.jsx"), "utf8"), ctx);
  return {ctx, tempComps, userItems, renderQueue, project, videoLayer, activeComp: project.activeItem};
}

try {
  const w = makeWorld(false);
  const contextArg = JSON.stringify({
    layerId: 77, layerIndex: 1, sourcePath: w.videoLayer.source.file.fsName,
    sourceWidth: 1280, sourceHeight: 720, sourceFrameRate: 24,
    sourceTrimInFrame: 12, sourceTrimOutFrameExclusive: 18, sourceDuration: 10, sourceFrameCount: 240
  });
  const optsArg = JSON.stringify({outDir, fileBase: "opentrack_frame"});
  const res = JSON.parse(vm.runInContext(`AIPT_renderLayerFramesToPng(${JSON.stringify(contextArg)}, ${JSON.stringify(optsArg)}, "ru")`, w.ctx));
  assert.strictEqual(res.ok, true, res.error);
  assert.strictEqual(res.frameCount, 6, "Rendered frames 12..17 -> 6 frames");
  assert.strictEqual(res.startFrame, 12);
  assert.strictEqual(w.tempComps.length, 0, "Temporary comp removed from project");
  assert.strictEqual(w.project.renderQueue.numItems, 2, "Our RQ item removed; user's 2 items still present");
  assert.deepStrictEqual(w.userItems.map((u) => u.render), [true, true], "User render flags restored");
  assert.deepStrictEqual(w.renderQueue.renderedWithFlags, [false, false, true], "Only our item rendered (user queue muted during render)");
  assert.strictEqual(w.activeComp.time, 1.25, "Original composition time unchanged/restored");

  const manifest = JSON.parse(fs.readFileSync(res.manifestPath, "utf8"));
  assert.strictEqual(manifest.files.length, 6);
  assert.strictEqual(manifest.start_frame, 12);
  assert.ok(manifest.files[0].endsWith("_0012.png") && manifest.files[5].endsWith("_0017.png"), "PNG paths sorted numerically by frame number");

  // Failure cleanup: user render flags restored and temp items removed even when render throws
  pngNames.length = 0;
  const wf = makeWorld(true);
  const resFail = JSON.parse(vm.runInContext(`AIPT_renderLayerFramesToPng(${JSON.stringify(contextArg)}, ${JSON.stringify(optsArg)}, "ru")`, wf.ctx));
  assert.strictEqual(resFail.ok, false);
  assert.ok(resFail.error.includes("Simulated AE render failure"));
  assert.deepStrictEqual(wf.userItems.map((u) => u.render), [true, true], "User flags restored after render exception");
  assert.strictEqual(wf.tempComps.length, 0, "Temp comp removed after render exception");
  assert.strictEqual(wf.project.renderQueue.numItems, 2, "RQ item removed after render exception");

  // Busy guard
  wf.project.renderQueue.rendering = true;
  const resBusy = JSON.parse(vm.runInContext(`AIPT_renderLayerFramesToPng(${JSON.stringify(contextArg)}, ${JSON.stringify(optsArg)}, "ru")`, wf.ctx));
  assert.strictEqual(resBusy.ok, false);
  assert.ok(resBusy.error.length > 5);

  console.log("AE render host smoke test: OK (trim timeSpan, muted user queue, cleanup on success/error, sorted PNG manifest)");
} finally {
  fs.rmSync(outDir, {recursive: true, force: true});
}
