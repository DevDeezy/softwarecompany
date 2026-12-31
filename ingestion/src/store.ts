import pg from "pg";
import { contentHash } from "./canonical.js";
import { rememberTenderDocuments } from "./source-documents.js";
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
  if (previous === hash) {
    if (mapped.announcementNumber) {
      await mergeAnnouncementLinks(client, mapped.announcementNumber, mapped.extra, mapped.sourceUrl);
    }
    await rememberTenderDocuments("dados-gov", mapped.externalId, { ...raw, extra: mapped.extra, piecesUrl: mapped.piecesUrl });
    return "unchanged";
  }

  let matched = mapped.announcementNumber
    ? await findTenderByAnnouncement(client, mapped.announcementNumber, mapped.authorityNif, mapped.authorityName)
    : null;
  if (matched && (matched.source !== "dados-gov" || matched.external_id !== mapped.externalId)) {
    const taken = await client.query<{ id: string }>(
      `SELECT id FROM tenders WHERE source = 'dados-gov' AND external_id = $1 AND id <> $2`,
      [mapped.externalId, matched.id],
    );
    if (taken.rows[0]) matched = null;
  }
  if (matched && matched.content_hash === hash && matched.source === "dados-gov" && matched.external_id === mapped.externalId) {
    hashes.set(mapped.externalId, hash);
    return "unchanged";
  }

  try {
    await client.query("BEGIN");
    await client.query(
      `INSERT INTO base_snapshots (source, external_id, content_hash, payload, run_id)
       VALUES ('dados-gov', $1, $2, $3::jsonb, $4)
       ON CONFLICT (source, external_id, content_hash) DO NOTHING`,
      [mapped.externalId, hash, JSON.stringify(raw), runId],
    );
    if (matched) {
      await updateTenderRow(client, matched.id, {
        source: "dados-gov",
        externalId: mapped.externalId,
        mapped,
        hash,
        extra: mergeExtra(matched.extra, mapped.extra, mapped.externalId),
        sourceUrl: preferDrUrl(matched.source_url, mapped.sourceUrl, matched.extra),
      });
      await client.query("COMMIT");
      hashes.set(mapped.externalId, hash);
      return "updated";
    }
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
         extra = COALESCE(tenders.extra, '{}'::jsonb) || EXCLUDED.extra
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
    await rememberTenderDocuments("dados-gov", mapped.externalId, { ...raw, extra: mapped.extra, piecesUrl: mapped.piecesUrl });
    return previous === undefined ? "new" : "updated";
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("record failed", mapped.externalId, error instanceof Error ? error.message : error);
    return "failed";
  }
}

type TenderHit = {
  id: string;
  source: string;
  external_id: string;
  content_hash: string | null;
  source_url: string | null;
  extra: Record<string, unknown>;
};

async function findTenderByAnnouncement(
  client: pg.PoolClient,
  announcementNumber: string,
  authorityNif?: string | null,
  authorityName?: string | null,
) {
  const result = await client.query<TenderHit>(
    `SELECT id, source, external_id, content_hash, source_url, extra
       FROM tenders
      WHERE announcement_number = $1
        AND (
          $2::text IS NULL
          OR contracting_authority_nif = $2
          OR ($3::text IS NOT NULL AND contracting_authority_name = $3)
        )
      ORDER BY CASE WHEN source = 'dados-gov' THEN 0 ELSE 1 END, updated_at DESC
      LIMIT 1`,
    [announcementNumber, authorityNif ?? null, authorityName ?? null],
  );
  if (result.rows[0]) return result.rows[0];
  const unique = await client.query<TenderHit>(
    `SELECT id, source, external_id, content_hash, source_url, extra
       FROM tenders
      WHERE announcement_number = $1
      ORDER BY CASE WHEN source = 'dados-gov' THEN 0 ELSE 1 END, updated_at DESC
      LIMIT 2`,
    [announcementNumber],
  );
  return unique.rows.length === 1 ? unique.rows[0] : null;
}

