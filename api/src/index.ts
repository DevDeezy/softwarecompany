import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import Fastify, { type FastifyReply, type FastifyRequest } from "fastify";
import { z } from "zod";
import { registerAlertRoutes } from "./alerts.js";
import { registerEmailAlertRoutes } from "./email-alerts.js";
import { registerWorkspaceRoutes } from "./workspace-data.js";
import { AccountError, ensureBootstrapAdmin, registerAccount, registrationEnabled } from "./accounts.js";
import {
  canReadProposals,
  canWriteProposals,
  requireUser,
  signSession,
} from "./auth.js";
import { findUserForLogin, listUsers, pool, touchLogin, type AuthUser } from "./db.js";
import { placeProposal, reindexStage } from "./proposal-order.js";
import { hashPassword, verifyPassword } from "./passwords.js";
import {
  GENERIC_FORGOT_MESSAGE,
  PASSWORD_MIN_LENGTH,
  RESET_TOKEN_TTL_MS,
  consumeResetToken,
  createResetToken,
  deliverResetLink,
  findAccountIdByEmail,
  hashResetToken,
  readPasswordHash,
  resetPasswordUrl,
  storeResetToken,
  updatePasswordHash,
} from "./password-reset.js";
import { contractById, searchContracts } from "./contract-query.js";
import { placeFromRecord, resolvePlace } from "./geocode.js";
import { buildDetail } from "./record-details.js";
import { cpvPrefixesFromQuery, suggestCpv } from "./cpv.js";
import { searchTenders } from "./tender-query.js";
import type { Qualification } from "./alvara-fit.js";
import { registerProposalWorkspaceRoutes } from "./proposal-workspace.js";
import { tenderInsights } from "./tender-insights.js";
import { registerCompanyRoutes } from "./companies.js";
import { registerFollowRoutes } from "./follows.js";
import { registerAssistantRoutes } from "./assistant-routes.js";
import { registerSourceDocumentRoutes } from "./source-document-routes.js";
import { listSourceDocuments } from "./source-documents.js";

const app = Fastify({ logger: true, bodyLimit: 20 * 1024 * 1024 });

const parseJsonBody = app.getDefaultJsonParser("error", "error");
app.removeContentTypeParser("application/json");
app.addContentTypeParser("application/json", { parseAs: "string" }, (request, body, done) => {
  const text = typeof body === "string" ? body.trim() : "";
  if (!text) {
    done(null, {});
    return;
  }
  parseJsonBody(request, text, done);
});
app.addContentTypeParser("*", { parseAs: "string" }, (_request, body, done) => {
  const text = typeof body === "string" ? body.trim() : "";
  if (!text) {
    done(null, {});
    return;
  }
  const error = Object.assign(new Error("Unsupported Media Type"), {
    statusCode: 415,
    code: "FST_ERR_CTP_INVALID_MEDIA_TYPE",
  });
  done(error, undefined);
});

const allowedOrigins = [
  "https://www.diogomendes.me",
  "https://diogomendes.me",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
];

await app.register(helmet, { contentSecurityPolicy: false });
await app.register(cors, {
  origin: allowedOrigins,
  methods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
});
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

const authLimit = { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } };

const credentials = z.object({
  email: z.string().trim().email().max(200),
  password: z.string().min(PASSWORD_MIN_LENGTH).max(200),
});

const registerBody = credentials.extend({
  name: z.string().trim().min(2).max(120),
  companyName: z.string().trim().min(2).max(160),
});

const forgotBody = z.object({
  email: z.string().trim().email().max(200),
});

const resetBody = z.object({
  token: z.string().trim().min(16).max(200),
  password: z.string().min(PASSWORD_MIN_LENGTH).max(200),
});

const changePasswordBody = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: z.string().min(PASSWORD_MIN_LENGTH).max(200),
});

function registerErrorMessage(error: z.ZodError) {
  const field = error.issues[0]?.path[0];
  if (field === "email") return "Indique um email válido.";
  if (field === "password") return "A palavra-passe tem de ter pelo menos 10 caracteres.";
  if (field === "name") return "O nome tem de ter pelo menos 2 caracteres.";
  if (field === "companyName") return "O nome da empresa tem de ter pelo menos 2 caracteres.";
  return "Dados de registo inválidos.";
}

function sessionSecret() {
  const secret = process.env.JWT_SECRET?.trim() ?? "";
  if (!secret) throw new AccountError(500, "config", "JWT_SECRET em falta.");
  return secret;
}

