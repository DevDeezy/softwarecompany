import { pool } from "./db.js";
import { placeFromRecord, resolvePlace } from "./geocode.js";
import { buildDetail } from "./record-details.js";
import { listSourceDocuments } from "./source-documents.js";

export type ContractFilters = {
  q?: string;
  authorityNif?: string;
  winnerNif?: string;
  procedure?: string;
  contractType?: string;
  announcement?: string;
  cpv?: string[];
  minPrice?: number;
  maxPrice?: number;
  dateFrom?: string;
  dateTo?: string;
  location?: string;
  sort: "published-desc" | "published-asc" | "price-desc" | "price-asc" | "signed-desc";
  limit: number;
  offset: number;
};

export function baseContractUrl(externalId: string) {
  return `https://www.base.gov.pt/Base4/pt/detalhe/?type=contratos&id=${encodeURIComponent(externalId)}`;
}

function withBaseUrl<T extends { externalId: string }>(row: T) {
  return { ...row, baseUrl: baseContractUrl(row.externalId) };
}

const ORDER_BY: Record<ContractFilters["sort"], string> = {
  "published-desc": "c.publication_date DESC NULLS LAST, c.signing_date DESC",
  "published-asc": "c.publication_date ASC NULLS LAST",
  "price-desc": "c.price DESC NULLS LAST",
  "price-asc": "c.price ASC NULLS LAST",
  "signed-desc": "c.signing_date DESC NULLS LAST",
};

function likeContains(value: string) {
  return `%${value.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

function likePrefix(value: string) {
  return `${value.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

export async function searchContracts(filters: ContractFilters) {
  const where = [
    `($1::text IS NULL OR c.object ILIKE $1 ESCAPE '\\'
      OR c.authority_name ILIKE $1 ESCAPE '\\'
      OR c.winner_names ILIKE $1 ESCAPE '\\'
      OR c.authority_nif ILIKE $1 ESCAPE '\\'
      OR EXISTS (SELECT 1 FROM unnest(c.winner_nifs) nif WHERE nif ILIKE $1 ESCAPE '\\')
      OR EXISTS (SELECT 1 FROM unnest(c.cpv_codes) code WHERE code ILIKE $2 ESCAPE '\\'))`,
    `($3::text IS NULL OR c.authority_nif = $3)`,
    `($4::text IS NULL OR $4 = ANY (c.winner_nifs))`,
    `($5::text IS NULL OR c.procedure_type ILIKE $5 ESCAPE '\\')`,
    `($6::text IS NULL OR $6 = ANY (c.contract_types))`,
    `($7::text IS NULL OR c.announcement_number = $7)`,
    `($8::numeric IS NULL OR c.price >= $8)`,
    `($9::numeric IS NULL OR c.price <= $9)`,
    `($10::date IS NULL OR c.publication_date >= $10)`,
    `($11::date IS NULL OR c.publication_date <= $11)`,
    `($12::text[] IS NULL OR EXISTS (
        SELECT 1 FROM unnest($12::text[]) AS prefix
        WHERE cpv_stem_text(c.cpv_codes) LIKE '%|' || prefix || '%'
      ))`,
    `($13::text IS NULL OR immutable_unaccent(c.execution_place) ILIKE immutable_unaccent($13) ESCAPE '\\')`,
  ];
  const params = [
    filters.q ? likeContains(filters.q) : null,
    filters.q ? likePrefix(filters.q) : null,
    filters.authorityNif || null,
    filters.winnerNif || null,
    filters.procedure ? likeContains(filters.procedure) : null,
    filters.contractType || null,
    filters.announcement || null,
    filters.minPrice ?? null,
    filters.maxPrice ?? null,
    filters.dateFrom ?? null,
    filters.dateTo ?? null,
    filters.cpv && filters.cpv.length > 0 ? filters.cpv : null,
    filters.location ? likeContains(filters.location) : null,
  ];
  const whereSql = where.join(" AND ");
  const [total, rows] = await Promise.all([
    pool.query<{ count: string }>(`SELECT count(*)::text AS count FROM contracts c WHERE ${whereSql}`, params),
    pool.query(
      `SELECT c.id, c.external_id AS "externalId", c.object, c.procedure_type AS "procedureType",
              c.contract_types AS "contractTypes", c.cpv_codes AS "cpvCodes", c.cpv_labels AS "cpvLabels",
              c.authority_name AS "authorityName", c.authority_nif AS "authorityNif",
              c.winner_names AS "winnerNames", c.winner_nifs AS "winnerNifs", c.winners,
              c.price, c.base_price AS "basePrice", c.signing_date AS "signingDate",
              c.publication_date AS "publicationDate", c.execution_days AS "executionDays",
              c.execution_place AS "executionPlace", c.announcement_number AS "announcementNumber",
              c.source_url AS "sourceUrl"
         FROM contracts c
        WHERE ${whereSql}
        ORDER BY ${ORDER_BY[filters.sort]}
        LIMIT $14 OFFSET $15`,
      [...params, filters.limit, filters.offset],
    ),
  ]);
  return {
    data: rows.rows.map((row) => withBaseUrl(row as { externalId: string })),
    total: Number(total.rows[0]?.count ?? 0),
    limit: filters.limit,
    offset: filters.offset,
  };
}

export async function contractById(id: string) {
  const result = await pool.query(
    `SELECT id, source, external_id AS "externalId", object, procedure_type AS "procedureType",
            contract_types AS "contractTypes", cpv_codes AS "cpvCodes", cpv_labels AS "cpvLabels",
            authority_name AS "authorityName", authority_nif AS "authorityNif",
            winner_names AS "winnerNames", winner_nifs AS "winnerNifs", winners,
            price, base_price AS "basePrice", signing_date AS "signingDate",
            publication_date AS "publicationDate", execution_days AS "executionDays",
            execution_place AS "executionPlace", announcement_number AS "announcementNumber",
            source_url AS "sourceUrl", raw, created_at AS "createdAt", updated_at AS "updatedAt"
       FROM contracts
      WHERE id::text = $1 OR external_id = $1`,
    [id],
  );
  const row = result.rows[0] as Record<string, unknown> | undefined;
  if (!row) return null;
  const contract = withBaseUrl(row as { externalId: string });
  const sections = buildDetail(contract, "contract").sections;
  const location = await resolvePlace(placeFromRecord(contract, "contract")).catch(() => null);
  const announcement = typeof row.announcementNumber === "string" ? row.announcementNumber.trim() : "";
  const linked = announcement
    ? await pool.query<{ id: string; title: string }>(
        `SELECT id::text, title FROM tenders
          WHERE announcement_number = $1
          ORDER BY publication_date DESC NULLS LAST
          LIMIT 1`,
        [announcement],
      )
    : null;
  return {
    ...contract,
    sections,
    location,
    linkedTenderId: linked?.rows[0]?.id ?? null,
    linkedTenderTitle: linked?.rows[0]?.title ?? null,
    sourceDocuments: await listSourceDocuments("contract", String(row.id)),
  };
}
