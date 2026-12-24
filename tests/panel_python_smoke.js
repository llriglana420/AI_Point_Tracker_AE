const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
const source = fs.readFileSync(path.join(root, "cep", "js", "panel.js"), "utf8");
const start = source.indexOf("  function pythonHasRuntime");
const end = source.indexOf("  function compactStderr");
assert.ok(start >= 0 && end > start, "Python resolver block must exist");
assert.ok(source.includes("spawnSync: childProcess.spawnSync"), "CEP Node API must expose spawnSync");

const custom = "C:\\Python313\\python.exe";
const persistent = "C:\\Users\\Test\\AppData\\Local\\AI_Point_Tracker\\venv\\Scripts\\python.exe";

function resolve({configured = "", valid = [], existing = [], environment = {}} = {}) {
  const calls = [];
  const api = {
    process: {platform: "win32", env: environment},
    path: path.win32,
    fs: {existsSync: candidate => existing.includes(candidate)},
    spawnSync: (candidate, args, options) => {
      calls.push({candidate, args, options});
      if (candidate.includes("missing")) return {error: new Error("not found"), status: null};
      return {status: valid.includes(candidate) ? 0 : 1};
    }
  };
  const context = {
    api,
    state: {extensionPath: "C:\\extension"},
    elements: {pythonPath: {value: configured}}
  };
  vm.createContext(context);
  vm.runInContext(source.slice(start, end), context);
  const selected = vm.runInContext("resolvePython(api)", context);
  return {selected, calls};
}

let result = resolve({
  configured: custom,
  valid: [custom, persistent],
  environment: {LOCALAPPDATA: "C:\\Users\\Test\\AppData\\Local"}
});
assert.strictEqual(result.selected, custom, "A working custom Python keeps priority");
assert.strictEqual(result.calls.length, 1, "Later candidates are not probed unnecessarily");
assert.strictEqual(result.calls[0].args[0], "-c");
for (const dependency of ["numpy", "cv2", "torch", "torchvision", "imageio_ffmpeg", "einops", "tapnet"]) {
  assert.ok(result.calls[0].args[1].includes(dependency), `Probe must check ${dependency}`);
}
assert.strictEqual(result.calls[0].options.timeout, 10000);

result = resolve({
  configured: custom,
  valid: [persistent],
  environment: {LOCALAPPDATA: "C:\\Users\\Test\\AppData\\Local"}
});
assert.strictEqual(result.selected, persistent, "Invalid saved Python falls back to the installed runtime");
assert.strictEqual(result.calls[0].candidate, custom);
assert.strictEqual(result.calls[result.calls.length - 1].candidate, persistent);

result = resolve({
  configured: custom,
  valid: [persistent],
  environment: {USERPROFILE: "C:\\Users\\Test"}
});
assert.strictEqual(result.selected, persistent, "USERPROFILE provides a LocalAppData fallback");

result = resolve({configured: custom, valid: [], existing: [persistent]});
assert.strictEqual(result.selected, custom, "Invalid custom path remains the final diagnostic fallback");

result = resolve({valid: [], existing: [persistent], environment: {
  LOCALAPPDATA: "C:\\Users\\Test\\AppData\\Local"
}});
assert.strictEqual(result.selected, persistent, "Existing runtime remains the fallback when probes fail");

result = resolve({configured: "C:\\missing\\python.exe", valid: [persistent], environment: {
  LOCALAPPDATA: "C:\\Users\\Test\\AppData\\Local"
}});
assert.strictEqual(result.selected, persistent, "Launch errors are handled without aborting detection");

console.log("Panel Python smoke test: OK (custom priority, runtime fallback, dependency probes)");
