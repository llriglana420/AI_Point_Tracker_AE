const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
const multiSource = fs.readFileSync(path.join(root, "cep", "js", "multi-track.js"), "utf8");
const multiCtx = {window: {}};
vm.runInNewContext(multiSource, multiCtx);
const M = multiCtx.window.AIPT_Multi;

/* 1) customTrack exists without point.result (scene-cut session result): member diagnostics still computed */
const positions = [];
const occluded = [];
for (let f = 0; f < 30; f++) { positions.push([100 + f * 2, 50 + f]); occluded.push(f === 5 || f === 6); }
const customTrack = {start_frame: 0, frame_count: 30, fps: 30, tracks: [{point: 0, positions, occluded, manual: positions.map((_, i) => i === 12)}]};
const group = {id: "g1", enabled: true, mode: "chain", manualPositions: {}, customTrack};
const point = {id: "p1", groupId: "g1", enabled: true, x: 100, y: 50, frame: 0, color: "#3b8bff", result: null};

const groupResult = M.buildGroupResult(group, [point]);
assert.ok(groupResult && groupResult.tracks[0].positions.length === 30, "buildGroupResult returns customTrack when point.result is null");

const intervals = M.chainOwnerIntervals(group, [point]);
assert.ok(intervals.length >= 1, "chainOwnerIntervals returns intervals from customTrack even without point.result");
const diag = M.collectMemberDiagnostics(group, [point], 640, 360);
assert.strictEqual(diag.p1.occludedCount, 2, "Member occlusion count computed from customTrack");
assert.strictEqual(diag.p1.firstOccludedFrame, 5);
assert.strictEqual(JSON.stringify(diag.p1.occludedFrames), JSON.stringify([5, 6]), "Member diagnostics collects sorted frame list for cycling");
assert.strictEqual(JSON.stringify(diag.p1.manualFrameList), JSON.stringify([12]), "Manual edit frames list collected for cycling");

/* 2) updateDiagnosticsUI renders counts into colored chips and summary total together */
const panel = fs.readFileSync(path.join(root, "cep", "js", "panel.js"), "utf8");
const uStart = panel.indexOf("  function firstProblemFrame(");
const uEnd = panel.indexOf("  function updateEmptyPrompt()", uStart);
assert.ok(uStart > 0 && uEnd > uStart);

function chip() { return {textContent: "", disabled: false, title: ""}; }
const elements = {
  problemSummary: chip(), previousProblemButton: chip(), nextProblemButton: chip(),
  legendOccludedButton: chip(), legendJumpButton: chip(), legendManualButton: chip()
};
const jumped = [];
const dict = {
  noProblems: "Проблемных кадров нет",
  problemSummaryTotal: `Проблем: 6`,
  diagOccShort: "Оккл {count}", diagJumpShort: "Скач {count}", diagManualShort: "Прав {count}",
  diagOccTitle: "Оккл тайтл {frame}", diagJumpTitle: "Скач тайтл", diagManualTitle: "Прав тайтл"
};
const state = {context: {sourceWidth: 640, sourceHeight: 360}, currentFrame: 1, process: null, points: [point], groups: [group]};
const ctx = {
  Math, Object, Number, state, elements,
  window: {AIPT_Multi: {
    collectProblems: () => ({
      problemCount: 6, occludedCount: 5, jumpCount: 0, manualCount: 1, frames: [5, 6, 12],
      occludedMap: {5: true, 6: true}, jumpMap: {}, manualMap: {12: true}
    })
  }},
  t: (key, params) => {
    if (key === "problemSummaryTotal") return `Проблем: ${params.count}`;
    if (params && params.count !== undefined) {
      const labels = {diagOccShort: `Оккл ${params.count}`, diagJumpShort: `Скач ${params.count}`, diagManualShort: `Прав ${params.count}`};
      if (labels[key]) return labels[key];
      if (key === "diagOccTitle") return `Оккл тайтл ${params.frame}`;
    }
    return key;
  },
  clamp: (v, a, b) => Math.max(a, Math.min(b, v)),
  minFrame: () => 0, maxFrame: () => 29,
  setCurrentFrame: (f) => { state.currentFrame = f; jumped.push(f); }
};
vm.createContext(ctx);
vm.runInContext(panel.slice(uStart, uEnd), ctx);
ctx.updateDiagnosticsUI();

