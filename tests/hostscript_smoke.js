const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
let createdNull = null;
const createdNulls = [];

function PositionProperty() {
  this.numKeys = 0;
  this.times = [];
  this.values = [];
  this.interpolations = [];
}
PositionProperty.prototype.setValuesAtTimes = function (times, values) {
  this.times = times;
  this.values = values;
  this.numKeys = times.length;
};
PositionProperty.prototype.setInterpolationTypeAtKey = function (key, incoming, outgoing) {
  this.interpolations.push([key, incoming, outgoing]);
};
PositionProperty.prototype.valueAtTime = function () { return [0, 0]; };

function CompItem(name) {
  this.name = name;
  this.width = 960;
  this.height = 544;
  this.duration = 4;
  this.time = 0.5;
  this.numLayers = 1;
  this.layers = {
    addNull: function () {
      const position = new PositionProperty();
      const rotation = new PositionProperty();
      const scale = new PositionProperty();
      const opacity = new PositionProperty();
      const props = {Position: position, Rotation: rotation, Scale: scale, Opacity: opacity};
      createdNull = {
        name: "",
        label: 0,
        comment: "",
        selected: false,
        rotation,
        scale,
        opacity,
        property: function (group) {
          assert.strictEqual(group, "Transform");
          return {property: function (propertyName) {
            assert.ok(props[propertyName], "Unknown Transform property: " + propertyName);
            return props[propertyName];
          }};
        },
        moveBefore: function () {}
      };
      createdNull.position = position;
      createdNulls.push(createdNull);
      return createdNull;
    }
  };
}
CompItem.prototype.layer = function () { return this.videoLayer; };

const comp = new CompItem("Smoke Comp");
const file = {fsName: path.join(root, "test.mp4"), exists: true};
const videoLayer = {
  id: 42,
  index: 1,
  name: "test.mp4",
  source: {
    file,
    name: "test.mp4",
    width: 960,
    height: 544,
    duration: 45 / 24,
    frameDuration: 1 / 24,
    pixelAspect: 1
  },
  timeRemapEnabled: false,
  stretch: 100,
  startTime: -1,
  inPoint: 0,
  outPoint: 2,
  threeDLayer: false,
  selected: true,
  sourcePointToComp: function (point) {
    return [
      480 + (point[0] - 480) * 0.5 + comp.time * 10,
      272 + (point[1] - 272) * 0.5
    ];
  },
  property: function () {
    return {property: function (name) {
      const values = {Position: [480, 272], "Anchor Point": [480, 272], Scale: [50, 50], Rotation: 0};
      return {valueAtTime: function () { return values[name]; }};
    }};
  }
};
comp.videoLayer = videoLayer;
comp.selectedLayers = [videoLayer];

function LocalFile(filePath) {
  this.path = filePath;
  this.exists = fs.existsSync(filePath);
}
LocalFile.prototype.open = function () { return true; };
LocalFile.prototype.read = function () { return fs.readFileSync(this.path, "utf8"); };
LocalFile.prototype.close = function () {};

const context = {
  console,
  Math,
  CompItem,
  File: LocalFile,
  KeyframeInterpolationType: {LINEAR: 6613},
  app: {
    project: {activeItem: comp},
    undoGroupOpen: false,
    beginUndoGroup: function () { this.undoGroupOpen = true; },
    endUndoGroup: function () { this.undoGroupOpen = false; },
    executedCommands: [],
    scheduledTasks: [],
    findMenuCommandId: function (name) {
      if (name === "OpenTrack") return 918273;
      if (name === "AI Point Tracker") return 918274;
      return 0;
    },
    executeCommand: function (id) { this.executedCommands.push(id); },
    scheduleTask: function (code, delay, repeat) {
      this.scheduledTasks.push({code: code, delay: delay, repeat: repeat});
      return 555;
    }
  }
};
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(root, "cep", "jsx", "hostscript.jsx"), "utf8"), context);

const footage = JSON.parse(vm.runInContext("AIPT_getFootageContext()", context));
assert.strictEqual(footage.ok, true, footage.error);
assert.strictEqual(footage.layerId, 42);
assert.strictEqual(footage.currentSourceTime, 1.5);
assert.strictEqual(footage.currentSourceFrame, 36);
assert.strictEqual(footage.sourceTrimInFrame, 24);
assert.strictEqual(footage.sourceTrimOutFrameExclusive, 45);
assert.strictEqual(footage.sourceTrimInTime, 1);

const call = "AIPT_applyTrackToNull(" + JSON.stringify(JSON.stringify(footage)) + "," +
  JSON.stringify(path.join(root, "tracks.json")) + ")";
