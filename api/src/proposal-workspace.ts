import type { FastifyInstance, FastifyReply } from "fastify";
import { z } from "zod";
import { canReadProposals, canWriteProposals, requireUser } from "./auth.js";
import { pool, type AuthUser } from "./db.js";
import { normalizeChecklist } from "./proposal-checklist.js";
import { generateProposalContent } from "./proposal-generate.js";

const templateBody = z.object({
  name: z.string().trim().min(1).max(160),
  kind: z.enum(["section", "proposal"]),
  sections: z.record(z.string().min(1).max(80), z.string().max(8_000_000)).refine(
    (sections) => Object.keys(sections).length > 0 && Object.keys(sections).length <= 40,
    { message: "O modelo precisa de pelo menos um documento." },
  ),
});

const checklistBody = z.object({
  items: z.array(z.object({
    id: z.string().trim().min(1).max(80),
    label: z.string().trim().min(1).max(200),
    done: z.boolean(),
    custom: z.boolean(),
  })).max(40),
});

function denyProposals(user: AuthUser, reply: FastifyReply, write: boolean) {
  if (!canReadProposals(user)) {
    reply.code(403).send({ error: "plan", message: "As propostas estão incluídas a partir do plano Plus." });
    return true;
  }
  if (write && !canWriteProposals(user)) {
    reply.code(403).send({ error: "role", message: "O perfil Colaborador consulta propostas, mas não as altera." });
    return true;
  }
  return false;
}

async function ownedProposal(id: string, companyId: string) {
  const found = await pool.query(`SELECT id FROM proposals WHERE id = $1 AND company_id = $2`, [id, companyId]);
  return Boolean(found.rows[0]);
}

