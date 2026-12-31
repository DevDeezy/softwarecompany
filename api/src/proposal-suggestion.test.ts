import assert from "node:assert/strict";
import test from "node:test";
import { anexoIHtml, classifySuggestion, matchDocumentTitle } from "./proposal-suggestion.js";

test("suggestions distinguish writable documents, attachments and review steps", () => {
  assert.equal(classifySuggestion("Declaração Anexo I"), "document");
  assert.equal(classifySuggestion("Mapa de quantidades / preços"), "document");
  assert.equal(classifySuggestion("Certidões válidas (Finanças e Seg. Social)"), "attachment");
  assert.equal(classifySuggestion("Verificação do alvará"), "attachment");
  assert.equal(classifySuggestion("Revisão final do preço e prazo"), "review");
});

test("document titles match despite accents and case", () => {
  assert.equal(matchDocumentTitle("Declaração Anexo I", ["declaracao anexo i"]), "declaracao anexo i");
  assert.equal(matchDocumentTitle("Declaração Anexo I", ["Memória descritiva"]), null);
});

test("Anexo I uses the public reference and leaves missing representative fields open", () => {
  const html = anexoIHtml({
    companyName: "Detalhe Obras",
    nipc: "509999990",
    address: "Rua A",
    representative: "",
    reference: "anúncio n.º 29634/2026",
    authority: "ULSM",
  });
  assert.match(html, /artigo 57/);
  assert.match(html, /anúncio n\.º 29634\/2026/);
  assert.match(html, /Detalhe Obras/);
  assert.match(html, /A PREENCHER: representante legal/);
  assert.doesNotMatch(html, /[0-9a-f]{8}-[0-9a-f]{4}-/);
});
