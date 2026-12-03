import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import Fastify, { type FastifyReply, type FastifyRequest } from "fastify";
import { z } from "zod";
import {
  canReadProposals,
  canWriteProposals,
  requireUser,
  signSession,
} from "./auth.js";
import { findUserById, listUsers, pool, type AuthUser } from "./db.js";

const app = Fastify({ logger: true });

const allowedOrigins = [
  "https://www.diogomendes.me",
  "https://diogomendes.me",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
];

await app.register(helmet, { contentSecurityPolicy: false });
await app.register(cors, { origin: allowedOrigins });
await app.register(rateLimit, { max: 120, timeWindow: "1 minute" });

function userJson(user: AuthUser) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    jobTitle: user.jobTitle,
    persona: user.persona,
    companyId: user.companyId,
    companyName: user.companyName,
    plan: user.plan,
  };
}

app.get("/api/v1/health", async () => {
  await pool.query("SELECT 1");
  return { ok: true, service: "portico-api" };
});

app.get("/api/v1/users", async () => {
  const users = await listUsers();
  return { data: users.map(userJson) };
});

const selectProfileBody = z.object({ userId: z.string().uuid() });

app.post("/api/v1/auth/select-profile", async (request, reply) => {
  const parsed = selectProfileBody.safeParse(request.body);
  if (!parsed.success) {
    return reply.code(400).send({ error: "invalid", message: "userId inválido." });
  }
  const user = await findUserById(parsed.data.userId);
  if (!user) {
    return reply.code(404).send({ error: "not_found", message: "Perfil desconhecido." });
  }
  const ttl = process.env.JWT_TTL || "8h";
  const token = await signSession(user, process.env.JWT_SECRET || "", ttl);
  return { token, expiresIn: ttl, user: userJson(user) };
});

app.get("/api/v1/me", { preHandler: requireUser }, async (request) => {
  return { user: userJson(request.authUser!) };
});

const tenderQuery = z.object({
  q: z.string().trim().optional(),
  region: z.string().trim().optional(),
  cpv: z.string().trim().optional(),
  alvaraCategory: z.string().trim().optional(),
  deadlineFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  deadlineTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});

function likeTerm(value: string) {
  return `%${value.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

app.get("/api/v1/tenders", { preHandler: requireUser }, async (request, reply) => {
  const parsed = tenderQuery.safeParse(request.query);
  if (!parsed.success) {
    return reply.code(400).send({ error: "invalid", message: "Filtros inválidos." });
  }
  const { q, region, cpv, alvaraCategory, deadlineFrom, deadlineTo, limit, offset } = parsed.data;
  const where = [
    `($1::text IS NULL OR t.title ILIKE $1 ESCAPE '\\' OR t.object ILIKE $1 ESCAPE '\\' OR t.contracting_authority_name ILIKE $1 ESCAPE '\\')`,
    `($2::text IS NULL OR t.district = $2)`,
    `($3::text IS NULL OR EXISTS (SELECT 1 FROM unnest(t.cpv_codes) code WHERE code = $3 OR code LIKE $3 || '%'))`,
    `($4::text IS NULL OR EXISTS (
        SELECT 1 FROM tender_alvara_requirements ar
        JOIN alvara_subcategories s ON s.id = ar.subcategory_id
        WHERE ar.tender_id = t.id AND (s.category_id = $4 OR ar.subcategory_id = $4)
      ))`,
    `($5::date IS NULL OR t.deadline >= $5)`,
    `($6::date IS NULL OR t.deadline <= $6)`,
  ];
  const params = [
    q ? likeTerm(q) : null,
    region && region !== "todos" ? region : null,
    cpv || null,
    alvaraCategory || null,
    deadlineFrom ?? null,
    deadlineTo ?? null,
  ];
  const whereSql = where.join(" AND ");
  const total = await pool.query<{ count: string }>(
    `SELECT count(*)::text AS count FROM tenders t WHERE ${whereSql}`,
    params,
  );
  const rows = await pool.query(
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
            t.source_url AS "sourceUrl",
            t.announcement_number AS "announcementNumber",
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
      ORDER BY t.deadline NULLS LAST, t.publication_date DESC
      LIMIT $7 OFFSET $8`,
    [...params, limit, offset],
  );
  return { data: rows.rows, total: Number(total.rows[0]?.count ?? 0), limit, offset };
});

