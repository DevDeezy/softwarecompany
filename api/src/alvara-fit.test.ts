import assert from "node:assert/strict";
import test from "node:test";
import { alvaraFit } from "./alvara-fit.js";

test("alvara fit distinguishes missing requirements, covered classes, and no requirement", () => {
  assert.equal(alvaraFit([], [{ subcategoryId: "1.1", classe: 6 }]).status, "sem-exigencia");
  assert.equal(alvaraFit([{ subcategoryId: "1.1", classe: 4 }], [{ subcategoryId: "1.1", classe: 6 }]).label, "Compatível");
  const missing = alvaraFit([{ subcategoryId: "1.1", classe: 7 }], [{ subcategoryId: "1.1", classe: 6 }]);
  assert.equal(missing.status, "em-falta");
  assert.match(missing.detail, /classe 6/);
  assert.equal(alvaraFit([{ subcategoryId: "2.1", classe: 3 }], [{ subcategoryId: "1.1", classe: 6 }]).label, "Alvará em falta");
});
