const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
const panel = fs.readFileSync(path.join(root, "cep", "js", "panel.js"), "utf8");
const html = fs.readFileSync(path.join(root, "cep", "index.html"), "utf8");
const manifest = fs.readFileSync(path.join(root, "cep", "CSXS", "manifest.xml"), "utf8");
const backend = fs.readFileSync(path.join(root, "cep", "backend", "tracker.py"), "utf8");
const css = fs.readFileSync(path.join(root, "cep", "css", "panel.css"), "utf8");

const currentVersion = panel.match(/var CURRENT_VERSION = "(\d+\.\d+\.\d+)"/)[1];
const footerVersion = html.match(/id="versionLabel">v(\d+\.\d+\.\d+)</)[1];
const bundleVersion = manifest.match(/ExtensionBundleVersion="(\d+\.\d+\.\d+)"/)[1];
const extensionVersion = manifest.match(/Extension Id="com\.aipointtracker\.panel\.ui" Version="(\d+\.\d+\.\d+)"/)[1];
const backendVersion = backend.match(/^VERSION = "(\d+\.\d+\.\d+)"/m)[1];
for (const version of [footerVersion, bundleVersion, extensionVersion, backendVersion]) {
  assert.strictEqual(version, currentVersion, "All displayed and package versions must match");
}
assert.ok(panel.includes('var UPDATE_REPO = "llriglana420/AI_Point_Tracker_AE"'));
assert.ok(panel.includes('elements.updateButton.addEventListener("click", handleUpdateClick)'));
assert.ok(panel.includes('state.updatePhase === "available" ? "install" : "check"'));
assert.ok(css.includes(".update-button.is-update-available"));
assert.ok(fs.existsSync(path.join(root, "cep", "backend", "updater.py")));

const start = panel.indexOf("  function parseUpdaterPayload");
const end = panel.indexOf("  function runUpdate");
assert.ok(start >= 0 && end > start);
const context = {t: (key) => key};
vm.createContext(context);
vm.runInContext(panel.slice(start, end), context);
const parsed = context.parseUpdaterPayload('log\n{"ok":true,"version":"1.0.1"}\n');
assert.strictEqual(parsed.ok, true);
assert.strictEqual(parsed.version, "1.0.1");
assert.strictEqual(context.parseUpdaterPayload("not-json"), null);
assert.strictEqual(context.updateErrorText({code: "network"}), "updateError_network");
assert.strictEqual(context.updateErrorText({code: "rate_limited"}), "updateError_rate_limited");
assert.strictEqual(context.updateErrorText({code: "invalid_package"}), "updateError_invalid_package");
assert.strictEqual(context.updateErrorText({code: "install_failed"}), "updateError_install_failed");

console.log(`Update panel smoke test: OK (v${currentVersion}, parser, errors, repository and version sync)`);