app.get("/api/v1/tenders/:id", { preHandler: requireUser }, async (request, reply) => {
  const { id } = request.params as { id: string };
  const result = await pool.query(
    `SELECT t.*,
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
      WHERE t.id::text = $1 OR t.slug = $1
      GROUP BY t.id`,
    [id],
  );
  if (!result.rows[0]) {
    return reply.code(404).send({ error: "not_found", message: "Concurso desconhecido." });
  }
  return { tender: result.rows[0] };
});

async function loadProposal(id: string, companyId: string) {
  const proposal = await pool.query(
    `SELECT p.id, p.title, p.status, p.tender_id AS "tenderId", p.updated_at AS "updatedAt",
            u.name AS author
       FROM proposals p
       LEFT JOIN users u ON u.id = p.author_id
      WHERE p.id = $1 AND p.company_id = $2`,
    [id, companyId],
  );
  if (!proposal.rows[0]) return null;
  const versions = await pool.query(
    `SELECT v.id, v.version_number AS "versionNumber", v.note, v.sections, v.created_at AS "createdAt",
            u.name AS author
       FROM proposal_versions v
       LEFT JOIN users u ON u.id = v.author_id
      WHERE v.proposal_id = $1
      ORDER BY v.version_number`,
    [id],
  );
  return { ...proposal.rows[0], versions: versions.rows };
}

function denyProposals(user: AuthUser, reply: FastifyReply, write: boolean) {
  if (!canReadProposals(user)) {
    reply.code(403).send({
      error: "plan",
      message: "As propostas estão incluídas a partir do plano Plus.",
    });
    return true;
  }
  if (write && !canWriteProposals(user)) {
    reply.code(403).send({
      error: "role",
      message: "O perfil Colaborador consulta propostas, mas não as altera.",
    });
    return true;
  }
  return false;
}

app.get("/api/v1/proposals", { preHandler: requireUser }, async (request, reply) => {
  const user = request.authUser!;
  if (denyProposals(user, reply, false)) return;
  const result = await pool.query(
    `SELECT p.id, p.title, p.status, p.tender_id AS "tenderId", p.updated_at AS "updatedAt",
            t.title AS "tenderTitle"
       FROM proposals p
       JOIN tenders t ON t.id = p.tender_id
      WHERE p.company_id = $1
      ORDER BY p.updated_at DESC`,
    [user.companyId],
  );
  return { data: result.rows };
});

app.get("/api/v1/proposals/:id", { preHandler: requireUser }, async (request, reply) => {
  const user = request.authUser!;
  if (denyProposals(user, reply, false)) return;
  const { id } = request.params as { id: string };
  const proposal = await loadProposal(id, user.companyId);
  if (!proposal) return reply.code(404).send({ error: "not_found" });
  return { proposal };
});

const sectionsSchema = z.record(z.string(), z.string());
const createProposalBody = z.object({
  tenderId: z.string().uuid(),
  title: z.string().trim().min(1).max(300).optional(),
  sections: sectionsSchema.optional(),
  note: z.string().max(500).optional(),
});

