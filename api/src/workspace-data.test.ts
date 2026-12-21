import assert from "node:assert/strict";
import test from "node:test";
import { buildAlerts, deadlineBucket } from "./workspace-data.js";

test("deadline windows stay inside the saved reminder preferences", () => {
  const prefs = { days14: true, days7: false, hours72: true, hours24: true };
  assert.equal(deadlineBucket(0, prefs), "24 horas");
  assert.equal(deadlineBucket(2, prefs), "72 horas");
  assert.equal(deadlineBucket(6, prefs), "14 dias");
  assert.equal(deadlineBucket(10, prefs), "14 dias");
  assert.equal(deadlineBucket(6, { ...prefs, days14: false }), null);
  assert.equal(deadlineBucket(-1, prefs), null);
});

test("alerts come only from the rows passed in", () => {
  const alerts = buildAlerts(
    { days14: true, days7: true, hours72: true, hours24: true },
    [{
      id: "rule-1",
      name: "Obras",
      subcategoryIds: ["1.1"],
      districts: ["Porto"],
      minClass: 1,
      maxClass: 4,
      minValue: 0,
      active: true,
    }],
    [{
      id: "tender-1",
      title: "Ponte",
      entity: "Câmara",
      district: "Porto",
      estimatedValue: 1000,
      deadline: new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10),
      subs: ["1.1"],
      classes: [2],
    }],
    [],
  );
  assert.equal(alerts.some((alert) => alert.kind === "correspondencia" && alert.title === "Ponte"), true);
  assert.equal(alerts.some((alert) => alert.kind === "prazo"), true);
  assert.equal(alerts.some((alert) => alert.title === "Escola fictícia"), false);
});
