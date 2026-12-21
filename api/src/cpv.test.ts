import assert from "node:assert/strict";
import test from "node:test";
import { cpvExactStem, cpvPrefix, cpvPrefixesFromQuery, cpvSuggestionParts } from "./cpv.js";

test("CPV prefix keeps a short code and drops the check digit", () => {
  assert.equal(cpvPrefix("45"), "45");
  assert.equal(cpvPrefix("45233"), "45233");
  assert.equal(cpvPrefix("45233140"), "4523314");
  assert.equal(cpvPrefix("45233140-2"), "4523314");
  assert.equal(cpvPrefix("452331402"), "4523314");
  assert.equal(cpvPrefix("45000000"), "45");
  assert.equal(cpvPrefix("45000000-7"), "45");
  assert.equal(cpvPrefix("45110000-1"), "4511");
  assert.equal(cpvPrefix("03115110"), "0311511");
  assert.equal(cpvPrefix("  45  "), "45");
  assert.equal(cpvPrefix("4"), null);
  assert.equal(cpvPrefix(""), null);
  assert.equal(cpvPrefix("estradas"), null);
});

test("suggestions use the code prefix, or the text when it has letters", () => {
  assert.deepEqual(cpvSuggestionParts("45"), { prefix: "45", text: null });
  assert.deepEqual(cpvSuggestionParts("45233140-2"), { prefix: "4523314", text: null });
  assert.deepEqual(cpvSuggestionParts("estradas"), { prefix: null, text: "estradas" });
  assert.deepEqual(cpvSuggestionParts("4"), { prefix: null, text: null });
});

test("repeated and comma-separated cpv params become prefixes", () => {
  assert.deepEqual(cpvPrefixesFromQuery("cpv=45000000-7&cpv=72000000-5"), ["45", "72"]);
  assert.deepEqual(cpvPrefixesFromQuery("q=ponte&cpv=45110000-1,03115110"), ["4511", "0311511"]);
  assert.deepEqual(cpvPrefixesFromQuery("q=ponte"), []);
  assert.deepEqual(cpvPrefixesFromQuery("cpv=45000000-7&cpvSub=0"), ["45000000"]);
  assert.equal(cpvExactStem("03100000-2"), "03100000");
});
