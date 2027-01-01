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
assert.ok(!app.includes('id="uiModeSimpleButton"') && !app.includes('id="uiModeAdvancedButton"'));
assert.ok(!panel.includes("setUIMode") && !panel.includes("applyUIMode"));
assert.ok(!css.includes("body.ui-simple"));
assert.strictEqual(css.indexOf("navigationHint"), -1);

/* 2) Compact heart trigger in Settings opens a separate Credits modal; header stays clean */
const gearIdx = app.indexOf('id="settingsGearButton"');
const headerEnd = app.indexOf("</header>", gearIdx);
const langIdx = app.indexOf('className="language-switch"');
const heartIdx = app.indexOf('id="creditsButton"');
assert.ok(gearIdx > 0 && langIdx > gearIdx && langIdx < headerEnd, "Header keeps gear and RU/EN");
assert.ok(!app.slice(app.indexOf("<header"), headerEnd).includes('id="creditsButton"'), "Credits heart is not in the header");
const settingsStart = app.indexOf("function SettingsModal()");
const creditsStart = app.indexOf("function CreditsModal()", settingsStart);
const viewerStart = app.indexOf("function ViewerOverlaySettings()", creditsStart);
const settingsComp = app.slice(settingsStart, creditsStart);
const creditsComp = app.slice(creditsStart, viewerStart);
assert.ok(heartIdx > settingsStart && heartIdx < creditsStart, "Compact heart trigger is inside settings");
assert.ok(!settingsComp.includes('id="creditsList"'), "Credits list never expands Settings layout");
assert.ok(creditsComp.includes('id="creditsModal"') && creditsComp.includes('id="creditsList"') && creditsComp.includes('id="creditsModalClose"'));
assert.ok(settingsComp.includes('id="overlayOpacitySlider"') && settingsComp.includes('id="overlayThicknessSlider"'));
assert.ok(css.includes("body.credits-open #creditsModal { z-index: 920; }"), "Credits modal renders above settings");

/* 3) Track-specific options stay outside settings */
const optionsStart = app.indexOf('<section className="track-options"');
const optionsEnd = app.indexOf("</section>", optionsStart);
for (const id of ["driftSensitivity", "cropRefineCheckbox"]) {
  assert.strictEqual((app.match(new RegExp(`id="${id}"`, "g")) || []).length, 1, `${id} once`);
  const idx = app.indexOf(`id="${id}"`);
  assert.ok(idx > optionsStart && idx < optionsEnd, `${id} inside track options`);
  assert.ok(!settingsComp.includes(`id="${id}"`), `${id} outside settings`);
}
assert.ok(app.indexOf("<SettingsModal />") > app.indexOf("</main>"), "Settings outside main layout flow");
assert.ok(settingsComp.includes('<div className="service-area">'));
assert.ok(app.includes('id="updateButton"') && app.includes('id="saveSettingsButton"') && app.includes('id="rollbackButton"'));

for (const key of ["settingsModalTitle", "creditsButtonTitle", "creditsOpenAction", "creditsModalTitle", "creditsModalSubtitle", "creditsModalClose", "overlaySettingsTitle", "overlayThicknessLabel"]) {
  assert.ok(i18n.has("ru", key) && i18n.has("en", key), `RU/EN key: ${key}`);
}

/* 4) VM: Settings stays underneath Credits and regains focus after close */
function makeEl(tag) {
  const classes = new Set();
  const listeners = {};
  const el = {
    tagName: String(tag || "div").toUpperCase(), children: [], style: {}, textContent: "", _innerHTML: "",
    type: "", disabled: false, title: "", attrs: {}, focused: false,
    get innerHTML() { return this._innerHTML; },
    set innerHTML(v) { this._innerHTML = v; if (v === "") this.children = []; },
    classList: {
      add: (c) => classes.add(c), remove: (c) => classes.delete(c),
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
  console,
  document: {body, getElementById: () => null, createElement: (t) => makeEl(t)},
  window: {},
  elements: {
    settingsGearButton: makeEl("button"), settingsModalClose: makeEl("button"),
    creditsButton: makeEl("button"), creditsModalClose: makeEl("button"), creditsList: makeEl("div")
  },
  state: {language: "ru"},
  createElement: function (tag, cls, text) {
    const e = makeEl(tag);
    String(cls || "").split(/\s+/).filter(Boolean).forEach((c) => e.classList.add(c));
    if (text !== undefined) e.textContent = text;
    return e;
  },
  t: (k) => i18n.t(ctx.state.language, k),
  openExternalLink: (url) => { openedUrls.push(url); return true; }
};

vm.createContext(ctx);
const s0 = panel.indexOf("  function toggleSettingsPanel(forceOpen) {");
const s1 = panel.indexOf("  function selectedGraphPoint()", s0);
vm.runInContext(panel.slice(s0, s1), ctx);

ctx.toggleSettingsPanel(true);
assert.strictEqual(body.classList.contains("settings-open"), true);
assert.strictEqual(ctx.elements.creditsList.children.length, 0, "Opening settings does not mount/populate credit cards in its layout");
ctx.toggleCreditsPanel(true);
assert.strictEqual(body.classList.contains("credits-open"), true, "Credits modal opens");
assert.strictEqual(body.classList.contains("settings-open"), true, "Settings stays open underneath credits");
assert.strictEqual(ctx.elements.creditsButton.classList.contains("is-active"), true);
assert.strictEqual(ctx.elements.creditsModalClose.focused, true, "Close control receives focus");
assert.strictEqual(ctx.elements.creditsList.children.length, 5, "5 credit entries render in separate modal");

const firstPerson = ctx.elements.creditsList.children[0];
assert.strictEqual(firstPerson.children[0].children[0].textContent, "AE Templates");
const firstBtn = firstPerson.children[1].children[0];
assert.strictEqual(firstBtn.getAttribute("data-social"), "telegram");
firstBtn.fire("click");
assert.deepStrictEqual(openedUrls, ["https://t.me/AETemp"]);
ctx.state.language = "en";
ctx.renderCreditsList();
assert.strictEqual(ctx.elements.creditsList.children[0].children[0].children[1].textContent, "Promotion & distribution");

ctx.elements.creditsButton.focused = false;
ctx.toggleCreditsPanel(false);
assert.strictEqual(body.classList.contains("credits-open"), false, "Credits closes");
assert.strictEqual(body.classList.contains("settings-open"), true, "User returns to settings");
assert.strictEqual(ctx.elements.creditsButton.focused, true, "Focus returns to compact heart trigger");
ctx.toggleSettingsPanel(false);
assert.strictEqual(body.classList.contains("settings-open"), false);
assert.strictEqual(body.classList.contains("credits-open"), false);

console.log("Modal UI, compact credits trigger & separate modal smoke test: OK");
