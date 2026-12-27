import assert from "node:assert/strict";
import test from "node:test";
import { assembleTenderContext } from "./ai-assistant.js";
import { discoverSourceDocuments, extractDocument, extractPdfText, isPdfBuffer, looksLikeHtml } from "./source-documents.js";
import { childSourceUrl, unpackZip } from "./zip-archive.js";

test("document discovery keeps procedure piece links from BASE and AcinGov", () => {
  const documents = discoverSourceDocuments({
    contractingProcedureUrl: "https://www.acingov.pt/acingovprod/2/zonaPublica/zona_publica_c/donwloadProcedurePiece/MTE3OTM0MQ",
  });
  assert.equal(documents[0]?.docKind, "pecas_procedimento");
  assert.match(documents[0]?.sourceUrl ?? "", /donwloadProcedurePiece/);
});

test("zip unpacking keeps safe files, skips junk and zip-slip, and extracts text", async () => {
  const zip = storedZip([
    ["pecas/caderno.txt", "Prazo de execução: 12 meses"],
    ["pecas/anuncio.pdf", minimalPdf("Anuncio publico")],
    ["pecas/nota.docx", ""],
    ["__MACOSX/._caderno.txt", "junk"],
    ["../evil.txt", "nao deve sair"],
  ]);
  const files = await unpackZip(zip);
  assert.deepEqual(files.map((file) => file.path).sort(), ["pecas/anuncio.pdf", "pecas/caderno.txt", "pecas/nota.docx"]);
  const note = files.find((file) => file.path === "pecas/caderno.txt");
  const pdf = files.find((file) => file.path === "pecas/anuncio.pdf");
  const text = await extractDocument("caderno.txt", "text/plain", note!.buffer);
  assert.match(text.text, /Prazo de execução/);
  const pdfText = await extractDocument("anuncio.pdf", "application/pdf", pdf!.buffer);
  assert.match(pdfText.text, /Anuncio publico/);
  assert.equal(childSourceUrl("https://example.test/pecas.zip", "pecas/caderno.txt"), "https://example.test/pecas.zip#pecas/caderno.txt");
  assert.equal(childSourceUrl("https://example.test/pecas.zip", "pecas/caderno.txt"), childSourceUrl("https://example.test/pecas.zip", "pecas/caderno.txt"));
});

function storedZip(entries: [string, string | Buffer][]) {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const [name, content] of entries) {
    const nameBuf = Buffer.from(name, "utf8");
    const data = Buffer.isBuffer(content) ? content : Buffer.from(content, "utf8");
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt32LE(0, 10);
    local.writeUInt32LE(0, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    const localFull = Buffer.concat([local, nameBuf, data]);
    locals.push(localFull);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt32LE(0, 12);
    central.writeUInt32LE(0, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    centrals.push(Buffer.concat([central, nameBuf]));
    offset += localFull.length;
  }
  const centralDir = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralDir.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, centralDir, end]);
}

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

test("unpacked zip entries reuse the same source url on a second insert", async (t) => {
  const { pool } = await import("./db.js");
  const tender = await pool.query<{ id: string }>(`SELECT id::text FROM tenders ORDER BY publication_date DESC NULLS LAST LIMIT 1`).catch(() => null);
  if (!tender?.rows[0]) {
    t.skip("Sem concursos na base local");
    return;
  }
  const sourceUrl = "https://example.test/pecas.zip#pecas/caderno.txt";
  try {
    for (let i = 0; i < 2; i += 1) {
      await pool.query(
        `INSERT INTO source_documents (scope_type, scope_id, source_url, filename, mime_type, doc_kind)
         VALUES ('tender', $1, $2, 'pecas/caderno.txt', 'text/plain', 'pecas_procedimento')
         ON CONFLICT (scope_type, scope_id, source_url) DO UPDATE SET filename = EXCLUDED.filename, updated_at = now()`,
        [tender.rows[0].id, sourceUrl],
      );
    }
    const rows = await pool.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM source_documents WHERE scope_type = 'tender' AND scope_id = $1 AND source_url = $2`,
      [tender.rows[0].id, sourceUrl],
    );
    assert.equal(rows.rows[0]?.count, "1");
  } finally {
    await pool.query(`DELETE FROM source_documents WHERE source_url = $1`, [sourceUrl]);
  }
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
