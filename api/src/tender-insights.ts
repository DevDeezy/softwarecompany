import { pool } from "./db.js";
import { cpvPrefix } from "./cpv.js";
import { getPublicTenderReference } from "./tender-reference.js";

export type InsightScope = "entity-cpv5" | "entity-cpv2" | "entity";

export type SimilarTender = {
  id: string;
  title: string;
  entityName: string | null;
  basePrice: number | null;
  cpv: string | null;
  publishedAt: string | null;
  deadlineAt: string | null;
  status: string;
  reference: string;
  publicReference: string;
};

export type TenderInsights = {
  matchedContracts: number;
  scope: InsightScope | null;
  scopeLabel: string;
  winners: { name: string; nif: string | null; wins: number; totalValue: number }[];
  averageDiscount: number | null;
  discountSample: number;
  averageAwardedValue: number | null;
  averageExecutionDays: number | null;
  durationSample: number;
  similarTenders: SimilarTender[];
  similarTenderCount: number;
};

const SCOPE_LABEL: Record<InsightScope, string> = {
  "entity-cpv5": "mesma entidade e CPV (5 dígitos)",
  "entity-cpv2": "mesma entidade e CPV (2 dígitos)",
  entity: "mesma entidade",
};

export function insightPrefixes(cpvCodes: string[]) {
  const prefixes = cpvCodes.map((code) => cpvPrefix(code)).filter((code): code is string => Boolean(code));
  const five = [...new Set(prefixes.map((code) => code.slice(0, 5)).filter((code) => code.length >= 5))];
  const two = [...new Set(prefixes.map((code) => code.slice(0, 2)).filter((code) => code.length >= 2))];
  return { five, two };
}

export function emptyInsights(): TenderInsights {
  return {
    matchedContracts: 0,
    scope: null,
    scopeLabel: "sem contratos históricos desta entidade",
    winners: [],
    averageDiscount: null,
    discountSample: 0,
    averageAwardedValue: null,
    averageExecutionDays: null,
    durationSample: 0,
    similarTenders: [],
    similarTenderCount: 0,
  };
}

type ContractInsightRow = {
  winnerNames: string | null;
  winnerNifs: string[] | null;
  winners: { nif?: string; name?: string }[] | null;
  price: string | number | null;
  basePrice: string | number | null;
  executionDays: number | null;
};

export function summarizeContracts(rows: ContractInsightRow[], scope: InsightScope): TenderInsights {
  const winners = new Map<string, { name: string; nif: string | null; wins: number; totalValue: number }>();
  let discountSum = 0;
  let discountSample = 0;
  let valueSum = 0;
  let valueSample = 0;
  let daysSum = 0;
  let durationSample = 0;

  for (const row of rows) {
    const price = row.price == null ? null : Number(row.price);
    const base = row.basePrice == null ? null : Number(row.basePrice);
    if (price != null && Number.isFinite(price)) {
      valueSum += price;
      valueSample += 1;
    }
    if (price != null && base != null && base > 0 && Number.isFinite(price) && Number.isFinite(base)) {
      discountSum += (base - price) / base;
      discountSample += 1;
    }
    if (row.executionDays != null && row.executionDays > 0) {
      daysSum += row.executionDays;
      durationSample += 1;
    }
    const parties = partiesOf(row);
    const share = price != null && parties.length > 0 ? price / parties.length : 0;
    for (const party of parties) {
      const key = party.nif || party.name;
      const current = winners.get(key) ?? { name: party.name, nif: party.nif, wins: 0, totalValue: 0 };
      current.wins += 1;
      current.totalValue += share;
      if (!current.nif && party.nif) current.nif = party.nif;
      winners.set(key, current);
    }
  }

  return {
    matchedContracts: rows.length,
    scope,
    scopeLabel: SCOPE_LABEL[scope],
    winners: [...winners.values()].sort((a, b) => b.wins - a.wins || b.totalValue - a.totalValue).slice(0, 8),
    averageDiscount: discountSample > 0 ? discountSum / discountSample : null,
    discountSample,
    averageAwardedValue: valueSample > 0 ? valueSum / valueSample : null,
    averageExecutionDays: durationSample > 0 ? daysSum / durationSample : null,
    durationSample,
    similarTenders: [],
    similarTenderCount: 0,
  };
}

