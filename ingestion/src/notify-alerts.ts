import { formatAlertMessage, tenderMatchesRule } from "./alert-match.js";
import { pool } from "./store.js";

type FetchLike = typeof fetch;

type RuleRow = {
  id: string;
  keywords: string;
  cpvPrefixes: string[];
  minValue: string | null;
  maxValue: string | null;
  phone: string;
};

type TenderRow = {
  id: string;
  title: string;
  object: string | null;
  entity: string | null;
  cpvCodes: string[];
  estimatedValue: string | null;
  deadline: string | null;
  sourceUrl: string | null;
};

function publicAppUrl() {
  return (process.env.PUBLIC_APP_URL?.trim() || "https://www.diogomendes.me/softwarecompany/platform").replace(/\/$/, "");
}

function whatsAppConfig() {
  const token = process.env.WHATSAPP_ACCESS_TOKEN?.trim() ?? "";
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim() ?? "";
  return {
    configured: Boolean(token && phoneNumberId),
    token,
    phoneNumberId,
    version: process.env.WHATSAPP_API_VERSION?.trim() || "v21.0",
    templateName: process.env.WHATSAPP_TEMPLATE_NAME?.trim() || null,
  };
}

async function deliver(phone: string, body: string, fetchImpl: FetchLike) {
  const config = whatsAppConfig();
  if (!config.configured) {
    return { ok: false, error: "WHATSAPP_ACCESS_TOKEN ou WHATSAPP_PHONE_NUMBER_ID em falta." };
  }
  const to = phone.replace(/^\+/, "");
  const payload = config.templateName
    ? {
        messaging_product: "whatsapp",
        to,
        type: "template",
        template: {
          name: config.templateName,
          language: { code: "pt_PT" },
          components: [{ type: "body", parameters: [{ type: "text", text: body.slice(0, 900) }] }],
        },
      }
    : { messaging_product: "whatsapp", to, type: "text", text: { body } };
  const response = await fetchImpl(
    `https://graph.facebook.com/${config.version}/${config.phoneNumberId}/messages`,
    {
      method: "POST",
      headers: { authorization: `Bearer ${config.token}`, "content-type": "application/json" },
      body: JSON.stringify(payload),
    },
  );
  if (!response.ok) {
    return { ok: false, error: `Meta HTTP ${response.status}: ${(await response.text()).slice(0, 300)}` };
  }
  return { ok: true, error: null };
}

export async function notifyAlerts(fetchImpl: FetchLike = fetch) {
  const config = whatsAppConfig();
  if (!config.configured) {
    console.log(JSON.stringify({
      event: "alerts-skipped",
      reason: "WhatsApp não configurado. Defina WHATSAPP_ACCESS_TOKEN e WHATSAPP_PHONE_NUMBER_ID.",
    }));
    return { matched: 0, sent: 0, failed: 0, skipped: true };
  }
  const rules = await pool.query<RuleRow>(
    `SELECT r.id, r.keywords, r.cpv_prefixes AS "cpvPrefixes",
            r.min_value AS "minValue", r.max_value AS "maxValue",
            u.whatsapp_phone AS phone
       FROM alert_rules r
       JOIN users u ON u.id = r.account_id
      WHERE r.account_id IS NOT NULL
        AND r.active
        AND r.notify_whatsapp
        AND u.whatsapp_enabled
        AND u.whatsapp_phone IS NOT NULL`,
  );
  const tenders = await pool.query<TenderRow>(
    `SELECT id, title, object, contracting_authority_name AS entity,
            cpv_codes AS "cpvCodes", estimated_value AS "estimatedValue",
            to_char(deadline, 'YYYY-MM-DD') AS deadline, source_url AS "sourceUrl"
       FROM tenders
      WHERE created_at >= now() - interval '14 days'
         OR publication_date >= CURRENT_DATE - 14
      ORDER BY created_at DESC
      LIMIT 500`,
  );
  let matched = 0;
  let sent = 0;
  let failed = 0;
  for (const rule of rules.rows) {
    for (const tender of tenders.rows) {
      const fits = tenderMatchesRule(
        {
          title: tender.title,
          object: tender.object,
          cpvCodes: tender.cpvCodes ?? [],
          estimatedValue: tender.estimatedValue == null ? null : Number(tender.estimatedValue),
        },
        {
          keywords: rule.keywords,
          cpvPrefixes: rule.cpvPrefixes ?? [],
          minValue: rule.minValue == null ? null : Number(rule.minValue),
          maxValue: rule.maxValue == null ? null : Number(rule.maxValue),
        },
      );
      if (!fits) continue;
      const claim = await pool.query<{ status: string }>(
        `INSERT INTO alert_deliveries (rule_id, tender_id, channel, status)
         VALUES ($1, $2, 'whatsapp', 'pending')
         ON CONFLICT (rule_id, tender_id, channel) DO UPDATE
           SET status = 'pending'
         WHERE alert_deliveries.status <> 'sent'
         RETURNING status`,
        [rule.id, tender.id],
      );
      if (!claim.rows[0]) continue;
      matched += 1;
      const link = tender.sourceUrl?.startsWith("http")
        ? tender.sourceUrl
        : `${publicAppUrl()}/concursos/ver/?id=${encodeURIComponent(tender.id)}`;
      const body = formatAlertMessage({
        title: tender.title,
        entity: tender.entity,
        price: tender.estimatedValue == null ? null : Number(tender.estimatedValue),
        deadline: tender.deadline,
        link,
      });
      const result = await deliver(rule.phone, body, fetchImpl);
      await pool.query(
        `UPDATE alert_deliveries
            SET status = $3, error = $4, sent_at = now()
          WHERE rule_id = $1 AND tender_id = $2 AND channel = 'whatsapp'`,
        [rule.id, tender.id, result.ok ? "sent" : "failed", result.error],
      );
      if (result.ok) sent += 1;
      else failed += 1;
    }
  }
  console.log(JSON.stringify({ event: "alerts-done", matched, sent, failed }));
  return { matched, sent, failed, skipped: false };
}
