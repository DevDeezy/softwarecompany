import { randomBytes } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { requireUser } from "./auth.js";
import { pool, type AuthUser } from "./db.js";
import { hashPassword } from "./passwords.js";
import {
  VAULT_TYPE_GROUP,
  VAULT_TYPE_LABEL,
  VAULT_TYPES,
  VAULT_VALIDITY_LABEL,
  isVaultType,
  vaultValidity,
  type VaultType,
} from "./vault-status.js";

const GROUPS = ["alvara", "seguros", "fiscal", "qualidade", "seguranca", "outro"] as const;

export function deadlineBucket(
  days: number,
  prefs: { days14: boolean; days7: boolean; hours72: boolean; hours24: boolean },
) {
  if (days < 0) return null;
  if (days <= 1 && prefs.hours24) return "24 horas";
  if (days <= 3 && prefs.hours72) return "72 horas";
  if (days <= 7 && prefs.days7) return "7 dias";
  if (days <= 14 && prefs.days14) return "14 dias";
  return null;
}

function dayCount(value: unknown) {
  if (!value) return null;
  const text = String(value).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const today = new Date().toISOString().slice(0, 10);
  const end = Date.parse(`${text}T00:00:00Z`);
  const start = Date.parse(`${today}T00:00:00Z`);
  return Math.round((end - start) / 86_400_000);
}