const applied = JSON.parse(vm.runInContext(call, context));
assert.strictEqual(applied.ok, true, applied.error);
assert.strictEqual(applied.keyframes, 13);
assert.strictEqual(applied.occludedFrames, 8);
assert.strictEqual(comp.time, 0.5, "Composition time must be restored");
assert.strictEqual(context.app.undoGroupOpen, false);
assert.strictEqual(createdNull.selected, true);
assert.strictEqual(videoLayer.selected, false);
assert.strictEqual(createdNull.position.numKeys, 13);
assert.strictEqual(createdNull.position.times[0], 0);
assert.ok(Math.abs(createdNull.position.times[1] - 1 / 24) < 1e-9);
const source = JSON.parse(fs.readFileSync(path.join(root, "tracks.json"), "utf8"));
const firstPoint = source.tracks[0].positions[24];
assert.ok(Math.abs(createdNull.position.values[0][0] - (480 + (firstPoint[0] - 480) * 0.5)) < 1e-9);
assert.ok(Math.abs(createdNull.position.values[0][1] - (272 + (firstPoint[1] - 272) * 0.5)) < 1e-9);
assert.strictEqual(createdNull.position.interpolations.length, 13);

const multiA = JSON.parse(JSON.stringify(source));
const multiB = JSON.parse(JSON.stringify(source));
multiA.fps = 24;
multiB.fps = 24;
multiA.tracks = [multiA.tracks[0]];
multiB.tracks = [JSON.parse(JSON.stringify(multiA.tracks[0]))];
multiB.tracks[0].positions = multiB.tracks[0].positions.map((p) => [p[0] + 80, p[1] - 40]);
const multiCall = "AIPT_applyTracksToNulls(" + JSON.stringify(JSON.stringify(footage)) + "," +
  JSON.stringify(JSON.stringify([
    {name: "Object A", label: 4, result: multiA},
    {name: "Object B", label: 5, result: multiB}
  ])) + ",'ru')";
const multiApplied = JSON.parse(vm.runInContext(multiCall, context));
assert.strictEqual(multiApplied.ok, true, multiApplied.error);
assert.strictEqual(multiApplied.nullCount, 2);
assert.strictEqual(createdNulls.length, 3, "Single apply plus two multi Nulls, with old fixture fallback kept separate");
assert.strictEqual(createdNulls[1].name, "Object A");
assert.strictEqual(createdNulls[2].name, "Object B");
assert.strictEqual(createdNulls[2].label, 5);
assert.strictEqual(createdNulls[2].position.numKeys, 13);
assert.strictEqual(comp.time, 0.5);
assert.strictEqual(context.app.undoGroupOpen, false);

file.fsName = path.join(root, "shot_0100.exr");
videoLayer.source.name = "shot_0100.exr";
const sequenceFootage = JSON.parse(vm.runInContext("AIPT_getFootageContext()", context));
assert.strictEqual(sequenceFootage.ok, true, sequenceFootage.error);
assert.strictEqual(sequenceFootage.sourceKind, "sequence");
assert.ok(sequenceFootage.sourceInputPath.endsWith("shot_%04d.exr"));
assert.strictEqual(sequenceFootage.sourceSequenceStart, 100);
assert.strictEqual(sequenceFootage.sourceColorSpace, "linear");
assert.strictEqual(sequenceFootage.requiresFFmpegPreview, true);

function descriptor(fileName) {
  return JSON.parse(vm.runInContext(
    "AIPT_stringify(AIPT_sequenceDescriptor(" + JSON.stringify(fileName) + "))", context
  ));
}
const exrRange = descriptor("frame_[00000-00032].exr");
assert.strictEqual(exrRange.pattern, "frame_%05d.exr");
assert.strictEqual(exrRange.start, 0);
assert.strictEqual(exrRange.firstPath, "frame_00000.exr");
const pngRange = descriptor("rgba_[00001-00376]_.png");
assert.strictEqual(pngRange.pattern, "rgba_%05d_.png");
assert.strictEqual(pngRange.start, 1);
assert.strictEqual(pngRange.firstPath, "rgba_00001_.png");
const pngConcrete = descriptor("rgba_00001_.png");
assert.strictEqual(pngConcrete.pattern, "rgba_%05d_.png", "Concrete sequence filename with underscore before extension builds FFmpeg pattern");
assert.strictEqual(pngConcrete.start, 1);
assert.strictEqual(pngConcrete.firstPath, "rgba_00001_.png");

