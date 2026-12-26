import { tenderMatchesRule } from "./alert-match.js";
import { frontendUrl, isEmailConfigured, sendMail } from "./mail.js";
import { pool } from "./store.js";

function escapeHtml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function money(value: number | null) {
  if (value == null) return "Preço base por indicar";
  return new Intl.NumberFormat("pt-PT", { style: "currency", currency: "EUR" }).format(value);
}

export async function notifyEmailAlerts() {
  if (!isEmailConfigured()) {
    console.log(JSON.stringify({ event: "email-alerts-skipped", reason: "RESEND_API_KEY ou SMTP_HOST em falta." }));
    return { sent: 0, skipped: 0 };
  }
  const companies = await pool.query<{ companyId: string; recipient: string }>(
    `SELECT company_id::text AS "companyId", recipient_email AS recipient
       FROM company_email_alert_settings
      WHERE enabled AND recipient_email IS NOT NULL AND recipient_email <> ''`,
  );
  let sent = 0;
  let skipped = 0;
  for (const company of companies.rows) {
    const result = await dispatchCompany(company.companyId, company.recipient);
    sent += result.sent;
    skipped += result.skipped;
  }
  console.log(JSON.stringify({ event: "email-alerts-done", sent, skipped }));
  return { sent, skipped };
}

async function dispatchCompany(companyId: string, recipient: string) {
  let sent = 0;
  let skipped = 0;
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
    `SELECT id::text, name, keywords, cpv_prefixes AS "cpvPrefixes", min_value AS "minValue", max_value AS "maxValue",
            location, contract_type AS "contractType", procedure, tender_status AS "tenderStatus",
            deadline_to::text AS "deadlineTo", alvara_category AS "alvaraCategory"
       FROM alert_rules WHERE company_id = $1 AND active`,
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
    `SELECT t.id::text, t.title, t.object, t.contracting_authority_name AS entity, t.cpv_codes AS "cpvCodes",
            t.estimated_value AS "estimatedValue", to_char(t.deadline, 'YYYY-MM-DD') AS deadline,
            t.district, t.municipality, t.contract_types AS "contractTypes", t.procedure_type AS procedure,
            COALESCE(array_agg(ar.subcategory_id) FILTER (WHERE ar.subcategory_id IS NOT NULL), '{}') AS "alvaraIds"
       FROM tenders t
       LEFT JOIN tender_alvara_requirements ar ON ar.tender_id = t.id
      WHERE t.created_at >= now() - interval '14 days' OR t.publication_date >= CURRENT_DATE - 14
      GROUP BY t.id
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
      if (await alreadySent(companyId, alertKey)) {
        skipped += 1;
        continue;
      }
      const link = `${frontendUrl()}/concursos/ver/?id=${encodeURIComponent(tender.id)}`;
      const subject = "Pórtico — Novos concursos que correspondem às suas regras";
      const text = [tender.title, `Entidade: ${tender.entity || "por indicar"}`, `Preço base: ${money(tender.estimatedValue == null ? null : Number(tender.estimatedValue))}`, `Prazo: ${tender.deadline || "por indicar"}`, `Regra: ${rule.name}`, link].join("\n");
      const html = `<p><strong>${escapeHtml(tender.title)}</strong></p><p>Entidade: ${escapeHtml(tender.entity || "por indicar")}<br>Regra: ${escapeHtml(rule.name)}</p><p><a href="${escapeHtml(link)}">Abrir o concurso</a></p>`;
      if (await deliver(companyId, alertKey, recipient, subject, text, html)) sent += 1;
    }
  }

  const documents = await pool.query<{ id: string; name: string; docType: string; expiresAt: string }>(
    `SELECT id::text, name, doc_type AS "docType", expires_at::text AS "expiresAt"
       FROM vault_documents
      WHERE company_id = $1 AND indefinite = false AND expires_at IS NOT NULL
        AND expires_at <= CURRENT_DATE + 30`,
    [companyId],
  );
  for (const document of documents.rows) {
    const expired = document.expiresAt.slice(0, 10) < new Date().toISOString().slice(0, 10);
    const alertKey = `vault:${document.id}:${document.expiresAt.slice(0, 10)}:${expired ? "expirado" : "a-expirar"}`;
    if (await alreadySent(companyId, alertKey)) {
      skipped += 1;
      continue;
    }
    const subject = expired ? "Pórtico — Documentos do Cofre expirados" : "Pórtico — Documentos do Cofre a expirar";
    const link = `${frontendUrl()}/cofre/`;
    const text = `${document.name} (${document.docType}) · validade ${document.expiresAt.slice(0, 10)}\n${link}`;
    const html = `<p>${escapeHtml(document.name)} · validade ${escapeHtml(document.expiresAt.slice(0, 10))}</p><p><a href="${escapeHtml(link)}">Abrir o Cofre</a></p>`;
    if (await deliver(companyId, alertKey, recipient, subject, text, html)) sent += 1;
  }
  return { sent, skipped };
}

async function alreadySent(companyId: string, alertKey: string) {
  const found = await pool.query(
    `SELECT 1 FROM alert_email_deliveries WHERE company_id = $1 AND alert_key = $2 AND status = 'sent'`,
    [companyId, alertKey],
  );
  return Boolean(found.rows[0]);
}

async function deliver(companyId: string, alertKey: string, recipient: string, subject: string, text: string, html: string) {
  try {
    await sendMail({ to: recipient, subject, text, html });
    await pool.query(
      `INSERT INTO alert_email_deliveries (company_id, alert_key, recipient_email, subject, status, sent_at)
       VALUES ($1, $2, $3, $4, 'sent', now())
       ON CONFLICT (company_id, alert_key) DO UPDATE SET status = 'sent', error_message = NULL, sent_at = now()
       WHERE alert_email_deliveries.status <> 'sent'`,
      [companyId, alertKey, recipient, subject],
    );
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Falha no envio.";
    await pool.query(
      `INSERT INTO alert_email_deliveries (company_id, alert_key, recipient_email, subject, status, error_message, sent_at)
       VALUES ($1, $2, $3, $4, 'failed', $5, now())
       ON CONFLICT (company_id, alert_key) DO UPDATE SET status = 'failed', error_message = EXCLUDED.error_message, sent_at = now()
       WHERE alert_email_deliveries.status <> 'sent'`,
      [companyId, alertKey, recipient, subject, message],
    );
    return false;
  }
}
