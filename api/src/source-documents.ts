import { mkdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { extractText } from "unpdf";
import { pool } from "./db.js";

export const MAX_SOURCE_FILE_BYTES = 20 * 1024 * 1024;
const BASE_RESULTS = "https://www.base.gov.pt/Base4/pt/resultados/";
const USER_AGENT = "Portico/1.0 (+https://www.diogomendes.me)";

export type DiscoveredDocument = {
  sourceUrl: string;
  filename: string;
  mimeType: string;
  docKind: string;
};

export type SourceDocumentRow = {
  id: string;
  filename: string;
  mimeType: string;
  docKind: string;
  sourceUrl: string;
  fileSize: number | null;
  pageCount: number | null;
  downloadStatus: string;
  downloadError: string | null;
  hasExtractedText: boolean;
  downloadedAt: string | null;
};

export function sourceDocumentsDir() {
  return process.env.SOURCE_DOCUMENTS_DIR?.trim() || path.join(os.tmpdir(), "portico-source-documents");
}

export function isPdfBuffer(buffer: Buffer) {
  return buffer.subarray(0, 5).toString("latin1") === "%PDF-";
}

export function looksLikeHtml(buffer: Buffer) {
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

function mimeFor(filename: string) {
  const ext = extensionOf(filename);
  if (ext === ".pdf") return "application/pdf";
  if (ext === ".txt") return "text/plain";
  if (ext === ".csv") return "text/csv";
  if (ext === ".md") return "text/markdown";
  return "application/octet-stream";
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
          mimeType: mimeFor(filename) === "application/octet-stream" ? "application/pdf" : mimeFor(filename),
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

export async function listSourceDocuments(scopeType: "tender" | "contract", scopeId: string) {
  const result = await pool.query<SourceDocumentRow>(
    `SELECT id::text, filename, mime_type AS "mimeType", doc_kind AS "docKind",
            source_url AS "sourceUrl", file_size AS "fileSize", page_count AS "pageCount",
            download_status AS "downloadStatus", download_error AS "downloadError",
            (extracted_text IS NOT NULL AND length(extracted_text) > 0) AS "hasExtractedText",
            downloaded_at AS "downloadedAt"
       FROM source_documents
      WHERE scope_type = $1 AND scope_id = $2
      ORDER BY created_at, filename`,
    [scopeType, scopeId],
  );
  return result.rows;
}

export async function upsertDiscoveredDocuments(
  scopeType: "tender" | "contract",
  scopeId: string,
  payload: unknown,
) {
  const documents = discoverSourceDocuments(payload);
  for (const document of documents) {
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
  return documents.length;
}

function safeName(filename: string) {
  return filename.replace(/[^\w.\- ()\[\]]+/g, "_").slice(0, 180) || "documento.pdf";
}

export function resolveStoredPath(storagePath: string) {
  const root = path.resolve(sourceDocumentsDir());
  const resolved = path.resolve(root, storagePath);
  if (resolved !== root && !resolved.startsWith(root + path.sep)) {
    throw new Error("Caminho de documento inválido.");
  }
  return resolved;
}

export async function extractPdfText(buffer: Buffer) {
  const extracted = await extractText(new Uint8Array(buffer), { mergePages: true });
  const text = Array.isArray(extracted.text) ? extracted.text.join("\n") : String(extracted.text ?? "");
  return { text: text.trim(), pageCount: extracted.totalPages ?? null, mimeType: "application/pdf" as const };
}

async function extractDocument(filename: string, mimeType: string, buffer: Buffer) {
  if (mimeType === "application/pdf" || filename.toLowerCase().endsWith(".pdf") || isPdfBuffer(buffer)) {
    return extractPdfText(buffer);
  }
  if (mimeType.startsWith("text/") || /\.(txt|md|csv)$/i.test(filename)) {
    return { text: buffer.toString("utf8").trim(), pageCount: null, mimeType };
  }
  throw new Error("O ficheiro transferido não é um PDF nem texto.");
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

export async function downloadSourceDocument(id: string) {
  const current = await pool.query<{
    id: string;
    scopeType: string;
    scopeId: string;
    sourceUrl: string;
    filename: string;
    mimeType: string;
  }>(
    `SELECT id::text, scope_type AS "scopeType", scope_id AS "scopeId",
            source_url AS "sourceUrl", filename, mime_type AS "mimeType"
       FROM source_documents WHERE id = $1`,
    [id],
  );
  const row = current.rows[0];
  if (!row) return null;
  try {
    await politeDelay(row.sourceUrl);
    const response = await fetch(row.sourceUrl, {
      headers: { "user-agent": USER_AGENT, accept: "application/pdf,text/plain,*/*;q=0.8" },
      redirect: "follow",
      signal: AbortSignal.timeout(60_000),
    });
    if (!response.ok) throw new Error(`A fonte respondeu HTTP ${response.status}.`);
    const length = Number(response.headers.get("content-length") ?? 0);
    if (length > MAX_SOURCE_FILE_BYTES) throw new Error("O ficheiro excede 20 MB.");
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length === 0) throw new Error("A fonte devolveu um ficheiro vazio.");
    if (buffer.length > MAX_SOURCE_FILE_BYTES) throw new Error("O ficheiro excede 20 MB.");
    if (looksLikeHtml(buffer)) throw new Error("A fonte devolveu uma página HTML em vez do documento.");
    const expectsPdf = row.mimeType === "application/pdf" || row.filename.toLowerCase().endsWith(".pdf") || /ext=\.pdf/i.test(row.sourceUrl);
    if (expectsPdf && !isPdfBuffer(buffer)) throw new Error("O ficheiro transferido não começa por %PDF-.");
    const relative = path.join(row.scopeType, row.scopeId, `${row.id}-${safeName(row.filename)}`);
    const absolute = resolveStoredPath(relative);
    await mkdir(path.dirname(absolute), { recursive: true });
    await writeFile(absolute, buffer);
    let extractedText: string | null = null;
    let pageCount: number | null = null;
    let mimeType = row.mimeType;
    let extractionError: string | null = null;
    try {
      const extracted = await extractDocument(row.filename, row.mimeType, buffer);
      extractedText = extracted.text;
      pageCount = extracted.pageCount;
      mimeType = extracted.mimeType;
    } catch (error) {
      extractionError = error instanceof Error ? error.message : "Não foi possível extrair o texto do documento.";
    }
    await pool.query(
      `UPDATE source_documents
          SET storage_path = $2, file_size = $3, extracted_text = $4, page_count = $5,
              mime_type = $6, download_status = 'downloaded', download_error = $7,
              downloaded_at = now(), updated_at = now()
        WHERE id = $1`,
      [row.id, relative, buffer.length, extractedText, pageCount, mimeType, extractionError],
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Não foi possível transferir o documento.";
    await pool.query(
      `UPDATE source_documents
          SET download_status = 'failed', download_error = $2, updated_at = now()
        WHERE id = $1`,
      [row.id, message],
    );
  }
  return row.id;
}

export async function downloadPendingDocuments(scopeType: "tender" | "contract", scopeId: string, limit = 8) {
  const pending = await pool.query<{ id: string }>(
    `SELECT id::text FROM source_documents
      WHERE scope_type = $1 AND scope_id = $2 AND download_status IN ('pending', 'failed')
      ORDER BY created_at
      LIMIT $3`,
    [scopeType, scopeId, limit],
  );
  for (const row of pending.rows) await downloadSourceDocument(row.id);
}

export async function loadSourceDocumentTexts(scopeType: "tender" | "contract", scopeId: string) {
  const result = await pool.query<{ filename: string; extractedText: string; pageCount: number | null; sourceUrl: string }>(
    `SELECT filename, extracted_text AS "extractedText", page_count AS "pageCount", source_url AS "sourceUrl"
       FROM source_documents
      WHERE scope_type = $1 AND scope_id = $2
        AND download_status = 'downloaded'
        AND extracted_text IS NOT NULL
        AND length(extracted_text) > 0
      ORDER BY created_at`,
    [scopeType, scopeId],
  );
  return result.rows;
}

export function sourceDocumentsBlock(
  documents: { filename: string; extractedText: string; pageCount: number | null; sourceUrl: string }[],
  title: string,
) {
  if (documents.length === 0) return `${title}: nenhum documento da fonte transferido.`;
  return documents.map((document) => {
    const pages = document.pageCount != null ? ` · ${document.pageCount} páginas` : "";
    return `${title}: ${document.filename}${pages}\nFonte: ${document.sourceUrl}\n${document.extractedText.slice(0, 18_000)}`;
  }).join("\n\n");
}
