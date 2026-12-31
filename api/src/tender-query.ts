import { pool } from "./db.js";
import { alvaraFit, compatibleOnlySql, type Qualification } from "./alvara-fit.js";

export type TenderFilters = {
  q?: string;
  region?: string;
  location?: string;
  cpv?: string[];
  alvaraCategory?: string;
  compatibleOnly?: boolean;
  companyId?: string;
  qualifications?: Qualification[];
  deadlineFrom?: string;
  deadlineTo?: string;
  contractType?: string;
  procedure?: string;
  minValue?: number;
  maxValue?: number;
  status: "open" | "closed" | "all";
  source?: "dre" | "dados-gov" | "dr";
  sort:
    | "deadline-asc"
    | "deadline-desc"
    | "published-desc"
    | "value-desc"
    | "value-asc";
  limit: number;
  offset: number;
};

const ORDER_BY: Record<TenderFilters["sort"], string> = {
  "deadline-asc": "t.deadline ASC NULLS LAST, t.publication_date DESC",
  "deadline-desc": "t.deadline DESC NULLS LAST, t.publication_date DESC",
  "published-desc": "t.publication_date DESC NULLS LAST, t.deadline ASC",
  "value-desc": "t.estimated_value DESC NULLS LAST, t.deadline ASC",
  "value-asc": "t.estimated_value ASC NULLS LAST, t.deadline ASC",
};