file.fsName = path.join(root, "rgba_00001_.png");
videoLayer.source.name = "rgba_00001_.png";
const concreteFootage = JSON.parse(vm.runInContext("AIPT_getFootageContext()", context));
assert.strictEqual(concreteFootage.ok, true, concreteFootage.error);
assert.ok(concreteFootage.sourceInputPath.endsWith("rgba_%05d_.png"));
assert.strictEqual(concreteFootage.sourceSequenceStart, 1);

file.fsName = path.join(root, "rgba_[00001-00376]_.png");
videoLayer.source.name = "rgba_[00001-00376]_.png";
const rangedFootage = JSON.parse(vm.runInContext("AIPT_getFootageContext()", context));
assert.strictEqual(rangedFootage.ok, true, rangedFootage.error);
assert.ok(rangedFootage.sourceInputPath.endsWith("rgba_%05d_.png"));
assert.ok(rangedFootage.sourceMediaPath.endsWith("rgba_00001_.png"));
assert.strictEqual(rangedFootage.sourceSequenceStart, 1);
assert.strictEqual(rangedFootage.sourceColorSpace, "srgb");

const reopenScheduled = JSON.parse(vm.runInContext("AIPT_schedulePanelReopen(1500)", context));
assert.strictEqual(reopenScheduled.ok, true, reopenScheduled.error);
assert.strictEqual(reopenScheduled.taskId, 555);
assert.strictEqual(context.app.scheduledTasks.length, 1);
assert.strictEqual(context.app.scheduledTasks[0].delay, 1500);
assert.strictEqual(context.app.scheduledTasks[0].repeat, false);
vm.runInContext(context.app.scheduledTasks[0].code, context);
assert.deepStrictEqual(context.app.executedCommands, [918273], "Scheduled reopen must execute the new brand menu command");
vm.runInContext('app.findMenuCommandId = function (name) { return name === "AI Point Tracker" ? 918274 : 0; };', context);
const scheduledBeforeLegacy = context.app.scheduledTasks.length;
const legacyReopen = JSON.parse(vm.runInContext("AIPT_schedulePanelReopen(1500)", context));
assert.strictEqual(legacyReopen.ok, false, "Reopen must never open an unrelated AI Point Tracker script menu");
assert.strictEqual(context.app.scheduledTasks.length, scheduledBeforeLegacy, "No task scheduled for foreign menu label");
assert.deepStrictEqual(context.app.executedCommands, [918273], "Legacy AI Point Tracker menu command must not execute");
vm.runInContext('app.findMenuCommandId = function (name) { return name === "OpenTrack" ? 918273 : 0; };', context);


/* Transform group item writes Rotation and Scale keyframes when requested. */
file.fsName = path.join(root, "test.mp4");
videoLayer.source.name = "test.mp4";
const tfResult = JSON.parse(JSON.stringify(source));
tfResult.fps = 24;
tfResult.tracks = [JSON.parse(JSON.stringify(source.tracks[0]))];
tfResult.rotation = tfResult.tracks[0].positions.map((_, idx) => idx * 2);
tfResult.scale = tfResult.tracks[0].positions.map((_, idx) => [100 + idx, 100 + idx]);
const tfCall = "AIPT_applyTracksToNulls(" + JSON.stringify(JSON.stringify(footage)) + "," +
  JSON.stringify(JSON.stringify([
    {name: "Transform Null", label: 4, result: tfResult, props: {position: true, rotation: true, scale: true}}
  ])) + ",'en')";
const tfApplied = JSON.parse(vm.runInContext(tfCall, context));
assert.strictEqual(tfApplied.ok, true, tfApplied.error);
const tfNull = createdNulls[createdNulls.length - 1];
const visIdx = tfResult.tracks[0].positions.map((_, idx) => {
  const compTime = videoLayer.startTime + (tfResult.start_frame + idx) / tfResult.fps * videoLayer.stretch / 100;
  return (tfResult.tracks[0].occluded[idx] || compTime < videoLayer.inPoint - 1e-5 || compTime > videoLayer.outPoint + 1e-5) ? -1 : idx;
}).filter((idx) => idx >= 0);
assert.strictEqual(tfNull.position.numKeys, visIdx.length);
assert.strictEqual(tfNull.rotation.numKeys, visIdx.length);
assert.strictEqual(tfNull.rotation.values[5], visIdx[5] * 2);
assert.strictEqual(tfNull.scale.numKeys, visIdx.length);
assert.deepStrictEqual(Array.from(tfNull.scale.values[3]), [100 + visIdx[3], 100 + visIdx[3]]);

