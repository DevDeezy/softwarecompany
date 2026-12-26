import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_CHECKLIST, checklistProgress, normalizeChecklist } from "./proposal-checklist.js";

test("checklist seeds the Portuguese defaults and counts completed items", () => {
  const seeded = normalizeChecklist(null);
  assert.equal(seeded.length, DEFAULT_CHECKLIST.length);
  assert.equal(seeded[0]?.label, "Declaração Anexo I");
  seeded[0]!.done = true;
  seeded[1]!.done = true;
  assert.equal(checklistProgress(seeded).label, "2/5 concluídos");
});