assert.strictEqual(elements.problemSummary.textContent, "Проблем: 6", "Summary shows total count only");
assert.strictEqual(elements.legendOccludedButton.textContent, "Оккл 5", "Colored chip carries occlusion count");
assert.strictEqual(elements.legendJumpButton.textContent, "Скач 0", "Colored chip carries jump count");
assert.strictEqual(elements.legendManualButton.textContent, "Прав 1", "Colored chip carries manual count");
assert.strictEqual(elements.legendOccludedButton.disabled, false);
assert.strictEqual(elements.legendJumpButton.disabled, true, "Zero-count jump chip is disabled");
assert.strictEqual(elements.legendManualButton.disabled, false);

ctx.jumpToProblemKind("occluded");
assert.deepStrictEqual(jumped, [5], "Clicking occluded chip jumps to first occlusion frame (next after current)");
ctx.jumpToProblemKind("manual");
assert.deepStrictEqual(jumped, [5, 12], "Clicking manual chip jumps to manual anchor frame");

/* 3) Markup + wiring checks */
const app = fs.readFileSync(path.join(root, "ui", "app.jsx"), "utf8");
for (const id of ["legendOccludedButton", "legendJumpButton", "legendManualButton"]) {
  assert.ok(app.includes(`id="${id}"`), `Missing chip ${id} in app.jsx`);
  assert.ok(panel.includes(`"${id}"`), `Missing ${id} in panel.js element init list`);
}
assert.ok(app.indexOf('id="problemSummary"') > app.indexOf('id="legendManualButton"'), "Total problem summary sits after the legend counts in the diagnostics header");
assert.ok(panel.includes("var effectiveResult = point.result || (isChainGroup ? chainGroupResult : null);"), "Member row uses effective group result for chain tracks");

/* 4) adjustPointAt actually corrects tracks stored in customTrack (point.result === null) and normal point.result */
const aStart = panel.indexOf("  function adjustPointAt(");
const aEnd = panel.indexOf("  function mergeSelectedGroups(", aStart);
assert.ok(aStart > 0 && aEnd > aStart);

function runAdjustScenario(scenario) {
  let curFrame = scenario.currentFrame;
  const p = JSON.parse(JSON.stringify(scenario.point));
  const g = JSON.parse(JSON.stringify(scenario.group));
  const fakeState = {adjustPointId: p.id, currentFrame: curFrame, activeGroupId: g.id, points: [p], groups: [g]};
  const actx = {
    window: {AIPT_Multi: M},
    state: fakeState,
    minFrame: () => 0,
    findPoint: () => p,
    findGroup: () => g,
    pointsForGroup: () => [p],
    setMessage: (k, type, params) => { actx.lastMessage = {k, params}; },
    updatePointDisplay: () => { actx.updated = (actx.updated || 0) + 1; },
    updateButtons() {},
    drawOverlay: () => { actx.drawn = (actx.drawn || 0) + 1; }
  };
  vm.createContext(actx);
  vm.runInContext(panel.slice(aStart, aEnd), actx);
  actx.adjustPointAt(scenario.x, scenario.y);
  return {point: p, group: g, updated: actx.updated, message: actx.lastMessage};
}

// Case A: track lives in group.customTrack, point.result is null (scene-cut result)
const resA = runAdjustScenario({
  currentFrame: 10, x: 777, y: 333,
  point: {id: "p1", groupId: "g1", enabled: true, x: 100, y: 50, frame: 0, result: null, manualFrames: {}},
  group: {id: "g1", enabled: true, mode: "chain", manualPositions: {}, customTrack}
});
assert.ok(resA.group.customTrack, "customTrack is not destroyed by adjust click");
assert.strictEqual(resA.point.frame, 0, "Query anchor frame is not moved when correcting tracked point");
const effA = M.buildGroupResult(resA.group, [resA.point]);
assert.deepStrictEqual(JSON.parse(JSON.stringify(effA.tracks[0].positions[10])), [777, 333], "Effective track position at corrected frame equals clicked point");
assert.strictEqual(effA.tracks[0].manual[10], true, "Corrected frame marked as manual");

// Case B: single-point normal chain with point.result only
const simpleTrack = {start_frame: 0, tracks: [{positions: positions.map((p) => [p[0], p[1]]), occluded: occluded.slice()}]};
const resB = runAdjustScenario({
  currentFrame: 12, x: 640, y: 120,
  point: {id: "p1", groupId: "g1", enabled: true, x: 100, y: 50, frame: 0, result: simpleTrack, manualFrames: {}},
  group: {id: "g1", enabled: true, mode: "chain", manualPositions: {}, customTrack: null}
});
const effB = M.buildGroupResult(resB.group, [resB.point]);
assert.deepStrictEqual(JSON.parse(JSON.stringify(effB.tracks[0].positions[12])), [640, 120], "Single point chain override works via manualPositions");

