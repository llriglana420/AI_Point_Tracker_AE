const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
const panel = fs.readFileSync(path.join(root, "cep", "js", "panel.js"), "utf8");
const app = fs.readFileSync(path.join(root, "ui", "app.jsx"), "utf8");
const manifest = fs.readFileSync(path.join(root, "cep", "CSXS", "manifest.xml"), "utf8");
const backend = fs.readFileSync(path.join(root, "cep", "backend", "tracker.py"), "utf8");
const css = fs.readFileSync(path.join(root, "cep", "css", "panel.css"), "utf8");
const packageJson = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));

const versionPattern = "\\d+\\.\\d+\\.\\d+[a-z]?";
const currentVersion = panel.match(new RegExp(`var CURRENT_VERSION = "(${versionPattern})"`))[1];
const footerVersion = app.match(new RegExp(`id="versionLabel">v(${versionPattern})<`))[1];
const bundleVersion = manifest.match(new RegExp(`ExtensionBundleVersion="(${versionPattern})"`))[1];
const extensionVersion = manifest.match(new RegExp(`Extension Id="com\\.aipointtracker\\.panel\\.ui" Version="(${versionPattern})"`))[1];
const backendVersion = backend.match(new RegExp(`^VERSION = "(${versionPattern})"`, "m"))[1];
for (const version of [footerVersion, bundleVersion, extensionVersion, backendVersion]) {
  assert.strictEqual(version, currentVersion, "All displayed and package versions must match");
}
assert.strictEqual(currentVersion, "1.0.9b");
assert.ok(panel.includes("window.location.reload()") && panel.includes('setTimeout(function () { window.location.reload(); }, 900)'));
assert.ok(panel.includes('var UPDATE_REPO = "llriglana420/AI_Point_Tracker_AE"'));
assert.ok(panel.includes('elements.updateButton.addEventListener("click", handleUpdateClick)'));
assert.ok(panel.includes('elements.rollbackButton.addEventListener("click", handleRollbackClick)'));
assert.ok(panel.includes('"--channel", state.updateChannel'));
assert.ok(panel.includes('runUpdate("rollback", release)'));
assert.ok(panel.includes('window.confirm(t("rollbackConfirm"'));
assert.ok(app.includes('data-update-channel="main"') && app.includes('data-update-channel="beta"'));
assert.ok(app.includes('from "motion/react"'));
assert.ok(app.includes('useSyncExternalStore'));
assert.ok(app.includes('reducedMotion="user"'));
assert.ok(css.includes(".update-button.is-update-available"));
assert.ok(fs.existsSync(path.join(root, "cep", "backend", "updater.py")));
assert.ok(fs.existsSync(path.join(root, "cep", "js", "ui.js")));
assert.strictEqual(packageJson.dependencies.motion, "11.18.2");
assert.strictEqual(packageJson.dependencies.react, "18.3.1");

const start = panel.indexOf("  function parseUpdaterPayload");
const end = panel.indexOf("  function runUpdate");
assert.ok(start >= 0 && end > start);
const context = {t: (key) => key};
vm.createContext(context);
vm.runInContext(panel.slice(start, end), context);
const parsed = context.parseUpdaterPayload('log\n{"ok":true,"version":"1.0.8"}\n');
assert.strictEqual(parsed.ok, true);
assert.strictEqual(parsed.version, "1.0.8");
assert.strictEqual(context.parseUpdaterPayload("not-json"), null);
assert.strictEqual(context.updateErrorText({code: "network"}), "updateError_network");
assert.strictEqual(context.updateErrorText({code: "rate_limited"}), "updateError_rate_limited");
assert.strictEqual(context.updateErrorText({code: "invalid_package"}), "updateError_invalid_package");
assert.strictEqual(context.updateErrorText({code: "install_failed"}), "updateError_install_failed");
assert.strictEqual(context.updateErrorText({code: "no_releases"}), "updateError_no_releases");

console.log(`Update panel smoke test: OK (v${currentVersion}, Main/Beta, rollback, React Motion and version sync)`);