export async function findTenderForDr(
  client: pg.PoolClient,
  input: {
    announcementNumber: string | null;
    authorityNif: string | null;
    authorityName: string | null;
    title: string;
    publicationDate: string | null;
    dreUrl: string | null;
  },
) {
  if (input.announcementNumber) {
    const byNumber = await findTenderByAnnouncement(client, input.announcementNumber, input.authorityNif, input.authorityName);
    if (byNumber) return byNumber;
  }
  if (input.dreUrl) {
    const byUrl = await client.query<TenderHit>(
      `SELECT id, source, external_id, content_hash, source_url, extra
         FROM tenders
        WHERE source_url = $1 OR extra->>'dreUrl' = $1
        ORDER BY CASE WHEN source = 'dados-gov' THEN 0 ELSE 1 END, updated_at DESC
        LIMIT 1`,
      [input.dreUrl],
    );
    if (byUrl.rows[0]) return byUrl.rows[0];
  }
  if (!input.authorityNif || !input.publicationDate || !input.title.trim()) return null;
  const candidates = await client.query<TenderHit & { title: string }>(
    `SELECT id, source, external_id, content_hash, source_url, extra, title
       FROM tenders
      WHERE contracting_authority_nif = $1
        AND publication_date BETWEEN ($2::date - 3) AND ($2::date + 3)
      ORDER BY updated_at DESC
      LIMIT 20`,
    [input.authorityNif, input.publicationDate],
  );
  const wanted = normalizeTitle(input.title);
  const match = candidates.rows.find((row) => titleSimilarity(wanted, normalizeTitle(row.title)) >= 0.72);
  return match ?? null;
}

function normalizeTitle(value: string) {
  return value.toLocaleLowerCase("pt-PT").normalize("NFD").replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/g, " ").trim();
}

function titleSimilarity(left: string, right: string) {
  if (!left || !right) return 0;
  if (left === right) return 1;
  const a = new Set(left.split(" ").filter((part) => part.length > 2));
  const b = new Set(right.split(" ").filter((part) => part.length > 2));
  if (a.size === 0 || b.size === 0) return 0;
  let shared = 0;
  for (const part of a) if (b.has(part)) shared += 1;
  return shared / Math.max(a.size, b.size);
}

async function findTenderBySourceId(client: pg.PoolClient, source: string, externalId: string) {
  const result = await client.query<TenderHit>(
    `SELECT id, source, external_id, content_hash, source_url, extra
       FROM tenders
      WHERE source = $1 AND external_id = $2`,
    [source, externalId],
  );
  return result.rows[0] ?? null;
}

function mergeExtra(
  current: Record<string, unknown> | null | undefined,
  incoming: Record<string, unknown>,
  baseId?: string,
) {
  const extra = { ...(current ?? {}), ...incoming };
  if (baseId && /^\d+$/.test(baseId)) extra.baseId = baseId;
  if (current?.dreUrl && !extra.dreUrl) extra.dreUrl = current.dreUrl;
  if (current?.pdfUrl && !extra.pdfUrl) extra.pdfUrl = current.pdfUrl;
  return extra;
}

function preferDrUrl(
  current: string | null,
  incoming: string | null,
  extra: Record<string, unknown> | null | undefined,
) {
  const dre = typeof extra?.dreUrl === "string" ? extra.dreUrl : null;
  if (dre) return dre;
  if (current?.includes("diariodarepublica.pt/dr/detalhe")) return current;
  return incoming ?? current;
}

