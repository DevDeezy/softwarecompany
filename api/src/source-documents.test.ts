import assert from "node:assert/strict";
import test from "node:test";
import { assembleTenderContext } from "./ai-assistant.js";
import { discoverSourceDocuments, isPdfBuffer, looksLikeHtml } from "./source-documents.js";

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
