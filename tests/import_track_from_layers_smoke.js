const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
const panel = fs.readFileSync(path.join(root, "cep", "js", "panel.js"), "utf8");
const jsxSource = fs.readFileSync(path.join(root, "cep", "jsx", "hostscript.jsx"), "utf8");
const appJsx = fs.readFileSync(path.join(root, "ui", "app.jsx"), "utf8");
const css = fs.readFileSync(path.join(root, "cep", "css", "panel.css"), "utf8");

/* 1) Button placement between Add point and Edit track, labels and CSS */
const idxAdd = appJsx.indexOf('id="addPointModeButton"');
const idxImport = appJsx.indexOf('id="importTrackButton"');
const idxAdjust = appJsx.indexOf('id="adjustModeButton"');
assert.ok(idxAdd > 0 && idxImport > idxAdd && idxAdjust > idxImport, "importTrackButton sits between addPointModeButton and adjustModeButton");
assert.strictEqual((appJsx.match(/id="importTrackButton"/g) || []).length, 1, "Only one importTrackButton");
assert.ok(/grid-template-columns:\s*minmax\(0,\s*1\.18fr\)\s*minmax\(0,\s*1fr\)\s*minmax\(0,\s*1fr\)/.test(css), "point-mode-actions uses 3 columns");
assert.ok(panel.includes('"addPointModeButton", "importTrackButton", "adjustModeButton"'), "importTrackButton collected in init elements");
assert.ok(panel.includes('if (elements.importTrackButton) elements.importTrackButton.addEventListener("click", importTracksFromHost);'), "Import click handler bound");

const i18nCtx = {window: {}};
vm.runInNewContext(fs.readFileSync(path.join(root, "cep", "js", "i18n.js"), "utf8"), i18nCtx);
const I18N = i18nCtx.window.AIPT_I18N;
assert.strictEqual(I18N.t("ru", "importTrackButton"), "Импорт track");
assert.strictEqual(I18N.t("ru", "adjustMode"), "Править track");
assert.strictEqual(I18N.t("ru", "smoothTitle"), "Сгладить (Smooth Track)");
assert.strictEqual(I18N.t("ru", "smoothIncludeStart"), "Сгладить начало track");
assert.strictEqual(I18N.t("en", "smoothTitle"), "Smooth track");
assert.strictEqual(I18N.t("en", "importTrackButton"), "Import track");
["importTrackTitle", "importTrackBusy", "importTrackDone", "importTrackDoneSkipped", "importTrackEmpty"].forEach(function (k) {
  assert.ok(I18N.has("ru", k) && I18N.has("en", k), "i18n present for " + k);
});

/* 2) JSX import function in mocked AE environment */
function makePosProp(keys) {
  return {
    numKeys: keys.length,
    keyTime: function (i) { return keys[i - 1].t; },
    valueAtTime: function (time) {
      if (!keys.length) return [0, 0];
      if (time <= keys[0].t) return keys[0].v.slice();
      if (time >= keys[keys.length - 1].t) return keys[keys.length - 1].v.slice();
      for (let i = 0; i < keys.length - 1; i++) {
        if (time >= keys[i].t && time <= keys[i + 1].t) {
          const f = (time - keys[i].t) / (keys[i + 1].t - keys[i].t);
          return [keys[i].v[0] + (keys[i + 1].v[0] - keys[i].v[0]) * f, keys[i].v[1] + (keys[i + 1].v[1] - keys[i].v[1]) * f];
        }
      }
      return keys[0].v.slice();
    }
  };
}

function CompItem(name) { this.name = name; this.id = 1; this.width = 1920; this.height = 1080; this.duration = 8; this.time = 1.5; this.selectedLayers = []; this.layersList = []; this.numLayers = 0; }
CompItem.prototype.layer = function (i) { return this.layersList[i - 1]; };

const comp = new CompItem("Import Comp");
const sourcePath = path.join(root, "source.mp4");
// Source layer scaled 50%, positioned at (200, 100) in comp, trimmed from source t=1s (startTime=-1), inPoint=0, outPoint=4
const videoLayer = {
  id: 10, index: 1, name: "Video.mp4", stretch: 100, startTime: -1, inPoint: 0, outPoint: 4, threeDLayer: false,
  source: {file: {fsName: sourcePath}, width: 1920, height: 1080, duration: 6, frameDuration: 0.04},
  compPointToSource: function (p) { return [(p[0] - 200) / 0.5, (p[1] - 100) / 0.5]; },
  sourcePointToComp: function (p) { return [200 + p[0] * 0.5, 100 + p[1] * 0.5]; }
};
const nullA = {
  id: 20, name: "Null_Hero", label: 9,
  property: function () { return {property: function () {
    return makePosProp([{t: 0.2, v: [350, 220]}, {t: 0.6, v: [450, 320]}]); // comp coords: frame 30 -> (300,240) src, frame 40 -> (500,440) src
  }}; }
};
const nullB = {
  id: 21, name: "Solid_Layer", label: 4,
  property: function () { return {property: function () {
    return makePosProp([{t: -0.5, v: [200, 100]}, {t: 2.0, v: [700, 600]}]); // extends before layer inPoint -> should clamp to visible range
  }}; }
};
const staticLayer = {
  id: 22, name: "StaticLayer",
  property: function () { return {property: function () { return makePosProp([]); }}; }
};
comp.layersList = [videoLayer, nullA, nullB, staticLayer];
comp.numLayers = 4;
comp.selectedLayers = [nullA, videoLayer, staticLayer, nullB];