app.post("/api/v1/auth/register", authLimit, async (request, reply) => {
  const parsed = registerBody.safeParse(request.body);
  if (!parsed.success) {
    return reply.code(400).send({ error: "invalid", message: registerErrorMessage(parsed.error) });
  }
  try {
    const user = await registerAccount(parsed.data);
    const ttl = process.env.JWT_TTL || "8h";
    const token = await signSession(user, sessionSecret(), ttl);
    return reply.code(201).send({ token, expiresIn: ttl, user: userJson(user) });
  } catch (error) {
    if (error instanceof AccountError) {
      return reply.code(error.status).send({ error: error.code, message: error.message });
    }
    throw error;
  }
});

app.post("/api/v1/auth/login", authLimit, async (request, reply) => {
  const parsed = credentials.safeParse(request.body);
  if (!parsed.success) {
    return reply.code(401).send({ error: "unauthorized", message: "Credenciais inválidas." });
  }
  const found = await findUserForLogin(parsed.data.email);
  const matches = found ? await verifyPassword(parsed.data.password, found.passwordHash) : false;
  if (!found || !matches) {
    return reply.code(401).send({ error: "unauthorized", message: "Credenciais inválidas." });
  }
  await touchLogin(found.id);
  const ttl = process.env.JWT_TTL || "8h";
  const token = await signSession(found, sessionSecret(), ttl);
  return { token, expiresIn: ttl, user: userJson(found) };
});

app.get("/api/v1/auth/me", { preHandler: requireUser }, async (request) => {
  return { user: userJson(request.authUser!) };
});

app.post("/api/v1/auth/logout", async (_request, reply) => {
  return reply.code(204).send();
});

registerAlertRoutes(app);
registerEmailAlertRoutes(app);
registerWorkspaceRoutes(app);
registerCompanyRoutes(app);
registerFollowRoutes(app);
registerProposalWorkspaceRoutes(app);
registerAssistantRoutes(app);
registerSourceDocumentRoutes(app);

app.post("/api/v1/auth/forgot-password", authLimit, async (request, reply) => {
  const parsed = forgotBody.safeParse(request.body);
  if (parsed.success) {
    const accountId = await findAccountIdByEmail(parsed.data.email);
    if (accountId) {
      const token = createResetToken();
      const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS);
      await storeResetToken(accountId, hashResetToken(token), expiresAt);
      await deliverResetLink(parsed.data.email, resetPasswordUrl(token), request.log);
    }
  }
  return reply.code(200).send({ message: GENERIC_FORGOT_MESSAGE });
});

app.post("/api/v1/auth/reset-password", authLimit, async (request, reply) => {
  const parsed = resetBody.safeParse(request.body);
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0];
    const message =
      field === "password"
        ? "A palavra-passe tem de ter pelo menos 10 caracteres."
        : "Este pedido de redefinição é inválido ou já expirou.";
    return reply.code(400).send({ error: "invalid", message });
  }
  const updated = await consumeResetToken(parsed.data.token, parsed.data.password);
  if (!updated) {
    return reply.code(400).send({
      error: "invalid",
      message: "Este pedido de redefinição é inválido ou já expirou.",
    });
  }
  return { message: "Palavra-passe atualizada. Já pode entrar com a nova palavra-passe." };
});

app.post("/api/v1/auth/change-password", { preHandler: requireUser }, async (request, reply) => {
  const parsed = changePasswordBody.safeParse(request.body);
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0];
    const message =
      field === "newPassword"
        ? "A nova palavra-passe tem de ter pelo menos 10 caracteres."
        : "Indique a palavra-passe atual e a nova palavra-passe.";
    return reply.code(400).send({ error: "invalid", message });
  }
  const user = request.authUser!;
  const currentHash = await readPasswordHash(user.id);
  const matches = currentHash
    ? await verifyPassword(parsed.data.currentPassword, currentHash)
    : false;
  if (!matches) {
    return reply.code(400).send({
      error: "invalid",
      message: "A palavra-passe atual está incorreta.",
    });
  }
  await updatePasswordHash(user.id, await hashPassword(parsed.data.newPassword));
  return { message: "Palavra-passe atualizada." };
});

app.get("/api/v1/users", { preHandler: requireUser }, async (request, reply) => {
  const user = request.authUser!;
  if (user.role !== "admin") {
    return reply.code(403).send({ error: "forbidden", message: "Apenas um administrador pode listar contas." });
  }
  const users = await listUsers(user.companyId);
  return { data: users.map(userJson) };
});

