const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
const panel = fs.readFileSync(path.join(root, "cep", "js", "panel.js"), "utf8");
const dictionarySource = fs.readFileSync(path.join(root, "cep", "js", "i18n.js"), "utf8");

const i18nCtx = { window: {} };
vm.createContext(i18nCtx);
vm.runInContext(dictionarySource, i18nCtx);
const i18n = i18nCtx.window.AIPT_I18N;

for (const lang of ["ru", "en"]) {
  assert.strictEqual(typeof i18n.t(lang, "updateBadge"), "string");
  assert.ok(i18n.has(lang, "updateBadge") && i18n.has(lang, "updateBadgeTitle"));
}
assert.strictEqual(i18n.t("ru", "updateBadge"), "Доступно обновление");
assert.strictEqual(i18n.t("en", "updateBadge"), "Update available");

const start = panel.indexOf("  function runUpdate(");
const end = panel.indexOf("  function handleUpdateClick()");
assert.ok(start >= 0 && end > start, "runUpdate slice must exist");

function createHarness() {
  const spawned = [];
  const bottomMessages = [];
  const modalFeedback = [];
  let buttonsUpdated = 0;

  function makeChild() {
    const procHandlers = {};
    const outHandlers = {};
    return {
      stdout: { setEncoding() {}, on(ev, cb) { outHandlers[ev] = cb; } },
      stderr: { setEncoding() {}, on(ev, cb) { outHandlers["err:" + ev] = cb; } },
      on(ev, cb) { procHandlers[ev] = cb; },
      respond(payload) {
        const text = payload ? JSON.stringify(payload) : "";
        if (outHandlers.data) outHandlers.data(text + "\n");
        if (procHandlers.close) procHandlers.close();
      }
    };
  }

  const state = {
    process: null, updateProcess: null, updatePhase: "idle", updateInfo: null,
    updateAction: "check", updateChannel: "main", extensionPath: "/ext",
    rollbackInfo: [], updateFeedback: null, sceneSessionActive: false
  };

  const api = {
    path: { join: (...parts) => parts.join("/"), dirname: (p) => p.slice(0, p.lastIndexOf("/")) },
    fs: { existsSync: () => true },
    process: { env: {}, platform: "win32" },
    spawn: () => {
      const child = makeChild();
      spawned.push(child);
      return child;
    }
  };

  const ctx = {
    console, JSON, String, Array, Date,
    UPDATE_REPO: "llriglana420/Open_tracker_AE",
    CURRENT_VERSION: "1.0.19a",
    state,
    getNode: () => api,
    resolveBackend: () => ({ root: "/ext", scriptPath: "/ext/backend/tracker.py" }),
    resolvePython: () => "/venv/python.exe",
    parseUpdaterPayload: (text) => {
      try { return JSON.parse(String(text).trim()); } catch (e) { return null; }
    },
    compactStderr: (s) => String(s || ""),
    updateErrorText: (p) => p.code || "error",
    t: (key, params) => params && params.version ? `${key}:${params.version}` : key,
    setUpdateFeedback: (key, type, params, options) => {
      modalFeedback.push({ key, type, params, options });
      if (!options || !options.modalOnly) bottomMessages.push({ key, type, params });
    },
    setMessage: (key, type, params) => {
      bottomMessages.push({ key, type, params });
    },
    updateButtons: () => { buttonsUpdated++; },
    localStorage: { setItem() {} },
    window: {},
    setTimeout: () => 1,
    restartPanelAfterUpdate() {}
  };
  vm.createContext(ctx);
  vm.runInContext(panel.slice(start, end), ctx);

  return {
    state, spawned, bottomMessages, modalFeedback,
    get buttonsUpdated() { return buttonsUpdated; },
    run: (mode, rollback, opts) => ctx.runUpdate(mode, rollback, opts)
  };
}

// 1) Manual check, no update -> normal bottom + modal feedback
{
  const h = createHarness();
  h.run("check");
  assert.strictEqual(h.spawned.length, 1);
  h.spawned[0].respond({ ok: true, update_available: false, version: "1.0.17a", rollbacks: [] });
  assert.ok(h.bottomMessages.some((m) => m.key === "updateLatest"), "Manual check reports latest version");
  assert.strictEqual(h.state.updatePhase, "idle");
}

// 2) Auto check, no update -> completely silent, no bottom spam
{
  const h = createHarness();
  h.run("check", null, { auto: true });
  assert.strictEqual(h.spawned.length, 1, "Auto check spawns updater");
  h.spawned[0].respond({ ok: true, update_available: false, version: "1.0.17a", rollbacks: [] });
  assert.strictEqual(h.bottomMessages.length, 0, "Auto check with no update must not overwrite bottom message");
  assert.strictEqual(h.modalFeedback.length, 0, "Auto check with no update must not set modal feedback");
  assert.strictEqual(h.state.updatePhase, "idle");
}

// 3) Auto check network failure -> silent failure (no scary error on panel open)
{
  const h = createHarness();
  h.run("check", null, { auto: true });
  h.spawned[0].respond({ ok: false, code: "network", detail: "timeout" });
  assert.strictEqual(h.bottomMessages.length, 0, "Auto check network failure must stay silent");
  assert.strictEqual(h.modalFeedback.length, 0, "Auto check network failure must not populate modal error");
  assert.strictEqual(h.state.updatePhase, "idle");
  assert.strictEqual(h.state.updateInfo, null);
}

// 4) Auto check finds update -> sets available phase for header pill, keeps bottom untouched
{
  const h = createHarness();
  h.run("check", null, { auto: true });
  h.spawned[0].respond({ ok: true, update_available: true, version: "1.0.18", tag: "v1.0.18", zipball_url: "https://api.github.com/repos/x/y/zipball/v1.0.18", rollbacks: [] });
  assert.strictEqual(h.state.updatePhase, "available", "Update becomes available after auto check");
  assert.ok(h.state.updateInfo && h.state.updateInfo.version === "1.0.18", "updateInfo populated for install button");
  assert.strictEqual(h.bottomMessages.length, 0, "Bottom message stays on video status");
  assert.strictEqual(h.modalFeedback.length, 1, "Modal update status prepared for when Settings opens");
  assert.strictEqual(h.modalFeedback[0].key, "updateFound");
  assert.strictEqual(h.modalFeedback[0].options.modalOnly, true);
}

console.log("Auto update check & badge logic smoke test: OK");