export function registerProposalWorkspaceRoutes(app: FastifyInstance) {
  app.get("/api/v1/proposal-templates", { preHandler: requireUser }, async (request, reply) => {
    const user = request.authUser!;
    if (denyProposals(user, reply, false)) return;
    const result = await pool.query(
      `SELECT id::text, name, kind, sections, created_at AS "createdAt", updated_at AS "updatedAt"
         FROM proposal_templates
        WHERE company_id = $1
        ORDER BY updated_at DESC`,
      [user.companyId],
    );
    return { data: result.rows };
  });

  app.post("/api/v1/proposal-templates", { preHandler: requireUser }, async (request, reply) => {
    const user = request.authUser!;
    if (denyProposals(user, reply, true)) return;
    const parsed = templateBody.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "invalid", message: parsed.error.issues[0]?.message || "Modelo inválido." });
    }
    const created = await pool.query(
      `INSERT INTO proposal_templates (company_id, author_id, name, kind, sections)
       VALUES ($1, $2, $3, $4, $5::jsonb)
       RETURNING id::text, name, kind, sections, created_at AS "createdAt"`,
      [user.companyId, user.id, parsed.data.name, parsed.data.kind, JSON.stringify(parsed.data.sections)],
    );
    return reply.code(201).send({ template: created.rows[0] });
  });

  app.delete("/api/v1/proposal-templates/:id", { preHandler: requireUser }, async (request, reply) => {
    const user = request.authUser!;
    if (denyProposals(user, reply, true)) return;
    const { id } = request.params as { id: string };
    const removed = await pool.query(
      `DELETE FROM proposal_templates WHERE id = $1 AND company_id = $2`,
      [id, user.companyId],
    );
    if (!removed.rowCount) return reply.code(404).send({ error: "not_found", message: "Modelo desconhecido." });
    return reply.code(204).send();
  });

  app.post("/api/v1/proposals/:id/attachments", { preHandler: requireUser }, async (request, reply) => {
    const user = request.authUser!;
    if (denyProposals(user, reply, true)) return;
    const { id } = request.params as { id: string };
    const parsed = z.object({ documentId: z.string().uuid() }).safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid", message: "Indique o documento do cofre." });
    if (!(await ownedProposal(id, user.companyId))) return reply.code(404).send({ error: "not_found" });
    const document = await pool.query(
      `SELECT id FROM vault_documents WHERE id = $1 AND company_id = $2`,
      [parsed.data.documentId, user.companyId],
    );
    if (!document.rows[0]) return reply.code(404).send({ error: "not_found", message: "Documento do cofre desconhecido." });
    await pool.query(
      `INSERT INTO proposal_documents (proposal_id, document_id)
       VALUES ($1, $2)
       ON CONFLICT DO NOTHING`,
      [id, parsed.data.documentId],
    );
    return reply.code(201).send({ ok: true });
  });

  app.delete("/api/v1/proposals/:id/attachments/:documentId", { preHandler: requireUser }, async (request, reply) => {
    const user = request.authUser!;
    if (denyProposals(user, reply, true)) return;
    const { id, documentId } = request.params as { id: string; documentId: string };
    if (!(await ownedProposal(id, user.companyId))) return reply.code(404).send({ error: "not_found" });
    await pool.query(
      `DELETE FROM proposal_documents WHERE proposal_id = $1 AND document_id = $2`,
      [id, documentId],
    );
    return reply.code(204).send();
  });

  app.post("/api/v1/proposals/:id/ai-generate", { preHandler: requireUser }, async (request, reply) => {
    const user = request.authUser!;
    if (denyProposals(user, reply, true)) return;
    const { id } = request.params as { id: string };
    const parsed = z.object({
      mode: z.enum(["all", "section", "new_document"]),
      sectionKey: z.string().trim().min(1).max(80).optional(),
      title: z.string().trim().max(160).optional(),
      instructions: z.string().trim().max(2_000).optional(),
    }).safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid", message: "Pedido de geração inválido." });
    if (!(await ownedProposal(id, user.companyId))) return reply.code(404).send({ error: "not_found" });
    try {
      const result = await generateProposalContent(user.companyId, id, user.id, parsed.data);
      if (result.status !== 200) return reply.code(result.status).send(result.body);
      const versions = await pool.query(
        `SELECT v.id, v.version_number AS "versionNumber", v.note, v.sections, v.created_at AS "createdAt",
                u.name AS author
           FROM proposal_versions v
           LEFT JOIN users u ON u.id = v.author_id
          WHERE v.proposal_id = $1
          ORDER BY v.version_number`,
        [id],
      );
      return { ...result.body, proposal: { id, versions: versions.rows } };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Não foi possível gerar a proposta.";
      return reply.code(502).send({ error: "provider", message });
    }
  });

  app.get("/api/v1/proposals/:id/notes", { preHandler: requireUser }, async (request, reply) => {
    const user = request.authUser!;
    if (denyProposals(user, reply, false)) return;
    const { id } = request.params as { id: string };
    if (!(await ownedProposal(id, user.companyId))) return reply.code(404).send({ error: "not_found" });
    const row = await pool.query<{ body: string; documentNotes: Record<string, string>; updatedAt: string }>(
      `SELECT body, document_notes AS "documentNotes", updated_at AS "updatedAt" FROM proposal_notes WHERE proposal_id = $1`,
      [id],
    );
    return { notes: row.rows[0] ?? { body: "", documentNotes: {}, updatedAt: null } };
  });

  app.put("/api/v1/proposals/:id/notes", { preHandler: requireUser }, async (request, reply) => {
    const user = request.authUser!;
    if (denyProposals(user, reply, true)) return;
    const { id } = request.params as { id: string };
    if (!(await ownedProposal(id, user.companyId))) return reply.code(404).send({ error: "not_found" });
    const parsed = z.object({
      body: z.string().max(20_000),
      documentNotes: z.record(z.string().min(1).max(80), z.string().max(8_000)).optional(),
    }).safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid", message: "Notas inválidas." });
    const saved = await pool.query(
      `INSERT INTO proposal_notes (proposal_id, body, document_notes, updated_at)
       VALUES ($1, $2, $3::jsonb, now())
       ON CONFLICT (proposal_id) DO UPDATE SET body = EXCLUDED.body, document_notes = EXCLUDED.document_notes, updated_at = now()
       RETURNING body, document_notes AS "documentNotes", updated_at AS "updatedAt"`,
      [id, parsed.data.body, JSON.stringify(parsed.data.documentNotes ?? {})],
    );
    return { notes: saved.rows[0] };
  });

  app.post("/api/v1/proposals/:id/fill-interview", { preHandler: requireUser }, async (request, reply) => {
    const user = request.authUser!;
    if (denyProposals(user, reply, true)) return;
    const { id } = request.params as { id: string };
    if (!(await ownedProposal(id, user.companyId))) return reply.code(404).send({ error: "not_found" });
    const parsed = z.object({
      action: z.enum(["start", "answer", "skip", "stop", "resume"]),
      documentId: z.string().trim().min(1).max(80),
      answer: z.string().trim().max(4_000).optional(),
      saveToNotes: z.boolean().optional(),
    }).safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid", message: "Pedido de preenchimento inválido." });
    try {
      const { runFillInterview } = await import("./proposal-fill.js");
      const result = await runFillInterview({
        companyId: user.companyId,
        proposalId: id,
        authorId: user.id,
        documentId: parsed.data.documentId,
        action: parsed.data.action,
        answer: parsed.data.answer,
        saveToNotes: parsed.data.saveToNotes,
      });
      if (result.status !== 200) return reply.code(result.status).send(result.body);
      if (parsed.data.action === "answer" && parsed.data.answer) {
        await pool.query(
          `INSERT INTO assistant_messages (company_id, scope_type, scope_id, role, content)
           VALUES ($1, 'proposal', $2, 'user', $3)`,
          [user.companyId, id, parsed.data.answer],
        );
      }
      await pool.query(
        `INSERT INTO assistant_messages (company_id, scope_type, scope_id, role, content, metadata)
         VALUES ($1, 'proposal', $2, 'assistant', $3, $4::jsonb)`,
        [user.companyId, id, result.body.message, JSON.stringify({ kind: "fill_interview", ...result.body.session, suggestions: result.body.suggestions ?? result.body.session.suggestions })],
      );
      return result.body;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Não foi possível continuar o preenchimento.";
      return reply.code(502).send({ error: "provider", message });
    }
  });

  app.post("/api/v1/proposals/:id/suggestions/create", { preHandler: requireUser }, async (request, reply) => {
    const user = request.authUser!;
    if (denyProposals(user, reply, true)) return;
    const { id } = request.params as { id: string };
    if (!(await ownedProposal(id, user.companyId))) return reply.code(404).send({ error: "not_found" });
    const parsed = z.object({ label: z.string().trim().min(2).max(160) }).safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid", message: "Indique o documento a criar." });
    try {
      const { createSuggestionDocument } = await import("./proposal-suggestion.js");
      const result = await createSuggestionDocument({
        companyId: user.companyId,
        proposalId: id,
        authorId: user.id,
        label: parsed.data.label,
      });
      if (result.status !== 200) return reply.code(result.status).send(result.body);
      if (result.body.created) {
        await pool.query(
          `INSERT INTO assistant_messages (company_id, scope_type, scope_id, role, content, metadata)
           VALUES ($1, 'proposal', $2, 'assistant', $3, $4::jsonb)`,
          [user.companyId, id, result.body.message, JSON.stringify({ kind: "document_created", documentId: result.body.documentId })],
        );
      }
      return result.body;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Não foi possível criar o documento.";
      return reply.code(502).send({ error: "provider", message });
    }
  });

  app.patch("/api/v1/proposals/:id/checklist", { preHandler: requireUser }, async (request, reply) => {
    const user = request.authUser!;
    if (denyProposals(user, reply, true)) return;
    const { id } = request.params as { id: string };
    const parsed = checklistBody.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid", message: "Lista de verificação inválida." });
    if (!(await ownedProposal(id, user.companyId))) return reply.code(404).send({ error: "not_found" });
    const items = normalizeChecklist(parsed.data.items);
    await pool.query(`UPDATE proposals SET checklist = $2::jsonb, updated_at = now() WHERE id = $1`, [
      id,
      JSON.stringify(items),
    ]);
    return { checklist: items };
  });
}