function likeContains(value: string) {
  return `%${value.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

function likePrefix(value: string) {
  return `${value.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

export async function searchTenders(filters: TenderFilters) {
  const where = [
    `($1::text IS NULL OR t.title ILIKE $1 ESCAPE '\\' OR t.object ILIKE $1 ESCAPE '\\'
      OR t.contracting_authority_name ILIKE $1 ESCAPE '\\'
      OR t.announcement_number ILIKE $1 ESCAPE '\\'
      OR t.contracting_authority_nif ILIKE $1 ESCAPE '\\'
      OR EXISTS (
        SELECT 1 FROM unnest(t.cpv_codes) code
        WHERE code ILIKE $2 ESCAPE '\\'
      ))`,
    `($3::text IS NULL
      OR immutable_unaccent(t.district) ILIKE immutable_unaccent($3) ESCAPE '\\'
      OR immutable_unaccent(t.municipality) ILIKE immutable_unaccent($3) ESCAPE '\\'
      OR immutable_unaccent(t.contracting_authority_name) ILIKE immutable_unaccent($3) ESCAPE '\\'
      OR immutable_unaccent(t.title) ILIKE immutable_unaccent($3) ESCAPE '\\'
      OR immutable_unaccent(t.object) ILIKE immutable_unaccent($3) ESCAPE '\\')`,
    `($4::text[] IS NULL OR EXISTS (
        SELECT 1 FROM unnest($4::text[]) AS prefix
        WHERE cpv_stem_text(t.cpv_codes) LIKE '%|' || prefix || '%'
      ))`,
    `($5::text IS NULL OR EXISTS (
        SELECT 1 FROM tender_alvara_requirements ar
        JOIN alvara_subcategories s ON s.id = ar.subcategory_id
        WHERE ar.tender_id = t.id AND (s.category_id = $5 OR ar.subcategory_id = $5)
      ))`,
    `($6::date IS NULL OR t.deadline >= $6)`,
    `($7::date IS NULL OR t.deadline <= $7)`,
    `($8::text IS NULL OR $8 = ANY (t.contract_types))`,
    `($9::text IS NULL OR t.procedure_type = $9)`,
    `($10::numeric IS NULL OR t.estimated_value >= $10)`,
    `($11::numeric IS NULL OR t.estimated_value <= $11)`,
    `($12::text = 'all'
      OR ($12 = 'open' AND (t.deadline IS NULL OR t.deadline >= CURRENT_DATE))
      OR ($12 = 'closed' AND t.deadline IS NOT NULL AND t.deadline < CURRENT_DATE))`,
    `($13::text IS NULL
      OR ($13 = 'dre' AND (t.source = 'dre' OR t.source_url ILIKE '%diariodarepublica.pt%' OR t.extra->>'dreUrl' IS NOT NULL))
      OR ($13 = 'dados-gov' AND t.source = 'dados-gov'))`,
  ];
  if (filters.compatibleOnly && filters.companyId) {
    where.push(compatibleOnlySql("$14"));
  }
  const params = [
    filters.q ? likeContains(filters.q) : null,
    filters.q ? likePrefix(filters.q) : null,
    (filters.location || filters.region) && (filters.location || filters.region) !== "todos"
      ? likeContains(filters.location || filters.region || "")
      : null,
    filters.cpv && filters.cpv.length > 0 ? filters.cpv : null,
    filters.alvaraCategory || null,
    filters.deadlineFrom ?? null,
    filters.deadlineTo ?? null,
    filters.contractType ?? null,
    filters.procedure ?? null,
    filters.minValue ?? null,
    filters.maxValue ?? null,
    filters.status,
    filters.source ?? null,
  ];
  if (filters.compatibleOnly && filters.companyId) params.push(filters.companyId);
  const limitParam = params.length + 1;
  const offsetParam = params.length + 2;
  const whereSql = where.join(" AND ");
  const [total, rows, districts] = await Promise.all([
    pool.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM tenders t WHERE ${whereSql}`,
      params,
    ),
    pool.query(
      `SELECT t.id, t.slug, t.source, t.external_id AS "externalId", t.title, t.object,
              t.contracting_authority_name AS "authorityName",
              t.contracting_authority_nif AS "authorityNif",
              t.procedure_type AS "procedureType",
              t.procedure_label AS "procedureLabel",
              t.contract_types AS "contractTypes",
              t.cpv_codes AS "cpvCodes",
              t.cpv_labels AS "cpvLabels",
              t.district, t.municipality,
              t.estimated_value AS "estimatedValue",
              t.price_label AS "priceLabel",
              t.publication_date AS "publicationDate",
              t.deadline, t.deadline_time AS "deadlineTime",
              t.construction_relevant AS "constructionRelevant",
              t.source,
              t.source_url AS "sourceUrl",
              t.announcement_number AS "announcementNumber",
              t.procedure_code AS "procedureCode",
              t.external_id AS "externalId",
              COALESCE(
                json_agg(json_build_object(
                  'subcategoryId', ar.subcategory_id,
                  'classe', ar.classe,
                  'inferred', ar.inferred
                )) FILTER (WHERE ar.tender_id IS NOT NULL),
                '[]'
              ) AS alvara
         FROM tenders t
         LEFT JOIN tender_alvara_requirements ar ON ar.tender_id = t.id
        WHERE ${whereSql}
        GROUP BY t.id
        ORDER BY ${ORDER_BY[filters.sort]}
        LIMIT $${limitParam} OFFSET $${offsetParam}`,
      [...params, filters.limit, filters.offset],
    ),
    pool.query<{ exists: boolean }>(
      `SELECT EXISTS (
         SELECT 1 FROM tenders
          WHERE district IS NOT NULL AND btrim(district) <> ''
       ) AS exists`,
    ),
  ]);
  const qualifications = filters.qualifications ?? [];
  return {
    data: rows.rows.map((row) => {
      const requirements = Array.isArray(row.alvara)
        ? row.alvara.map((item: { subcategoryId?: string; classe?: number | null }) => ({
            subcategoryId: item.subcategoryId ?? "",
            classe: item.classe ?? null,
          }))
        : [];
      return { ...row, alvaraFit: alvaraFit(requirements, qualifications) };
    }),
    total: Number(total.rows[0]?.count ?? 0),
    limit: filters.limit,
    offset: filters.offset,
    hasDistricts: Boolean(districts.rows[0]?.exists),
  };
}