function partiesOf(row: ContractInsightRow) {
  if (Array.isArray(row.winners) && row.winners.length > 0) {
    return row.winners
      .map((winner) => ({
        nif: winner.nif?.trim() || null,
        name: winner.name?.trim() || winner.nif?.trim() || "",
      }))
      .filter((winner) => winner.name);
  }
  const nifs = row.winnerNifs ?? [];
  const names = (row.winnerNames ?? "").split(/;|\|/).map((name) => name.trim()).filter(Boolean);
  if (nifs.length === 0 && names.length === 0) return [];
  const count = Math.max(nifs.length, names.length);
  return Array.from({ length: count }, (_, index) => ({
    nif: nifs[index] ?? null,
    name: names[index] || nifs[index] || "Adjudicatário",
  }));
}

async function loadContracts(authorityNif: string | null, authorityName: string | null, prefixes: string[] | null) {
  const result = await pool.query<ContractInsightRow>(
    `SELECT winner_names AS "winnerNames", winner_nifs AS "winnerNifs", winners,
            price, base_price AS "basePrice", execution_days AS "executionDays"
       FROM contracts
      WHERE (
              ($1::text IS NOT NULL AND authority_nif = $1)
              OR (
                $1::text IS NULL
                AND $2::text IS NOT NULL
                AND lower(authority_name) = lower($2)
              )
            )
        AND (
          $3::text[] IS NULL
          OR EXISTS (
            SELECT 1
              FROM unnest($3::text[]) AS prefix
             WHERE cpv_stem_text(cpv_codes) LIKE '%|' || prefix || '%'
          )
        )
      ORDER BY signing_date DESC NULLS LAST
      LIMIT 4000`,
    [authorityNif, authorityName, prefixes],
  );
  return result.rows;
}

function tenderStatus(deadline: string | null) {
  const day = deadline?.slice(0, 10) ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return "Sem prazo";
  const today = new Date().toISOString().slice(0, 10);
  if (day < today) return "Encerrado";
  const left = Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
  return left <= 7 ? "A encerrar" : "Aberto";
}

type SimilarTenderRow = {
  id: string;
  title: string;
  entityName: string | null;
  basePrice: string | number | null;
  cpvCodes: string[] | null;
  publishedAt: string | null;
  deadlineAt: string | null;
  announcementNumber: string | null;
  procedureCode: string | null;
  externalId: string | null;
};

function mapSimilarTender(row: SimilarTenderRow): SimilarTender {
  const publicReference = getPublicTenderReference({
    announcementNumber: row.announcementNumber,
    procedureCode: row.procedureCode,
    externalId: row.externalId,
    title: row.title,
  });
  const price = row.basePrice == null ? null : Number(row.basePrice);
  return {
    id: row.id,
    title: row.title,
    entityName: row.entityName,
    basePrice: price != null && Number.isFinite(price) ? price : null,
    cpv: row.cpvCodes?.[0] ?? null,
    publishedAt: row.publishedAt,
    deadlineAt: row.deadlineAt,
    status: tenderStatus(row.deadlineAt),
    reference: publicReference,
    publicReference,
  };
}

