import assert from "node:assert/strict";
import test from "node:test";
import { algoChartLabel, layoutAlgoLabels } from "./algoUpdates";

test("chart label is just month and year", () => {
  assert.equal(algoChartLabel({ date: "2026-11-11", name: "Nov 2026 Core", type: "core" }), "Nov '26");
});

test("close markers alternate rows; same-point markers share one label", () => {
  const axis = Array.from({ length: 100 }, (_, i) => `d${i}`);
  const out = layoutAlgoLabels([{ x: "d10" }, { x: "d12" }, { x: "d12" }, { x: "d60" }], axis);
  assert.deepEqual(out.map(m => m.row), [0, 1, null, 0]);
});
