import assert from "node:assert/strict";
import test from "node:test";
import { insightPrefixes, summarizeContracts } from "./tender-insights.js";

test("insight prefixes keep five and two digit CPV scopes", () => {
  assert.deepEqual(insightPrefixes(["45233140-2"]), { five: ["45233"], two: ["45"] });
});

test("insight summary uses only the contracts passed in", () => {
  const summary = summarizeContracts([
    {
      winnerNames: "Alfa",
      winnerNifs: ["500000001"],
      winners: [{ nif: "500000001", name: "Alfa" }],
      price: 80,
      basePrice: 100,
      executionDays: 40,
    },
    {
      winnerNames: "Alfa",
      winnerNifs: ["500000001"],
      winners: [{ nif: "500000001", name: "Alfa" }],
      price: 90,
      basePrice: 100,
      executionDays: 60,
    },
  ], "entity-cpv5");
  assert.equal(summary.matchedContracts, 2);
  assert.equal(summary.winners[0]?.nif, "500000001");
  assert.equal(summary.winners[0]?.wins, 2);
  assert.equal(Math.round((summary.averageDiscount ?? 0) * 1000) / 1000, 0.15);
  assert.equal(summary.averageAwardedValue, 85);
  assert.equal(summary.averageExecutionDays, 50);
});
