const assert = require("assert");
const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const app = fs.readFileSync(path.join(root, "ui", "app.jsx"), "utf8");
const css = fs.readFileSync(path.join(root, "cep", "css", "panel.css"), "utf8");
const panel = fs.readFileSync(path.join(root, "cep", "js", "panel.js"), "utf8");
const bundle = fs.readFileSync(path.join(root, "cep", "js", "ui.js"), "utf8");

for (const id of [
  "overlaySettingsButton", "overlaySettingsPopover", "showPathsCheckbox",
  "overlayOpacitySlider", "overlayThicknessSlider", "refreshButton",
  "trackButton", "applyButton", "driftSensitivity", "cropRefineCheckbox", "smoothStartCheckbox"
]) {
  assert.strictEqual((app.match(new RegExp(`id="${id}"`, "g")) || []).length, 1, `${id} appears exactly once`);
}

const overlayComponent = app.slice(app.indexOf("function ViewerOverlaySettings()"), app.indexOf("function App()"));
const settingsComponent = app.slice(app.indexOf("function SettingsModal()"), app.indexOf("function ViewerOverlaySettings()"));
assert.ok(!overlayComponent.includes('id="overlayOpacitySlider"') && !overlayComponent.includes('id="overlayThicknessSlider"'), "Opacity and thickness move out of the viewer popover");
assert.ok(settingsComponent.includes('id="overlayOpacitySlider"') && settingsComponent.includes('id="overlayThicknessSlider"'), "Opacity and thickness render inside gear settings");
assert.ok(overlayComponent.includes('id="overlayObjectPathsList"'), "Viewer popover has a per-object trajectory list");
assert.ok(overlayComponent.includes("createPortal"), "Overlay settings escape scrolling ancestors through a portal");
assert.ok(overlayComponent.includes("hidden={!open}"), "Overlay controls stay mounted while the popover is closed");
assert.ok(!overlayComponent.includes("{open && createPortal("), "Opening the popover never remounts its controls");
assert.ok(css.includes(".overlay-settings-popover[hidden] { display: none; }"), "Hidden popover stays visually closed");
assert.ok(overlayComponent.includes('event.key !== "Escape"'), "Overlay settings close from Escape");
assert.ok(overlayComponent.includes('document.addEventListener("mousedown"'), "Overlay settings close on outside pointer input");
assert.ok(overlayComponent.includes('window.addEventListener("scroll"'), "Overlay settings do not detach from their anchor during scroll");

const viewerDiagnostics = app.slice(app.indexOf('className="viewer-diagnostics"'), app.indexOf('className="layout-col layout-col-right"'));
assert.ok(!viewerDiagnostics.includes('id="overlayOpacitySlider"') && !viewerDiagnostics.includes('id="showPathsCheckbox"'),
  "Viewer diagnostics no longer contain the large overlay style block");

const workspace = app.indexOf('className="workspace-grid"');
const options = app.indexOf('className="track-options"');
const dock = app.indexOf('className="actions action-dock"');
const footer = app.indexOf("<footer>");
assert.ok(workspace > 0 && options > workspace && dock > options && footer > dock,
  "Track options remain in the workspace and the shared action dock sits below it");
const statusUsage = app.indexOf("<StatusMessage />", dock);
assert.ok(statusUsage > dock && statusUsage < footer,
  "Status and error messages render inside the persistent action dock");

const foundation = css.slice(css.indexOf("/* ---------- UI Foundation:"));
assert.ok(foundation.includes("grid-template-rows: auto minmax(0, 1fr) auto auto"), "Panel reserves a non-scrolling action row");
assert.ok(/\.refresh-footage-button\s*\{[^}]*background:\s*var\(--accent\)/.test(foundation), "Refresh uses the same periwinkle accent as the active Points tab");
assert.ok(/\.refresh-footage-button\s*\{[^}]*color:\s*var\(--bg\)/.test(foundation), "Refresh label uses dark text on periwinkle like the Points tab");
assert.ok(!/\.refresh-footage-button\s*\{[^}]*#248a3c/.test(foundation), "Refresh no longer uses the old green primary treatment");
assert.ok(/body\.has-track-results \.action-dock \.secondary-button\s*\{[^}]*background:\s*var\(--accent\)/.test(foundation),
  "Create Null receives the primary accent only when results exist");
assert.ok(panel.includes('classList.toggle("has-track-results", hasResults)'), "Existing result state drives action emphasis");
assert.ok(bundle.includes("overlaySettingsButton") && bundle.includes("overlaySettingsPopover"), "Built CEP bundle contains the new viewer controls");

function luminance(hex) {
  const values = hex.match(/[a-f\d]{2}/gi).map((v) => parseInt(v, 16) / 255).map((v) =>
    v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
  return values[0] * 0.2126 + values[1] * 0.7152 + values[2] * 0.0722;
}
function contrast(a, b) {
  const la = luminance(a); const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
assert.ok(contrast("e8e8ea", "242427") >= 4.5, "Primary text meets contrast on panels");
assert.ok(contrast("a0a0a8", "242427") >= 4.5, "Muted text meets contrast on panels");
assert.ok(contrast("1c1c1e", "9699e6") >= 4.5, "Dark label meets contrast on periwinkle actions");

console.log("UI Foundation smoke test: OK");
