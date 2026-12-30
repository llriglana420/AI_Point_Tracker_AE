const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
const app = fs.readFileSync(path.join(root, "ui", "app.jsx"), "utf8");
const panel = fs.readFileSync(path.join(root, "cep", "js", "panel.js"), "utf8");
const css = fs.readFileSync(path.join(root, "cep", "css", "panel.css"), "utf8");
const i18nSrc = fs.readFileSync(path.join(root, "cep", "js", "i18n.js"), "utf8");

const i18nCtx = {window: {}};
vm.createContext(i18nCtx);
vm.runInContext(i18nSrc, i18nCtx);
const i18n = i18nCtx.window.AIPT_I18N;

/* 1) Mode switch removed; textual hints never hidden globally */
assert.ok(!app.includes('id="uiModeSimpleButton"') && !app.includes('id="uiModeAdvancedButton"'), "Mode buttons removed");
assert.ok(!panel.includes("setUIMode") && !panel.includes("applyUIMode"), "Mode functions removed from panel.js");
assert.ok(!css.includes("body.ui-simple"), "No ui-simple CSS rules remain");
for (const hintKey of ["navigationHint"]) {
  assert.ok(css.indexOf(hintKey) === -1, "navigation-hint not hidden via key rules");
}

/* 2) Credits heart button sits between gear and language switch */
const gearIdx = app.indexOf('id="settingsGearButton"');
const heartIdx = app.indexOf('id="creditsButton"');
const langIdx = app.indexOf('className="language-switch"');
assert.ok(gearIdx > 0 && heartIdx > gearIdx && langIdx > heartIdx, "Header order: gear -> heart -> RU/EN");

/* 3) driftSensitivity moved out of engine settings into tracking actions block */
const settingsModalIdx = app.indexOf('id="settingsModal"');
const actionsStart = app.indexOf('<section className="actions"');
const actionsEnd = app.indexOf("</section>", actionsStart);
const driftIdx = app.indexOf('id="driftSensitivity"');
assert.strictEqual((app.match(/id="driftSensitivity"/g) || []).length, 1, "driftSensitivity once");
assert.ok(driftIdx > actionsStart && driftIdx < actionsEnd, "driftSensitivity inside tracking actions section");
const settingsCompSlice = app.slice(app.indexOf("function SettingsModal()"), app.indexOf("function CreditsModal()"));
assert.ok(!settingsCompSlice.includes('id="driftSensitivity"'), "driftSensitivity no longer inside settings modal");
const cropIdx = app.indexOf('id="cropRefineCheckbox"');
assert.strictEqual((app.match(/id="cropRefineCheckbox"/g) || []).length, 1, "cropRefineCheckbox once");
assert.ok(cropIdx > actionsStart && cropIdx < actionsEnd, "cropRefineCheckbox moved into tracking actions section");
assert.ok(!settingsCompSlice.includes('id="cropRefineCheckbox"'), "cropRefineCheckbox removed from settings modal");

/* 4) Settings service-area lives inside settings modal, not workspace-grid */
const wsEnd = app.indexOf("</main>");
const settingsUsageIdx = app.indexOf("<SettingsModal />");
assert.ok(settingsUsageIdx > wsEnd, "Settings modal rendered outside main layout flow");
const settingsCompFull = app.slice(app.indexOf("function SettingsModal()"), app.indexOf("function CreditsModal()"));
assert.ok(settingsCompFull.includes('<div className="service-area">'), "service-area lives inside settings modal");
assert.ok(app.includes('id="updateButton"') && app.includes('id="saveSettingsButton"') && app.includes('id="rollbackButton"'));

/* 5) Translations for new UI strings exist in RU & EN */
for (const key of ["settingsModalTitle", "settingsModalClose", "creditsButtonTitle", "creditsModalTitle", "creditsModalSubtitle", "creditsModalClose", "hiddenHintModel", "hiddenHintInterpolate", "hiddenHintSkip"]) {
  assert.ok(i18n.has("ru", key) && i18n.has("en", key), `Key present in RU & EN: ${key}`);
}

