import { mkdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { extractText } from "unpdf";
import { pool } from "./store.js";

const MAX_FILE_BYTES = 20 * 1024 * 1024;
const BASE_RESULTS = "https://www.base.gov.pt/Base4/pt/resultados/";
const USER_AGENT = "Portico/1.0 (+https://www.diogomendes.me)";

export type DiscoveredDocument = {
  sourceUrl: string;
  filename: string;
  mimeType: string;
  docKind: string;
};

export function sourceDocumentsDir() {
  return process.env.SOURCE_DOCUMENTS_DIR?.trim() || path.join(os.tmpdir(), "portico-source-documents");
}

export function isPdfBuffer(buffer: Buffer) {
  return buffer.subarray(0, 5).toString("latin1") === "%PDF-";
}

export async function extractPdfText(buffer: Buffer) {
  const extracted = await extractText(new Uint8Array(buffer), { mergePages: true });
  const text = (Array.isArray(extracted.text) ? extracted.text.join("\n") : String(extracted.text ?? "")).trim();
  return { text, pageCount: extracted.totalPages ?? null };
}

function looksLikeHtml(buffer: Buffer) {
  const head = buffer.subarray(0, 200).toString("utf8").trim().toLowerCase();
  return head.startsWith("<!doctype html") || head.startsWith("<html") || head.includes("<html");
}

function extensionOf(name: string) {
  const index = name.lastIndexOf(".");
  return index >= 0 ? name.slice(index).toLowerCase() : "";
}

function kindFor(filename: string, fallback: string) {
  const lower = filename.toLowerCase();
  if (lower.includes("contrato")) return "contrato";
  if (lower.includes("anuncio") || lower.includes("anúncio")) return "anuncio";
  if (lower.includes("caderno") || lower.includes("programa") || lower.includes("pecas") || lower.includes("peças")) {
    return "pecas_procedimento";
  }
  return fallback;
}

function baseDocumentUrl(id: string, description: string) {
  const ext = extensionOf(description) || ".pdf";
  return `${BASE_RESULTS}?type=doc_documentos&id=${encodeURIComponent(id)}&ext=${encodeURIComponent(ext)}`;
}

function pushDocument(found: DiscoveredDocument[], document: DiscoveredDocument) {
  if (!document.sourceUrl || found.some((item) => item.sourceUrl === document.sourceUrl)) return;
  found.push(document);
}

function walk(value: unknown, found: DiscoveredDocument[], key = "") {
  if (value == null) return;
  if (typeof value === "string") {
    const url = value.trim();
    if (!/^https?:\/\//i.test(url)) return;
    const pdf = /\.pdf(\?|$)/i.test(url) || /files\.diariodarepublica\.pt/i.test(url) || /type=doc_documentos/i.test(url);
    if (!pdf) return;
    const filename = decodeURIComponent(url.split("/").pop()?.split("?")[0] || "documento.pdf");
    pushDocument(found, {
      sourceUrl: url,
      filename: filename.toLowerCase().endsWith(".pdf") ? filename : `${filename || "documento"}.pdf`,
      mimeType: "application/pdf",
      docKind: /diariodarepublica|pdfurl|url_pdf/i.test(key) ? "anuncio" : kindFor(filename, "documento"),
    });
    return;
  }
  if (Array.isArray(value)) {
    if (key.toLowerCase() === "documents" || key.toLowerCase() === "documentos") {
      for (const item of value) {
        if (!item || typeof item !== "object") continue;
        const row = item as { id?: unknown; description?: unknown; name?: unknown };
        const id = String(row.id ?? "").trim();
        const description = String(row.description ?? row.name ?? "").trim();
        if (!id) continue;
        const filename = description || `documento-${id}.pdf`;
        pushDocument(found, {
          sourceUrl: baseDocumentUrl(id, filename),
          filename,
          mimeType: "application/pdf",
          docKind: kindFor(filename, "contrato"),
        });
      }
      return;
    }
    for (const item of value) walk(item, found, key);
    return;
  }
  if (typeof value === "object") {
    for (const [childKey, child] of Object.entries(value as Record<string, unknown>)) {
      walk(child, found, childKey);
    }
  }
}

export function discoverSourceDocuments(payload: unknown): DiscoveredDocument[] {
  const found: DiscoveredDocument[] = [];
  walk(payload, found);
  return found;
}

export async function rememberSourceDocuments(
  scopeType: "tender" | "contract",
  scopeId: string,
  payload: unknown,
) {
  for (const document of discoverSourceDocuments(payload)) {
    await pool.query(
      `INSERT INTO source_documents (scope_type, scope_id, source_url, filename, mime_type, doc_kind)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (scope_type, scope_id, source_url) DO UPDATE SET
         filename = EXCLUDED.filename,
         mime_type = EXCLUDED.mime_type,
         doc_kind = EXCLUDED.doc_kind,
         updated_at = now()`,
      [scopeType, scopeId, document.sourceUrl, document.filename, document.mimeType, document.docKind],
    );
  }
}

export async function rememberTenderDocuments(source: string, externalId: string, payload: unknown) {
  const found = await pool.query<{ id: string }>(
    `SELECT id::text FROM tenders WHERE source = $1 AND external_id = $2`,
    [source, externalId],
  );
  if (found.rows[0]) await rememberSourceDocuments("tender", found.rows[0].id, payload);
}

export async function rememberContractDocuments(externalId: string, payload: unknown) {
  const found = await pool.query<{ id: string }>(
    `SELECT id::text FROM contracts WHERE external_id = $1`,
    [externalId],
  );
  if (found.rows[0]) await rememberSourceDocuments("contract", found.rows[0].id, payload);
}

function safeName(filename: string) {
  return filename.replace(/[^\w.\- ()\[\]]+/g, "_").slice(0, 180) || "documento.pdf";
}

let lastRequestAt = 0;

async function politeDelay(url: string) {
  const wait = url.includes("base.gov.pt") ? 3000 : 800;
  const elapsed = Date.now() - lastRequestAt;
  if (lastRequestAt && elapsed < wait) {
    await new Promise((resolve) => setTimeout(resolve, wait - elapsed));
  }
  lastRequestAt = Date.now();
}

async function downloadOne(id: string) {
  const current = await pool.query<{
    scopeType: string;
    scopeId: string;
    sourceUrl: string;
    filename: string;
    mimeType: string;
  }>(
    `SELECT scope_type AS "scopeType", scope_id AS "scopeId", source_url AS "sourceUrl",
            filename, mime_type AS "mimeType"
       FROM source_documents WHERE id = $1`,
    [id],
  );
  const row = current.rows[0];
  if (!row) return;
  try {
    await politeDelay(row.sourceUrl);
    const response = await fetch(row.sourceUrl, {
      headers: { "user-agent": USER_AGENT, accept: "application/pdf,text/plain,*/*;q=0.8" },
      redirect: "follow",
      signal: AbortSignal.timeout(60_000),
    });
    if (!response.ok) throw new Error(`A fonte respondeu HTTP ${response.status}.`);
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length === 0) throw new Error("A fonte devolveu um ficheiro vazio.");
    if (buffer.length > MAX_FILE_BYTES) throw new Error("O ficheiro excede 20 MB.");
    if (looksLikeHtml(buffer)) throw new Error("A fonte devolveu uma página HTML em vez do documento.");
    const expectsPdf = row.mimeType === "application/pdf" || row.filename.toLowerCase().endsWith(".pdf");
    if (expectsPdf && !isPdfBuffer(buffer)) throw new Error("O ficheiro transferido não começa por %PDF-.");
    const relative = path.join(row.scopeType, row.scopeId, `${id}-${safeName(row.filename)}`);
    const root = path.resolve(sourceDocumentsDir());
    const absolute = path.resolve(root, relative);
    if (!absolute.startsWith(root + path.sep)) throw new Error("Caminho de documento inválido.");
    await mkdir(path.dirname(absolute), { recursive: true });
    await writeFile(absolute, buffer);
    let text: string | null = null;
    let pageCount: number | null = null;
    let extractionError: string | null = null;
    try {
      const extracted = await extractPdfText(buffer);
      text = extracted.text;
      pageCount = extracted.pageCount;
    } catch (error) {
      extractionError = error instanceof Error ? error.message : "Não foi possível extrair o texto do documento.";
    }
    await pool.query(
      `UPDATE source_documents
          SET storage_path = $2, file_size = $3, extracted_text = $4, page_count = $5,
              mime_type = 'application/pdf', download_status = 'downloaded', download_error = $6,
              downloaded_at = now(), updated_at = now()
        WHERE id = $1`,
      [id, relative, buffer.length, text, pageCount, extractionError],
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Não foi possível transferir o documento.";
    await pool.query(
      `UPDATE source_documents SET download_status = 'failed', download_error = $2, updated_at = now() WHERE id = $1`,
      [id, message],
    );
  }
}

export async function downloadPendingSourceDocuments(limit = 20) {
  const pending = await pool.query<{ id: string }>(
    `SELECT id::text FROM source_documents
      WHERE download_status = 'pending'
      ORDER BY created_at
      LIMIT $1`,
    [limit],
  );
  for (const row of pending.rows) await downloadOne(row.id);
  console.log(JSON.stringify({ event: "source-documents", pending: pending.rows.length }));
}