// Case C: chain point without any track result yet -> moves query anchor
const resC = runAdjustScenario({
  currentFrame: 8, x: 55, y: 66,
  point: {id: "p1", groupId: "g1", enabled: true, x: 10, y: 20, frame: 0, result: null, manualFrames: {}},
  group: {id: "g1", enabled: true, mode: "chain", manualPositions: {}, customTrack: null}
});
assert.strictEqual(resC.point.frame, 8, "Before first track, click moves query anchor frame");
assert.strictEqual(resC.point.x, 55);
assert.strictEqual(resC.point.y, 66);

/* 5) Narrow row badges never overlap (wrap enabled, diag container does not shrink below min-content) and min window width on open */
const css = fs.readFileSync(path.join(root, "cep", "css", "panel.css"), "utf8");
const memberRule = css.match(/\.object-member\s*\{([^}]*)\}/)[1];
assert.ok(memberRule.includes("flex-wrap: wrap"), ".object-member wraps children on narrow widths");
const diagRule = css.match(/\.member-diag\s*\{([^}]*)\}/)[1];
assert.ok(diagRule.includes("flex-wrap: wrap") && !diagRule.includes("min-width: 0"), ".member-diag wraps badges instead of spilling over next label");

const manifest = fs.readFileSync(path.join(root, "cep", "CSXS", "manifest.xml"), "utf8");
assert.ok(/<MinSize>\s*<Width>380<\/Width>/.test(manifest), "Manifest MinSize width raised to 380");
assert.ok(panel.includes("function ensureMinimumWindowWidth()") && panel.includes("csInterface.resizeContent(440, targetHeight)"), "Panel enforces minimum width on first open");

/* openExternalLink behavior via mocked child_process.spawn */
const extStart = panel.indexOf("  function openExternalLink(");
const extEnd = panel.indexOf("  function ensureMinimumWindowWidth(", extStart);
const spawnCalls = [];
let unrefCalled = 0;
const extCtx = {
  window: {cep_node: {require: (mod) => ({spawn: (cmd, args, opts) => { spawnCalls.push({cmd, args, opts}); return {unref: () => { unrefCalled++; }}; }})}},
  navigator: {platform: "Win32"}, isCEP: false, csInterface: null
};
vm.createContext(extCtx);
vm.runInContext(panel.slice(extStart, extEnd), extCtx);
const prevented = {count: 0};
extCtx.openExternalLink("https://t.me/amisarik", {preventDefault: () => { prevented.count++; }});
assert.strictEqual(prevented.count, 1, "Link default CEF navigation prevented");
assert.strictEqual(spawnCalls.length, 1, "OS shell handler spawned once");
assert.strictEqual(spawnCalls[0].cmd, "rundll32.exe");
assert.strictEqual(spawnCalls[0].args[1], "https://t.me/amisarik");
assert.strictEqual(unrefCalled, 1, "Child process unref so panel does not hang");

const channelSwitchRule = css.match(/\.channel-switch\s*\{([^}]*)\}/g).map((r) => r).join("\n");
assert.ok(css.includes(".channel-switch { flex: 0 0 auto; }"), "Channel switch never shrinks inside overflow:hidden container");
const updateRowRule = css.match(/\.update-controls-row\s*\{([^}]*)\}/)[1];
assert.ok(updateRowRule.includes("flex-wrap: wrap"), "Update controls row wraps instead of clipping Beta button");

assert.ok(panel.includes('"member-action" + (point.id === state.adjustPointId ? " is-active" : "")') && panel.includes("group-add-point"), "Row adjust button highlights active state and +Point sits on row");
assert.ok(/\.object-action\.is-finish-adjust\s*\{[^}]*background:\s*#248a3c/.test(css), "Finish adjust button has green accent like refresh footage button");

assert.ok(panel.includes('var memberActionsGroup = createElement("span", "member-actions-group")') && panel.includes("memberActionsGroup.appendChild(removeButton)"), "Action buttons grouped so delete cross never orphans on next line");
const actionsGroupRule = css.match(/\.member-actions-group\s*\{([^}]*)\}/)[1];
assert.ok(actionsGroupRule.includes("flex: 0 0 auto") && actionsGroupRule.includes("margin-left: auto"), "Actions group is non-shrinking and right-aligned");

console.log("UI diagnostics fix smoke test: OK (customTrack diagnostics, problem chips, adjustPointAt, narrow wrap layout, min open width, green Done button)");
