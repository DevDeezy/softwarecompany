import assert from "node:assert/strict";
import test from "node:test";
import { discoverSourceDocuments, extractPdfText, isPdfBuffer } from "./source-documents.js";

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

test("pdf text extraction reads a real pdf buffer on this Node runtime", async () => {
  assert.equal(typeof (globalThis as { Iterator?: unknown }).Iterator, "function");
  const extracted = await extractPdfText(minimalPdf("Contrato BASE"));
  assert.match(extracted.text, /Contrato BASE/);
  assert.equal(extracted.pageCount, 1);
});

function minimalPdf(text: string) {
  const stream = `BT /F1 12 Tf 20 100 Td (${text}) Tj ET`;
  const objects = [
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n",
    "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n",
    "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 300 144] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n",
    `4 0 obj << /Length ${stream.length} >> stream\n${stream}\nendstream endobj\n`,
    "5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n",
  ];
  let body = "%PDF-1.1\n";
  const offsets = [0];
  for (const object of objects) {
    offsets.push(body.length);
    body += object;
  }
  const xref = body.length;
  body += `xref\n0 6\n0000000000 65535 f \n${offsets.slice(1).map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("")}`;
  body += `trailer << /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body, "utf8");
}
