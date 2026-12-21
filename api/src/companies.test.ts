import assert from "node:assert/strict";
import test from "node:test";
import { companyRole, normalizeNif } from "./companies.js";

test("company NIFs keep 5 to 15 digits", () => {
  assert.equal(normalizeNif("515 615 021"), "515615021");
  assert.equal(normalizeNif("PT515615021"), "515615021");
  assert.equal(normalizeNif("1234"), null);
  assert.equal(normalizeNif(""), null);
});

test("company role labels cover winner, buyer and both", () => {
  assert.deepEqual(companyRole(0, 4), { role: "winner", roleLabel: "Adjudicatária" });
  assert.deepEqual(companyRole(3, 0), { role: "buyer", roleLabel: "Entidade adjudicante" });
  assert.deepEqual(companyRole(2, 1), { role: "both", roleLabel: "Ambas" });
});