app.get("/api/v1/me", { preHandler: requireUser }, async (request) => {
  return { user: userJson(request.authUser!) };
});

const optionalText = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z.string().trim().max(200).optional(),
);
const optionalDate = z.preprocess(
  (value) => (value === "" || value === undefined || value === null ? undefined : value),
  z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
);
const optionalNumber = z.preprocess(
  (value) => (value === "" || value === undefined || value === null ? undefined : value),
  z.coerce.number().min(0).max(1_000_000_000_000).optional(),
);

const tenderQuery = z.object({
  q: optionalText,
  region: optionalText,
  location: optionalText,
  alvaraCategory: optionalText,
  deadlineFrom: optionalDate,
  deadlineTo: optionalDate,
  contractType: z.preprocess(
    (value) => (value === "" || value === undefined ? undefined : value),
    z.enum(["empreitada", "concessao", "acordo-quadro", "servicos"]).optional(),
  ),
  procedure: z.preprocess(
    (value) => (value === "" || value === undefined ? undefined : value),
    z.enum([
      "concurso-publico",
      "concurso-limitado",
      "consulta-previa",
      "ajuste-direto",
      "negociacao",
    ]).optional(),
  ),
  minValue: optionalNumber,
  maxValue: optionalNumber,
  status: z.preprocess(
    (value) => (value === "" || value === undefined ? undefined : value),
    z.enum(["open", "closed", "all"]).default("open"),
  ),
  sort: z.preprocess(
    (value) => (value === "" || value === undefined ? undefined : value),
    z.enum([
      "deadline-asc",
      "deadline-desc",
      "published-desc",
      "value-desc",
      "value-asc",
    ]).default("deadline-asc"),
  ),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
  compatibleOnly: z.preprocess(
    (value) => (value === "" || value === undefined || value === null ? undefined : value),
    z.enum(["1", "true", "0", "false"]).optional(),
  ),
  source: z.preprocess(
    (value) => (value === "" || value === undefined ? undefined : value),
    z.enum(["dre", "dados-gov", "dr"]).optional(),
  ),
});

const cpvQuery = z.object({
  q: z.preprocess(
    (value) => (typeof value === "string" ? value : ""),
    z.string().trim().max(80),
  ),
});

app.get("/api/v1/cpv", { preHandler: requireUser }, async (request, reply) => {
  const parsed = cpvQuery.safeParse(request.query);
  if (!parsed.success) {
    return reply.code(400).send({ error: "invalid", message: "Filtro CPV inválido." });
  }
  return { data: await suggestCpv(parsed.data.q) };
});

app.get("/api/v1/tenders", { preHandler: requireUser }, async (request, reply) => {
  const parsed = tenderQuery.safeParse(request.query);
  if (!parsed.success) {
    return reply.code(400).send({ error: "invalid", message: "Filtros inválidos." });
  }
  const query = request.url.includes("?") ? request.url.slice(request.url.indexOf("?") + 1) : "";
  const user = request.authUser!;
  const qualifications = await pool.query<Qualification>(
    `SELECT subcategory_id AS "subcategoryId", classe
       FROM company_qualifications WHERE company_id = $1`,
    [user.companyId],
  );
  const compatibleOnly = parsed.data.compatibleOnly === "1" || parsed.data.compatibleOnly === "true";
  return searchTenders({
    ...parsed.data,
    cpv: cpvPrefixesFromQuery(query),
    compatibleOnly,
    companyId: user.companyId,
    qualifications: qualifications.rows,
  });
});

const contractQuery = z.object({
  q: optionalText,
  authorityNif: optionalText,
  winnerNif: optionalText,
  procedure: optionalText,
  contractType: z.preprocess(
    (value) => (value === "" || value === undefined ? undefined : value),
    z.enum(["empreitada", "concessao", "acordo-quadro", "servicos"]).optional(),
  ),
  announcement: optionalText,
  minPrice: optionalNumber,
  maxPrice: optionalNumber,
  dateFrom: optionalDate,
  dateTo: optionalDate,
  location: optionalText,
  sort: z.preprocess(
    (value) => (value === "" || value === undefined ? undefined : value),
    z.enum(["published-desc", "published-asc", "price-desc", "price-asc", "signed-desc"]).default("published-desc"),
  ),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  offset: z.coerce.number().int().min(0).default(0),
});

