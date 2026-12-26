import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { requireUser } from "./auth.js";
import { pool } from "./db.js";
import { tenderAlertEmail, testAlertEmail, vaultAlertEmail } from "./email-templates.js";
import { tenderMatchesRule } from "./alert-match.js";
import { isVaultType, VAULT_TYPE_LABEL, vaultValidity } from "./vault-status.js";
import { isEmailConfigured, mailConfig, sendMail, unconfiguredMailMessage } from "./mail.js";

const emailSchema = z.string().trim().email().max(200);

const settingsBody = z.object({
  enabled: z.boolean(),
  recipientEmail: z.union([emailSchema, z.literal(""), z.null()]).optional(),
});

const testBody = z.object({
  recipientEmail: emailSchema.optional(),
});

export function registerEmailAlertRoutes(app: FastifyInstance) {
  app.get("/api/v1/alerts/email-settings", { preHandler: requireUser }, async (request) => {
    return emailSettings(request.authUser!.companyId, request.authUser!.email);
  });

  app.put("/api/v1/alerts/email-settings", { preHandler: requireUser }, async (request, reply) => {
    const parsed = settingsBody.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "invalid", message: "Indique um email de destino válido." });
    }
    const user = request.authUser!;
    const recipient = parsed.data.recipientEmail === undefined || parsed.data.recipientEmail === "" || parsed.data.recipientEmail == null
      ? user.email
      : parsed.data.recipientEmail;
    if (parsed.data.enabled && !emailSchema.safeParse(recipient).success) {
      return reply.code(400).send({ error: "invalid", message: "Indique um email de destino válido." });
    }
    await pool.query(
      `INSERT INTO company_email_alert_settings (company_id, enabled, recipient_email, updated_at)
       VALUES ($1, $2, $3, now())
       ON CONFLICT (company_id) DO UPDATE SET
         enabled = EXCLUDED.enabled,
         recipient_email = EXCLUDED.recipient_email,
         updated_at = now()`,
      [user.companyId, parsed.data.enabled, recipient],
    );
    return emailSettings(user.companyId, user.email);
  });

  app.post("/api/v1/alerts/email-test", { preHandler: requireUser }, async (request, reply) => {
    if (!isEmailConfigured()) {
      return reply.code(503).send({ error: "unconfigured", message: unconfiguredMailMessage() });
    }
    const parsed = testBody.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.code(400).send({ error: "invalid", message: "Indique um email de destino válido." });
    }
    const settings = await emailSettings(request.authUser!.companyId, request.authUser!.email);
    const recipient = parsed.data.recipientEmail || settings.recipientEmail;
    const mail = testAlertEmail();
    try {
      await sendMail({ to: recipient, ...mail });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Não foi possível enviar o email de teste.";
      return reply.code(502).send({ error: "delivery", message });
    }
    await recordDelivery(request.authUser!.companyId, `test:${Date.now()}`, recipient, mail.subject, "sent", null);
    return { sent: true, recipientEmail: recipient };
  });

  app.post("/api/v1/alerts/email-dispatch", { preHandler: requireUser }, async (request, reply) => {
    if (!isEmailConfigured()) {
      return reply.code(503).send({ error: "unconfigured", message: unconfiguredMailMessage() });
    }
    return dispatchCompanyEmailAlerts(request.authUser!.companyId);
  });
}

async function emailSettings(companyId: string, fallbackEmail: string) {
  const config = mailConfig();
  const saved = await pool.query<{ enabled: boolean; recipientEmail: string | null }>(
    `SELECT enabled, recipient_email AS "recipientEmail"
       FROM company_email_alert_settings WHERE company_id = $1`,
    [companyId],
  );
  const deliveries = await pool.query(
    `SELECT id::text, alert_key AS "alertKey", recipient_email AS "recipientEmail", subject,
            status, error_message AS "errorMessage", sent_at AS "sentAt"
       FROM alert_email_deliveries
      WHERE company_id = $1
      ORDER BY sent_at DESC
      LIMIT 8`,
    [companyId],
  );
  return {
    configured: config.configured,
    provider: config.provider,
    enabled: Boolean(saved.rows[0]?.enabled),
    recipientEmail: saved.rows[0]?.recipientEmail || fallbackEmail,
    lastDeliveries: deliveries.rows,
  };
}

async function recordDelivery(
  companyId: string,
  alertKey: string,
  recipient: string,
  subject: string,
  status: "sent" | "failed",
  error: string | null,
) {
  await pool.query(
    `INSERT INTO alert_email_deliveries (company_id, alert_key, recipient_email, subject, status, error_message, sent_at)
     VALUES ($1, $2, $3, $4, $5, $6, now())
     ON CONFLICT (company_id, alert_key) DO UPDATE SET
       recipient_email = EXCLUDED.recipient_email,
       subject = EXCLUDED.subject,
       status = EXCLUDED.status,
       error_message = EXCLUDED.error_message,
       sent_at = now()
     WHERE alert_email_deliveries.status <> 'sent'`,
    [companyId, alertKey, recipient, subject, status, error],
  );
}

