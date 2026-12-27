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
}
Object.defineProperty(MockFile.prototype, "exists", {get() { return fs.existsSync(this.fsName); }});
Object.defineProperty(MockFile.prototype, "length", {
  get() { try { return fs.statSync(this.fsName).size; } catch (e) { return 0; } }
});
MockFile.prototype.open = function (mode) { this.mode = mode; return true; };
MockFile.prototype.write = function (text) { fs.writeFileSync(this.fsName, text, "utf8"); };
MockFile.prototype.close = function () {};
MockFile.prototype.remove = function () { try { fs.rmSync(this.fsName, {force: true}); return true; } catch (e) { return false; } };

function MockFolder(folderPath) {
  this.fsName = folderPath;
  this.exists = fs.existsSync(folderPath);
}
MockFolder.prototype.create = function () { fs.mkdirSync(this.fsName, {recursive: true}); this.exists = true; return true; };
MockFolder.prototype.getFiles = function (pattern) {
  if (pattern !== "*.png" || !fs.existsSync(this.fsName)) return [];
  const names = fs.readdirSync(this.fsName).filter((n) => n.toLowerCase().endsWith(".png")).reverse();
  return names.map((n) => new MockFile(path.join(this.fsName, n)));
};

function makeWorld(options) {
  const opts = options || {};
  const mode = opts.mode || "en";
  const tempComps = [];
  const userItems = [
    {render: true, removed: false, outputModule: () => ({file: null})},
    {render: true, removed: false, outputModule: () => ({file: null})}
  ];
  const items = [];
  let addedOurItem = null;
  const failFlag = {throwOnRender: !!opts.failRender};

  const templateFormats = {
    "Lossless": "Lossless",
    "PNG Sequence": "PNG",
    "Без потерь": "Lossless",
    "PNG-последовательность": "PNG",
    "_HIDDEN X-Factor 16": "PNG",
    "_HIDDEN X-Factor 16 Premul": "PNG",
    "ProRes 4444": "QuickTime"
  };
  const templates = mode === "en"
    ? ["Lossless", "PNG Sequence", "ProRes 4444"]
    : (mode === "noPng"
      ? ["Без потерь", "ProRes 4444"]
      : (mode === "xFactor"
        ? ["Lossless", "mov+a-sound", "TIFF Sequence with Alpha", "_HIDDEN X-Factor 16", "_HIDDEN X-Factor 16 Premul"]
        : ["Без потерь", "ProRes 4444", "PNG-последовательность"]));

  const renderQueue = {
    rendering: false,
    get numItems() { return items.length; },
    item(index) { return items[index - 1]; },
    items: {
      add(comp) {
        const om = {
          formatName: "Lossless", file: null, postRenderAction: "DEFAULT",
          templates: templates.slice(),
          applyTemplate(name) {
            if (!templates.includes(name)) throw new Error("Unknown template: " + name);
            this.formatName = templateFormats[name] || "Lossless";
            this.lastTemplate = name;
          },
          getSettings() {
            return {
              Format: this.formatName,
              "Output File Info": {"File Template": this.formatName === "PNG" ? "opentrack_frame_####.png" : "opentrack_frame.avi"}
            };
          }
        };
        const rq = {
          comp, render: true, removed: false, timeSpanStart: 0, timeSpanDuration: 0, skipFrames: 0, status: "QUEUED",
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
      this.omFormatAtRender = addedOurItem.outputModule(1).formatName;
      this.templateAtRender = addedOurItem.outputModule(1).lastTemplate;
      if (failFlag.throwOnRender) throw new Error("Simulated AE render failure");
      if (this.omFormatAtRender !== "PNG") return;
      const startF = Math.round(addedOurItem.timeSpanStart * 24);
      const totalCnt = Math.round(addedOurItem.timeSpanDuration * 24);
      const cnt = mode === "short" ? Math.max(1, totalCnt - 2) : totalCnt;
      for (let i = 0; i < cnt; i++) {
        const filePath = path.join(outDir, `opentrack_frame_${String(startF + i).padStart(4, "0")}.png`);
        fs.writeFileSync(filePath, "png-frame-" + i);
      }
      this.statusDone(addedOurItem);
    },
    statusDone(rq) { rq.status = "DONE"; }
  };

  const itemsApi = {
    addComp(name, w, h, par, duration, fps) {
      const layers = [];
      const comp = {
        name, width: w, height: h, pixelAspect: par, duration, frameRate: fps, removed: false,
        workAreaStart: 0, workAreaDuration: 0, resolutionFactor: [1, 2], savedTimes: [], savedFactors: [],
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
  userItems.forEach((u) => items.push(u));

  const sourceFile = path.join(root, "test.mp4");
  const videoLayer = {
    id: 77, index: 1, source: {file: {fsName: sourceFile, exists: true}, frameDuration: 1 / 24, duration: 10, width: 1280, height: 720}
  };
  const activeComp = {duration: 20, time: 1.25, numLayers: 1, layer() { return videoLayer; }};
  function MockCompItem() {}
  const inst = new MockCompItem();
  Object.assign(inst, activeComp);

  const project = {activeItem: inst, renderQueue, items: itemsApi};
  const ctx = {
    console, Math, Number, String, Array, Object, JSON, Date, parseInt, isFinite,
    File: MockFile, Folder: MockFolder, $: {sleep() {}},
    CompItem: MockCompItem,
    GetSettingsFormat: {STRING: "STRING"},
    PostRenderAction: {NONE: "NONE"},
    KeyframeInterpolationType: {LINEAR: 6613},
    app: {project}
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(root, "cep", "jsx", "hostscript.jsx"), "utf8"), ctx);
  return {ctx, tempComps, userItems, renderQueue, project, videoLayer, activeComp: project.activeItem, lastComp: () => tempComps[tempComps.length - 1]};
}

try {
  const contextFor = (w) => JSON.stringify({
    layerId: 77, layerIndex: 1, sourcePath: w.videoLayer.source.file.fsName,
    sourceWidth: 1280, sourceHeight: 720, sourceFrameRate: 24,
    sourceTrimInFrame: 12, sourceTrimOutFrameExclusive: 18, sourceDuration: 10, sourceFrameCount: 240
  });
  const runIn = (w, extraOpts) => {
    const optsArg = JSON.stringify(Object.assign({outDir, fileBase: "opentrack_frame"}, extraOpts || {}));
    return JSON.parse(vm.runInContext(
      `AIPT_renderLayerFramesToPng(${JSON.stringify(contextFor(w))}, ${JSON.stringify(optsArg)}, "ru")`, w.ctx
    ));
  };

  // 1. English AE: stock "PNG Sequence" template applies and renders 6 PNGs via Render Queue.
  const w = makeWorld({mode: "en"});
  const res = runIn(w);
  assert.strictEqual(res.ok, true, res.error);
  assert.strictEqual(res.method, "renderQueue");
  assert.strictEqual(w.renderQueue.templateAtRender, "PNG Sequence");
  assert.strictEqual(res.frameCount, 6);
  assert.strictEqual(res.startFrame, 12);
  assert.strictEqual(w.tempComps.length, 0, "Temporary comp removed from project");
  assert.strictEqual(w.project.renderQueue.numItems, 2, "Our RQ item removed; user's 2 items still present");
  assert.deepStrictEqual(w.userItems.map((u) => u.render), [true, true], "User render flags restored");
  assert.deepStrictEqual(w.renderQueue.renderedWithFlags, [false, false, true], "Only our item rendered");
  assert.strictEqual(w.activeComp.time, 1.25, "Original composition time unchanged/restored");

  const manifest = JSON.parse(fs.readFileSync(res.manifestPath, "utf8"));
  assert.strictEqual(manifest.files.length, 6);
  assert.strictEqual(manifest.start_frame, 12);
  assert.strictEqual(manifest.frame_source_method, "renderQueue");
  assert.ok(manifest.files[0].endsWith("_0012.png") && manifest.files[5].endsWith("_0017.png"), "PNG paths sorted numerically");

  // Clean folder before next scenario.
  fs.readdirSync(outDir).forEach((f) => fs.rmSync(path.join(outDir, f), {force: true}));

  // 2. Localized Russian AE: "PNG Sequence" missing -> localized template found and verified.
  const wr = makeWorld({mode: "ru"});
  const resRu = runIn(wr);
  assert.strictEqual(resRu.ok, true, "Russian AE must succeed: " + (resRu.error || ""));
  assert.strictEqual(resRu.method, "renderQueue");
  assert.strictEqual(wr.renderQueue.templateAtRender, "PNG-последовательность");
  assert.strictEqual(resRu.frameCount, 6);
  fs.readdirSync(outDir).forEach((f) => fs.rmSync(path.join(outDir, f), {force: true}));

  // 3. Exact user case: custom pack replaced PNG Sequence, but hidden AE PNG templates _HIDDEN X-Factor exist.
  const wx = makeWorld({mode: "xFactor"});
  const resX = runIn(wx);
  assert.strictEqual(resX.ok, true, "Hidden X-Factor PNG template must be found via Format probe: " + (resX.error || ""));
  assert.strictEqual(resX.method, "renderQueue");
  assert.strictEqual(wx.renderQueue.omFormatAtRender, "PNG", "Format at render time is PNG");
  assert.strictEqual(resX.frameCount, 6);
  const mX = JSON.parse(fs.readFileSync(resX.manifestPath, "utf8"));
  assert.strictEqual(mX.start_frame, 12);
  assert.ok(mX.files[0].endsWith("_0012.png") && mX.files[5].endsWith("_0017.png"));
  assert.strictEqual(wx.tempComps.length, 0);
  assert.deepStrictEqual(wx.userItems.map((u) => u.render), [true, true]);
  fs.readdirSync(outDir).forEach((f) => fs.rmSync(path.join(outDir, f), {force: true}));

  // 4. Truly no PNG template at all (neither named nor hidden): clean error + full cleanup.
  const wn = makeWorld({mode: "noPng"});
  const resNo = runIn(wn);
  assert.strictEqual(resNo.ok, false);
  assert.ok(resNo.error.includes("шаблон"), "Error explains missing PNG template: " + resNo.error);
  assert.ok(resNo.error.includes("Без потерь"), "Error lists available templates");
  assert.deepStrictEqual(wn.userItems.map((u) => u.render), [true, true], "User flags untouched when no PNG template");
  assert.strictEqual(wn.tempComps.length, 0, "Temp comp removed when no PNG template");
  assert.strictEqual(wn.project.renderQueue.numItems, 2, "RQ item removed when no PNG template");

  // 5. Partial Render Queue render: refuse mismatched manifest so track never shifts.
  const ws = makeWorld({mode: "short"});
  const resShort = runIn(ws);
  assert.strictEqual(resShort.ok, false);
  assert.ok(resShort.error.includes("4 / 6"), "Mismatch error reports got/expected: " + resShort.error);
  assert.strictEqual(ws.tempComps.length, 0);

  // 6. Failure cleanup when Render Queue render throws and busy guard.
  const wf = makeWorld({failRender: true});
  const resFail = runIn(wf);
  assert.strictEqual(resFail.ok, false);
  assert.ok(resFail.error.includes("Simulated AE render failure"));
  assert.deepStrictEqual(wf.userItems.map((u) => u.render), [true, true], "User flags restored after render exception");
  assert.strictEqual(wf.tempComps.length, 0, "Temp comp removed after render exception");
  assert.strictEqual(wf.project.renderQueue.numItems, 2, "RQ item removed after render exception");

  wf.project.renderQueue.rendering = true;
  const resBusy = runIn(wf);
  assert.strictEqual(resBusy.ok, false);
  assert.ok(resBusy.error.length > 5);

  console.log("AE render host smoke test: OK (EN/RU and hidden _HIDDEN X-Factor PNG discovery, no-PNG error, count check, cleanup)");
} finally {
  fs.rmSync(outDir, {recursive: true, force: true});
}
