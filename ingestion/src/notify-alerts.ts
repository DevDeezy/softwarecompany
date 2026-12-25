import { formatAlertMessage, tenderMatchesRule } from "./alert-match.js";
import { pool } from "./store.js";

type FetchLike = typeof fetch;

type RuleRow = {
  id: string;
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
  district: string | null;
  municipality: string | null;
  contractTypes: string[];
  procedure: string | null;
  authorityNif: string | null;
  alvaraIds: string[];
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
            r.location, r.contract_type AS "contractType", r.procedure,
            r.tender_status AS "tenderStatus", r.deadline_to::text AS "deadlineTo",
            r.alvara_category AS "alvaraCategory",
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
    `SELECT t.id, t.title, t.object, t.contracting_authority_name AS entity,
            t.cpv_codes AS "cpvCodes", t.estimated_value AS "estimatedValue",
            to_char(t.deadline, 'YYYY-MM-DD') AS deadline, t.source_url AS "sourceUrl",
            t.district, t.municipality, t.contract_types AS "contractTypes",
            t.procedure_type AS procedure, t.contracting_authority_nif AS "authorityNif",
            COALESCE(array_agg(ar.subcategory_id) FILTER (WHERE ar.subcategory_id IS NOT NULL), '{}') AS "alvaraIds"
       FROM tenders t
       LEFT JOIN tender_alvara_requirements ar ON ar.tender_id = t.id
      WHERE t.created_at >= now() - interval '14 days'
         OR t.publication_date >= CURRENT_DATE - 14
      GROUP BY t.id
      ORDER BY t.created_at DESC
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
  const follows = await pool.query<{ userId: string; nif: string; name: string; phone: string }>(
    `SELECT f.user_id AS "userId", f.nif, f.name, u.whatsapp_phone AS phone
       FROM followed_entities f
       JOIN users u ON u.id = f.user_id
      WHERE u.whatsapp_enabled AND u.whatsapp_phone IS NOT NULL`,
  );
  if (follows.rows.length > 0) {
    const contracts = await pool.query<{
      id: string;
      object: string | null;
      authorityNif: string | null;
      winnerNifs: string[];
      price: string | null;
      publicationDate: string | null;
    }>(
      `SELECT id, object, authority_nif AS "authorityNif", winner_nifs AS "winnerNifs",
              price, coalesce(publication_date, signing_date)::text AS "publicationDate"
         FROM contracts
        WHERE created_at >= now() - interval '14 days'
           OR publication_date >= CURRENT_DATE - 14
        ORDER BY created_at DESC
        LIMIT 500`,
    );
    for (const follow of follows.rows) {
      for (const tender of tenders.rows) {
        if ((tender.authorityNif ?? "").replace(/\D/g, "") !== follow.nif) continue;
        const claim = await pool.query(
          `INSERT INTO follow_deliveries (user_id, nif, record_kind, record_id, channel, status)
           VALUES ($1, $2, 'tender', $3, 'whatsapp', 'pending')
           ON CONFLICT DO NOTHING
           RETURNING status`,
          [follow.userId, follow.nif, tender.id],
        );
        if (!claim.rows[0]) continue;
        matched += 1;
        const link = tender.sourceUrl?.startsWith("http")
          ? tender.sourceUrl
          : `${publicAppUrl()}/concursos/ver/?id=${encodeURIComponent(tender.id)}`;
        const result = await deliver(
          follow.phone,
          formatAlertMessage({
            title: tender.title,
            entity: tender.entity,
            price: tender.estimatedValue == null ? null : Number(tender.estimatedValue),
            deadline: tender.deadline,
            link,
          }),
          fetchImpl,
        );
        await pool.query(
          `UPDATE follow_deliveries SET status = $4, error = $5, sent_at = now()
            WHERE user_id = $1 AND nif = $2 AND record_kind = 'tender' AND record_id = $3 AND channel = 'whatsapp'`,
          [follow.userId, follow.nif, tender.id, result.ok ? "sent" : "failed", result.error],
        );
        if (result.ok) sent += 1;
        else failed += 1;
      }
      for (const contract of contracts.rows) {
        const winner = (contract.winnerNifs ?? []).some((nif) => nif.replace(/\D/g, "") === follow.nif);
        const buyer = (contract.authorityNif ?? "").replace(/\D/g, "") === follow.nif;
        if (!winner && !buyer) continue;
        const claim = await pool.query(
          `INSERT INTO follow_deliveries (user_id, nif, record_kind, record_id, channel, status)
           VALUES ($1, $2, 'contract', $3, 'whatsapp', 'pending')
           ON CONFLICT DO NOTHING
           RETURNING status`,
          [follow.userId, follow.nif, contract.id],
        );
        if (!claim.rows[0]) continue;
        matched += 1;
        const result = await deliver(
          follow.phone,
          ["Pórtico — novo contrato", follow.name, contract.object || "Contrato", `${publicAppUrl()}/contratos/ver/?id=${encodeURIComponent(contract.id)}`].join("\n"),
          fetchImpl,
        );
        await pool.query(
          `UPDATE follow_deliveries SET status = $4, error = $5, sent_at = now()
            WHERE user_id = $1 AND nif = $2 AND record_kind = 'contract' AND record_id = $3 AND channel = 'whatsapp'`,
          [follow.userId, follow.nif, contract.id, result.ok ? "sent" : "failed", result.error],
        );
        if (result.ok) sent += 1;
        else failed += 1;
      }
    }
  }
  console.log(JSON.stringify({ event: "alerts-done", matched, sent, failed }));
  return { matched, sent, failed, skipped: false };
}
