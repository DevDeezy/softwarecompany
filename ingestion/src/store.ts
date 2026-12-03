import pg from "pg";
import { contentHash } from "./canonical.js";
import { mapAnuncio, type MappedTender, type RawAnuncio } from "./mapper.js";

const { Pool } = pg;

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 4,
});

export type RunCounts = {
  fetched: number;
  newCount: number;
  updatedCount: number;
  unchangedCount: number;
  failedCount: number;
};

export async function loadHashes(source: string) {
  const result = await pool.query<{ external_id: string; content_hash: string | null }>(
    `SELECT external_id, content_hash FROM tenders WHERE source = $1`,
    [source],
  );
  return new Map(result.rows.map((row) => [row.external_id, row.content_hash ?? ""]));
}

export async function countSource(source: string) {
  const result = await pool.query<{ count: string }>(
    `SELECT count(*)::text AS count FROM tenders WHERE source = $1`,
    [source],
  );
  return Number(result.rows[0]?.count ?? 0);
}

export async function getCursor(source: string) {
  const result = await pool.query<{ cursor: Record<string, string> }>(
    `SELECT cursor FROM sync_state WHERE source = $1`,
    [source],
  );
  return result.rows[0]?.cursor ?? {};
}

export async function saveCursor(source: string, cursor: Record<string, string>, status: string, error?: string) {
  await pool.query(
    `INSERT INTO sync_state (source, cursor, last_status, last_run_at, last_error)
     VALUES ($1, $2::jsonb, $3, now(), $4)
     ON CONFLICT (source) DO UPDATE
       SET cursor = EXCLUDED.cursor,
           last_status = EXCLUDED.last_status,
           last_run_at = now(),
           last_error = EXCLUDED.last_error`,
    [source, JSON.stringify(cursor), status, error ?? null],
  );
}

export async function startRun(jobName: string, jobId?: string) {
  const result = await pool.query<{ id: string }>(
    `INSERT INTO job_runs (job_id, job_name, status) VALUES ($1, $2, 'running') RETURNING id`,
    [jobId ?? null, jobName],
  );
  return result.rows[0].id;
}

export async function finishRun(
  id: string,
  status: "succeeded" | "failed" | "partial",
  counts: RunCounts,
  meta: unknown,
  error?: string,
) {
  await pool.query(
    `UPDATE job_runs
        SET status = $2, finished_at = now(), fetched = $3, new_count = $4,
            updated_count = $5, unchanged_count = $6, failed_count = $7,
            error = $8, meta = $9::jsonb
      WHERE id = $1`,
    [
      id,
      status,
      counts.fetched,
      counts.newCount,
      counts.updatedCount,
      counts.unchangedCount,
      counts.failedCount,
      error ?? null,
      JSON.stringify(meta ?? {}),
    ],
  );
}

export async function applyRecord(
  client: pg.PoolClient,
  raw: RawAnuncio,
  hashes: Map<string, string>,
  runId: string,
): Promise<"new" | "updated" | "unchanged" | "failed"> {
  let mapped: MappedTender | null;
  try {
    mapped = mapAnuncio(raw);
  } catch {
    return "failed";
  }
  if (!mapped) return "failed";
  const hash = contentHash(raw);
  const previous = hashes.get(mapped.externalId);
  if (previous === hash) return "unchanged";

  try {
    await client.query("BEGIN");
    await client.query(
      `INSERT INTO base_snapshots (source, external_id, content_hash, payload, run_id)
       VALUES ('dados-gov', $1, $2, $3::jsonb, $4)
       ON CONFLICT (source, external_id, content_hash) DO NOTHING`,
      [mapped.externalId, hash, JSON.stringify(raw), runId],
    );
    const upsert = await client.query<{ id: string }>(
      `INSERT INTO tenders (
         source, external_id, title, object, contracting_authority_name, contracting_authority_nif,
         procedure_type, procedure_label, act_type, contract_types, cpv_codes, cpv_labels,
         estimated_value, publication_date, deadline, source_url, pieces_url, announcement_number,
         required_documents, lots, construction_relevant, content_hash, extra
       ) VALUES (
         'dados-gov', $1, $2, $3, $4, $5,
         $6, $7, $8, $9, $10, $11,
         $12, $13, $14, $15, $16, $17,
         $18, $19::jsonb, $20, $21, $22::jsonb
       )
       ON CONFLICT (source, external_id) DO UPDATE SET
         title = EXCLUDED.title,
         object = EXCLUDED.object,
         contracting_authority_name = EXCLUDED.contracting_authority_name,
         contracting_authority_nif = EXCLUDED.contracting_authority_nif,
         procedure_type = EXCLUDED.procedure_type,
         procedure_label = EXCLUDED.procedure_label,
         act_type = EXCLUDED.act_type,
         contract_types = EXCLUDED.contract_types,
         cpv_codes = EXCLUDED.cpv_codes,
         cpv_labels = EXCLUDED.cpv_labels,
         estimated_value = EXCLUDED.estimated_value,
         publication_date = EXCLUDED.publication_date,
         deadline = EXCLUDED.deadline,
         source_url = EXCLUDED.source_url,
         pieces_url = EXCLUDED.pieces_url,
         announcement_number = EXCLUDED.announcement_number,
         required_documents = EXCLUDED.required_documents,
         lots = EXCLUDED.lots,
         construction_relevant = EXCLUDED.construction_relevant,
         content_hash = EXCLUDED.content_hash,
         extra = EXCLUDED.extra
       RETURNING id`,
      [
        mapped.externalId,
        mapped.title,
        mapped.object,
        mapped.authorityName,
        mapped.authorityNif,
        mapped.procedureType,
        mapped.procedureLabel,
        mapped.actType,
        mapped.contractTypes,
        mapped.cpvCodes,
        mapped.cpvLabels,
        mapped.estimatedValue,
        mapped.publicationDate,
        mapped.deadline,
        mapped.sourceUrl,
        mapped.piecesUrl,
        mapped.announcementNumber,
        mapped.requiredDocuments,
        JSON.stringify(mapped.lots),
        mapped.constructionRelevant,
        hash,
        JSON.stringify(mapped.extra),
      ],
    );
    const tenderId = upsert.rows[0].id;
    await client.query(`DELETE FROM tender_alvara_requirements WHERE tender_id = $1 AND inferred`, [
      tenderId,
    ]);
    for (const item of mapped.alvara) {
      await client.query(
        `INSERT INTO tender_alvara_requirements (tender_id, subcategory_id, classe, inferred)
         VALUES ($1, $2, NULL, true)
         ON CONFLICT (tender_id, subcategory_id) DO NOTHING`,
        [tenderId, item.subcategoryId],
      );
    }
    await client.query("COMMIT");
    hashes.set(mapped.externalId, hash);
    return previous === undefined ? "new" : "updated";
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("record failed", mapped.externalId, error instanceof Error ? error.message : error);
    return "failed";
  }
}