export async function dispatchCompanyEmailAlerts(companyId: string) {
  const settings = await pool.query<{ enabled: boolean; recipientEmail: string | null }>(
    `SELECT enabled, recipient_email AS "recipientEmail"
       FROM company_email_alert_settings WHERE company_id = $1`,
    [companyId],
  );
  const recipient = settings.rows[0]?.recipientEmail?.trim() || "";
  if (!settings.rows[0]?.enabled || !recipient) return { sentCount: 0, skippedCount: 0 };

  let sentCount = 0;
  let skippedCount = 0;
  const rules = await pool.query<{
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
    `SELECT id::text, name, keywords, cpv_prefixes AS "cpvPrefixes",
            min_value AS "minValue", max_value AS "maxValue", location,
            contract_type AS "contractType", procedure, tender_status AS "tenderStatus",
            deadline_to::text AS "deadlineTo", alvara_category AS "alvaraCategory"
       FROM alert_rules
      WHERE company_id = $1 AND active`,
    [companyId],
  );
  const tenders = await pool.query<{
    id: string;
    title: string;
    object: string | null;
    entity: string | null;
    cpvCodes: string[];
    estimatedValue: string | null;
    deadline: string | null;
    district: string | null;
    municipality: string | null;
    contractTypes: string[];
    procedure: string | null;
    alvaraIds: string[];
  }>(
    `SELECT t.id::text, t.title, t.object, t.contracting_authority_name AS entity,
            t.cpv_codes AS "cpvCodes", t.estimated_value AS "estimatedValue",
            to_char(t.deadline, 'YYYY-MM-DD') AS deadline, t.district, t.municipality,
            t.contract_types AS "contractTypes", t.procedure_type AS procedure,
            COALESCE(array_agg(ar.subcategory_id) FILTER (WHERE ar.subcategory_id IS NOT NULL), '{}') AS "alvaraIds"
       FROM tenders t
       LEFT JOIN tender_alvara_requirements ar ON ar.tender_id = t.id
      WHERE t.created_at >= now() - interval '14 days'
         OR t.publication_date >= CURRENT_DATE - 14
      GROUP BY t.id
      ORDER BY t.created_at DESC
      LIMIT 500`,
  );

  for (const rule of rules.rows) {
    for (const tender of tenders.rows) {
      const fits = tenderMatchesRule(
        {
          title: tender.title,
          object: tender.object,
          cpvCodes: tender.cpvCodes ?? [],
          estimatedValue: tender.estimatedValue == null ? null : Number(tender.estimatedValue),
          authorityName: tender.entity,
          district: tender.district,
          municipality: tender.municipality,
          contractTypes: tender.contractTypes ?? [],
          procedure: tender.procedure,
          deadline: tender.deadline,
          alvaraIds: tender.alvaraIds ?? [],
        },
        {
          keywords: rule.keywords,
          cpvPrefixes: rule.cpvPrefixes ?? [],
          minValue: rule.minValue == null ? null : Number(rule.minValue),
          maxValue: rule.maxValue == null ? null : Number(rule.maxValue),
          location: rule.location,
          contractType: rule.contractType,
          procedure: rule.procedure,
          tenderStatus: rule.tenderStatus,
          deadlineTo: rule.deadlineTo,
          alvaraCategory: rule.alvaraCategory,
        },
      );
      if (!fits) continue;
      const alertKey = `tender:${rule.id}:${tender.id}`;
      const already = await alreadySent(companyId, alertKey);
      if (already) {
        skippedCount += 1;
        continue;
      }
      const mail = tenderAlertEmail({
        title: tender.title,
        authority: tender.entity,
        price: tender.estimatedValue == null ? null : Number(tender.estimatedValue),
        deadline: tender.deadline,
        ruleName: rule.name,
        tenderId: tender.id,
      });
      const result = await deliver(companyId, alertKey, recipient, mail);
      if (result) sentCount += 1;
    }
  }

  const documents = await pool.query<{ id: string; name: string; docType: string; expiresAt: string | null; indefinite: boolean }>(
    `SELECT id::text, name, doc_type AS "docType", expires_at::text AS "expiresAt", indefinite
       FROM vault_documents
      WHERE company_id = $1 AND indefinite = false AND expires_at IS NOT NULL`,
    [companyId],
  );
  for (const document of documents.rows) {
    const validity = vaultValidity(document);
    if (validity === "valido") continue;
    const alertKey = `vault:${document.id}:${document.expiresAt?.slice(0, 10)}:${validity}`;
    if (await alreadySent(companyId, alertKey)) {
      skippedCount += 1;
      continue;
    }
    const mail = vaultAlertEmail({
      name: document.name,
      docType: isVaultType(document.docType) ? VAULT_TYPE_LABEL[document.docType] : document.docType,
      expiresAt: document.expiresAt?.slice(0, 10) ?? "",
      expired: validity === "expirado",
    });
    const result = await deliver(companyId, alertKey, recipient, mail);
    if (result) sentCount += 1;
  }

  return { sentCount, skippedCount };
}

async function alreadySent(companyId: string, alertKey: string) {
  const found = await pool.query(
    `SELECT 1 FROM alert_email_deliveries WHERE company_id = $1 AND alert_key = $2 AND status = 'sent'`,
    [companyId, alertKey],
  );
  return Boolean(found.rows[0]);
}

async function deliver(
  companyId: string,
  alertKey: string,
  recipient: string,
  mail: { subject: string; text: string; html: string },
) {
  try {
    await sendMail({ to: recipient, ...mail });
    await recordDelivery(companyId, alertKey, recipient, mail.subject, "sent", null);
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Falha no envio.";
    await recordDelivery(companyId, alertKey, recipient, mail.subject, "failed", message);
    return false;
  }
}