app.get("/api/v1/contracts", { preHandler: requireUser }, async (request, reply) => {
  const parsed = contractQuery.safeParse(request.query);
  if (!parsed.success) {
    return reply.code(400).send({ error: "invalid", message: "Filtros inválidos." });
  }
  const query = request.url.includes("?") ? request.url.slice(request.url.indexOf("?") + 1) : "";
  return searchContracts({ ...parsed.data, cpv: cpvPrefixesFromQuery(query) });
});

app.get("/api/v1/contracts/:id", { preHandler: requireUser }, async (request, reply) => {
  const { id } = request.params as { id: string };
  const contract = await contractById(id);
  if (!contract) return reply.code(404).send({ error: "not_found", message: "Contrato desconhecido." });
  return { contract };
});

app.get("/api/v1/tenders/:id/insights", { preHandler: requireUser }, async (request, reply) => {
  const { id } = request.params as { id: string };
  const insights = await tenderInsights(id);
  if (!insights) return reply.code(404).send({ error: "not_found", message: "Concurso desconhecido." });
  return { insights };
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
            ) AS alvara,
            snap.payload AS snapshot
       FROM tenders t
       LEFT JOIN tender_alvara_requirements ar ON ar.tender_id = t.id
       LEFT JOIN LATERAL (
         SELECT payload
           FROM base_snapshots
          WHERE external_id = t.external_id
          ORDER BY fetched_at DESC
          LIMIT 1
       ) snap ON true
      WHERE t.id::text = $1 OR t.slug = $1
      GROUP BY t.id, snap.payload`,
    [id],
  );
  const row = result.rows[0] as Record<string, unknown> | undefined;
  if (!row) {
    return reply.code(404).send({ error: "not_found", message: "Concurso desconhecido." });
  }
  const snapshot = row.snapshot;
  delete row.snapshot;
  row.sections = buildDetail(row, "tender", snapshot).sections;
  row.location = await resolvePlace(placeFromRecord(row, "tender")).catch(() => null);
  row.sourceDocuments = await listSourceDocuments("tender", String(row.id));
  return { tender: row };
});

async function loadProposal(id: string, companyId: string) {
  const proposal = await pool.query(
    `SELECT p.id, p.title, p.status, p.position, p.tender_id AS "tenderId", p.updated_at AS "updatedAt",
            u.name AS author
       FROM proposals p
       LEFT JOIN users u ON u.id = p.author_id
      WHERE p.id = $1 AND p.company_id = $2`,
    [id, companyId],
  );
  if (!proposal.rows[0]) return null;
  const versions = await pool.query<{
    id: string;
    versionNumber: number;
    note: string | null;
    sections: Record<string, string>;
    createdAt: string;
    author: string | null;
  }>(
    `SELECT v.id, v.version_number AS "versionNumber", v.note, v.sections, v.created_at AS "createdAt",
            u.name AS author
       FROM proposal_versions v
       LEFT JOIN users u ON u.id = v.author_id
      WHERE v.proposal_id = $1
      ORDER BY v.version_number`,
    [id],
  );
  const latest = versions.rows[versions.rows.length - 1];
  if (latest) {
    const { listSectionTitles } = await import("./proposal-generate.js");
    const { separateEmbeddedDocuments } = await import("./proposal-documents.js");
    const repaired = separateEmbeddedDocuments(latest.sections ?? {}, listSectionTitles(latest.sections ?? {}));
    if (repaired.changed) {
      latest.sections = repaired.sections;
      await pool.query(`UPDATE proposal_versions SET sections = $2::jsonb WHERE id = $1`, [latest.id, JSON.stringify(repaired.sections)]);
    }
  }
  const checklistRow = await pool.query<{ checklist: unknown }>(
    `SELECT checklist FROM proposals WHERE id = $1`,
    [id],
  );
  const { normalizeChecklist } = await import("./proposal-checklist.js");
  let checklist = normalizeChecklist(checklistRow.rows[0]?.checklist);
  if (!checklistRow.rows[0]?.checklist) {
    await pool.query(`UPDATE proposals SET checklist = $2::jsonb WHERE id = $1 AND checklist IS NULL`, [
      id,
      JSON.stringify(checklist),
    ]);
  } else {
    checklist = normalizeChecklist(checklistRow.rows[0].checklist);
  }
  const attachments = await pool.query<{
    id: string;
    name: string;
    docType: string;
    expiresAt: string | null;
    indefinite: boolean;
  }>(
    `SELECT d.id::text, d.name, d.doc_type AS "docType", d.expires_at::text AS "expiresAt", d.indefinite
       FROM proposal_documents pd
       JOIN vault_documents d ON d.id = pd.document_id
      WHERE pd.proposal_id = $1
      ORDER BY d.name`,
    [id],
  );
  const { vaultValidity, VAULT_VALIDITY_LABEL, VAULT_TYPE_LABEL, isVaultType } = await import("./vault-status.js");
  return {
    ...proposal.rows[0],
    versions: versions.rows,
    checklist,
    attachments: attachments.rows.map((row) => {
      const validity = vaultValidity(row);
      const docType = isVaultType(row.docType) ? row.docType : "outro";
      return {
        ...row,
        docType,
        typeLabel: VAULT_TYPE_LABEL[docType],
        validity,
        validityLabel: VAULT_VALIDITY_LABEL[validity],
      };
    }),
  };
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
    `SELECT p.id, p.title, p.status, p.position, p.tender_id AS "tenderId", p.updated_at AS "updatedAt",
            t.title AS "tenderTitle",
            t.deadline::text AS "tenderDeadline",
            t.deadline_time AS "tenderDeadlineTime",
            t.estimated_value AS "tenderEstimatedValue",
            t.price_label AS "tenderPriceLabel"
       FROM proposals p
       JOIN tenders t ON t.id = p.tender_id
      WHERE p.company_id = $1
      ORDER BY CASE p.status
                 WHEN 'rascunho' THEN 1
                 WHEN 'em-revisao' THEN 2
                 WHEN 'submetida' THEN 3
                 WHEN 'ganha' THEN 4
                 WHEN 'perdida' THEN 5
                 ELSE 6
               END,
               p.position ASC,
               p.updated_at DESC`,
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

const sectionsSchema = z
  .record(z.string().min(1).max(80), z.string().max(8_000_000))
  .refine((sections) => Object.keys(sections).length <= 40, { message: "Demasiados documentos." });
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
    return reply.code(400).send({ error: "invalid", message: parsed.error.issues[0]?.message || "Corpo inválido." });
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
    await client.query(
      `UPDATE proposals SET position = position + 1 WHERE company_id = $1 AND status = 'rascunho'`,
      [user.companyId],
    );
    const { DEFAULT_CHECKLIST } = await import("./proposal-checklist.js");
    const created = await client.query<{ id: string }>(
      `INSERT INTO proposals (company_id, tender_id, author_id, title, status, position, checklist)
       VALUES ($1, $2, $3, $4, 'rascunho', 0, $5::jsonb)
       RETURNING id`,
      [
        user.companyId,
        parsed.data.tenderId,
        user.id,
        parsed.data.title ?? `Proposta — ${tender.rows[0].title}`,
        JSON.stringify(DEFAULT_CHECKLIST),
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
  status: z.enum(["rascunho", "em-revisao", "submetida", "ganha", "perdida"]).optional(),
  position: z.number().int().min(0).max(10000).optional(),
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
    if (parsed.data.title) {
      await client.query(`UPDATE proposals SET title = $2 WHERE id = $1 AND company_id = $3`, [
        id,
        parsed.data.title,
        user.companyId,
      ]);
    }
    if (parsed.data.status !== undefined || parsed.data.position !== undefined) {
      const placed = await placeProposal(client, user.companyId, id, {
        status: parsed.data.status,
        position: parsed.data.position,
      });
      if (!placed) {
        await client.query("ROLLBACK");
        return reply.code(400).send({ error: "invalid", message: "Não foi possível guardar a ordem da proposta." });
      }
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
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const existing = await client.query<{ status: string }>(
      `SELECT status FROM proposals WHERE id = $1 AND company_id = $2 FOR UPDATE`,
      [id, user.companyId],
    );
    if (!existing.rows[0]) {
      await client.query("ROLLBACK");
      return reply.code(404).send({ error: "not_found" });
    }
    await client.query(`DELETE FROM proposals WHERE id = $1 AND company_id = $2`, [id, user.companyId]);
    await reindexStage(client, user.companyId, existing.rows[0].status);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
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
await ensureBootstrapAdmin();
app.log.info({ registrationEnabled: registrationEnabled() }, "auth");
await app.listen({ port, host: "0.0.0.0" });

export type { FastifyRequest };
