import assert from "node:assert/strict";
import test from "node:test";
import { separateEmbeddedDocuments } from "./proposal-documents.js";

test("embedded headings of other documents are removed from the first file", () => {
  const documents = [
    { id: "a", title: "Proposta de prestação de serviços" },
    { id: "b", title: "Relatórios de intervenção e mensal" },
    { id: "c", title: "Plano de formação específica" },
  ];
  const result = separateEmbeddedDocuments({
    a: "<p>Carta da proposta com o preço.</p><h2>2. Relatórios de intervenção e mensal</h2><p></p><h2>3. Plano de formação específica</h2>",
    b: "",
    c: "<p>Texto já escrito no plano.</p>",
  }, documents);
  assert.equal(result.changed, true);
  assert.match(result.sections.a, /Carta da proposta/);
  assert.doesNotMatch(result.sections.a, /Relatórios de intervenção/);
  assert.doesNotMatch(result.sections.a, /Plano de formação/);
  assert.match(result.sections.c, /Texto já escrito no plano/);
});