async function mergeAnnouncementLinks(
  client: pg.PoolClient,
  announcementNumber: string,
  extra: Record<string, unknown>,
  sourceUrl: string | null,
) {
  const existing = await findTenderByAnnouncement(client, announcementNumber);
  if (!existing) return;
  const merged = mergeExtra(existing.extra, extra);
  const url = preferDrUrl(existing.source_url, sourceUrl, merged);
  if (url === existing.source_url && JSON.stringify(merged) === JSON.stringify(existing.extra ?? {})) return;
  await client.query(
    `UPDATE tenders SET extra = $2::jsonb, source_url = COALESCE($3, source_url), updated_at = now() WHERE id = $1`,
    [existing.id, JSON.stringify(merged), url],
  );
}

async function updateTenderRow(
  client: pg.PoolClient,
  id: string,
  input: {
    source: string;
    externalId: string;
    mapped: MappedTender;
    hash: string;
    extra: Record<string, unknown>;
    sourceUrl: string | null;
    district?: string | null;
    municipality?: string | null;
    deadlineTime?: string | null;
  },
) {
  const mapped = input.mapped;
  await client.query(
    `UPDATE tenders SET
       source = $2,
       external_id = $3,
       title = $4,
       object = $5,
       contracting_authority_name = COALESCE($6, contracting_authority_name),
       contracting_authority_nif = COALESCE($7, contracting_authority_nif),
       procedure_type = COALESCE($8, procedure_type),
       procedure_label = COALESCE($9, procedure_label),
       act_type = COALESCE($10, act_type),
       contract_types = CASE WHEN cardinality($11::text[]) > 0 THEN $11 ELSE contract_types END,
       cpv_codes = CASE WHEN cardinality($12::text[]) > 0 THEN $12 ELSE cpv_codes END,
       cpv_labels = CASE WHEN cardinality($13::text[]) > 0 THEN $13 ELSE cpv_labels END,
       estimated_value = COALESCE($14, estimated_value),
       publication_date = COALESCE($15, publication_date),
       deadline = COALESCE($16, deadline),
       deadline_time = COALESCE($17, deadline_time),
       execution_months = COALESCE($26, execution_months),
       district = COALESCE($18, district),
       municipality = COALESCE($19, municipality),
       source_url = COALESCE($20, source_url),
       pieces_url = COALESCE($21, pieces_url),
       announcement_number = COALESCE($22, announcement_number),
       construction_relevant = $23,
       content_hash = $24,
       extra = $25::jsonb,
       updated_at = now()
     WHERE id = $1`,
    [
      id,
      input.source,
      input.externalId,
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
      input.deadlineTime ?? null,
      input.district ?? null,
      input.municipality ?? null,
      input.sourceUrl,
      mapped.piecesUrl,
      mapped.announcementNumber,
      mapped.constructionRelevant,
      input.hash,
      JSON.stringify(input.extra),
      typeof input.extra.executionMonths === "number" ? input.extra.executionMonths : null,
    ],
  );
  await client.query(`DELETE FROM tender_alvara_requirements WHERE tender_id = $1 AND inferred`, [id]);
  for (const item of mapped.alvara) {
    await client.query(
      `INSERT INTO tender_alvara_requirements (tender_id, subcategory_id, classe, inferred)
       VALUES ($1, $2, NULL, true)
       ON CONFLICT (tender_id, subcategory_id) DO NOTHING`,
      [id, item.subcategoryId],
    );
  }
}

