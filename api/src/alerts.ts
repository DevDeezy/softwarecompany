import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { requireUser } from "./auth.js";
import { pool } from "./db.js";
import { E164, normalizeE164, sendWhatsAppMessage, whatsAppConfig } from "./whatsapp.js";

const phoneSchema = z.string().trim().min(8).max(20).transform(normalizeE164).refine((value) => E164.test(value), {
  message: "O número tem de estar no formato internacional, por exemplo +351912345678.",
});

const preferencesBody = z.object({
  whatsappEnabled: z.boolean(),
  whatsappPhone: z.union([phoneSchema, z.literal(""), z.null()]).optional(),
});

const prefixes = z.array(z.string().trim().regex(/^\d{2,8}$/)).max(40);

const ruleBody = z.object({
  name: z.string().trim().min(2).max(120),
  keywords: z.string().trim().max(400).default(""),
  cpvPrefixes: prefixes.default([]),
  minValue: z.number().min(0).max(1_000_000_000_000).nullable().optional(),
  maxValue: z.number().min(0).max(1_000_000_000_000).nullable().optional(),
  notifyWhatsapp: z.boolean().default(true),
  active: z.boolean().default(true),
  location: z.string().trim().max(120).optional(),
  contractType: z.string().trim().max(40).nullable().optional(),
  procedure: z.string().trim().max(80).nullable().optional(),
  tenderStatus: z.enum(["open", "closed", "all"]).nullable().optional(),
  deadlineTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  alvaraCategory: z.string().trim().max(40).nullable().optional(),
});

const rulePatch = ruleBody.partial();

type RuleRow = {
  id: string;
  name: string;
  keywords: string;
  cpvPrefixes: string[];
  minValue: string | null;
  maxValue: string | null;
  notifyWhatsapp: boolean;
  active: boolean;
  location: string;
  contractType: string | null;
  procedure: string | null;
  tenderStatus: string | null;
  deadlineTo: string | null;
  alvaraCategory: string | null;
  createdAt: string;
  updatedAt: string;
};

