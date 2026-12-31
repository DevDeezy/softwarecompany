import { mkdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { extractText } from "unpdf";
import { pool } from "./db.js";
import {
  childSourceUrl,
  extractDocxText,
  isOfficePackage,
  isZipBuffer,
  isZipDownload,
  unpackZip,
  zipEntryFromHtml,
} from "./zip-archive.js";
import {
  CookieSession,
  decideHtmlPlatform,
  detectProcurementPlatform,
  externalPlatformMessage,
  fetchPublic,
  parseVortalDocumentList,
  parseVortalTenderInfo,
  requiresLoginMessage,
  vortalNoticeId,
  vortalPublicKey,
  type PublicPlatformFile,
} from "./platform-documents.js";

export const MAX_SOURCE_FILE_BYTES = 200 * 1024 * 1024;
const BASE_RESULTS = "https://www.base.gov.pt/Base4/pt/resultados/";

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

export function looksLikeHtml(buffer: Buffer, contentType = "") {
  if (contentType.toLowerCase().includes("text/html")) return true;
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
  if (ext === ".html" || ext === ".htm") return "text/html";
  if (ext === ".xml") return "application/xml";
  if (ext === ".docx") return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  if (ext === ".xlsx") return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  if (ext === ".zip") return "application/zip";
  return "application/octet-stream";
}

function isProcedurePiecesLink(url: string, key: string) {
  return /pecas|pieces|contractingProcedureUrl|PecasProcedimento|linkPecasProc|acingov|vortal|anogov|zip/i.test(`${key} ${url}`);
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
    const pieces = isProcedurePiecesLink(url, key);
    if (!pdf && !pieces) return;
    const rawName = decodeURIComponent(url.split("/").pop()?.split("?")[0] || "");
    const filename = pdf
      ? (rawName.toLowerCase().endsWith(".pdf") ? rawName : `${rawName || "documento"}.pdf`)
      : (rawName && /\.[a-z0-9]{2,5}$/i.test(rawName) ? rawName : "pecas_procedimento.zip");
    pushDocument(found, {
      sourceUrl: url,
      filename,
      mimeType: pdf ? "application/pdf" : mimeFor(filename),
      docKind: pieces ? "pecas_procedimento" : /diariodarepublica|pdfurl|url_pdf/i.test(key) ? "anuncio" : kindFor(filename, "documento"),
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
         filename = CASE WHEN source_documents.download_status = 'downloaded' THEN source_documents.filename ELSE EXCLUDED.filename END,
         mime_type = CASE WHEN source_documents.download_status = 'downloaded' THEN source_documents.mime_type ELSE EXCLUDED.mime_type END,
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

export async function extractDocument(filename: string, mimeType: string, buffer: Buffer) {
  if (mimeType === "application/pdf" || filename.toLowerCase().endsWith(".pdf") || isPdfBuffer(buffer)) {
    return extractPdfText(buffer);
  }
  if (filename.toLowerCase().endsWith(".docx") || isOfficePackage(filename) && filename.toLowerCase().endsWith(".docx")) {
    return { text: await extractDocxText(buffer), pageCount: null, mimeType: mimeFor(filename) };
  }
  if (mimeType.startsWith("text/") || /\.(txt|md|csv|xml|html|htm)$/i.test(filename)) {
    const raw = buffer.toString("utf8");
    const text = /\.(html|htm|xml)$/i.test(filename) ? raw.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() : raw.trim();
    return { text, pageCount: null, mimeType: mimeFor(filename) };
  }
  return { text: "", pageCount: null, mimeType: mimeFor(filename) };
}

function filenameFromDisposition(header: string | null, fallback: string) {
  const match = header?.match(/filename\*?=(?:UTF-8''|")?([^\";]+)/i);
  if (!match?.[1]) return fallback;
  try {
    return decodeURIComponent(match[1].replace(/"/g, "").trim()) || fallback;
  } catch {
    return match[1].replace(/"/g, "").trim() || fallback;
  }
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
    const session = new CookieSession();
    await politeDelay(row.sourceUrl);
    let response = await fetchPublic(row.sourceUrl, session, "application/pdf,application/zip,text/html,text/plain,*/*;q=0.8");
    if (!response.ok) throw new Error(`A fonte respondeu HTTP ${response.status}.`);
    let length = Number(response.headers.get("content-length") ?? 0);
    if (length > MAX_SOURCE_FILE_BYTES) throw new Error("O ficheiro excede 200 MB.");
    let buffer = Buffer.from(await response.arrayBuffer());
    let filename = filenameFromDisposition(response.headers.get("content-disposition"), row.filename);
    let mimeType = response.headers.get("content-type")?.split(";")[0]?.trim() || row.mimeType;
    if (looksLikeHtml(buffer, mimeType)) {
      const html = buffer.toString("utf8");
      const pageUrl = response.url || row.sourceUrl;
      const nextUrl = zipEntryFromHtml(html, pageUrl);
      if (nextUrl) {
        await politeDelay(nextUrl);
        response = await fetchPublic(nextUrl, session, "application/pdf,application/zip,*/*;q=0.8");
        if (!response.ok) throw new Error(`A fonte respondeu HTTP ${response.status}.`);
        buffer = Buffer.from(await response.arrayBuffer());
        filename = filenameFromDisposition(response.headers.get("content-disposition"), filename);
        mimeType = response.headers.get("content-type")?.split(";")[0]?.trim() || mimeType;
      } else if (await storePlatformPage(row, pageUrl, html, session)) {
        return row.id;
      } else {
        throw new Error("A fonte devolveu uma página HTML em vez do documento.");
      }
    }
    if (buffer.length === 0) throw new Error("A fonte devolveu um ficheiro vazio.");
    if (buffer.length > MAX_SOURCE_FILE_BYTES) throw new Error("O ficheiro excede 200 MB.");
    if (looksLikeHtml(buffer, mimeType)) throw new Error("A fonte devolveu uma página HTML em vez do documento.");
    const expectsPdf = (row.mimeType === "application/pdf" || row.filename.toLowerCase().endsWith(".pdf") || /ext=\.pdf/i.test(row.sourceUrl))
      && !isZipDownload(buffer, filename, mimeType, row.sourceUrl);
    if (expectsPdf && !isPdfBuffer(buffer)) throw new Error("O ficheiro transferido não começa por %PDF-.");
    const relative = path.join(row.scopeType, row.scopeId, `${row.id}-${safeName(filename)}`);
    const absolute = resolveStoredPath(relative);
    await mkdir(path.dirname(absolute), { recursive: true });
    await writeFile(absolute, buffer);
    if (isZipDownload(buffer, filename, mimeType, row.sourceUrl) || (isZipBuffer(buffer) && !isOfficePackage(filename))) {
      const children = await unpackZip(buffer);
      for (const child of children) {
        await saveUnpackedDocument(row.scopeType, row.scopeId, row.sourceUrl, child.path, child.filename, child.buffer);
      }
      await pool.query(
        `UPDATE source_documents
            SET filename = $2, storage_path = $3, file_size = $4, extracted_text = $5, page_count = NULL,
                mime_type = 'application/zip', download_status = 'downloaded', download_error = NULL,
                downloaded_at = now(), updated_at = now()
          WHERE id = $1`,
        [row.id, filename, relative, buffer.length, children.map((child) => child.path).join("\n")],
      );
      return row.id;
    }
    let extractedText: string | null = null;
    let pageCount: number | null = null;
    let extractionError: string | null = null;
    try {
      const extracted = await extractDocument(filename, mimeType, buffer);
      extractedText = extracted.text || null;
      pageCount = extracted.pageCount;
      mimeType = extracted.mimeType;
    } catch (error) {
      extractionError = error instanceof Error ? error.message : "Não foi possível extrair o texto do documento.";
    }
    await pool.query(
      `UPDATE source_documents
          SET filename = $2, storage_path = $3, file_size = $4, extracted_text = $5, page_count = $6,
              mime_type = $7, download_status = 'downloaded', download_error = $8,
              downloaded_at = now(), updated_at = now()
        WHERE id = $1`,
      [row.id, filename, relative, buffer.length, extractedText, pageCount, mimeType, extractionError],
    );
  } catch (error) {
    if (error instanceof PlatformLoginError) {
      const platform = detectProcurementPlatform(row.sourceUrl);
      await markPlatformStatus(
        row.id,
        "requires_login",
        platform ? requiresLoginMessage(platform) : "Disponível apenas na plataforma (requer conta de fornecedor)",
      );
      return row.id;
    }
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

async function storePlatformPage(
  row: { id: string; scopeType: string; scopeId: string; sourceUrl: string },
  pageUrl: string,
  html: string,
  session: CookieSession,
) {
  const platform = detectProcurementPlatform(pageUrl) ?? detectProcurementPlatform(row.sourceUrl);
  let files: PublicPlatformFile[] = [];
  if (platform?.id === "vortal") {
    const resolved = await resolveVortalFiles(pageUrl || row.sourceUrl, session);
    if (resolved.kind === "requires_login") {
      await markPlatformStatus(row.id, "requires_login", resolved.message);
      return true;
    }
    files = resolved.files;
  }
  if (files.length === 0) {
    const decision = decideHtmlPlatform(pageUrl || row.sourceUrl, html);
    files = decision.kind === "files" ? decision.files : [];
  }
  if (files.length > 0) {
    const saved = await savePlatformFiles(row, files, session);
    if (saved === 0) throw new Error("A fonte devolveu uma página HTML em vez do documento.");
    await pool.query(
      `UPDATE source_documents
          SET filename = 'Peças do procedimento', mime_type = 'text/plain', storage_path = NULL,
              file_size = NULL, extracted_text = $2, page_count = NULL,
              download_status = 'downloaded', download_error = NULL,
              downloaded_at = now(), updated_at = now()
        WHERE id = $1`,
      [row.id, files.map((file) => file.filename).join("\n")],
    );
    return true;
  }
  const decision = decideHtmlPlatform(pageUrl || row.sourceUrl, html);
  if (decision.kind === "requires_login" || decision.kind === "external_platform") {
    await markPlatformStatus(row.id, decision.kind, decision.message);
    return true;
  }
  if (platform) {
    await markPlatformStatus(row.id, "external_platform", externalPlatformMessage(platform));
    return true;
  }
  return false;
}

async function resolveVortalFiles(pageUrl: string, session: CookieSession) {
  const origin = new URL(pageUrl).origin;
  const key = vortalPublicKey(pageUrl);
  let noticeId = vortalNoticeId(pageUrl);
  let files: PublicPlatformFile[] = [];
  if (key) {
    const infoUrl = `${origin}/public/api/PublicTenderDocuments/GetPublicTenderInformation?uniqueIdentifierEncrypted=${encodeURIComponent(key)}&languageCode=pt`;
    await politeDelay(infoUrl);
    const response = await fetchPublic(infoUrl, session, "application/json");
    if (response.status === 401 || response.status === 403) {
      return { kind: "requires_login" as const, message: requiresLoginMessage({ id: "vortal", name: "Vortal" }), files };
    }
    if (!response.ok) throw new Error(`A fonte respondeu HTTP ${response.status}.`);
    const info = parseVortalTenderInfo(await response.json());
    files = info.files;
    if (files.length === 0 && info.downloadAllUrl) {
      files = [{ filename: "pecas_procedimento.zip", downloadUrl: info.downloadAllUrl }];
    }
    if (info.noticeUrl) noticeId = vortalNoticeId(info.noticeUrl) ?? noticeId;
  }
  if (files.length === 0 && noticeId) {
    const docsUrl = `${origin}/public/api/ContractNoticeDetail/GetContractNoticeDocuments?contractNoticeUId=${encodeURIComponent(noticeId)}`;
    await politeDelay(docsUrl);
    const response = await fetchPublic(docsUrl, session, "application/json");
    if (response.status === 401 || response.status === 403) {
      return { kind: "requires_login" as const, message: requiresLoginMessage({ id: "vortal", name: "Vortal" }), files };
    }
    if (!response.ok) throw new Error(`A fonte respondeu HTTP ${response.status}.`);
    files = parseVortalDocumentList(await response.json());
  }
  return { kind: "files" as const, message: "", files };
}

async function savePlatformFiles(
  row: { scopeType: string; scopeId: string; sourceUrl: string },
  files: PublicPlatformFile[],
  session: CookieSession,
) {
  let saved = 0;
  const used = new Set<string>();
  for (const file of files) {
    const filename = uniqueFilename(file.filename, used);
    await politeDelay(file.downloadUrl);
    const response = await fetchPublic(file.downloadUrl, session, "application/pdf,application/zip,*/*;q=0.8");
    if (!response.ok) throw new Error(`A fonte respondeu HTTP ${response.status}.`);
    const buffer = Buffer.from(await response.arrayBuffer());
    const mimeType = response.headers.get("content-type")?.split(";")[0]?.trim() || "application/octet-stream";
    if (buffer.length === 0 || buffer.length > MAX_SOURCE_FILE_BYTES) {
      throw new Error(buffer.length === 0 ? "A fonte devolveu um ficheiro vazio." : "O ficheiro excede 200 MB.");
    }
    if (looksLikeHtml(buffer, mimeType)) {
      if (htmlNeedsLogin(buffer.toString("utf8"))) {
        throw new PlatformLoginError();
      }
      continue;
    }
    const storedName = filenameFromDisposition(response.headers.get("content-disposition"), filename);
    await saveUnpackedDocument(row.scopeType, row.scopeId, row.sourceUrl, storedName, storedName, buffer);
    saved += 1;
    if (isZipDownload(buffer, storedName, mimeType, file.downloadUrl) || (isZipBuffer(buffer) && !isOfficePackage(storedName))) {
      const children = await unpackZip(buffer);
      for (const child of children) {
        await saveUnpackedDocument(row.scopeType, row.scopeId, `${row.sourceUrl}#${storedName}`, child.path, child.filename, child.buffer);
      }
    }
  }
  return saved;
}

function uniqueFilename(filename: string, used: Set<string>) {
  const clean = filename.replace(/[\\/]+/g, "_").trim() || "documento";
  if (!used.has(clean)) {
    used.add(clean);
    return clean;
  }
  let index = 2;
  while (used.has(`${clean}-${index}`)) index += 1;
  const next = `${clean}-${index}`;
  used.add(next);
  return next;
}

function htmlNeedsLogin(html: string) {
  return /<input[^>]+type=["']password["']/i.test(html);
}

class PlatformLoginError extends Error {
  constructor() {
    super("requires_login");
  }
}

async function markPlatformStatus(id: string, status: "requires_login" | "external_platform", message: string) {
  await pool.query(
    `UPDATE source_documents
        SET download_status = $2, download_error = $3, storage_path = NULL, updated_at = now()
      WHERE id = $1`,
    [id, status, message],
  );
}

async function saveUnpackedDocument(
  scopeType: string,
  scopeId: string,
  zipUrl: string,
  entryPath: string,
  filename: string,
  buffer: Buffer,
) {
  const sourceUrl = childSourceUrl(zipUrl, entryPath);
  const inserted = await pool.query<{ id: string }>(
    `INSERT INTO source_documents (scope_type, scope_id, source_url, filename, mime_type, doc_kind)
     VALUES ($1, $2, $3, $4, $5, 'pecas_procedimento')
     ON CONFLICT (scope_type, scope_id, source_url) DO UPDATE SET
       filename = EXCLUDED.filename,
       mime_type = EXCLUDED.mime_type,
       doc_kind = EXCLUDED.doc_kind,
       updated_at = now()
     RETURNING id::text`,
    [scopeType, scopeId, sourceUrl, entryPath, mimeFor(filename)],
  );
  const id = inserted.rows[0]?.id;
  if (!id) return;
  const relative = path.join(scopeType, scopeId, `${id}-${safeName(filename)}`);
  const absolute = resolveStoredPath(relative);
  await mkdir(path.dirname(absolute), { recursive: true });
  await writeFile(absolute, buffer);
  let extractedText: string | null = null;
  let pageCount: number | null = null;
  let mimeType = mimeFor(filename);
  let extractionError: string | null = null;
  try {
    const extracted = await extractDocument(filename, mimeType, buffer);
    extractedText = extracted.text || null;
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
    [id, relative, buffer.length, extractedText, pageCount, mimeType, extractionError],
  );
}

export async function downloadPendingDocuments(scopeType: "tender" | "contract", scopeId: string, limit = 8) {
  const pending = await pool.query<{ id: string }>(
    `SELECT id::text FROM source_documents
      WHERE scope_type = $1 AND scope_id = $2 AND download_status IN ('pending', 'failed', 'requires_login', 'external_platform')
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