/* Time stretch 50% / 200% and -0 / negative zero startTime edge cases: comp.time must never be negative or -0. */
let rawCompTime = 0.25;
Object.defineProperty(comp, "time", {
  configurable: true,
  get() { return rawCompTime; },
  set(value) {
    if (value < 0 || Object.is(value, -0)) throw new Error("AE Value out of range: " + value);
    rawCompTime = value;
  }
});
const originalLayerStretch = videoLayer.stretch;
const originalLayerStart = videoLayer.startTime;
const originalLayerIn = videoLayer.inPoint;
const originalLayerOut = videoLayer.outPoint;
const originalResultStart = source.tracks[0].positions.length;
for (const stretchPct of [50, 200]) {
  videoLayer.stretch = stretchPct;
  videoLayer.startTime = 0.2;
  videoLayer.inPoint = 0.2;
  videoLayer.outPoint = 3.0;
  const stretchResult = {
    start_frame: 0, fps: 24, resolution: [960, 544],
    tracks: [{positions: Array.from({length: 30}, (_, i) => [100 + i, 200 + i]), occluded: []}]
  };
  const out = JSON.parse(vm.runInContext("AIPT_applyTracksToNulls(" + JSON.stringify(JSON.stringify(footage)) + "," +
    JSON.stringify(JSON.stringify([{name: "Stretch " + stretchPct, result: stretchResult}])) + ",'en')", context));
  assert.strictEqual(out.ok, true, `Stretch ${stretchPct}% apply failed: ${out.error}`);
  const sNull = createdNulls[createdNulls.length - 1];
  for (let k = 0; k < sNull.position.times.length; k++) {
    const t = sNull.position.times[k];
    const expected = 0.2 + (k) / 24 * stretchPct / 100;
    assert.ok(Math.abs(t - expected) < 1e-9, `Stretch ${stretchPct}% key ${k}: expected ${expected}, got ${t}`);
  }
}
/* Layer starting at -1/24s: first frame in comp lands on -1/24 -> skipped or clamped, never throws Value out of range. */
videoLayer.stretch = 100;
videoLayer.startTime = -1 / 24 - 1e-12;
videoLayer.inPoint = -1 / 24 - 1e-12;
videoLayer.outPoint = 3.0;
const edgeResult = {
  start_frame: 0, fps: 24, resolution: [960, 544],
  tracks: [{positions: Array.from({length: 6}, (_, i) => [100 + i, 200 + i]), occluded: []}]
};
const edgeOut = JSON.parse(vm.runInContext("AIPT_applyTracksToNulls(" + JSON.stringify(JSON.stringify(footage)) + "," +
  JSON.stringify(JSON.stringify([{name: "Edge -0", result: edgeResult}])) + ",'en')", context));
assert.strictEqual(edgeOut.ok, true, `Negative-zero edge failed: ${edgeOut.error}`);
const edgeNull = createdNulls[createdNulls.length - 1];
for (const t of edgeNull.position.times) assert.ok(t >= 0 && !Object.is(t, -0), "Key time must be >= 0 and never -0");
const singleEdge = JSON.parse(vm.runInContext("AIPT_applyTrackToNull(" + JSON.stringify(JSON.stringify(footage)) + "," +
  JSON.stringify(path.join(root, "tracks.json")) + ")", context));
assert.strictEqual(singleEdge.ok, true, `Single Null negative edge failed: ${singleEdge.error}`);

videoLayer.stretch = originalLayerStretch;
videoLayer.startTime = originalLayerStart;
videoLayer.inPoint = originalLayerIn;
videoLayer.outPoint = originalLayerOut;

/* activeItem is a FootageItem (user clicked Project panel during tracking): must still find original comp. */
comp.id = 777;
const footageItemMock = {name: "other_video.mp4"};
context.app.project.activeItem = footageItemMock;
context.app.project.numItems = 1;
context.app.project.item = function (i) { return i === 1 ? comp : null; };
const lostFocusContext = JSON.parse(JSON.stringify(footage));
lostFocusContext.compId = 777;
const lostFocusCall = "AIPT_applyTracksToNulls(" + JSON.stringify(JSON.stringify(lostFocusContext)) + "," +
  JSON.stringify(JSON.stringify([{name: "Null From Footage Focus", result: multiA}])) + ",'ru')";
const lostFocusApplied = JSON.parse(vm.runInContext(lostFocusCall, context));
assert.strictEqual(lostFocusApplied.ok, true, `Must create Null even when activeItem is Footage: ${lostFocusApplied.error}`);
assert.strictEqual(createdNulls[createdNulls.length - 1].name, "Null From Footage Focus");
assert.strictEqual(comp.time, 0.25, "Target comp time restored after creating Null in background");
context.app.project.activeItem = comp;

console.log("Host JSX transform properties: OK");
console.log("Host JSX smoke test: OK (13 keys, 8 occluded frames, numbered/ranged sequences, scheduled panel reopen)");