const ctx = {
  console, Math, CompItem, KeyframeInterpolationType: {LINEAR: 6613},
  app: {project: {activeItem: comp, numItems: 0}}
};
vm.createContext(ctx);
vm.runInContext(jsxSource, ctx);

const footageContext = {
  layerId: 10, layerIndex: 1, compId: 1, sourcePath: sourcePath, sourceWidth: 1920, sourceHeight: 1080,
  sourceFrameRate: 25, sourceTrimInFrame: 25, sourceTrimOutFrameExclusive: 125
};
function runImport() {
  const call = "AIPT_importTracksFromSelectedLayers(" + JSON.stringify(JSON.stringify(footageContext)) + ",\"ru\")";
  return JSON.parse(vm.runInContext(call, ctx));
}

const res = runImport();
assert.strictEqual(res.ok, true, res.error);
assert.strictEqual(res.importedCount, 2, "Two valid non-source layers imported");
assert.strictEqual(res.skippedCount, 2, "Source video layer and static (no-key) layer skipped");
assert.strictEqual(comp.selectedLayers.length, 4, "Selected layers array untouched");
assert.strictEqual(comp.time, 1.5, "Composition time restored after import");

const impA = res.layers.find(function (l) { return l.name === "Null_Hero"; });
assert.ok(impA, "Null A imported by layer name");
assert.strictEqual(impA.label, 9, "Layer AE label preserved");
assert.strictEqual(impA.start_frame, 30, "First key at comp 0.2 maps to source frame 30 (layer startTime -1, fps 25)");
assert.strictEqual(impA.positions.length, 11, "Frames 30..40 sampled per frame (11 positions)");
// At t=0.2 pos=(350,220) -> compPointToSource: (350-200)/0.5=300, (220-100)/0.5=240
assert.deepStrictEqual(impA.positions[0], [300, 240], "Coordinates converted from comp space to source pixels with scale/position");
// At midpoint t=0.4 pos=(400,270) -> src=(400,340)
assert.deepStrictEqual(impA.positions[5], [400, 340], "Interpolated mid-keyframe position sampled accurately in source space");
assert.deepStrictEqual(impA.positions[10], [500, 440], "Last key position converted correctly");
assert.ok(impA.occluded.every(function (o) { return o === false; }), "Imported track is visible (not occluded)");

const impB = res.layers.find(function (l) { return l.name === "Solid_Layer"; });
assert.ok(impB.start_frame >= 25, "Clamped to source trim-in (trimInFrame 25) even though layer starts earlier");
assert.ok(impB.positions.length > 10, "Solid layer with Position keys also imported (not restricted to Nulls)");

// Error cases
comp.selectedLayers = [];
const noSel = runImport();
assert.strictEqual(noSel.ok, false, "Fails when nothing selected");
assert.strictEqual(comp.time, 1.5, "comp.time restored on error too");

comp.selectedLayers = [videoLayer];
const srcOnly = runImport();
assert.strictEqual(srcOnly.ok, false, "Fails when only source video layer selected");
assert.ok(/исходный видеослой/i.test(srcOnly.error), "Specific message for source-only selection");

comp.selectedLayers = [staticLayer];
const staticOnly = runImport();
assert.strictEqual(staticOnly.ok, false, "Fails when selected layer has no Position keys");

/* 3) Imported result integrates cleanly with buildGroupResult and manual-edit detection */
const multiCtx = {window: {}};
vm.runInNewContext(fs.readFileSync(path.join(root, "cep", "js", "multi-track.js"), "utf8"), multiCtx);
const M = multiCtx.window.AIPT_Multi;

function extractFunction(src, name) {
  const start = src.indexOf("  function " + name + "(");
  const open = src.indexOf("{", start);
  let depth = 0, end = open;
  for (; end < src.length; end++) {
    if (src[end] === "{") depth++;
    else if (src[end] === "}") { depth--; if (depth === 0) { end++; break; } }
  }
  return src.slice(start, end);
}
const cefSrc = extractFunction(panel, "collectRefineEditedFrames");
const cefCtx = {window: {AIPT_Multi: M}, pointsForGroup: function () { return [ptRef]; }, Math, Number, Object, isFinite};
let ptRef = null;
vm.createContext(cefCtx);
vm.runInContext(cefSrc + "\nthis.collect = collectRefineEditedFrames;", cefCtx);

const item = impA;
const group = {id: "g1", mode: "chain", manualPositions: {}, whenHidden: "model"};
const pt = {
  id: "p1", groupId: "g1", enabled: true, x: item.positions[0][0], y: item.positions[0][1], frame: item.start_frame,
  manualFrames: {}, result: {start_frame: item.start_frame, fps: item.fps, resolution: item.resolution, tracks: [{point: 0, positions: item.positions, occluded: item.occluded, manual: []}]}
};
ptRef = pt;
const built = M.buildGroupResult(group, [pt]);
assert.ok(built && built.tracks[0].positions.length === item.positions.length, "buildGroupResult consumes imported result directly");
assert.deepStrictEqual(JSON.parse(JSON.stringify(built.tracks[0].positions[0])), item.positions[0], "First built position matches imported position");
assert.deepStrictEqual(cefCtx.collect(group, built), [], "Freshly imported track has ZERO manual-edit frames (apply-to-layer won't touch it)");
group.manualPositions[item.start_frame + 3] = [123, 456];
assert.deepStrictEqual(cefCtx.collect(group, built), [item.start_frame + 3], "Only subsequent manual edit is detected for apply-to-layer");

console.log("Import Track from selected layers smoke test: OK");
