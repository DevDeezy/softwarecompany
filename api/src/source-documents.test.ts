import assert from "node:assert/strict";
import test from "node:test";
import { assembleTenderContext } from "./ai-assistant.js";
import { discoverSourceDocuments, extractPdfText, isPdfBuffer, looksLikeHtml } from "./source-documents.js";

test("document discovery keeps BASE ids and DR pdf links", () => {
  const base = discoverSourceDocuments({
    documents: [{ id: "2185003", description: "Contrato Açores.pdf" }],
  });
  assert.match(base[0]?.sourceUrl ?? "", /type=doc_documentos&id=2185003&ext=\.pdf/);
  const dr = discoverSourceDocuments({
    pdfUrl: "https://files.diariodarepublica.pt/cp_hora/2026/12/245/419980287.pdf",
  });
  assert.equal(dr[0]?.docKind, "anuncio");
});

test("pdf magic bytes reject an html block page", () => {
  assert.equal(isPdfBuffer(Buffer.from("%PDF-1.7")), true);
  assert.equal(looksLikeHtml(Buffer.from("<html>Request Rejected")), true);
  assert.equal(isPdfBuffer(Buffer.from("<html>Request Rejected")), false);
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

test("tender assistant context includes downloaded source document text", async (t) => {
  const { pool } = await import("./db.js");
  const tender = await pool.query<{ id: string }>(`SELECT id::text FROM tenders ORDER BY publication_date DESC NULLS LAST LIMIT 1`).catch(() => null);
  if (!tender?.rows[0]) {
    t.skip("Sem concursos na base local");
    return;
  }
  const company = await pool.query<{ id: string }>(`SELECT id::text FROM companies LIMIT 1`);
  const inserted = await pool.query<{ id: string }>(
    `INSERT INTO source_documents (
       scope_type, scope_id, source_url, filename, mime_type, doc_kind,
       download_status, extracted_text, page_count, downloaded_at
     ) VALUES (
       'tender', $1, 'https://files.diariodarepublica.pt/example-source-doc.pdf',
       'anuncio-fonte.pdf', 'application/pdf', 'anuncio',
       'downloaded', 'Cláusula de teste do caderno: prazo de 30 dias.', 2, now()
     )
     ON CONFLICT (scope_type, scope_id, source_url) DO UPDATE SET
       extracted_text = EXCLUDED.extracted_text,
       download_status = 'downloaded'
     RETURNING id::text`,
    [tender.rows[0].id],
  );
  try {
    const assembled = await assembleTenderContext(company.rows[0].id, tender.rows[0].id);
    assert.match(assembled?.context ?? "", /anuncio-fonte\.pdf/);
    assert.match(assembled?.context ?? "", /prazo de 30 dias/);
  } finally {
    await pool.query(`DELETE FROM source_documents WHERE id = $1`, [inserted.rows[0].id]);
  }
});
