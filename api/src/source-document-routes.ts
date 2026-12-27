import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import type { FastifyInstance } from "fastify";
import { requireUser } from "./auth.js";
import { fetchBaseDetail } from "./base-detail.js";
import { pool } from "./db.js";
import { resolveContractId, resolveTenderId } from "./ai-assistant.js";
import {
  discoverSourceDocuments,
  downloadPendingDocuments,
  listSourceDocuments,
  resolveStoredPath,
  upsertDiscoveredDocuments,
} from "./source-documents.js";

function safeFilename(filename: string) {
  return filename.replace(/["\r\n]/g, "").slice(0, 180) || "documento.pdf";
}

export function registerSourceDocumentRoutes(app: FastifyInstance) {
  app.get("/api/v1/source-documents/:docId/download", { preHandler: requireUser }, async (request, reply) => {
    const { docId } = request.params as { docId: string };
    const found = await pool.query<{
      filename: string;
      mimeType: string;
      storagePath: string | null;
      downloadStatus: string;
    }>(
      `SELECT filename, mime_type AS "mimeType", storage_path AS "storagePath", download_status AS "downloadStatus"
         FROM source_documents WHERE id = $1`,
      [docId],
    );
    const row = found.rows[0];
    if (!row || row.downloadStatus !== "downloaded" || !row.storagePath) {
      return reply.code(404).send({ error: "not_found", message: "Documento ainda não transferido." });
    }
    const absolute = resolveStoredPath(row.storagePath);
    const info = await stat(absolute).catch(() => null);
    if (!info?.isFile()) {
      return reply.code(404).send({ error: "not_found", message: "Ficheiro em falta no armazenamento." });
    }
    return reply
      .header("content-type", row.mimeType || "application/pdf")
      .header("content-disposition", `inline; filename="${safeFilename(row.filename)}"`)
      .send(createReadStream(absolute));
  });

  app.post("/api/v1/tenders/:id/source-documents/sync", { preHandler: requireUser }, async (request, reply) => {
    const tenderId = await resolveTenderId((request.params as { id: string }).id);
    if (!tenderId) return reply.code(404).send({ error: "not_found", message: "Concurso desconhecido." });
    const result = await syncTenderDocuments(tenderId);
    return result;
  });

  app.post("/api/v1/contracts/:id/source-documents/sync", { preHandler: requireUser }, async (request, reply) => {
    const contractId = await resolveContractId((request.params as { id: string }).id);
    if (!contractId) return reply.code(404).send({ error: "not_found", message: "Contrato desconhecido." });
    const result = await syncContractDocuments(contractId);
    return result;
  });
}

async function syncTenderDocuments(tenderId: string) {
  const tender = await pool.query<{
    source: string;
    externalId: string;
    piecesUrl: string | null;
    sourceUrl: string | null;
    extra: Record<string, unknown> | null;
  }>(
    `SELECT source, external_id AS "externalId", pieces_url AS "piecesUrl",
            source_url AS "sourceUrl", extra
       FROM tenders WHERE id = $1`,
    [tenderId],
  );
  const row = tender.rows[0];
  if (!row) return { sourceDocuments: [], message: "Concurso desconhecido." };
  const snapshot = await pool.query<{ payload: unknown }>(
    `SELECT payload FROM base_snapshots WHERE external_id = $1 ORDER BY fetched_at DESC LIMIT 1`,
    [row.externalId],
  );
  const payload = {
    extra: row.extra,
    piecesUrl: row.piecesUrl,
    sourceUrl: row.sourceUrl,
    snapshot: snapshot.rows[0]?.payload ?? null,
  };
  await upsertDiscoveredDocuments("tender", tenderId, payload);
  let message: string | null = null;
  const baseId = baseIdForTender(row.source, row.externalId, row.extra);
  const discovered = discoverSourceDocuments(payload);
  const missingPieces = discovered.every((item) => item.docKind !== "pecas_procedimento");
  if (baseId && (missingPieces || discovered.every((item) => !item.sourceUrl.includes("doc_documentos")))) {
    try {
      const detail = await fetchBaseDetail("anuncios", baseId);
      await upsertDiscoveredDocuments("tender", tenderId, detail);
    } catch (error) {
      message = error instanceof Error ? error.message : "Não foi possível ler os documentos no BASE.";
    }
  }
  await downloadPendingDocuments("tender", tenderId);
  return { sourceDocuments: await listSourceDocuments("tender", tenderId), message };
}

async function syncContractDocuments(contractId: string) {
  const contract = await pool.query<{ externalId: string; raw: unknown; sourceUrl: string | null }>(
    `SELECT external_id AS "externalId", raw, source_url AS "sourceUrl" FROM contracts WHERE id = $1`,
    [contractId],
  );
  const row = contract.rows[0];
  if (!row) return { sourceDocuments: [], message: "Contrato desconhecido." };
  await upsertDiscoveredDocuments("contract", contractId, { raw: row.raw, sourceUrl: row.sourceUrl });
  let message: string | null = null;
  const discovered = discoverSourceDocuments(row.raw);
  if (/^\d+$/.test(row.externalId) && !discovered.some((item) => item.sourceUrl.includes("doc_documentos"))) {
    try {
      const detail = await fetchBaseDetail("contratos", row.externalId);
      await pool.query(
        `UPDATE contracts SET raw = COALESCE(raw, '{}'::jsonb) || jsonb_build_object('portal', $2::jsonb), updated_at = now() WHERE id = $1`,
        [contractId, JSON.stringify(detail)],
      );
      await upsertDiscoveredDocuments("contract", contractId, detail);
    } catch (error) {
      message = error instanceof Error ? error.message : "Não foi possível ler os documentos no BASE.";
    }
  }
  await downloadPendingDocuments("contract", contractId);
  return { sourceDocuments: await listSourceDocuments("contract", contractId), message };
}

function baseIdForTender(source: string, externalId: string, extra: Record<string, unknown> | null) {
  const fromExtra = extra && typeof extra.baseId === "string" ? extra.baseId : "";
  if (/^\d+$/.test(fromExtra)) return fromExtra;
  if (source === "dados-gov" && /^\d+$/.test(externalId)) return externalId;
  return "";
}
