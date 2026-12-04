import assert from "node:assert/strict";
import test from "node:test";
import { cpvPrefix, cpvSuggestionParts } from "./cpv.js";

test("CPV prefix keeps a short code and drops the check digit", () => {
  assert.equal(cpvPrefix("45"), "45");
  assert.equal(cpvPrefix("45233"), "45233");
  assert.equal(cpvPrefix("45233140"), "45233140");
  assert.equal(cpvPrefix("45233140-2"), "45233140");
  assert.equal(cpvPrefix("452331402"), "45233140");
  assert.equal(cpvPrefix("  45  "), "45");
  assert.equal(cpvPrefix("4"), null);
  assert.equal(cpvPrefix(""), null);
  assert.equal(cpvPrefix("estradas"), null);
});

test("suggestions use the code prefix, or the text when it has letters", () => {
  assert.deepEqual(cpvSuggestionParts("45"), { prefix: "45", text: null });
  assert.deepEqual(cpvSuggestionParts("45233140-2"), { prefix: "45233140", text: null });
  assert.deepEqual(cpvSuggestionParts("estradas"), { prefix: null, text: "estradas" });
  assert.deepEqual(cpvSuggestionParts("4"), { prefix: null, text: null });
});
