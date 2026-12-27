import assert from "node:assert/strict";
import test from "node:test";
import { discoverSourceDocuments, extractDocument, extractPdfText, isPdfBuffer } from "./source-documents.js";
import { childSourceUrl, unpackZip } from "./zip-archive.js";

test("document discovery keeps AcinGov procedure piece links", () => {
  const documents = discoverSourceDocuments({
    piecesUrl: "https://www.acingov.pt/acingovprod/2/zonaPublica/zona_publica_c/donwloadProcedurePiece/MTE3OTM0MQ",
  });
  assert.equal(documents[0]?.docKind, "pecas_procedimento");
});

test("zip unpacking keeps safe files, skips junk and zip-slip, and extracts text", async () => {
  const zip = storedZip([
    ["pecas/caderno.txt", "Prazo de execução: 12 meses"],
    ["pecas/anuncio.pdf", minimalPdf("Anuncio publico")],
    ["__MACOSX/._caderno.txt", "junk"],
    ["../evil.txt", "nao deve sair"],
  ]);
  const files = await unpackZip(zip);
  assert.deepEqual(files.map((file) => file.path).sort(), ["pecas/anuncio.pdf", "pecas/caderno.txt"]);
  const note = files.find((file) => file.path === "pecas/caderno.txt");
  const pdf = files.find((file) => file.path === "pecas/anuncio.pdf");
  const text = await extractDocument("caderno.txt", "text/plain", note!.buffer);
  assert.match(text.text, /Prazo de execução/);
  const pdfText = await extractDocument("anuncio.pdf", "application/pdf", pdf!.buffer);
  assert.match(pdfText.text, /Anuncio publico/);
  assert.equal(
    childSourceUrl("https://example.test/pecas.zip", "pecas/caderno.txt"),
    "https://example.test/pecas.zip#pecas/caderno.txt",
  );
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
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    const localFull = Buffer.concat([local, nameBuf, data]);
    locals.push(localFull);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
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

test("unpacked zip entry keys stay stable across repeats", () => {
  const first = childSourceUrl("https://example.test/pecas.zip", "pecas/caderno.txt");
  const second = childSourceUrl("https://example.test/pecas.zip", "pecas/caderno.txt");
  assert.equal(first, second);
  assert.equal(first, "https://example.test/pecas.zip#pecas/caderno.txt");
});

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