export async function upsertMappedTender(
  client: pg.PoolClient,
  input: {
    source: string;
    mapped: MappedTender;
    hash: string;
    runId: string;
    district?: string | null;
    municipality?: string | null;
    deadlineTime?: string | null;
  },
): Promise<"new" | "updated" | "unchanged" | "failed"> {
  const mapped = input.mapped;
  const existing = (await findTenderBySourceId(client, input.source, mapped.externalId))
    ?? await findTenderForDr(client, {
      announcementNumber: mapped.announcementNumber,
      authorityNif: mapped.authorityNif,
      authorityName: mapped.authorityName,
      title: mapped.title,
      publicationDate: mapped.publicationDate,
      dreUrl: mapped.sourceUrl,
    });
  const incomingSections = Array.isArray(mapped.extra.drSections) && mapped.extra.drSections.length > 0;
  const storedSections = Array.isArray(existing?.extra?.drSections) && existing.extra.drSections.length > 0;
  if (existing?.content_hash === input.hash && existing.source === input.source && (!incomingSections || storedSections)) {
    await rememberTenderDocuments(input.source, mapped.externalId, { extra: mapped.extra, piecesUrl: mapped.piecesUrl, sourceUrl: mapped.sourceUrl });
    return "unchanged";
  }
  try {
    await client.query("BEGIN");
    await client.query(
      `INSERT INTO base_snapshots (source, external_id, content_hash, payload, run_id)
       VALUES ($1, $2, $3, $4::jsonb, $5)
       ON CONFLICT (source, external_id, content_hash) DO NOTHING`,
      [input.source, mapped.externalId, input.hash, JSON.stringify(mapped), input.runId],
    );
    if (existing) {
      const keepDadosGov = existing.source === "dados-gov";
      await updateTenderRow(client, existing.id, {
        source: keepDadosGov ? existing.source : input.source,
        externalId: keepDadosGov ? existing.external_id : mapped.externalId,
        mapped: keepDadosGov
          ? {
              ...mapped,
              title: mapped.title,
              // Keep richer BASE identifiers; DR still refreshes descriptive fields when present.
            }
          : mapped,
        hash: input.hash,
        extra: mergeExtra(existing.extra, mapped.extra, keepDadosGov ? existing.external_id : undefined),
        sourceUrl: preferDrUrl(existing.source_url, mapped.sourceUrl, mapped.extra),
        district: input.district,
        municipality: input.municipality,
        deadlineTime: input.deadlineTime,
      });
      await client.query("COMMIT");
      await rememberTenderDocuments(existing.source, existing.external_id, { extra: mapped.extra, piecesUrl: mapped.piecesUrl, sourceUrl: mapped.sourceUrl });
      return "updated";
    }
    const inserted = await client.query<{ id: string }>(
      `INSERT INTO tenders (
         source, external_id, title, object, contracting_authority_name, contracting_authority_nif,
         procedure_type, procedure_label, act_type, contract_types, cpv_codes, cpv_labels,
         estimated_value, publication_date, deadline, deadline_time, district, municipality,
         source_url, pieces_url, announcement_number, required_documents, lots,
         construction_relevant, content_hash, extra
       ) VALUES (
         $1, $2, $3, $4, $5, $6,
         $7, $8, $9, $10, $11, $12,
         $13, $14, $15, $16, $17, $18,
         $19, $20, $21, $22, $23::jsonb,
         $24, $25, $26::jsonb
       )
       RETURNING id`,
      [
        input.source,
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
        input.deadlineTime ?? null,
        input.district ?? null,
        input.municipality ?? null,
        mapped.sourceUrl,
        mapped.piecesUrl,
        mapped.announcementNumber,
        mapped.requiredDocuments,
        JSON.stringify(mapped.lots),
        mapped.constructionRelevant,
        input.hash,
        JSON.stringify(mapped.extra),
      ],
    );
    const tenderId = inserted.rows[0].id;
    for (const item of mapped.alvara) {
      await client.query(
        `INSERT INTO tender_alvara_requirements (tender_id, subcategory_id, classe, inferred)
         VALUES ($1, $2, NULL, true)
         ON CONFLICT (tender_id, subcategory_id) DO NOTHING`,
        [tenderId, item.subcategoryId],
      );
    }
    await client.query("COMMIT");
    await rememberTenderDocuments(input.source, mapped.externalId, { extra: mapped.extra, piecesUrl: mapped.piecesUrl, sourceUrl: mapped.sourceUrl });
    return "new";
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("dr record failed", mapped.externalId, error instanceof Error ? error.message : error);
    return "failed";
  }
}