async function querySimilarTenders(
  tenderId: string,
  authorityNif: string | null,
  authorityName: string | null,
  prefixes: string[] | null,
  requireEntity: boolean,
  requireCpv: boolean,
) {
  const result = await pool.query<SimilarTenderRow>(
    `SELECT id::text, title,
            contracting_authority_name AS "entityName",
            estimated_value AS "basePrice",
            cpv_codes AS "cpvCodes",
            publication_date::text AS "publishedAt",
            deadline::text AS "deadlineAt",
            announcement_number AS "announcementNumber",
            procedure_code AS "procedureCode",
            external_id AS "externalId"
       FROM tenders
      WHERE id::text <> $1
        AND (slug IS NULL OR slug <> $1)
        AND (
          $4::boolean = false
          OR ($2::text IS NOT NULL AND contracting_authority_nif = $2)
          OR ($2::text IS NULL AND $3::text IS NOT NULL AND lower(contracting_authority_name) = lower($3))
        )
        AND (
          $5::boolean = false
          OR $6::text[] IS NULL
          OR EXISTS (
            SELECT 1
              FROM unnest($6::text[]) AS prefix
             WHERE cpv_stem_text(cpv_codes) LIKE '%|' || prefix || '%'
          )
        )
      ORDER BY publication_date DESC NULLS LAST, deadline DESC NULLS LAST
      LIMIT 10`,
    [tenderId, authorityNif, authorityName, requireEntity, requireCpv, prefixes],
  );
  const count = await pool.query<{ count: string }>(
    `SELECT count(*)::text AS count
       FROM tenders
      WHERE id::text <> $1
        AND (slug IS NULL OR slug <> $1)
        AND (
          $4::boolean = false
          OR ($2::text IS NOT NULL AND contracting_authority_nif = $2)
          OR ($2::text IS NULL AND $3::text IS NOT NULL AND lower(contracting_authority_name) = lower($3))
        )
        AND (
          $5::boolean = false
          OR $6::text[] IS NULL
          OR EXISTS (
            SELECT 1
              FROM unnest($6::text[]) AS prefix
             WHERE cpv_stem_text(cpv_codes) LIKE '%|' || prefix || '%'
          )
        )`,
    [tenderId, authorityNif, authorityName, requireEntity, requireCpv, prefixes],
  );
  return { rows: result.rows.map(mapSimilarTender), total: Number(count.rows[0]?.count ?? 0) };
}

export async function similarTendersFor(tenderId: string, authorityNif: string | null, authorityName: string | null, cpvCodes: string[]) {
  const { five, two } = insightPrefixes(cpvCodes);
  const prefixSets = [five, two].filter((prefixes) => prefixes.length > 0);
  if (authorityNif || authorityName) {
    for (const prefixes of prefixSets) {
      const specific = await querySimilarTenders(tenderId, authorityNif, authorityName, prefixes, true, true);
      if (specific.total > 0) return specific;
    }
  }
  for (const prefixes of prefixSets) {
    const byCpv = await querySimilarTenders(tenderId, authorityNif, authorityName, prefixes, false, true);
    if (byCpv.total > 0) return byCpv;
  }
  if (authorityNif || authorityName) {
    return querySimilarTenders(tenderId, authorityNif, authorityName, null, true, false);
  }
  return { rows: [] as SimilarTender[], total: 0 };
}

export async function tenderInsights(tenderId: string): Promise<TenderInsights | null> {
  const tender = await pool.query<{
    id: string;
    authorityNif: string | null;
    authorityName: string | null;
    cpvCodes: string[] | null;
  }>(
    `SELECT id::text,
            contracting_authority_nif AS "authorityNif",
            contracting_authority_name AS "authorityName",
            cpv_codes AS "cpvCodes"
       FROM tenders
      WHERE id::text = $1 OR slug = $1`,
    [tenderId],
  );
  const row = tender.rows[0];
  if (!row) return null;
  const similar = await similarTendersFor(row.id, row.authorityNif, row.authorityName, row.cpvCodes ?? []);
  const withSimilar = (insights: TenderInsights): TenderInsights => ({
    ...insights,
    similarTenders: similar.rows,
    similarTenderCount: similar.total,
  });
  if (!row.authorityNif && !row.authorityName) return withSimilar(emptyInsights());

  const { five, two } = insightPrefixes(row.cpvCodes ?? []);
  if (five.length > 0) {
    const specific = await loadContracts(row.authorityNif, row.authorityName, five);
    if (specific.length >= 3) return withSimilar(summarizeContracts(specific, "entity-cpv5"));
    if (two.length > 0) {
      const broad = await loadContracts(row.authorityNif, row.authorityName, two);
      if (broad.length > specific.length) return withSimilar(summarizeContracts(broad, "entity-cpv2"));
    }
    if (specific.length > 0) return withSimilar(summarizeContracts(specific, "entity-cpv5"));
  } else if (two.length > 0) {
    const broad = await loadContracts(row.authorityNif, row.authorityName, two);
    if (broad.length > 0) return withSimilar(summarizeContracts(broad, "entity-cpv2"));
  }

  const entity = await loadContracts(row.authorityNif, row.authorityName, null);
  if (entity.length === 0) return withSimilar(emptyInsights());
  return withSimilar(summarizeContracts(entity, "entity"));
}
