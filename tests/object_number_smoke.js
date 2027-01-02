const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
const panel = fs.readFileSync(path.join(root, "cep", "js", "panel.js"), "utf8");

const state = {
  points: [],
  groups: [],
  activeGroupId: null,
  groupSelection: [],
  nextPointId: 1,
  nextGroupId: 1
};
const context = {
  state,
  Math,
  TRACK_COLORS: ["#1D62DB", "#59d6a3"],
  t: (key, params) => "Объект " + params.number,
  nextColor: () => "#1D62DB",
  colorLabel: () => 1,
  minFrame: () => 0,
  setMessage() {},
  updatePointDisplay() {},
  updateButtons() {},
  drawOverlay() {}
};
vm.createContext(context);
vm.runInContext(panel.slice(panel.indexOf("  function nextObjectNumber("), panel.indexOf("  function deleteGroup(")), context);

context.addPointAt(10, 20, 0);
context.addPointAt(30, 40, 0);
assert.deepStrictEqual(state.groups.map((g) => [g.number, g.name, g.id]), [[1, "Объект 1", "g1"], [2, "Объект 2", "g2"]]);

/* Delete everything, add again: visible name/number must restart at 1 while internal id stays unique. */
state.points = [];
state.groups = [];
context.addPointAt(50, 60, 12);
assert.strictEqual(state.groups[0].number, 1);
assert.strictEqual(state.groups[0].name, "Объект 1");
assert.strictEqual(state.groups[0].id, "g3");

/* Remaining numbers {2, 4} -> next object fills smallest free slot 1. */
state.groups = [{id: "g10", number: 2}, {id: "g12", number: 4}];
state.points = [];
context.addPointAt(70, 80, 12);
assert.strictEqual(state.groups[2].number, 1);
assert.strictEqual(state.groups[2].name, "Объект 1");

/* No free low slot -> max+1. */
state.groups = [{id: "a", number: 1}, {id: "b", number: 2}];
context.addPointAt(90, 100, 12);
assert.strictEqual(state.groups[2].number, 3);

const drawLabelSource = panel.slice(panel.indexOf("  function drawOverlay("), panel.indexOf("  function setDirection("));
assert.ok(drawLabelSource.includes("String(group.number || (groupIndex + 1))"), "Overlay label must use group.number, not array index");
assert.ok(!drawLabelSource.includes("String(groupIndex + 1)"), "Overlay label must not depend on array position");

console.log("Object number smoke test: OK (stable number after delete-all and gaps, overlay uses number)");
