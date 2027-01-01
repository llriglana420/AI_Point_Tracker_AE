const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
const app = fs.readFileSync(path.join(root, "ui", "app.jsx"), "utf8");
const css = fs.readFileSync(path.join(root, "cep", "css", "panel.css"), "utf8");
const panel = fs.readFileSync(path.join(root, "cep", "js", "panel.js"), "utf8");

// 1) Single instance of every imperative ID (no duplicated trees)
["videoStage", "refreshButton", "pointList", "trackButton", "applyButton", "updateButton", "rollbackDetails"].forEach((id) => {
  const count = (app.match(new RegExp(`id="${id}"`, "g")) || []).length;
  assert.strictEqual(count, 1, `ID ${id} must appear exactly once`);
});

// 2) Two-column wrappers exist with objects on right and viewer/source on left
const wsStart = app.indexOf('<div className="workspace-grid">');
assert.ok(wsStart > 0, "workspace-grid wrapper present");
const leftCol = app.indexOf('className="layout-col layout-col-left"');
const rightCol = app.indexOf('className="layout-col layout-col-right"');
const pointCard = app.indexOf('className="point-card multi-point-card"');
const viewerPos = app.indexOf('id="viewerSection"');
const trackActions = app.indexOf('<section className="actions action-dock"');
const serviceArea = app.indexOf('<div className="service-area"');
assert.ok(leftCol > wsStart && rightCol > leftCol && viewerPos > leftCol && viewerPos < rightCol && pointCard > rightCol &&
  trackActions > pointCard && trackActions < app.indexOf("</main>") &&
  !(serviceArea > wsStart && serviceArea < app.indexOf("</main>")),
  "Viewer and objects occupy independent columns; the shared action dock follows the workspace; service-area is in modal");
assert.ok(css.includes("grid-template-rows: auto minmax(0, 1fr) auto auto"),
  "Panel grid reserves a persistent action row outside the scrolling workspace");
assert.ok(!app.includes('className="layout-col layout-col-left"\n            initial='), "Columns must not start hidden with opacity:0");

// 3) Narrow selectors must NOT use child combinator '>' where display:contents wrappers sit in DOM tree
const narrowStart = css.indexOf("@media (max-width: 899px)");
const wideStart = css.indexOf("@media (min-width: 900px)");
assert.ok(narrowStart > 0 && wideStart > narrowStart, "Both 899px and 900px media queries exist");
const narrowCss = css.slice(narrowStart, wideStart);
assert.ok(!narrowCss.includes(">"), "Narrow order selectors must use descendant combinators so display:contents items match");
assert.ok(css.includes("display: contents;"), "Narrow wrappers dissolve via display:contents");
assert.ok(/\.multi-point-card #pointList\s*\{[^}]*overflow-y:\s*auto[^}]*max-height:/.test(css) || /max-height:[^}]*overflow-y:\s*auto/.test(css.slice(wideStart)),
  "Wide point list scrolls internally with a bounded max-height");

// 4) resizeVideoStage wide vs narrow behavior via real function slice
const rStart = panel.indexOf("  function resizeVideoStage");
const rEnd = panel.indexOf("  function drawCircle");
const helpers = panel.slice(rStart, rEnd);

function runResize(winWidth, clientWidth, sw, sh) {
  const ctx = {
    Math,
    window: {innerWidth: winWidth},
    state: {context: {sourceWidth: sw, sourceHeight: sh}, zoom: 1, panX: 0, panY: 0},
    clamp: (v, min, max) => Math.max(min, Math.min(max, v)),
    elements: {
      viewerSection: {clientWidth},
      videoStage: {style: {}, getBoundingClientRect: () => ({width: 100, height: 100})},
      video: {style: {}},
      overlay: {style: {}},
      resetZoomButton: {textContent: ""}
    }
  };
  vm.createContext(ctx);
  vm.runInContext(helpers, ctx);
  ctx.resizeVideoStage();
  return {w: parseInt(ctx.elements.videoStage.style.width, 10), h: parseInt(ctx.elements.videoStage.style.height, 10)};
}

assert.deepStrictEqual(runResize(800, 800, 960, 544), {w: 512, h: 290}, "Narrow keeps 512 cap");
assert.deepStrictEqual(runResize(1200, 700, 3840, 2160), {w: 700, h: 394}, "Wide uses full left column width for landscape");
const verticalWide = runResize(1200, 700, 2160, 3840);
assert.ok(verticalWide.h <= 430 && verticalWide.w < 300, `Wide vertical clip respects height cap 430: ${JSON.stringify(verticalWide)}`);

console.log("Wide/narrow adaptive layout smoke test: OK");
