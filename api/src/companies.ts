import type { FastifyInstance } from "fastify";
import { requireUser } from "./auth.js";
import { pool } from "./db.js";

export function normalizeNif(value: string | null | undefined) {
  const digits = (value ?? "").replace(/\D/g, "");
  return digits.length >= 5 && digits.length <= 15 ? digits : null;
}

export function companyRole(buyerContracts: number, winnerContracts: number) {
  if (buyerContracts > 0 && winnerContracts > 0) return { role: "both" as const, roleLabel: "Ambas" };
  if (winnerContracts > 0) return { role: "winner" as const, roleLabel: "Adjudicatária" };
  return { role: "buyer" as const, roleLabel: "Entidade adjudicante" };
}

function pageNumber(value: unknown, fallback = 1) {
  const page = Number(value ?? fallback);
  return Number.isInteger(page) && page > 0 ? page : fallback;
}

function pageLimit(value: unknown, fallback = 25) {
  const limit = Number(value ?? fallback);
  if (!Number.isInteger(limit) || limit < 1) return fallback;
  return Math.min(limit, 50);
}

function likeContains(value: string) {
  return `%${value.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

async function ensureDirectory() {
  const current = await pool.query<{ count: string }>("SELECT count(*)::text AS count FROM company_directory");
  if (Number(current.rows[0]?.count ?? 0) > 0) return;
  const contracts = await pool.query("SELECT 1 FROM contracts LIMIT 1");
  if ((contracts.rowCount ?? 0) > 0) await pool.query("SELECT refresh_company_directory()");
}

type DirectoryRow = {
  nif: string;
  name: string;
  buyerContracts: number;
  winnerContracts: number;
  contractCount: number;
  totalValue: string;
  latestDate: string | null;
};

function presentCompany(row: DirectoryRow) {
  const role = companyRole(row.buyerContracts, row.winnerContracts);
  return {
    nif: row.nif,
    name: row.name,
    ...role,
    buyerContracts: row.buyerContracts,
    winnerContracts: row.winnerContracts,
    contractCount: row.contractCount,
    totalValue: Number(row.totalValue),
    latestDate: row.latestDate,
  };
}

async function companySummary(nif: string) {
  const directory = await pool.query<DirectoryRow>(
    `SELECT nif, name,
            buyer_contracts AS "buyerContracts",
            winner_contracts AS "winnerContracts",
            contract_count AS "contractCount",
            total_value::text AS "totalValue",
            latest_date::text AS "latestDate"
       FROM company_directory
      WHERE nif = $1`,
    [nif],
  );
  const row = directory.rows[0];
  if (!row) return null;
  const stats = await pool.query<{ averageValue: string | null; firstDate: string | null }>(
    `SELECT avg(c.price)::text AS "averageValue",
            min(coalesce(c.publication_date, c.signing_date))::text AS "firstDate"
       FROM contract_parties p
       JOIN contracts c ON c.id = p.contract_id
      WHERE p.nif = $1`,
    [nif],
  );
  const cpvs = await pool.query<{ code: string; label: string; count: number }>(
    `SELECT split_part(code, '-', 1) AS code,
            coalesce(max(label), '') AS label,
            count(*)::int AS count
       FROM contract_parties p
       JOIN contracts c ON c.id = p.contract_id
       CROSS JOIN LATERAL unnest(c.cpv_codes) WITH ORDINALITY AS item(code, ord)
       LEFT JOIN LATERAL unnest(c.cpv_labels) WITH ORDINALITY AS names(label, ord)
         ON names.ord = item.ord
      WHERE p.nif = $1 AND code IS NOT NULL AND btrim(code) <> ''
      GROUP BY split_part(code, '-', 1)
      ORDER BY count(*) DESC, code
      LIMIT 8`,
    [nif],
  );
  return {
    ...presentCompany(row),
    averageValue: stats.rows[0]?.averageValue ? Number(stats.rows[0].averageValue) : 0,
    firstDate: stats.rows[0]?.firstDate ?? null,
    topCpvs: cpvs.rows,
  };
}

export function registerCompanyRoutes(app: FastifyInstance) {
  app.get("/api/v1/companies", { preHandler: requireUser }, async (request) => {
    await ensureDirectory();
    const query = request.query as { q?: string; role?: string; page?: string; limit?: string };
    const q = (query.q ?? "").trim();
    const role = query.role === "winner" || query.role === "buyer" ? query.role : "all";
    const page = pageNumber(query.page);
    const limit = pageLimit(query.limit);
    const digits = q.replace(/\D/g, "");
    const params = [
      q ? likeContains(q) : null,
      digits.length >= 3 ? `${digits}%` : null,
      role,
      limit,
      (page - 1) * limit,
    ];
    const where = `($1::text IS NULL OR name ILIKE $1 ESCAPE '\\' OR nif LIKE $2)
      AND ($3 = 'all' OR ($3 = 'winner' AND winner_contracts > 0) OR ($3 = 'buyer' AND buyer_contracts > 0))`;
    const [total, rows] = await Promise.all([
      pool.query<{ count: string }>(`SELECT count(*)::text AS count FROM company_directory WHERE ${where}`, params.slice(0, 3)),
      pool.query<DirectoryRow>(
        `SELECT nif, name,
                buyer_contracts AS "buyerContracts",
                winner_contracts AS "winnerContracts",
                contract_count AS "contractCount",
                total_value::text AS "totalValue",
                latest_date::text AS "latestDate"
           FROM company_directory
          WHERE ${where}
          ORDER BY contract_count DESC, name
          LIMIT $4 OFFSET $5`,
        params,
      ),
    ]);
    return {
      data: rows.rows.map(presentCompany),
      total: Number(total.rows[0]?.count ?? 0),
      page,
      limit,
    };
  });

  app.get("/api/v1/companies/compare", { preHandler: requireUser }, async (request, reply) => {
    await ensureDirectory();
    const query = request.query as { nifA?: string; nifB?: string };
    const nifA = normalizeNif(query.nifA);
    const nifB = normalizeNif(query.nifB);
    if (!nifA || !nifB) {
      return reply.code(400).send({ error: "invalid", message: "Indique os dois NIF a comparar." });
    }
    const [a, b] = await Promise.all([companySummary(nifA), companySummary(nifB)]);
    if (!a || !b) {
      return reply.code(404).send({ error: "not_found", message: "Uma das empresas não aparece nos contratos." });
    }
    const shared = await pool.query<{ nif: string; name: string; countA: number; countB: number }>(
      `WITH a AS (
         SELECT other.nif, count(DISTINCT other.contract_id)::int AS count
           FROM contract_parties me
           JOIN contract_parties other ON other.contract_id = me.contract_id AND other.nif <> me.nif
          WHERE me.nif = $1
          GROUP BY other.nif
       ), b AS (
         SELECT other.nif, count(DISTINCT other.contract_id)::int AS count
           FROM contract_parties me
           JOIN contract_parties other ON other.contract_id = me.contract_id AND other.nif <> me.nif
          WHERE me.nif = $2
          GROUP BY other.nif
       )
       SELECT a.nif, d.name, a.count AS "countA", b.count AS "countB"
         FROM a
         JOIN b ON b.nif = a.nif
         JOIN company_directory d ON d.nif = a.nif
        ORDER BY (a.count + b.count) DESC, d.name
        LIMIT 30`,
      [nifA, nifB],
    );
    const cpvs = await pool.query<{ code: string; label: string }>(
      `WITH codes AS (
         SELECT p.nif, split_part(code, '-', 1) AS code, max(label) AS label
           FROM contract_parties p
           JOIN contracts c ON c.id = p.contract_id
           CROSS JOIN LATERAL unnest(c.cpv_codes) WITH ORDINALITY AS item(code, ord)
           LEFT JOIN LATERAL unnest(c.cpv_labels) WITH ORDINALITY AS names(label, ord) ON names.ord = item.ord
          WHERE p.nif IN ($1, $2)
          GROUP BY p.nif, split_part(code, '-', 1)
       )
       SELECT a.code, coalesce(a.label, b.label, '') AS label
         FROM codes a
         JOIN codes b ON b.code = a.code AND b.nif = $2
        WHERE a.nif = $1
        ORDER BY a.code
        LIMIT 20`,
      [nifA, nifB],
    );
    const direct = await pool.query<{ count: string; totalValue: string | null; latestDate: string | null }>(
      `SELECT count(*)::text AS count,
              coalesce(sum(c.price), 0)::text AS "totalValue",
              max(coalesce(c.publication_date, c.signing_date))::text AS "latestDate"
         FROM contracts c
        WHERE EXISTS (SELECT 1 FROM contract_parties a WHERE a.contract_id = c.id AND a.nif = $1)
          AND EXISTS (SELECT 1 FROM contract_parties b WHERE b.contract_id = c.id AND b.nif = $2)`,
      [nifA, nifB],
    );
    return {
      a,
      b,
      sharedCounterparties: shared.rows,
      sharedCpvs: cpvs.rows,
      direct: {
        contracted: Number(direct.rows[0]?.count ?? 0) > 0,
        contractCount: Number(direct.rows[0]?.count ?? 0),
        totalValue: Number(direct.rows[0]?.totalValue ?? 0),
        latestDate: direct.rows[0]?.latestDate ?? null,
      },
    };
  });

  app.get("/api/v1/companies/:nif", { preHandler: requireUser }, async (request, reply) => {
    await ensureDirectory();
    const nif = normalizeNif((request.params as { nif: string }).nif);
    if (!nif) return reply.code(400).send({ error: "invalid", message: "NIF inválido." });
    const company = await companySummary(nif);
    if (!company) return reply.code(404).send({ error: "not_found", message: "Esta empresa não aparece nos contratos." });
    const query = request.query as {
      partyQ?: string;
      partyPage?: string;
      contractQ?: string;
      contractPage?: string;
      limit?: string;
    };
    const limit = pageLimit(query.limit, 10);
    const partyPage = pageNumber(query.partyPage);
    const contractPage = pageNumber(query.contractPage);
    const partyQ = (query.partyQ ?? "").trim();
    const contractQ = (query.contractQ ?? "").trim();
    const partyDigits = partyQ.replace(/\D/g, "");
    const partyParams = [nif, partyQ ? likeContains(partyQ) : null, partyDigits.length >= 3 ? `${partyDigits}%` : null, limit, (partyPage - 1) * limit];
    const partyWhere = `me.nif = $1
      AND ($2::text IS NULL OR d.name ILIKE $2 ESCAPE '\\' OR other.nif LIKE $3)`;
    const contractParams = [nif, contractQ ? likeContains(contractQ) : null, limit, (contractPage - 1) * limit];
    const contractWhere = `me.nif = $1
      AND ($2::text IS NULL OR c.object ILIKE $2 ESCAPE '\\' OR EXISTS (
        SELECT 1 FROM contract_parties other
        JOIN company_directory d ON d.nif = other.nif
        WHERE other.contract_id = c.id AND other.nif <> me.nif
          AND (d.name ILIKE $2 ESCAPE '\\' OR other.nif ILIKE $2 ESCAPE '\\')
      ))`;
    const [partyTotal, parties, contractTotal, contracts] = await Promise.all([
      pool.query<{ count: string }>(
        `SELECT count(*)::text AS count FROM (
           SELECT other.nif
             FROM contract_parties me
             JOIN contract_parties other ON other.contract_id = me.contract_id AND other.nif <> me.nif
             JOIN company_directory d ON d.nif = other.nif
            WHERE ${partyWhere}
            GROUP BY other.nif
         ) grouped`,
        partyParams.slice(0, 3),
      ),
      pool.query(
        `SELECT link.nif,
                d.name,
                count(*)::int AS "contractCount",
                coalesce(sum(c.price), 0)::float AS "totalValue",
                max(coalesce(c.publication_date, c.signing_date))::text AS "latestDate"
           FROM (
             SELECT DISTINCT other.nif, other.contract_id
               FROM contract_parties me
               JOIN contract_parties other ON other.contract_id = me.contract_id AND other.nif <> me.nif
               JOIN company_directory d ON d.nif = other.nif
              WHERE ${partyWhere}
           ) link
           JOIN company_directory d ON d.nif = link.nif
           JOIN contracts c ON c.id = link.contract_id
          GROUP BY link.nif, d.name
          ORDER BY count(*) DESC, d.name
          LIMIT $4 OFFSET $5`,
        partyParams,
      ),
      pool.query<{ count: string }>(
        `SELECT count(DISTINCT c.id)::text AS count
           FROM contract_parties me
           JOIN contracts c ON c.id = me.contract_id
          WHERE ${contractWhere}`,
        contractParams.slice(0, 2),
      ),
      pool.query(
        `SELECT c.id,
                c.object,
                c.price::float AS value,
                coalesce(c.publication_date, c.signing_date)::text AS date,
                c.cpv_codes[1] AS cpv,
                c.cpv_labels[1] AS "cpvLabel",
                CASE
                  WHEN bool_or(me.role = 'buyer') AND bool_or(me.role = 'winner') THEN 'both'
                  WHEN bool_or(me.role = 'winner') THEN 'winner'
                  ELSE 'buyer'
                END AS role,
                (
                  SELECT d.name FROM contract_parties other
                  JOIN company_directory d ON d.nif = other.nif
                  WHERE other.contract_id = c.id AND other.nif <> $1
                  ORDER BY other.role
                  LIMIT 1
                ) AS "counterpartyName",
                (
                  SELECT other.nif FROM contract_parties other
                  WHERE other.contract_id = c.id AND other.nif <> $1
                  ORDER BY other.role
                  LIMIT 1
                ) AS "counterpartyNif"
           FROM contract_parties me
           JOIN contracts c ON c.id = me.contract_id
          WHERE ${contractWhere}
          GROUP BY c.id
          ORDER BY coalesce(c.publication_date, c.signing_date) DESC NULLS LAST
          LIMIT $3 OFFSET $4`,
        contractParams,
      ),
    ]);
    return {
      company,
      counterparties: {
        data: parties.rows,
        total: Number(partyTotal.rows[0]?.count ?? 0),
        page: partyPage,
        limit,
      },
      contracts: {
        data: contracts.rows,
        total: Number(contractTotal.rows[0]?.count ?? 0),
        page: contractPage,
        limit,
      },
    };
  });
}
