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
const extensionVersion = manifest.match(new RegExp(`Extension Id="com\\.opentrack\\.panel\\.ui" Version="(${versionPattern})"`))[1];
const backendVersion = backend.match(new RegExp(`^VERSION = "(${versionPattern})"`, "m"))[1];
for (const version of [footerVersion, bundleVersion, extensionVersion, backendVersion]) {
  assert.strictEqual(version, currentVersion, "All displayed and package versions must match");
}
assert.strictEqual(currentVersion, "1.0.20a");
assert.ok(panel.includes("setTimeout(restartPanelAfterUpdate, 900)"));
assert.ok(panel.includes("csInterface.closeExtension()") && panel.includes("window.location.replace(cleanHref"));
assert.ok(!panel.includes("window.location.reload(); }, 900)"), "Must close/reopen the CEP instance, not only reload the URL");
assert.ok(panel.includes('var UPDATE_REPO = "llriglana420/Open_tracker_AE"'));
assert.ok(manifest.includes('<Menu>OpenTrack</Menu>') && manifest.includes('ExtensionBundleName="OpenTrack"'));
assert.ok(manifest.includes('ExtensionBundleId="com.opentrack.panel"'), "ExtensionBundleId uses clean OpenTrack ID since 1.0.16");
assert.ok(manifest.includes('<Extension Id="com.opentrack.panel.ui"'), "Extension Id uses clean OpenTrack ID since 1.0.16");
assert.ok(app.includes('<h1>OpenTrack</h1>'));
assert.ok(app.includes('id="brandAuthorLink"') && app.includes('by anikmua</a>') && app.includes('href="https://t.me/amisarik"') && css.includes('.brand-author'));
assert.ok(panel.includes('openExternalLink("https://t.me/amisarik", event)') && panel.includes('"url.dll,FileProtocolHandler", url'), "Brand author opens Telegram link in default browser via OS handler");
assert.strictEqual(packageJson.author, "anikmua");
for (const legal of ["LICENSE", "THIRD_PARTY_NOTICES.md", "licenses/LICENSE-Apache-2.0.txt", "licenses/LICENSE-MIT.txt", "licenses/LICENSE-BSD-2-Clause.txt", "licenses/LICENSE-BSD-3-Clause.txt"]) {
  const rootBytes = fs.readFileSync(path.join(root, legal));
  const cepBytes = fs.readFileSync(path.join(root, "cep", legal));
  assert.ok(rootBytes.equals(cepBytes), `cep/${legal} must match repository ${legal} byte-for-byte`);
}
assert.ok(fs.readFileSync(path.join(root, "THIRD_PARTY_NOTICES.md"), "utf8").includes("storage.googleapis.com/gresearch/tapnextpp"));
assert.ok(panel.includes('elements.updateButton.addEventListener("click", handleUpdateClick)'));
assert.ok(app.includes("<UpdateStatusBlock />") && app.includes('id="updateRetryButton"'), "Settings modal has inline update status and retry button");
assert.ok(app.indexOf("<UpdateStatusBlock />") > app.indexOf("function SettingsModal()") && app.indexOf("<UpdateStatusBlock />") < app.indexOf("function ViewerOverlaySettings()"), "UpdateStatusBlock lives inside SettingsModal");
assert.ok(panel.includes("setUpdateFeedback") && panel.includes('"aipt:retry-update"') && panel.includes("payload.detail"), "Update feedback with detail & retry event is wired");
assert.ok(css.includes(".update-status-box.is-error") && css.includes(".track-smooth-start-row"), "Styles for update status box and smooth-start row exist");
assert.strictEqual((app.match(/id="updateBadgeButton"/g) || []).length, 1, "Update badge pill exists once in header");
assert.ok(app.includes('data-i18n="updateBadge"') && panel.includes('scheduleAutoUpdateCheck();') && panel.includes('runUpdate("check", null, {auto: true})'));
assert.ok(css.includes(".update-badge-pill[hidden] { display: none !important; }"), "Hidden attribute on pill must not be overridden by flex display");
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

/* Verify inline reopen call + closeExtension flow with fake timers. */
const rStart = panel.indexOf("  function buildInlineReopenHostCall");
const rEnd = panel.indexOf("  function runUpdate");
const timers = [];
const closedCalls = [];
let evalHostCall = "";
let replacedUrl = "";
const restartContext = {
  isCEP: true,
  csInterface: {
    evalScript: (script, cb) => { evalHostCall = script; cb("scheduled"); },
    closeExtension: () => { closedCalls.push(1); }
  },
  window: {location: {href: "file:///C:/ext/index.html", replace: (url) => { replacedUrl = url; }, reload() {}}},
  setTimeout: (fn, ms) => { timers.push({fn, ms}); return timers.length; }
};
vm.createContext(restartContext);
vm.runInContext(panel.slice(rStart, rEnd), restartContext);
restartContext.restartPanelAfterUpdate();
assert.ok(evalHostCall.includes("app.scheduleTask(") && evalHostCall.includes('findMenuCommandId(\\"OpenTrack\\")') && !evalHostCall.includes("AI Point Tracker"));
timers.filter((t) => t.ms === 250).forEach((t) => t.fn());
assert.strictEqual(closedCalls.length, 1, "Panel must close itself after reopen task is scheduled");
const hostEvalVm = {app: {findMenuCommandId: () => 321, executeCommand() {}, scheduleTask: (code) => { vm.runInNewContext(code, {app: {findMenuCommandId: () => 321, executeCommand: (id) => { hostEvalVm.reopened = id; }}}); return 1; }}};
vm.createContext(hostEvalVm);
vm.runInContext(evalHostCall, hostEvalVm);
assert.strictEqual(hostEvalVm.reopened, 321, "Inline host script schedules and runs menu reopen");
const legacyHostVm = {
  app: {
    findMenuCommandId: (name) => (name === "AI Point Tracker" ? 654 : 0),
    executeCommand(id) { this.reopened = id; },
    scheduleTask: (code) => { vm.runInNewContext(code, {app: legacyHostVm.app}); return 1; }
  }
};
vm.createContext(legacyHostVm);
const legacyResponse = vm.runInContext(evalHostCall, legacyHostVm);
assert.notStrictEqual(legacyResponse, "scheduled", "Inline host script must not schedule reopen when OpenTrack menu is missing");
assert.strictEqual(legacyHostVm.app.reopened, undefined, "Inline host script must never execute old AI Point Tracker menu label");
timers.filter((t) => t.ms === 6500).forEach((t) => t.fn());
assert.ok(restartContext.window && replacedUrl.startsWith("file:///C:/ext/index.html?aiptReload="), "Safety fallback uses cache-busted replace");

console.log(`Update panel smoke test: OK (v${currentVersion}, Main/Beta, rollback, React Motion and version sync)`);
