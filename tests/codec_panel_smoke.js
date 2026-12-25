const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const EventEmitter = require("events");

const root = path.resolve(__dirname, "..");
const source = fs.readFileSync(path.join(root, "cep", "js", "panel.js"), "utf8");
const probeCode = source.slice(source.indexOf("  function probeVideoCodec("), source.indexOf("  function preparePreview(", source.indexOf("  function probeVideoCodec(")));
const routeStart = source.indexOf("  function prepareSourcePreview(");
const routeCode = source.slice(routeStart, source.indexOf("\n  function ", routeStart + 10));

function runRoute(info) {
  return new Promise((resolve, reject) => {
    const contextObj = {sourcePath: path.join(root, "source.mp4"), sourceExtension: "mp4", sourceKind: "movie", requiresFFmpegPreview: false};
    const calls = {preview: [], direct: [], messages: []};
    const context = {
      Promise, Error, String, JSON, console, setTimeout, clearTimeout,
      state: {context: contextObj, previewRequestId: 0, probeProcess: null, previewProcess: null, previewError: false},
      elements: {ffmpegPath: {value: ""}},
      getNode: () => ({
        path, fs: {existsSync: () => true}, process: {env: {}},
        spawn: () => {
          const child = new EventEmitter();
          child.stdout = new EventEmitter(); child.stderr = new EventEmitter();
          child.stdout.setEncoding = () => child.stdout; child.stderr.setEncoding = () => child.stderr;
          const payload = JSON.stringify({type: "codec", ...info}) + "\n";
          process.nextTick(() => {
            child.stdout.emit("data", payload.slice(0, 17));
            child.stdout.emit("data", payload.slice(17));
            child.emit("close", 0);
          });
          return child;
        }
      }),
      resolveBackend: () => ({root: path.join(root, "cep")}), resolvePython: () => "python",
      updateButtons: () => {}, setProgress: () => {}, setMessage: () => {},
      setRawMessage: (text) => calls.messages.push(text),
      preparePreview: (ctx, automatic) => calls.preview.push({ctx, automatic}),
      attachPreview: (file, start, converted) => calls.direct.push({file, start, converted}),
      t: (key, params) => params && params.codec ? `${key}:${params.codec}` : key
    };
    vm.createContext(context);
    vm.runInContext(probeCode + "\n" + routeCode, context);
    context.prepareSourcePreview(contextObj);
    const timer = setInterval(() => {
      if (calls.preview.length || calls.direct.length) {
        clearInterval(timer); resolve({calls, contextObj});
      }
    }, 10);
    setTimeout(() => { clearInterval(timer); reject(new Error("Route timeout")); }, 1000);
  });
}

(async () => {
  const hevc = await runRoute({codec: "hevc", displayName: "HEVC (Main 10)", directPreview: false});
  assert.strictEqual(hevc.contextObj.requiresFFmpegPreview, true, "HEVC sets FFmpeg flag used by tracking too");
  assert.strictEqual(hevc.calls.preview.length, 1);
  assert.strictEqual(hevc.calls.direct.length, 0);
  assert.ok(hevc.calls.messages.some((m) => m.includes("HEVC (Main 10)")));

  const h264 = await runRoute({codec: "h264", displayName: "H264", directPreview: true});
  assert.strictEqual(h264.contextObj.requiresFFmpegPreview, false);
  assert.strictEqual(h264.calls.direct.length, 1);
  assert.strictEqual(h264.calls.preview.length, 0);
  console.log("Codec panel smoke test: OK (chunked probe, HEVC -> FFmpeg preview+tracking, H.264 direct)");
})().catch((error) => { console.error(error); process.exitCode = 1; });
