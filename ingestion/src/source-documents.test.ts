import assert from "node:assert/strict";
import test from "node:test";
import { discoverSourceDocuments, isPdfBuffer } from "./source-documents.js";

test("BASE documents become the official doc_documentos download URL", () => {
  const documents = discoverSourceDocuments({
    portal: {
      documents: [{ id: 2231168, description: "GTI VCFORM António Castelhanito_Contrato BASEGOV.pdf" }],
    },
  });
  assert.equal(documents.length, 1);
  assert.equal(
    documents[0]?.sourceUrl,
    "https://www.base.gov.pt/Base4/pt/resultados/?type=doc_documentos&id=2231168&ext=.pdf",
  );
  assert.equal(documents[0]?.docKind, "contrato");
});

test("DR announcement PDFs are discovered from the stored extra payload", () => {
  const documents = discoverSourceDocuments({
    extra: { pdfUrl: "https://files.diariodarepublica.pt/cp_hora/2026/12/245/419980287.pdf" },
  });
  assert.equal(documents[0]?.sourceUrl, "https://files.diariodarepublica.pt/cp_hora/2026/12/245/419980287.pdf");
  assert.equal(documents[0]?.docKind, "anuncio");
});

test("HTML error pages are not treated as PDFs", () => {
  assert.equal(isPdfBuffer(Buffer.from("%PDF-1.4\n")), true);
  assert.equal(isPdfBuffer(Buffer.from("<!doctype html><html>blocked")), false);
});
