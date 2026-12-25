import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { requireUser } from "./auth.js";
import { normalizeNif } from "./companies.js";
import { pool } from "./db.js";

const followBody = z.object({
  nif: z.string().trim().min(5).max(20),
});

export function registerFollowRoutes(app: FastifyInstance) {
  app.get("/api/v1/follows", { preHandler: requireUser }, async (request) => {
    const user = request.authUser!;
    const result = await pool.query(
      `SELECT f.nif, f.name, f.created_at AS "createdAt",
              d.contract_count AS "contractCount",
              d.total_value AS "totalValue",
              d.latest_date::text AS "latestDate",
              d.winner_contracts AS "winnerContracts",
              d.buyer_contracts AS "buyerContracts"
         FROM followed_entities f
         LEFT JOIN company_directory d ON d.nif = f.nif
        WHERE f.user_id = $1
        ORDER BY d.latest_date DESC NULLS LAST, f.created_at DESC`,
      [user.id],
    );
    return {
      data: result.rows.map((row) => ({
        nif: row.nif,
        name: row.name,
        createdAt: row.createdAt,
        contractCount: row.contractCount == null ? 0 : Number(row.contractCount),
        totalValue: row.totalValue == null ? 0 : Number(row.totalValue),
        latestDate: row.latestDate,
        winnerContracts: row.winnerContracts == null ? 0 : Number(row.winnerContracts),
        buyerContracts: row.buyerContracts == null ? 0 : Number(row.buyerContracts),
      })),
    };
  });

  app.post("/api/v1/follows", { preHandler: requireUser }, async (request, reply) => {
    const parsed = followBody.safeParse(request.body);
    const nif = parsed.success ? normalizeNif(parsed.data.nif) : null;
    if (!nif) return reply.code(400).send({ error: "invalid", message: "Indique um NIF válido." });
    const user = request.authUser!;
    const directory = await pool.query<{ name: string }>(`SELECT name FROM company_directory WHERE nif = $1`, [nif]);
    if (!directory.rows[0]) {
      return reply.code(404).send({ error: "not_found", message: "Esta entidade não aparece nos contratos." });
    }
    const saved = await pool.query(
      `INSERT INTO followed_entities (user_id, company_id, nif, name)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (user_id, nif) DO UPDATE SET name = EXCLUDED.name
       RETURNING nif, name, created_at AS "createdAt"`,
      [user.id, user.companyId, nif, directory.rows[0].name],
    );
    return reply.code(201).send({ follow: saved.rows[0] });
  });

  app.delete("/api/v1/follows/:nif", { preHandler: requireUser }, async (request, reply) => {
    const nif = normalizeNif((request.params as { nif: string }).nif);
    if (!nif) return reply.code(400).send({ error: "invalid", message: "Indique um NIF válido." });
    const result = await pool.query(`DELETE FROM followed_entities WHERE user_id = $1 AND nif = $2`, [
      request.authUser!.id,
      nif,
    ]);
    if (result.rowCount === 0) return reply.code(404).send({ error: "not_found", message: "Não segue esta entidade." });
    return reply.code(204).send();
  });
}
