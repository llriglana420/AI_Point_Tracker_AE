const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
const extensionRoot = path.join(root, "cep");
const html = fs.readFileSync(path.join(extensionRoot, "index.html"), "utf8");
const panel = fs.readFileSync(path.join(extensionRoot, "js", "panel.js"), "utf8");
const app = fs.readFileSync(path.join(root, "ui", "app.jsx"), "utf8");
const dictionarySource = fs.readFileSync(path.join(extensionRoot, "js", "i18n.js"), "utf8");
const context = {window: {}};
vm.createContext(context);
vm.runInContext(dictionarySource, context);
const i18n = context.window.AIPT_I18N;

const keys = new Set();
for (const match of (html + app).matchAll(/data-i18n(?:-html|-title|-aria)?="([^"]+)"/g)) {
  keys.add(match[1]);
}
for (const match of panel.matchAll(/setMessage\("([^"]+)"/g)) {
  keys.add(match[1]);
}
for (const match of panel.matchAll(/\bt\("([^"]+)"/g)) {
  keys.add(match[1]);
}
[
  "trackBackward",
  "trackForward",
  "trackBoth",
  "nullComplete",
  "nullCompleteWithOccluded",
  "directionBackward",
  "directionForward",
  "previewPreparing",
  "previewFallback"
].forEach((key) => keys.add(key));

assert.ok(keys.size >= 50, "The localization test must cover the complete panel dictionary");
for (const language of ["ru", "en"]) {
  for (const key of keys) {
    assert.ok(i18n.has(language, key), `Missing ${language} translation: ${key}`);
  }
}

const russianMetaFormat = i18n.t("ru", "sourceMetaFormat", {width: 3840, height: 2160, fps: 25});
const russianMetaRange = i18n.t("ru", "sourceMetaRange", {min: 10, max: 99, count: 90});
assert.strictEqual(russianMetaFormat, "3840×2160 · 25 fps");
assert.ok(russianMetaRange.includes("10–99") && russianMetaRange.includes("90"));
assert.ok(!russianMetaFormat.includes("{width}") && !russianMetaRange.includes("{min}"));
assert.strictEqual(
  i18n.t("en", "pythonLaunchError", {error: "spawn failed"}),
  "Could not start Python: spawn failed"
);
assert.strictEqual(i18n.t("en", "trackBoth"), "Track both ways");

for (const match of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
  const resource = match[1];
  if (/^(?:https?:|#|data:)/.test(resource)) continue;
  assert.ok(
    fs.existsSync(path.join(extensionRoot, resource)),
    `Missing HTML resource: ${resource}`
  );
}
for (const id of ["updateButton", "viewerSection", "videoStage", "pythonPath", "checkpointPath", "ffmpegPath", "rollbackVersion", "rollbackButton"]) {
  assert.ok(app.includes(`id="${id}"`), `Missing panel element: ${id}`);
}
assert.ok(app.includes('data-language="ru"') && app.includes('data-language="en"'));
const sourceMetaPosition = app.indexOf('id="sourceMeta"');
const hintPosition = app.indexOf('className="navigation-hint"');
const viewerPosition = app.indexOf('className="viewer-section"');
const videoStagePosition = app.indexOf('id="videoStage"');
assert.ok(sourceMetaPosition >= 0 && sourceMetaPosition < viewerPosition && viewerPosition < hintPosition && hintPosition < videoStagePosition,
  "Navigation hint sits in the viewer toolbar immediately above the video");
const refreshPosition = app.indexOf('id="refreshButton"');
assert.ok(sourceMetaPosition < refreshPosition, "Source metadata comes before the swapped refresh button");
assert.ok(app.includes('id="sourceMetaFormat"') && app.includes('id="sourceMetaRange"'), "Source metadata uses separate format and range lines");
const transportPosition = app.indexOf('className="transport"');
const directionPosition = app.indexOf('className="direction-control"');
assert.ok(
  refreshPosition >= 0 && refreshPosition < viewerPosition && viewerPosition < videoStagePosition && videoStagePosition < transportPosition && transportPosition < directionPosition,
  "Footage refresh stays at the source; transport and persistent direction controls follow the viewer"
);
assert.ok(app.includes('id="partialTrackPanel"') && app.includes('id="partialForwardButton"') && app.includes('id="partialBackwardButton"'));
assert.ok(app.includes("whatsNew.history.map") && app.includes("whats-new-current"));
assert.strictEqual((app.match(/id="refreshButton"/g) || []).length, 1, "Refresh button must exist only once");
assert.ok(app.includes('id="whatsNewButton"') && app.includes('id="whatsNewDialog"'));
assert.ok(app.includes('role="dialog"') && app.includes("aria-modal=") && app.includes('"Escape"'));
assert.ok(panel.includes('WHATS_NEW_STORAGE_KEY = "aipt.whatsNewSeenVersion"'));
assert.ok(panel.includes('restartPanelAfterUpdate') && panel.includes('window.location.replace') && panel.includes('setUpdateFeedback("panelRestarting"'));
assert.ok(!panel.includes('openWhatsNew(payload.version, false)'), "Whats new must open after the panel reload, not before it");
assert.ok(panel.includes('openWhatsNew(CURRENT_VERSION, true)'));
for (const language of ["ru", "en"]) {
  for (const v of ["1.0.9b", "1.0.9c", "1.0.10a", "1.0.10b", "1.0.10", "1.0.11a", "1.0.11", "1.0.12a", "1.0.12", "1.0.13", "1.0.14", "1.0.15a", "1.0.15b", "1.0.16", "1.0.16a", "1.0.17a", "1.0.17b", "1.0.18", "1.0.19a", "1.0.19b", "1.0.19", "1.0.20a"]) assert.ok(i18n.notes(language, v).length >= 4, `Missing localized ${v} release notes: ${language}`);
}
assert.ok(fs.existsSync(path.join(extensionRoot, "backend", "media.py")), "Missing FFmpeg media backend");
assert.ok(
  /<details className="settings"[^>]*>[\s\S]*<details className="custom-paths">[\s\S]*<\/details>[\s\S]*<\/details>/.test(app),
  "Custom paths must remain nested inside engine settings"
);

console.log(`I18n and markup smoke test: OK (${keys.size} keys in RU/EN, resources and controls)`);
