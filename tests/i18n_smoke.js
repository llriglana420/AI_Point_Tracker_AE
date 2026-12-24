const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
const extensionRoot = path.join(root, "cep");
const html = fs.readFileSync(path.join(extensionRoot, "index.html"), "utf8");
const panel = fs.readFileSync(path.join(extensionRoot, "js", "panel.js"), "utf8");
const dictionarySource = fs.readFileSync(path.join(extensionRoot, "js", "i18n.js"), "utf8");
const context = {window: {}};
vm.createContext(context);
vm.runInContext(dictionarySource, context);
const i18n = context.window.AIPT_I18N;

const keys = new Set();
for (const match of html.matchAll(/data-i18n(?:-html|-title|-aria)?="([^"]+)"/g)) {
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

const russianMeta = i18n.t("ru", "sourceMeta", {
  width: 3840,
  height: 2160,
  fps: 25,
  min: 10,
  max: 99,
  count: 90
});
assert.ok(russianMeta.includes("3840×2160"));
assert.ok(russianMeta.includes("10–99"));
assert.ok(!russianMeta.includes("{width}"));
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
for (const id of ["updateButton", "viewerSection", "videoStage", "pythonPath", "checkpointPath", "ffmpegPath"]) {
  assert.ok(html.includes(`id="${id}"`), `Missing panel element: ${id}`);
}
assert.ok(html.includes('data-language="ru"') && html.includes('data-language="en"'));
assert.ok(fs.existsSync(path.join(extensionRoot, "backend", "media.py")), "Missing FFmpeg media backend");
assert.ok(
  /<details class="settings">[\s\S]*<details class="custom-paths">[\s\S]*<\/details>[\s\S]*<\/details>/.test(html),
  "Custom paths must remain nested inside engine settings"
);

console.log(`I18n and markup smoke test: OK (${keys.size} keys in RU/EN, resources and controls)`);