/* 6) VM test of toggleSettingsPanel / toggleCreditsPanel / renderCreditsList + link opening */
function makeEl(tag) {
  const classes = new Set();
  const listeners = {};
  const el = {
    tagName: String(tag || "div").toUpperCase(),
    children: [], style: {}, textContent: "", _innerHTML: "", type: "", disabled: false, title: "",
    get innerHTML() { return this._innerHTML; },
    set innerHTML(v) { this._innerHTML = v; if (v === "") this.children = []; },
    attrs: {}, focused: false,
    classList: {
      add: (c) => classes.add(c),
      remove: (c) => classes.delete(c),
      toggle: (c, f) => { const on = f === undefined ? !classes.has(c) : !!f; if (on) classes.add(c); else classes.delete(c); return on; },
      contains: (c) => classes.has(c)
    },
    appendChild(ch) { el.children.push(ch); return ch; },
    setAttribute(k, v) { el.attrs[k] = String(v); },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(el.attrs, k) ? el.attrs[k] : null; },
    addEventListener(t, fn) { (listeners[t] = listeners[t] || []).push(fn); },
    fire(t, ev = {}) { (listeners[t] || []).forEach((fn) => fn(Object.assign({preventDefault() {}, target: el}, ev))); },
    focus() { el.focused = true; },
    closest() { return null; }
  };
  return el;
}

const body = makeEl("body");
const openedUrls = [];
const ctx = {
  console, document: {
    body,
    getElementById: () => null,
    createElement: (t) => makeEl(t)
  },
  window: {},
  elements: {
    settingsGearButton: makeEl("button"), creditsButton: makeEl("button"),
    settingsModalClose: makeEl("button"), creditsModalClose: makeEl("button"),
    creditsList: makeEl("div")
  },
  state: {language: "ru"},
  createElement: (tag, cls, text) => { const e = makeEl(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; },
  t: (k) => i18n.t(ctx.state.language, k),
  openExternalLink: (url) => { openedUrls.push(url); return true; }
};
ctx.createElement = function (tag, cls, text) {
  const e = makeEl(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};
// className setter needs to feed classList in mock:
// (wrap createElement to assign classes individually)
ctx.createElement = function (tag, cls, text) {
  const e = makeEl(tag);
  String(cls || "").split(/\s+/).filter(Boolean).forEach((c) => e.classList.add(c));
  if (text !== undefined) e.textContent = text;
  return e;
};

vm.createContext(ctx);
const s0 = panel.indexOf("  function toggleSettingsPanel(forceOpen) {");
const s1 = panel.indexOf("  function selectedGraphPoint()", s0);
assert.ok(s0 > 0 && s1 > s0);
vm.runInContext(panel.slice(s0, s1), ctx);

ctx.toggleSettingsPanel(true);
assert.strictEqual(body.classList.contains("settings-open"), true, "Settings modal open");
assert.strictEqual(ctx.elements.settingsGearButton.classList.contains("is-active"), true);
ctx.toggleCreditsPanel(true);
assert.strictEqual(body.classList.contains("credits-open"), true, "Credits modal opens");
assert.strictEqual(body.classList.contains("settings-open"), false, "Settings modal auto-closes when Credits opens");
assert.strictEqual(ctx.elements.creditsList.children.length, 5, "5 tester credit entries rendered");
const firstPerson = ctx.elements.creditsList.children[0];
assert.ok(firstPerson.children[0].children[0].textContent === "AE Templates", "First person in alphabetical list is AE Templates");
const firstBtn = firstPerson.children[1].children[0];
assert.strictEqual(firstBtn.getAttribute("data-social"), "telegram", "First link has telegram social icon");
firstBtn.fire("click");
assert.deepStrictEqual(openedUrls, ["https://t.me/AETemp"], "Click on social icon opens its URL externally");
const namesRendered = ctx.elements.creditsList.children.map((row) => row.children[0].children[0].textContent);
assert.deepStrictEqual(namesRendered, ["AE Templates", "Artem Sergeevich", "George", "Max Fisher", "Nikita Shilov"], "Credits listed alphabetically");

ctx.state.language = "en";
ctx.renderCreditsList();
const firstRoleEn = ctx.elements.creditsList.children[0].children[0].children[1].textContent;
assert.strictEqual(firstRoleEn, "Promotion & distribution", "Roles switch to English with language");

ctx.toggleSettingsPanel(true);
assert.strictEqual(body.classList.contains("credits-open"), false, "Opening settings closes credits");

console.log("Modal UI, credits & hints smoke test: OK");