app.post("/api/v1/proposals", { preHandler: requireUser }, async (request, reply) => {
  const user = request.authUser!;
  if (denyProposals(user, reply, true)) return;
  const parsed = createProposalBody.safeParse(request.body);
  if (!parsed.success) {
    return reply.code(400).send({ error: "invalid", message: "Corpo inválido." });
  }
  const tender = await pool.query(`SELECT id, title FROM tenders WHERE id = $1`, [
    parsed.data.tenderId,
  ]);
  if (!tender.rows[0]) {
    return reply.code(404).send({ error: "not_found", message: "Concurso desconhecido." });
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const created = await client.query<{ id: string }>(
      `INSERT INTO proposals (company_id, tender_id, author_id, title, status)
       VALUES ($1, $2, $3, $4, 'rascunho')
       RETURNING id`,
      [
        user.companyId,
        parsed.data.tenderId,
        user.id,
        parsed.data.title ?? `Proposta — ${tender.rows[0].title}`,
      ],
    );
    await client.query(
      `INSERT INTO proposal_versions (proposal_id, version_number, author_id, note, sections)
       VALUES ($1, 1, $2, $3, $4::jsonb)`,
      [
        created.rows[0].id,
        user.id,
        parsed.data.note ?? "Rascunho criado pela API.",
        JSON.stringify(parsed.data.sections ?? {}),
      ],
    );
    await client.query("COMMIT");
    const proposal = await loadProposal(created.rows[0].id, user.companyId);
    return reply.code(201).send({ proposal });
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
});

const patchProposalBody = z.object({
  title: z.string().trim().min(1).max(300).optional(),
  status: z.enum(["rascunho", "em-revisao", "submetida"]).optional(),
  sections: sectionsSchema.optional(),
  note: z.string().max(500).optional(),
});

app.patch("/api/v1/proposals/:id", { preHandler: requireUser }, async (request, reply) => {
  const user = request.authUser!;
  if (denyProposals(user, reply, true)) return;
  const { id } = request.params as { id: string };
  const parsed = patchProposalBody.safeParse(request.body);
  if (!parsed.success) {
    return reply.code(400).send({ error: "invalid", message: "Corpo inválido." });
  }
  const existing = await pool.query(`SELECT id FROM proposals WHERE id = $1 AND company_id = $2`, [
    id,
    user.companyId,
  ]);
  if (!existing.rows[0]) return reply.code(404).send({ error: "not_found" });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    if (parsed.data.title || parsed.data.status) {
      await client.query(
        `UPDATE proposals
            SET title = COALESCE($2, title),
                status = COALESCE($3, status)
          WHERE id = $1`,
        [id, parsed.data.title ?? null, parsed.data.status ?? null],
      );
    }
    if (parsed.data.sections) {
      await client.query(
        `INSERT INTO proposal_versions (proposal_id, version_number, author_id, note, sections)
         SELECT $1, COALESCE(MAX(version_number), 0) + 1, $2, $3, $4::jsonb
           FROM proposal_versions WHERE proposal_id = $1`,
        [id, user.id, parsed.data.note ?? "Versão guardada.", JSON.stringify(parsed.data.sections)],
      );
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
  return { proposal: await loadProposal(id, user.companyId) };
});

app.delete("/api/v1/proposals/:id", { preHandler: requireUser }, async (request, reply) => {
  const user = request.authUser!;
  if (denyProposals(user, reply, true)) return;
  const { id } = request.params as { id: string };
  const result = await pool.query(`DELETE FROM proposals WHERE id = $1 AND company_id = $2`, [
    id,
    user.companyId,
  ]);
  if (result.rowCount === 0) return reply.code(404).send({ error: "not_found" });
  return reply.code(204).send();
});

const syncBody = z.object({
  year: z.number().int().min(2012).max(2100).optional(),
  full: z.boolean().optional(),
});

app.post("/api/v1/admin/sync", { preHandler: requireUser }, async (request, reply) => {
  const user = request.authUser!;
  if (user.role !== "admin") {
    return reply.code(403).send({ error: "role", message: "Só um administrador dispara a sincronização." });
  }
  const parsed = syncBody.safeParse(request.body ?? {});
  if (!parsed.success) {
    return reply.code(400).send({ error: "invalid" });
  }
  const job = await pool.query(
    `INSERT INTO jobs (type, payload, status, requested_by)
     VALUES ('sync', $1::jsonb, 'queued', $2)
     RETURNING id, status, created_at AS "createdAt"`,
    [JSON.stringify(parsed.data), user.id],
  );
  return reply.code(202).send({ job: job.rows[0] });
});

app.get("/api/v1/admin/sync/status", { preHandler: requireUser }, async (request, reply) => {
  const user = request.authUser!;
  if (user.role !== "admin") {
    return reply.code(403).send({ error: "role", message: "Só um administrador vê o estado da sincronização." });
  }
  const [runs, queued, state] = await Promise.all([
    pool.query(
      `SELECT id, job_name AS "jobName", status, started_at AS "startedAt", finished_at AS "finishedAt",
              fetched, new_count AS "newCount", updated_count AS "updatedCount",
              unchanged_count AS "unchangedCount", failed_count AS "failedCount",
              error, meta
         FROM job_runs
        ORDER BY started_at DESC
        LIMIT 10`,
    ),
    pool.query(
      `SELECT id, type, payload, status, created_at AS "createdAt"
         FROM jobs WHERE status IN ('queued', 'running') ORDER BY created_at`,
    ),
    pool.query(`SELECT source, cursor, last_status AS "lastStatus", last_run_at AS "lastRunAt", last_error AS "lastError" FROM sync_state`),
  ]);
  return { runs: runs.rows, jobs: queued.rows, sources: state.rows };
});

const port = Number(process.env.PORT || 8080);
await app.listen({ port, host: "0.0.0.0" });

export type { FastifyRequest };