function ruleJson(row: RuleRow) {
  return {
    id: row.id,
    name: row.name,
    keywords: row.keywords,
    cpvPrefixes: row.cpvPrefixes ?? [],
    minValue: row.minValue == null ? null : Number(row.minValue),
    maxValue: row.maxValue == null ? null : Number(row.maxValue),
    notifyWhatsapp: row.notifyWhatsapp,
    active: row.active,
    location: row.location ?? "",
    contractType: row.contractType,
    procedure: row.procedure,
    tenderStatus: row.tenderStatus,
    deadlineTo: row.deadlineTo,
    alvaraCategory: row.alvaraCategory,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

const ruleSelect = `id, name, keywords, cpv_prefixes AS "cpvPrefixes",
  min_value AS "minValue", max_value AS "maxValue",
  notify_whatsapp AS "notifyWhatsapp", active,
  location, contract_type AS "contractType", procedure,
  tender_status AS "tenderStatus", deadline_to::text AS "deadlineTo",
  alvara_category AS "alvaraCategory",
  created_at AS "createdAt", updated_at AS "updatedAt"`;

export function registerAlertRoutes(app: FastifyInstance) {
  app.get("/api/v1/alerts/preferences", { preHandler: requireUser }, async (request) => {
    const user = request.authUser!;
    const result = await pool.query<{ whatsapp_enabled: boolean; whatsapp_phone: string | null }>(
      `SELECT whatsapp_enabled, whatsapp_phone FROM users WHERE id = $1`,
      [user.id],
    );
    const row = result.rows[0];
    return {
      whatsappEnabled: Boolean(row?.whatsapp_enabled),
      whatsappPhone: row?.whatsapp_phone ?? null,
      configured: whatsAppConfig().configured,
    };
  });

  app.put("/api/v1/alerts/preferences", { preHandler: requireUser }, async (request, reply) => {
    const parsed = preferencesBody.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: "invalid",
        message: "O número tem de estar no formato internacional, por exemplo +351912345678.",
      });
    }
    const user = request.authUser!;
    const current = await pool.query<{ whatsapp_phone: string | null }>(
      `SELECT whatsapp_phone FROM users WHERE id = $1`,
      [user.id],
    );
    const phone = parsed.data.whatsappPhone === undefined
      ? current.rows[0]?.whatsapp_phone ?? null
      : parsed.data.whatsappPhone || null;
    if (parsed.data.whatsappEnabled && !phone) {
      return reply.code(400).send({
        error: "invalid",
        message: "Indique um número de telemóvel no formato +351... para ativar o WhatsApp.",
      });
    }
    const saved = await pool.query<{ whatsapp_enabled: boolean; whatsapp_phone: string | null }>(
      `UPDATE users
          SET whatsapp_enabled = $2, whatsapp_phone = $3, updated_at = now()
        WHERE id = $1
        RETURNING whatsapp_enabled, whatsapp_phone`,
      [user.id, parsed.data.whatsappEnabled, phone],
    );
    return {
      whatsappEnabled: saved.rows[0].whatsapp_enabled,
      whatsappPhone: saved.rows[0].whatsapp_phone,
      configured: whatsAppConfig().configured,
    };
  });

  app.get("/api/v1/alerts/rules", { preHandler: requireUser }, async (request) => {
    const result = await pool.query<RuleRow>(
      `SELECT ${ruleSelect} FROM alert_rules WHERE account_id = $1 ORDER BY created_at DESC`,
      [request.authUser!.id],
    );
    return { data: result.rows.map(ruleJson) };
  });

  app.post("/api/v1/alerts/rules", { preHandler: requireUser }, async (request, reply) => {
    const parsed = ruleBody.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "invalid", message: "Regra inválida." });
    }
    if (parsed.data.maxValue != null && parsed.data.minValue != null && parsed.data.maxValue < parsed.data.minValue) {
      return reply.code(400).send({ error: "invalid", message: "O valor máximo não pode ser inferior ao mínimo." });
    }
    const user = request.authUser!;
    const inserted = await pool.query<RuleRow>(
      `INSERT INTO alert_rules (
         company_id, account_id, name, keywords, cpv_prefixes, min_value, max_value, notify_whatsapp, active,
         location, contract_type, procedure, tender_status, deadline_to, alvara_category
       ) VALUES ($1, $2, $3, $4, $5, COALESCE($6, 0), $7, $8, $9, $10, $11, $12, $13, $14, $15)
       RETURNING ${ruleSelect}`,
      [
        user.companyId,
        user.id,
        parsed.data.name,
        parsed.data.keywords,
        parsed.data.cpvPrefixes,
        parsed.data.minValue ?? 0,
        parsed.data.maxValue ?? null,
        parsed.data.notifyWhatsapp,
        parsed.data.active,
        parsed.data.location ?? "",
        parsed.data.contractType ?? null,
        parsed.data.procedure ?? null,
        parsed.data.tenderStatus ?? null,
        parsed.data.deadlineTo ?? null,
        parsed.data.alvaraCategory ?? null,
      ],
    );
    return reply.code(201).send({ rule: ruleJson(inserted.rows[0]) });
  });

  app.patch("/api/v1/alerts/rules/:id", { preHandler: requireUser }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = rulePatch.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.code(400).send({ error: "invalid", message: "Regra inválida." });
    }
    const current = await pool.query<RuleRow>(
      `SELECT ${ruleSelect} FROM alert_rules WHERE id = $1 AND account_id = $2`,
      [id, request.authUser!.id],
    );
    if (!current.rows[0]) return reply.code(404).send({ error: "not_found", message: "Regra desconhecida." });
    const next = { ...ruleJson(current.rows[0]), ...parsed.data };
    if (next.maxValue != null && next.minValue != null && next.maxValue < next.minValue) {
      return reply.code(400).send({ error: "invalid", message: "O valor máximo não pode ser inferior ao mínimo." });
    }
    const updated = await pool.query<RuleRow>(
      `UPDATE alert_rules
          SET name = $3, keywords = $4, cpv_prefixes = $5, min_value = COALESCE($6, 0),
              max_value = $7, notify_whatsapp = $8, active = $9, updated_at = now(),
              location = $10, contract_type = $11, procedure = $12, tender_status = $13,
              deadline_to = $14, alvara_category = $15
        WHERE id = $1 AND account_id = $2
        RETURNING ${ruleSelect}`,
      [
        id,
        request.authUser!.id,
        next.name,
        next.keywords,
        next.cpvPrefixes,
        next.minValue,
        next.maxValue,
        next.notifyWhatsapp,
        next.active,
        next.location ?? "",
        next.contractType ?? null,
        next.procedure ?? null,
        next.tenderStatus ?? null,
        next.deadlineTo ?? null,
        next.alvaraCategory ?? null,
      ],
    );
    return { rule: ruleJson(updated.rows[0]) };
  });

  app.delete("/api/v1/alerts/rules/:id", { preHandler: requireUser }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const result = await pool.query(`DELETE FROM alert_rules WHERE id = $1 AND account_id = $2`, [
      id,
      request.authUser!.id,
    ]);
    if (result.rowCount === 0) return reply.code(404).send({ error: "not_found", message: "Regra desconhecida." });
    return reply.code(204).send();
  });

  app.post("/api/v1/alerts/test-whatsapp", { preHandler: requireUser }, async (request, reply) => {
    const user = request.authUser!;
    const result = await pool.query<{ whatsapp_phone: string | null }>(
      `SELECT whatsapp_phone FROM users WHERE id = $1`,
      [user.id],
    );
    const phone = result.rows[0]?.whatsapp_phone;
    if (!phone) {
      return reply.code(400).send({
        error: "invalid",
        message: "Guarde primeiro um número de telemóvel no formato +351...",
      });
    }
    const sent = await sendWhatsAppMessage(
      phone,
      "Mensagem de teste do Pórtico. Se recebeu esta mensagem, as notificações WhatsApp estão prontas.",
    );
    if (!sent.ok) return reply.code(sent.configured ? 502 : 503).send({ error: "whatsapp", message: sent.message });
    return { message: "Mensagem de teste enviada." };
  });
}
