const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
const extensionRoot = path.join(root, "cep");
const source = fs.readFileSync(path.join(extensionRoot, "js", "panel.js"), "utf8");
const start = source.indexOf("  function filePathFromURL");
const end = source.indexOf("  function resolvePython");
assert.ok(start >= 0 && end > start, "Path helper block must exist");
const helpers = source.slice(start, end);

const api = {
  process: {platform: "win32"},
  path: path.win32,
  fs
};

function runWithLocation(locationPath, systemPath) {
  const context = {
    window: {location: {pathname: locationPath}},
    api,
    state: {extensionPath: ""},
    CSInterface: {SystemPath: {EXTENSION: "extension"}},
    csInterface: {getSystemPath: () => systemPath}
  };
  vm.createContext(context);
  vm.runInContext(helpers, context);
  return vm.runInContext("resolveBackend(api)", context);
}

const windowsPath = extensionRoot.replace(/\//g, "\\");
const fileURL = "file:///" + extensionRoot.replace(/\\/g, "/");

let resolved = runWithLocation(
  "/" + extensionRoot.replace(/\\/g, "/") + "/index.html",
  "C:\\missing-extension"
);
assert.strictEqual(resolved.scriptPath, path.join(extensionRoot, "backend", "tracker.py"));
assert.strictEqual(resolved.root, windowsPath);

resolved = runWithLocation("", fileURL);
assert.strictEqual(resolved.scriptPath, path.join(extensionRoot, "backend", "tracker.py"));
assert.strictEqual(resolved.root, windowsPath);

const missing = runWithLocation("/C:/missing/index.html", "C:\\also-missing");
assert.strictEqual(missing.scriptPath, "");
assert.strictEqual(missing.attempts.length, 2);

console.log("Panel path smoke test: OK (location path, file URL, diagnostics)");