export function registerWorkspaceRoutes(app: FastifyInstance) {
  app.get("/api/v1/company", { preHandler: requireUser }, async (request) => {
    return loadCompany(request.authUser!);
  });

  app.patch("/api/v1/company", { preHandler: requireUser }, async (request, reply) => {
    const user = request.authUser!;
    if (user.role !== "admin") {
      return reply.code(403).send({ error: "role", message: "Só um administrador altera a empresa." });
    }
    const parsed = companyBody.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid", message: "Dados da empresa inválidos." });
    const body = parsed.data;
    try {
      await pool.query(
        `UPDATE companies SET
           name = COALESCE($2, name),
           short_name = COALESCE($3, short_name),
           nipc = COALESCE($4, nipc),
           address = COALESCE($5, address),
           alvara_number = COALESCE($6, alvara_number),
           cae = COALESCE($7, cae),
           email = COALESCE($8, email),
           phone = COALESCE($9, phone),
           updated_at = now()
         WHERE id = $1`,
        [
          user.companyId,
          body.name ?? null,
          body.shortName ?? null,
          body.nipc ?? null,
          body.address ?? null,
          body.alvaraNumber ?? null,
          body.cae ?? null,
          body.email ?? null,
          body.phone ?? null,
        ],
      );
    } catch (error) {
      if (isUnique(error)) {
        return reply.code(409).send({ error: "conflict", message: "Já existe uma empresa com este NIPC." });
      }
      throw error;
    }
    return loadCompany(user);
  });

  app.post("/api/v1/company/qualifications", { preHandler: requireUser }, async (request, reply) => {
    const user = request.authUser!;
    if (user.role === "colaborador") {
      return reply.code(403).send({ error: "role", message: "O colaborador não altera o alvará." });
    }
    const parsed = qualificationBody.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid", message: "Habilitação inválida." });
    const known = await pool.query(`SELECT 1 FROM alvara_subcategories WHERE id = $1`, [
      parsed.data.subcategoryId,
    ]);
    if (!known.rows[0]) {
      return reply.code(400).send({ error: "invalid", message: "Subcategoria de alvará desconhecida." });
    }
    await pool.query(
      `INSERT INTO company_qualifications (company_id, subcategory_id, classe)
       VALUES ($1, $2, $3)
       ON CONFLICT (company_id, subcategory_id) DO UPDATE SET classe = EXCLUDED.classe`,
      [user.companyId, parsed.data.subcategoryId, parsed.data.classe],
    );
    return loadCompany(user);
  });

  app.delete("/api/v1/company/qualifications/:id", { preHandler: requireUser }, async (request, reply) => {
    const user = request.authUser!;
    if (user.role === "colaborador") {
      return reply.code(403).send({ error: "role", message: "O colaborador não altera o alvará." });
    }
    const { id } = request.params as { id: string };
    await pool.query(
      `DELETE FROM company_qualifications WHERE company_id = $1 AND subcategory_id = $2`,
      [user.companyId, id],
    );
    return reply.code(204).send();
  });

  app.post("/api/v1/users", { preHandler: requireUser }, async (request, reply) => {
    const user = request.authUser!;
    if (user.role !== "admin") {
      return reply.code(403).send({ error: "role", message: "Só um administrador cria lugares." });
    }
    const parsed = memberBody.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "invalid", message: "Indique nome, email, papel e uma palavra-passe com pelo menos 10 caracteres." });
    }
    try {
      await pool.query(
        `INSERT INTO users (company_id, email, name, role, job_title, password_hash, persona)
         VALUES ($1, $2, $3, $4, $5, $6, false)`,
        [
          user.companyId,
          parsed.data.email,
          parsed.data.name,
          parsed.data.role,
          parsed.data.jobTitle ?? null,
          await hashPassword(parsed.data.password),
        ],
      );
    } catch (error) {
      if (isUnique(error)) {
        return reply.code(409).send({ error: "conflict", message: "Já existe uma conta com este email." });
      }
      throw error;
    }
    return reply.code(201).send(await loadCompany(user));
  });

  app.get("/api/v1/dashboard", { preHandler: requireUser }, async (request) => {
    const user = request.authUser!;
    const [counts, openRows, soonRows, docs, activity] = await Promise.all([
      pool.query<{ open: string; soon: string; proposals: string }>(
        `SELECT
           (SELECT count(*) FROM tenders WHERE deadline IS NULL OR deadline >= CURRENT_DATE)::text AS open,
           (SELECT count(*) FROM tenders WHERE deadline >= CURRENT_DATE AND deadline <= CURRENT_DATE + 14)::text AS soon,
           (SELECT count(*) FROM proposals WHERE company_id = $1 AND status IN ('rascunho', 'em-revisao', 'submetida'))::text AS proposals`,
        [user.companyId],
      ),
      pool.query(
        `SELECT id::text, title, contracting_authority_name AS entity, district,
                estimated_value AS "estimatedValue", deadline::text
           FROM tenders
          WHERE deadline IS NULL OR deadline >= CURRENT_DATE
          ORDER BY deadline ASC NULLS LAST
          LIMIT 5`,
      ),
      pool.query(
        `SELECT id::text, title, contracting_authority_name AS entity, deadline::text
           FROM tenders
          WHERE deadline >= CURRENT_DATE AND deadline <= CURRENT_DATE + 14
          ORDER BY deadline ASC
          LIMIT 5`,
      ),
      pool.query(
        `SELECT id::text, name, issuer, expires_at::text AS "expiresAt", indefinite
           FROM vault_documents
          WHERE company_id = $1
          ORDER BY expires_at ASC NULLS LAST`,
        [user.companyId],
      ),
      pool.query(
        `SELECT p.id::text, p.title, p.status, p.updated_at AS "updatedAt", u.name AS author
           FROM proposals p
           LEFT JOIN users u ON u.id = p.author_id
          WHERE p.company_id = $1
          ORDER BY p.updated_at DESC
          LIMIT 6`,
        [user.companyId],
      ),
    ]);
    const documents = docs.rows as { expiresAt: string | null; indefinite: boolean }[];
    const expiring = documents.filter((doc) => {
      const days = dayCount(doc.expiresAt);
      return !doc.indefinite && days != null && days >= 0 && days <= 30;
    }).length;
    const expired = documents.filter((doc) => {
      const days = dayCount(doc.expiresAt);
      return !doc.indefinite && days != null && days < 0;
    }).length;
    return {
      openTenders: Number(counts.rows[0]?.open ?? 0),
      soonTenders: Number(counts.rows[0]?.soon ?? 0),
      activeProposals: Number(counts.rows[0]?.proposals ?? 0),
      expiringDocuments: expiring,
      expiredDocuments: expired,
      validDocuments: documents.length - expiring - expired,
      open: openRows.rows,
      soon: soonRows.rows,
      documents: docs.rows,
      activity: activity.rows,
    };
  });

  app.get("/api/v1/alerts", { preHandler: requireUser }, async (request) => {
    const user = request.authUser!;
    const [prefs, rules, tenders, documents, reads] = await Promise.all([
      reminderRow(user.companyId),
      pool.query(
        `SELECT id::text, name, subcategory_ids AS "subcategoryIds", districts,
                min_class AS "minClass", max_class AS "maxClass", min_value AS "minValue", active
           FROM alert_rules
          WHERE company_id = $1 AND account_id IS NULL
          ORDER BY updated_at DESC`,
        [user.companyId],
      ),
      pool.query(
        `SELECT t.id::text, t.title, t.contracting_authority_name AS entity, t.district,
                t.estimated_value AS "estimatedValue", t.deadline::text AS deadline,
                COALESCE(array_agg(ar.subcategory_id) FILTER (WHERE ar.subcategory_id IS NOT NULL), '{}') AS subs,
                COALESCE(array_agg(ar.classe) FILTER (WHERE ar.tender_id IS NOT NULL), '{}') AS classes
           FROM tenders t
           LEFT JOIN tender_alvara_requirements ar ON ar.tender_id = t.id
          WHERE t.deadline IS NULL OR t.deadline >= CURRENT_DATE - 1
          GROUP BY t.id
          ORDER BY t.deadline ASC NULLS LAST
          LIMIT 400`,
      ),
      pool.query(
        `SELECT id::text, name, expires_at::text AS "expiresAt", indefinite
           FROM vault_documents WHERE company_id = $1`,
        [user.companyId],
      ),
      pool.query<{ alert_key: string }>(`SELECT alert_key FROM alert_reads WHERE user_id = $1`, [user.id]),
    ]);
    const read = new Set(reads.rows.map((row) => row.alert_key));
    const extra = await personalAlerts(user.id);
    const data = [...buildAlerts(prefs, rules.rows, tenders.rows, documents.rows), ...extra].map((alert) => ({
      ...alert,
      read: read.has(alert.id),
    }));
    return { data, unread: data.filter((alert) => !alert.read).length, reminders: prefs, rules: rules.rows };
  });

  app.post("/api/v1/alerts/read", { preHandler: requireUser }, async (request, reply) => {
    const parsed = z.object({ keys: z.array(z.string().min(1).max(200)).max(100) }).safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid" });
    for (const key of parsed.data.keys) {
      await pool.query(
        `INSERT INTO alert_reads (user_id, alert_key) VALUES ($1, $2)
         ON CONFLICT (user_id, alert_key) DO NOTHING`,
        [request.authUser!.id, key],
      );
    }
    return { ok: true };
  });

  app.get("/api/v1/reminders", { preHandler: requireUser }, async (request) => {
    return { reminders: await reminderRow(request.authUser!.companyId) };
  });

  app.put("/api/v1/reminders", { preHandler: requireUser }, async (request, reply) => {
    const user = request.authUser!;
    if (user.role === "colaborador") {
      return reply.code(403).send({ error: "role", message: "O colaborador não altera os lembretes." });
    }
    const parsed = reminderBody.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid" });
    await pool.query(
      `INSERT INTO reminder_prefs (company_id, days_14, days_7, hours_72, hours_24)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (company_id) DO UPDATE SET
         days_14 = EXCLUDED.days_14,
         days_7 = EXCLUDED.days_7,
         hours_72 = EXCLUDED.hours_72,
         hours_24 = EXCLUDED.hours_24,
         updated_at = now()`,
      [user.companyId, parsed.data.days14, parsed.data.days7, parsed.data.hours72, parsed.data.hours24],
    );
    return { reminders: parsed.data };
  });

  app.post("/api/v1/company-rules", { preHandler: requireUser }, async (request, reply) => {
    const user = request.authUser!;
    if (user.role === "colaborador" || user.plan === "core") {
      return reply.code(403).send({ error: "plan", message: "As regras por alvará estão no plano Plus, para gestor ou administrador." });
    }
    const parsed = ruleBody.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid", message: "Regra inválida." });
    const created = await pool.query(
      `INSERT INTO alert_rules (
         company_id, name, subcategory_ids, min_class, max_class, districts, min_value, active
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id`,
      [
        user.companyId,
        parsed.data.name,
        parsed.data.subcategoryIds,
        parsed.data.minClass,
        parsed.data.maxClass,
        parsed.data.districts,
        parsed.data.minValue,
        parsed.data.active,
      ],
    );
    return reply.code(201).send({ id: created.rows[0].id });
  });

  app.patch("/api/v1/company-rules/:id", { preHandler: requireUser }, async (request, reply) => {
    const user = request.authUser!;
    if (user.role === "colaborador" || user.plan === "core") {
      return reply.code(403).send({ error: "plan", message: "As regras por alvará estão no plano Plus." });
    }
    const parsed = ruleBody.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid", message: "Regra inválida." });
    const { id } = request.params as { id: string };
    const updated = await pool.query(
      `UPDATE alert_rules SET
         name = $3, subcategory_ids = $4, min_class = $5, max_class = $6,
         districts = $7, min_value = $8, active = $9, updated_at = now()
       WHERE id = $1 AND company_id = $2 AND account_id IS NULL`,
      [
        id,
        user.companyId,
        parsed.data.name,
        parsed.data.subcategoryIds,
        parsed.data.minClass,
        parsed.data.maxClass,
        parsed.data.districts,
        parsed.data.minValue,
        parsed.data.active,
      ],
    );
    if (!updated.rowCount) return reply.code(404).send({ error: "not_found", message: "Regra desconhecida." });
    return { ok: true };
  });

  app.delete("/api/v1/company-rules/:id", { preHandler: requireUser }, async (request, reply) => {
    const user = request.authUser!;
    if (user.role === "colaborador") return reply.code(403).send({ error: "role", message: "O colaborador não apaga regras." });
    const { id } = request.params as { id: string };
    const removed = await pool.query(
      `DELETE FROM alert_rules WHERE id = $1 AND company_id = $2 AND account_id IS NULL`,
      [id, user.companyId],
    );
    if (!removed.rowCount) return reply.code(404).send({ error: "not_found", message: "Regra desconhecida." });
    return reply.code(204).send();
  });

  app.get("/api/v1/vault/documents", { preHandler: requireUser }, async (request) => {
    return { data: await listDocuments(request.authUser!.companyId) };
  });

  app.post("/api/v1/vault/documents", { preHandler: requireUser }, async (request, reply) => {
    const user = request.authUser!;
    if (user.role === "colaborador") {
      return reply.code(403).send({ error: "role", message: "O colaborador consulta o cofre, mas não o altera." });
    }
    const parsed = documentBody.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid", message: "Documento inválido." });
    const docType: VaultType = parsed.data.docType ?? typeFromGroup(parsed.data.group);
    const group = parsed.data.group ?? VAULT_TYPE_GROUP[docType];
    const created = await pool.query(
      `INSERT INTO vault_documents (
         company_id, name, issuer, reference, doc_group, doc_type, issued_at, expires_at, indefinite, note
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING id`,
      [
        user.companyId,
        parsed.data.name,
        parsed.data.issuer ?? null,
        parsed.data.reference ?? null,
        group,
        docType,
        parsed.data.issuedAt ?? null,
        parsed.data.indefinite ? null : parsed.data.expiresAt ?? null,
        parsed.data.indefinite,
        parsed.data.note ?? null,
      ],
    );
    return reply.code(201).send({ id: created.rows[0].id, data: await listDocuments(user.companyId) });
  });

  app.get("/api/v1/vault/documents/:id/download", { preHandler: requireUser }, async (request, reply) => {
    const user = request.authUser!;
    const { id } = request.params as { id: string };
    const found = await pool.query<{
      name: string;
      issuer: string | null;
      reference: string | null;
      docType: string;
      expiresAt: string | null;
      indefinite: boolean;
      note: string | null;
    }>(
      `SELECT name, issuer, reference, doc_type AS "docType", expires_at::text AS "expiresAt", indefinite, note
         FROM vault_documents WHERE id = $1 AND company_id = $2`,
      [id, user.companyId],
    );
    const document = found.rows[0];
    if (!document) return reply.code(404).send({ error: "not_found", message: "Documento desconhecido." });
    const validity = vaultValidity(document);
    const typeLabel = isVaultType(document.docType) ? VAULT_TYPE_LABEL[document.docType] : document.docType;
    const body = [
      document.name,
      `Tipo: ${typeLabel}`,
      `Estado: ${VAULT_VALIDITY_LABEL[validity]}`,
      document.issuer ? `Emissor: ${document.issuer}` : null,
      document.reference ? `Referência: ${document.reference}` : null,
      document.indefinite ? "Validade: sem prazo" : document.expiresAt ? `Validade: ${document.expiresAt}` : "Validade: sem data",
      document.note ? `Nota: ${document.note}` : null,
    ].filter(Boolean).join("\n");
    const filename = `${document.name.replace(/[^\w.-]+/g, "-").slice(0, 80) || "documento"}.txt`;
    return reply
      .header("content-type", "text/plain; charset=utf-8")
      .header("content-disposition", `attachment; filename="${filename}"`)
      .send(body);
  });

  app.delete("/api/v1/vault/documents/:id", { preHandler: requireUser }, async (request, reply) => {
    const user = request.authUser!;
    if (user.role === "colaborador") return reply.code(403).send({ error: "role", message: "O colaborador não apaga documentos." });
    const { id } = request.params as { id: string };
    const removed = await pool.query(`DELETE FROM vault_documents WHERE id = $1 AND company_id = $2`, [id, user.companyId]);
    if (!removed.rowCount) return reply.code(404).send({ error: "not_found", message: "Documento desconhecido." });
    return reply.code(204).send();
  });

  app.get("/api/v1/subcontractors", { preHandler: requireUser }, async (request) => {
    return { data: await listSubs(request.authUser!.companyId) };
  });

  app.post("/api/v1/subcontractors", { preHandler: requireUser }, async (request, reply) => {
    const user = request.authUser!;
    if (user.plan !== "full" && user.plan !== "enterprise") {
      return reply.code(403).send({ error: "plan", message: "Os subempreiteiros estão no plano Full." });
    }
    if (user.role === "colaborador") return reply.code(403).send({ error: "role", message: "O colaborador não cria subempreiteiros." });
    const parsed = subBody.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid", message: "Indique o nome do subempreiteiro." });
    const created = await pool.query<{ id: string }>(
      `INSERT INTO subcontractors (company_id, name, nipc, specialty, contact_name, email)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [user.companyId, parsed.data.name, parsed.data.nipc ?? null, parsed.data.specialty ?? null, parsed.data.contact ?? null, parsed.data.email ?? null],
    );
    for (const name of parsed.data.documents ?? []) {
      await pool.query(
        `INSERT INTO subcontractor_documents (subcontractor_id, name, missing) VALUES ($1, $2, true)`,
        [created.rows[0].id, name],
      );
    }
    return reply.code(201).send({ data: await listSubs(user.companyId) });
  });

  app.post("/api/v1/subcontractors/:id/request", { preHandler: requireUser }, async (request, reply) => {
    const user = request.authUser!;
    const { id } = request.params as { id: string };
    const owned = await pool.query(`SELECT 1 FROM subcontractors WHERE id = $1 AND company_id = $2`, [id, user.companyId]);
    if (!owned.rows[0]) return reply.code(404).send({ error: "not_found", message: "Subempreiteiro desconhecido." });
    await pool.query(
      `UPDATE subcontractor_documents SET requested_at = now()
        WHERE subcontractor_id = $1 AND (missing OR (expires_at IS NOT NULL AND expires_at < CURRENT_DATE))`,
      [id],
    );
    return {
      message: "Pedido registado nesta conta. O envio por email não está configurado.",
      data: await listSubs(user.companyId),
    };
  });

  app.post("/api/v1/share", { preHandler: requireUser }, async (request, reply) => {
    const user = request.authUser!;
    if (user.plan === "core" || user.role === "colaborador") {
      return reply.code(403).send({ error: "plan", message: "A partilha do dossiê começa no plano Plus, para gestor ou administrador." });
    }
    const token = randomBytes(16).toString("hex");
    await pool.query(`INSERT INTO share_links (company_id, token) VALUES ($1, $2)`, [user.companyId, token]);
    return reply.code(201).send({ token });
  });

  app.get("/api/v1/public/share/:token", async (request, reply) => {
    const { token } = request.params as { token: string };
    const link = await pool.query<{ company_id: string; name: string; nipc: string; address: string | null; alvara_number: string | null }>(
      `SELECT c.id AS company_id, c.name, c.nipc, c.address, c.alvara_number
         FROM share_links s
         JOIN companies c ON c.id = s.company_id
        WHERE s.token = $1`,
      [token],
    );
    if (!link.rows[0]) return reply.code(404).send({ error: "not_found", message: "Esta ligação não existe." });
    const company = link.rows[0];
    const documents = await pool.query(
      `SELECT name, issuer, reference, doc_group AS "group", expires_at::text AS "expiresAt", indefinite
         FROM vault_documents
        WHERE company_id = $1
          AND (indefinite OR expires_at IS NULL OR expires_at >= CURRENT_DATE)
        ORDER BY name`,
      [company.company_id],
    );
    return {
      company: {
        name: company.name,
        nipc: company.nipc,
        address: company.address,
        alvaraNumber: company.alvara_number,
      },
      documents: documents.rows,
    };
  });
}

const companyBody = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  shortName: z.string().trim().min(1).max(80).optional(),
  nipc: z.string().trim().min(3).max(40).optional(),
  address: z.string().trim().max(300).optional(),
  alvaraNumber: z.string().trim().max(40).optional(),
  cae: z.string().trim().max(20).optional(),
  email: z.string().trim().email().optional(),
  phone: z.string().trim().max(40).optional(),
});

const qualificationBody = z.object({
  subcategoryId: z.string().trim().min(1).max(20),
  classe: z.number().int().min(1).max(9),
});

const memberBody = z.object({
  email: z.string().trim().email(),
  name: z.string().trim().min(1).max(120),
  role: z.enum(["admin", "gestor", "colaborador"]),
  jobTitle: z.string().trim().max(120).optional(),
  password: z.string().min(10).max(200),
});

const reminderBody = z.object({
  days14: z.boolean(),
  days7: z.boolean(),
  hours72: z.boolean(),
  hours24: z.boolean(),
});

const ruleBody = z.object({
  name: z.string().trim().min(1).max(160),
  subcategoryIds: z.array(z.string().trim().min(1).max(20)).max(40),
  minClass: z.number().int().min(1).max(9),
  maxClass: z.number().int().min(1).max(9),
  districts: z.array(z.string().trim().min(1).max(80)).max(30),
  minValue: z.number().min(0).max(1_000_000_000_000),
  active: z.boolean(),
}).refine((value) => value.minClass <= value.maxClass, { message: "classe" });

const documentBody = z.object({
  name: z.string().trim().min(1).max(200),
  issuer: z.string().trim().max(200).optional(),
  reference: z.string().trim().max(120).optional(),
  group: z.enum(GROUPS).optional(),
  docType: z.enum(VAULT_TYPES).optional(),
  issuedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  expiresAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  indefinite: z.boolean().default(false),
  note: z.string().trim().max(500).optional(),
});

const subBody = z.object({
  name: z.string().trim().min(1).max(200),
  nipc: z.string().trim().max(40).optional(),
  specialty: z.string().trim().max(160).optional(),
  contact: z.string().trim().max(120).optional(),
  email: z.string().trim().email().optional(),
  documents: z.array(z.string().trim().min(1).max(160)).max(12).optional(),
});

async function loadCompany(user: AuthUser) {
  const [company, qualifications, members, plan] = await Promise.all([
    pool.query(
      `SELECT name, short_name AS "shortName", nipc, address, alvara_number AS "alvaraNumber",
              cae, email, phone
         FROM companies WHERE id = $1`,
      [user.companyId],
    ),
    pool.query(
      `SELECT subcategory_id AS "subcategoryId", classe
         FROM company_qualifications WHERE company_id = $1 ORDER BY subcategory_id`,
      [user.companyId],
    ),
    pool.query(
      `SELECT id::text, name, email, role, job_title AS "jobTitle",
              last_login_at AS "lastLoginAt"
         FROM users
        WHERE company_id = $1 AND password_hash IS NOT NULL
        ORDER BY name`,
      [user.companyId],
    ),
    pool.query(
      `SELECT code, name, price_eur AS price, seats, summary
         FROM plans WHERE code = $1`,
      [user.plan],
    ),
  ]);
  return {
    company: company.rows[0] ?? null,
    qualifications: qualifications.rows,
    members: members.rows,
    plan: plan.rows[0] ?? { code: user.plan, name: user.plan, price: null, seats: null, summary: "" },
  };
}

async function reminderRow(companyId: string) {
  const result = await pool.query(
    `SELECT days_14 AS "days14", days_7 AS "days7", hours_72 AS "hours72", hours_24 AS "hours24"
       FROM reminder_prefs WHERE company_id = $1`,
    [companyId],
  );
  return result.rows[0] ?? { days14: true, days7: true, hours72: true, hours24: true };
}

async function listDocuments(companyId: string) {
  const result = await pool.query<{
    id: string;
    name: string;
    issuer: string | null;
    reference: string | null;
    group: string;
    docType: string;
    issuedAt: string | null;
    expiresAt: string | null;
    indefinite: boolean;
    note: string | null;
  }>(
    `SELECT id::text, name, issuer, reference, doc_group AS "group", doc_type AS "docType",
            issued_at::text AS "issuedAt", expires_at::text AS "expiresAt",
            indefinite, note
       FROM vault_documents
      WHERE company_id = $1
      ORDER BY name`,
    [companyId],
  );
  return result.rows.map((row) => {
    const validity = vaultValidity(row);
    const docType = isVaultType(row.docType) ? row.docType : "outro";
    return {
      ...row,
      docType,
      typeLabel: VAULT_TYPE_LABEL[docType],
      validity,
      validityLabel: VAULT_VALIDITY_LABEL[validity],
    };
  });
}

function typeFromGroup(group: string | undefined): VaultType {
  if (group === "alvara") return "alvara-impic";
  if (group === "seguros") return "seguro";
  if (group === "fiscal") return "financas";
  if (group === "seguranca") return "registo-criminal";
  return "outro";
}

async function listSubs(companyId: string) {
  const subs = await pool.query(
    `SELECT id::text, name, nipc, specialty, contact_name AS contact, email
       FROM subcontractors WHERE company_id = $1 ORDER BY name`,
    [companyId],
  );
  const docs = await pool.query(
    `SELECT d.id::text, d.subcontractor_id::text AS "subcontractorId", d.name,
            d.expires_at::text AS "expiresAt", d.missing, d.requested_at AS "requestedAt"
       FROM subcontractor_documents d
       JOIN subcontractors s ON s.id = d.subcontractor_id
      WHERE s.company_id = $1`,
    [companyId],
  );
  return subs.rows.map((sub) => ({
    ...sub,
    documents: docs.rows.filter((doc) => doc.subcontractorId === sub.id),
  }));
}

type TenderAlertRow = {
  id: string;
  title: string;
  entity: string | null;
  district: string | null;
  estimatedValue: string | number | null;
  deadline: string | null;
  subs: string[];
  classes: Array<number | null>;
};

type RuleRow = {
  id: string;
  name: string;
  subcategoryIds: string[];
  districts: string[];
  minClass: number;
  maxClass: number;
  minValue: string | number;
  active: boolean;
};

export function buildAlerts(
  prefs: { days14: boolean; days7: boolean; hours72: boolean; hours24: boolean },
  rules: RuleRow[],
  tenders: TenderAlertRow[],
  documents: { id: string; name: string; expiresAt: string | null; indefinite: boolean }[],
) {
  const alerts: { id: string; kind: "correspondencia" | "prazo" | "documento"; title: string; body: string; href: string; at: string }[] = [];
  const today = new Date().toISOString();
  for (const rule of rules.filter((item) => item.active)) {
    for (const tender of tenders) {
      if (!ruleMatches(rule, tender)) continue;
      alerts.push({
        id: `match:${rule.id}:${tender.id}`,
        kind: "correspondencia",
        title: tender.title,
        body: `${rule.name}. ${tender.entity ?? "Entidade por indicar"}${tender.district ? ` · ${tender.district}` : ""}.`,
        href: `/concursos/ver/?id=${encodeURIComponent(tender.id)}`,
        at: today,
      });
      if (alerts.filter((item) => item.kind === "correspondencia").length >= 20) break;
    }
  }
  for (const tender of tenders) {
    const days = dayCount(tender.deadline);
    if (days == null) continue;
    const bucket = deadlineBucket(days, prefs);
    if (!bucket) continue;
    alerts.push({
      id: `prazo:${tender.id}:${bucket}`,
      kind: "prazo",
      title: tender.title,
      body: `${tender.entity ?? "Entidade por indicar"}. Prazo em ${days} dia${days === 1 ? "" : "s"} (${bucket}).`,
      href: `/concursos/ver/?id=${encodeURIComponent(tender.id)}`,
      at: today,
    });
    if (alerts.filter((item) => item.kind === "prazo").length >= 20) break;
  }
  for (const document of documents) {
    const days = dayCount(document.expiresAt);
    if (document.indefinite || days == null || days > 30) continue;
    alerts.push({
      id: `doc:${document.id}`,
      kind: "documento",
      title: document.name,
      body: days < 0 ? `Expirado há ${Math.abs(days)} dias.` : `A expirar em breve: ${days} dia${days === 1 ? "" : "s"}.`,
      href: "/cofre",
      at: today,
    });
  }
  return alerts;
}

function ruleMatches(rule: RuleRow, tender: TenderAlertRow) {
  const minValue = Number(rule.minValue ?? 0);
  const price = tender.estimatedValue == null ? null : Number(tender.estimatedValue);
  if (minValue > 0 && (price == null || price < minValue)) return false;
  if (rule.districts.length > 0 && (!tender.district || !rule.districts.includes(tender.district))) return false;
  if (rule.subcategoryIds.length === 0) return true;
  return tender.subs.some((sub, index) => {
    if (!rule.subcategoryIds.includes(sub)) return false;
    const classe = tender.classes[index];
    if (classe == null) return true;
    return classe >= rule.minClass && classe <= rule.maxClass;
  });
}

function isUnique(error: unknown) {
  return typeof error === "object" && error !== null && "code" in error && error.code === "23505";
}

function fold(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-PT");
}

async function personalAlerts(userId: string) {
  const today = new Date().toISOString();
  const alerts: { id: string; kind: "correspondencia"; title: string; body: string; href: string; at: string }[] = [];
  const [rules, follows, tenders, contracts] = await Promise.all([
    pool.query<{
      id: string;
      name: string;
      keywords: string;
      cpvPrefixes: string[];
      minValue: string | null;
      maxValue: string | null;
      location: string;
      contractType: string | null;
      procedure: string | null;
      tenderStatus: string | null;
      deadlineTo: string | null;
      alvaraCategory: string | null;
    }>(
      `SELECT id::text, name, keywords, cpv_prefixes AS "cpvPrefixes", min_value AS "minValue", max_value AS "maxValue",
              location, contract_type AS "contractType", procedure, tender_status AS "tenderStatus",
              deadline_to::text AS "deadlineTo", alvara_category AS "alvaraCategory"
         FROM alert_rules
        WHERE account_id = $1 AND active`,
      [userId],
    ),
    pool.query<{ nif: string; name: string }>(`SELECT nif, name FROM followed_entities WHERE user_id = $1`, [userId]),
    pool.query<{
      id: string;
      title: string;
      object: string | null;
      entity: string | null;
      authorityNif: string | null;
      district: string | null;
      municipality: string | null;
      cpvCodes: string[];
      contractTypes: string[];
      procedure: string | null;
      estimatedValue: string | null;
      deadline: string | null;
      alvaraIds: string[];
    }>(
      `SELECT t.id::text, t.title, t.object, t.contracting_authority_name AS entity,
              t.contracting_authority_nif AS "authorityNif", t.district, t.municipality,
              t.cpv_codes AS "cpvCodes", t.contract_types AS "contractTypes", t.procedure_type AS procedure,
              t.estimated_value AS "estimatedValue", t.deadline::text AS deadline,
              COALESCE(array_agg(ar.subcategory_id) FILTER (WHERE ar.subcategory_id IS NOT NULL), '{}') AS "alvaraIds"
         FROM tenders t
         LEFT JOIN tender_alvara_requirements ar ON ar.tender_id = t.id
        WHERE t.deadline IS NULL OR t.deadline >= CURRENT_DATE - 1
        GROUP BY t.id
        ORDER BY t.publication_date DESC NULLS LAST
        LIMIT 400`,
    ),
    pool.query<{ id: string; object: string | null; authorityNif: string | null; winnerNifs: string[] }>(
      `SELECT id::text, object, authority_nif AS "authorityNif", winner_nifs AS "winnerNifs"
         FROM contracts
        WHERE publication_date >= CURRENT_DATE - 30 OR created_at >= now() - interval '30 days'
        ORDER BY publication_date DESC NULLS LAST
        LIMIT 300`,
    ),
  ]);

  for (const rule of rules.rows) {
    for (const tender of tenders.rows) {
      if (!accountRuleMatches(rule, tender)) continue;
      alerts.push({
        id: `rule:${rule.id}:${tender.id}`,
        kind: "correspondencia",
        title: tender.title,
        body: `${rule.name}. ${tender.entity ?? "Entidade por indicar"}.`,
        href: `/concursos/ver/?id=${encodeURIComponent(tender.id)}`,
        at: today,
      });
      if (alerts.filter((item) => item.id.startsWith("rule:")).length >= 20) break;
    }
  }

  for (const follow of follows.rows) {
    for (const tender of tenders.rows) {
      if ((tender.authorityNif ?? "").replace(/\D/g, "") !== follow.nif) continue;
      alerts.push({
        id: `follow-tender:${follow.nif}:${tender.id}`,
        kind: "correspondencia",
        title: tender.title,
        body: `${follow.name} publicou um concurso.`,
        href: `/concursos/ver/?id=${encodeURIComponent(tender.id)}`,
        at: today,
      });
    }
    for (const contract of contracts.rows) {
      const involved =
        (contract.authorityNif ?? "").replace(/\D/g, "") === follow.nif ||
        (contract.winnerNifs ?? []).some((nif) => nif.replace(/\D/g, "") === follow.nif);
      if (!involved) continue;
      alerts.push({
        id: `follow-contract:${follow.nif}:${contract.id}`,
        kind: "correspondencia",
        title: contract.object || "Contrato",
        body: `${follow.name} aparece neste contrato.`,
        href: `/contratos/ver/?id=${encodeURIComponent(contract.id)}`,
        at: today,
      });
    }
  }
  return alerts.slice(0, 40);
}

function accountRuleMatches(
  rule: {
    keywords: string;
    cpvPrefixes: string[];
    minValue: string | null;
    maxValue: string | null;
    location: string;
    contractType: string | null;
    procedure: string | null;
    tenderStatus: string | null;
    deadlineTo: string | null;
    alvaraCategory: string | null;
  },
  tender: {
    title: string;
    object: string | null;
    entity: string | null;
    district: string | null;
    municipality: string | null;
    cpvCodes: string[];
    contractTypes: string[];
    procedure: string | null;
    estimatedValue: string | null;
    deadline: string | null;
    alvaraIds: string[];
  },
) {
  const keywords = rule.keywords.split(/[,;\n]/).map((item) => item.trim().toLocaleLowerCase("pt-PT")).filter(Boolean);
  if (keywords.length > 0) {
    const haystack = `${tender.title} ${tender.object ?? ""}`.toLocaleLowerCase("pt-PT");
    if (!keywords.some((keyword) => haystack.includes(keyword))) return false;
  }
  const prefixes = (rule.cpvPrefixes ?? []).map((item) => item.replace(/\D/g, "")).filter((item) => item.length >= 2);
  if (prefixes.length > 0) {
    const codes = (tender.cpvCodes ?? []).map((code) => code.replace(/\D/g, ""));
    if (!codes.some((code) => prefixes.some((prefix) => code.startsWith(prefix)))) return false;
  }
  const price = tender.estimatedValue == null ? null : Number(tender.estimatedValue);
  const minValue = rule.minValue == null ? null : Number(rule.minValue);
  const maxValue = rule.maxValue == null ? null : Number(rule.maxValue);
  if (minValue != null && minValue > 0 && (price == null || price < minValue)) return false;
  if (maxValue != null && (price == null || price > maxValue)) return false;
  if (rule.location.trim()) {
    const haystack = fold([tender.entity, tender.district, tender.municipality, tender.title, tender.object].filter(Boolean).join(" "));
    if (!haystack.includes(fold(rule.location))) return false;
  }
  if (rule.contractType && !(tender.contractTypes ?? []).includes(rule.contractType)) return false;
  if (rule.procedure && tender.procedure !== rule.procedure) return false;
  if (rule.deadlineTo && (!tender.deadline || tender.deadline > rule.deadlineTo)) return false;
  const today = new Date().toISOString().slice(0, 10);
  if (rule.tenderStatus === "open" && tender.deadline && tender.deadline < today) return false;
  if (rule.tenderStatus === "closed" && (!tender.deadline || tender.deadline >= today)) return false;
  if (rule.alvaraCategory) {
    const ids = tender.alvaraIds ?? [];
    if (!ids.some((id) => id === rule.alvaraCategory || id.startsWith(`${rule.alvaraCategory}.`))) return false;
  }
  return true;
}
