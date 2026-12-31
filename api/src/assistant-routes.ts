import type { FastifyInstance, FastifyReply } from "fastify";
import { z } from "zod";
import { canReadProposals, canWriteProposals, requireUser } from "./auth.js";
import { createProposalFromChat, detectCreateIntent, extractRequiredDocuments } from "./proposal-from-chat.js";
import {
  assembleContractContext,
  assembleProposalContext,
  assembleTenderContext,
  completeChat,
  decodeUpload,
  extractUpload,
  resolveContractId,
  resolveProvider,
  resolveTenderId,
  SYSTEM_PROMPT,
  unconfiguredMessage,
} from "./ai-assistant.js";
import { pool, type AuthUser } from "./db.js";
import { listSourceDocuments } from "./source-documents.js";

const chatBody = z.object({
  message: z.string().trim().min(1).max(8_000),
  documentId: z.string().trim().max(80).optional(),
  documentTitle: z.string().trim().max(160).optional(),
  documentHtml: z.string().max(200_000).optional(),
  selection: z.string().max(8_000).optional(),
});

const uploadBody = z.object({
  filename: z.string().trim().min(1).max(240),
  mimeType: z.string().trim().min(1).max(120),
  dataBase64: z.string().min(1),
});

type Scope = { scopeType: "tender" | "proposal" | "contract"; scopeId: string };

export function registerAssistantRoutes(app: FastifyInstance) {
  app.get("/api/v1/tenders/:id/chat", { preHandler: requireUser }, async (request, reply) => {
    const scope = await tenderScope((request.params as { id: string }).id, reply);
    if (!scope) return;
    return chatState(request.authUser!.companyId, scope);
  });

  app.get("/api/v1/contracts/:id/chat", { preHandler: requireUser }, async (request, reply) => {
    const scope = await contractScope((request.params as { id: string }).id, reply);
    if (!scope) return;
    return chatState(request.authUser!.companyId, scope);
  });

  app.get("/api/v1/proposals/:id/chat", { preHandler: requireUser }, async (request, reply) => {
    const scope = await proposalScope(request.authUser!, (request.params as { id: string }).id, reply);
    if (!scope) return;
    return chatState(request.authUser!.companyId, scope);
  });

  app.post("/api/v1/tenders/:id/chat", { preHandler: requireUser }, async (request, reply) => {
    const scope = await tenderScope((request.params as { id: string }).id, reply);
    if (!scope) return;
    return answer(request.authUser!, scope, request.body, reply);
  });

  app.post("/api/v1/contracts/:id/chat", { preHandler: requireUser }, async (request, reply) => {
    const scope = await contractScope((request.params as { id: string }).id, reply);
    if (!scope) return;
    return answer(request.authUser!, scope, request.body, reply);
  });

  app.post("/api/v1/proposals/:id/chat", { preHandler: requireUser }, async (request, reply) => {
    const scope = await proposalScope(request.authUser!, (request.params as { id: string }).id, reply);
    if (!scope) return;
    return answer(request.authUser!, scope, request.body, reply);
  });

  const createLimit = { config: { rateLimit: { max: 8, timeWindow: "1 minute" } } };
  app.post("/api/v1/assistant/:contextType/:contextId/create-proposal", { preHandler: requireUser, ...createLimit }, async (request, reply) => {
    const user = request.authUser!;
    if (!canWriteProposals(user)) {
      return reply.code(403).send({ error: "plan", message: "As propostas estão incluídas a partir do plano Plus." });
    }
    const params = request.params as { contextType: string; contextId: string };
    if (params.contextType !== "tender" && params.contextType !== "contract") {
      return reply.code(400).send({ error: "invalid", message: "Só é possível criar a proposta a partir de um concurso ou contrato." });
    }
    const scope = params.contextType === "tender"
      ? await tenderScope(params.contextId, reply)
      : await contractScope(params.contextId, reply);
    if (!scope || (scope.scopeType !== "tender" && scope.scopeType !== "contract")) return;
    const parsed = z.object({
      mode: z.enum(["add", "new"]).optional(),
      documents: z.array(z.object({
        title: z.string().trim().min(1).max(160),
        purpose: z.string().trim().max(300).optional(),
      })).max(12).optional(),
    }).safeParse(request.body ?? {});
    if (!parsed.success) return reply.code(400).send({ error: "invalid", message: "Pedido de criação inválido." });
    try {
      const result = await createProposalFromChat({
        companyId: user.companyId,
        userId: user.id,
        scopeType: scope.scopeType,
        scopeId: scope.scopeId,
        mode: parsed.data.mode,
        documents: parsed.data.documents?.map((document) => ({ title: document.title, purpose: document.purpose ?? "" })),
      });
      if (result.status !== 200) return reply.code(result.status).send(result.body);
      if ("needsChoice" in result.body) return result.body;
      const assistantMessage = await insertMessage(
        user.companyId,
        scope,
        "assistant",
        result.body.message,
        null,
        null,
        { kind: "proposal_created", proposalId: result.body.proposalId, documents: result.body.documents, attach: result.body.attach },
      );
      return { ...result.body, assistantMessage };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Não foi possível criar a proposta.";
      return reply.code(502).send({ error: "provider", message });
    }
  });

  app.delete("/api/v1/tenders/:id/chat", { preHandler: requireUser }, async (request, reply) => {
    const scope = await tenderScope((request.params as { id: string }).id, reply);
    if (!scope) return;
    await clearHistory(request.authUser!.companyId, scope);
    return reply.code(204).send();
  });

  app.delete("/api/v1/contracts/:id/chat", { preHandler: requireUser }, async (request, reply) => {
    const scope = await contractScope((request.params as { id: string }).id, reply);
    if (!scope) return;
    await clearHistory(request.authUser!.companyId, scope);
    return reply.code(204).send();
  });

  app.delete("/api/v1/proposals/:id/chat", { preHandler: requireUser }, async (request, reply) => {
    const scope = await proposalScope(request.authUser!, (request.params as { id: string }).id, reply);
    if (!scope) return;
    await clearHistory(request.authUser!.companyId, scope);
    return reply.code(204).send();
  });

  app.post("/api/v1/tenders/:id/chat/documents", { preHandler: requireUser }, async (request, reply) => {
    const scope = await tenderScope((request.params as { id: string }).id, reply);
    if (!scope) return;
    return storeDocument(request.authUser!.companyId, scope, request.body, reply);
  });

  app.post("/api/v1/contracts/:id/chat/documents", { preHandler: requireUser }, async (request, reply) => {
    const scope = await contractScope((request.params as { id: string }).id, reply);
    if (!scope) return;
    return storeDocument(request.authUser!.companyId, scope, request.body, reply);
  });

  app.post("/api/v1/proposals/:id/chat/documents", { preHandler: requireUser }, async (request, reply) => {
    const scope = await proposalScope(request.authUser!, (request.params as { id: string }).id, reply);
    if (!scope) return;
    return storeDocument(request.authUser!.companyId, scope, request.body, reply);
  });

  app.delete("/api/v1/tenders/:id/chat/documents/:docId", { preHandler: requireUser }, async (request, reply) => {
    const scope = await tenderScope((request.params as { id: string }).id, reply);
    if (!scope) return;
    return removeDocument(request.authUser!.companyId, scope, (request.params as { docId: string }).docId, reply);
  });

  app.delete("/api/v1/contracts/:id/chat/documents/:docId", { preHandler: requireUser }, async (request, reply) => {
    const scope = await contractScope((request.params as { id: string }).id, reply);
    if (!scope) return;
    return removeDocument(request.authUser!.companyId, scope, (request.params as { docId: string }).docId, reply);
  });

  app.delete("/api/v1/proposals/:id/chat/documents/:docId", { preHandler: requireUser }, async (request, reply) => {
    const scope = await proposalScope(request.authUser!, (request.params as { id: string }).id, reply);
    if (!scope) return;
    return removeDocument(request.authUser!.companyId, scope, (request.params as { docId: string }).docId, reply);
  });
}

async function tenderScope(id: string, reply: FastifyReply): Promise<Scope | null> {
  const tenderId = await resolveTenderId(id);
  if (!tenderId) {
    reply.code(404).send({ error: "not_found", message: "Concurso desconhecido." });
    return null;
  }
  return { scopeType: "tender", scopeId: tenderId };
}

async function contractScope(id: string, reply: FastifyReply): Promise<Scope | null> {
  const contractId = await resolveContractId(id);
  if (!contractId) {
    reply.code(404).send({ error: "not_found", message: "Contrato desconhecido." });
    return null;
  }
  return { scopeType: "contract", scopeId: contractId };
}

async function proposalScope(user: AuthUser, id: string, reply: FastifyReply): Promise<Scope | null> {
  if (!canReadProposals(user)) {
    reply.code(403).send({ error: "plan", message: "As propostas estão incluídas a partir do plano Plus." });
    return null;
  }
  const found = await pool.query(`SELECT id FROM proposals WHERE id = $1 AND company_id = $2`, [id, user.companyId]);
  if (!found.rows[0]) {
    reply.code(404).send({ error: "not_found", message: "Proposta desconhecida." });
    return null;
  }
  return { scopeType: "proposal", scopeId: id };
}

async function chatState(companyId: string, scope: Scope) {
  const config = resolveProvider();
  const [messages, documents] = await Promise.all([
    pool.query(
      `SELECT id::text, role, content, provider, model, metadata, created_at AS "createdAt"
         FROM assistant_messages
        WHERE company_id = $1 AND scope_type = $2 AND scope_id = $3
        ORDER BY created_at`,
      [companyId, scope.scopeType, scope.scopeId],
    ),
    pool.query(
      `SELECT id::text, filename, mime_type AS "mimeType", file_size AS "fileSize",
              page_count AS "pageCount", char_length(extracted_text) AS "charCount",
              created_at AS "createdAt"
         FROM assistant_documents
        WHERE company_id = $1 AND scope_type = $2 AND scope_id = $3
        ORDER BY created_at`,
      [companyId, scope.scopeType, scope.scopeId],
    ),
  ]);
  return {
    configured: config.configured,
    provider: config.provider,
    model: config.model,
    setupMessage: config.configured ? null : unconfiguredMessage(config),
    messages: messages.rows,
    documents: documents.rows,
    sourceDocuments: await sourceDocumentsForScope(scope),
  };
}

async function sourceDocumentsForScope(scope: Scope) {
  if (scope.scopeType === "tender" || scope.scopeType === "contract") {
    return listSourceDocuments(scope.scopeType, scope.scopeId);
  }
  const proposal = await pool.query<{ tenderId: string }>(
    `SELECT tender_id::text AS "tenderId" FROM proposals WHERE id = $1`,
    [scope.scopeId],
  );
  const tenderId = proposal.rows[0]?.tenderId;
  return tenderId ? listSourceDocuments("tender", tenderId) : [];
}

async function answer(user: AuthUser, scope: Scope, body: unknown, reply: FastifyReply) {
  const companyId = user.companyId;
  const parsed = chatBody.safeParse(body);
  if (!parsed.success) return reply.code(400).send({ error: "invalid", message: "Escreva uma pergunta." });
  const config = resolveProvider();
  if (!config.configured) {
    return reply.code(503).send({ error: "unconfigured", message: unconfiguredMessage(config) });
  }
  const assembled = scope.scopeType === "tender"
    ? await assembleTenderContext(companyId, scope.scopeId)
    : scope.scopeType === "contract"
      ? await assembleContractContext(companyId, scope.scopeId)
      : await assembleProposalContext(companyId, scope.scopeId);
  if (!assembled) return reply.code(404).send({ error: "not_found", message: "Contexto indisponível." });

  const userMessage = await insertMessage(companyId, scope, "user", parsed.data.message, null, null);
  const history = await pool.query<{ role: "user" | "assistant"; content: string }>(
    `SELECT role, content FROM assistant_messages
      WHERE company_id = $1 AND scope_type = $2 AND scope_id = $3
      ORDER BY created_at DESC
      LIMIT 12`,
    [companyId, scope.scopeType, scope.scopeId],
  );
  const turns = history.rows.reverse();
  try {
    if ((scope.scopeType === "tender" || scope.scopeType === "contract") && canWriteProposals(user)) {
      const intent = await detectCreateIntent(config, turns);
      if (intent === "create_proposal") {
        let result = await createProposalFromChat({
          companyId,
          userId: user.id,
          scopeType: scope.scopeType,
          scopeId: scope.scopeId,
        });
        if (result.status === 200 && "needsChoice" in result.body) {
          result = await createProposalFromChat({
            companyId,
            userId: user.id,
            scopeType: scope.scopeType,
            scopeId: scope.scopeId,
            mode: "add",
            documents: result.body.documents,
          });
        }
        if (result.status !== 200 || "needsChoice" in result.body) {
          const message = "message" in result.body ? String(result.body.message) : "Não foi possível criar a proposta.";
          const assistantMessage = await insertMessage(companyId, scope, "assistant", message, config.provider, config.model);
          return { userMessage, assistantMessage, provider: config.provider, model: config.model };
        }
        const assistantMessage = await insertMessage(
          companyId,
          scope,
          "assistant",
          result.body.message,
          config.provider,
          config.model,
          { kind: "proposal_created", proposalId: result.body.proposalId, documents: result.body.documents, attach: result.body.attach },
        );
        return { userMessage, assistantMessage, provider: config.provider, model: config.model, proposalId: result.body.proposalId };
      }
    }
    const proposalPrompt = scope.scopeType === "proposal"
      ? [
          "Resposta estruturada da proposta.",
          "Devolve apenas JSON: {\"chat_message\": string, \"insertable_content\": string, \"operation\": \"replace_selection\"|\"replace_section\"|\"replace_placeholder\"|\"replace_document\"|\"append\", \"target\": string}.",
          "chat_message é o texto curto para o chat. insertable_content é só o texto a colocar no documento, sem ofertas nem conselhos de conversa.",
          "Se o pedido não for para alterar o documento, insertable_content fica vazio e operation append.",
          parsed.data.selection ? `Texto selecionado no editor:\n${parsed.data.selection}` : "Não há texto selecionado.",
          parsed.data.documentTitle ? `Documento ativo: ${parsed.data.documentTitle}` : "",
          parsed.data.documentHtml ? `Estrutura do documento ativo:\n${documentOutline(parsed.data.documentHtml)}` : "",
        ].filter(Boolean).join("\n")
      : "";
    const rawReply = await completeChat(
      config,
      `${SYSTEM_PROMPT}\n\n${proposalPrompt}\n\nContexto:\n${assembled.context}`,
      turns,
      fetch,
      process.env,
      scope.scopeType === "proposal" ? { json: true, maxTokens: 2_500 } : {},
    );
    const structured = scope.scopeType === "proposal" ? readStructuredReply(rawReply) : null;
    const replyText = structured?.chatMessage || rawReply;
    let metadata: Record<string, unknown> | null = structured
      ? { kind: "document_insert", insertableContent: structured.insertableContent, operation: structured.operation, target: structured.target }
      : null;
    if (scope.scopeType === "tender" || scope.scopeType === "contract") {
      const extracted = await extractRequiredDocuments(config, assembled.context, [...turns, { role: "assistant", content: replyText }]);
      if (extracted.create.length > 0) {
        metadata = { kind: "offer_create", documents: extracted.create, attach: extracted.attach };
      }
    }
    const assistantMessage = await insertMessage(companyId, scope, "assistant", replyText, config.provider, config.model, metadata);
    return { userMessage, assistantMessage, provider: config.provider, model: config.model };
  } catch (error) {
    const message = error instanceof Error ? error.message : "O modelo não respondeu.";
    return reply.code(502).send({ error: "provider", message, userMessage });
  }
}

function documentOutline(html: string) {
  const headings = [...html.matchAll(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/gi)].map((match) => `- ${match[1].replace(/<[^>]+>/g, "").trim()}`);
  const placeholders = [...html.matchAll(/\[A PREENCHER:[^\]]*\]/gi)].map((match) => match[0]);
  const text = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 4_000);
  return [`Títulos:\n${headings.join("\n") || "(sem títulos)"}`, `Marcadores:\n${placeholders.join("\n") || "(nenhum)"}`, `Texto:\n${text}`].join("\n");
}

function readStructuredReply(raw: string) {
  try {
    const start = raw.indexOf("{");
    const end = raw.lastIndexOf("}");
    if (start < 0 || end <= start) return null;
    const parsed = JSON.parse(raw.slice(start, end + 1)) as { chat_message?: unknown; insertable_content?: unknown; operation?: unknown; target?: unknown };
    const chatMessage = typeof parsed.chat_message === "string" ? parsed.chat_message.trim() : "";
    if (!chatMessage) return null;
    const operation = typeof parsed.operation === "string" ? parsed.operation : "append";
    return {
      chatMessage,
      insertableContent: typeof parsed.insertable_content === "string" ? parsed.insertable_content.trim() : "",
      operation,
      target: typeof parsed.target === "string" ? parsed.target.trim() : "",
    };
  } catch {
    return null;
  }
}

async function insertMessage(
  companyId: string,
  scope: Scope,
  role: "user" | "assistant",
  content: string,
  provider: string | null,
  model: string | null,
  metadata: Record<string, unknown> | null = null,
) {
  const created = await pool.query(
    `INSERT INTO assistant_messages (company_id, scope_type, scope_id, role, content, provider, model, metadata)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)
     RETURNING id::text, role, content, provider, model, metadata, created_at AS "createdAt"`,
    [companyId, scope.scopeType, scope.scopeId, role, content, provider, model, metadata ? JSON.stringify(metadata) : null],
  );
  return created.rows[0];
}

async function clearHistory(companyId: string, scope: Scope) {
  await pool.query(
    `DELETE FROM assistant_messages WHERE company_id = $1 AND scope_type = $2 AND scope_id = $3`,
    [companyId, scope.scopeType, scope.scopeId],
  );
}

async function storeDocument(companyId: string, scope: Scope, body: unknown, reply: FastifyReply) {
  const parsed = uploadBody.safeParse(body);
  if (!parsed.success) return reply.code(400).send({ error: "invalid", message: "Envie o nome, o tipo e o conteúdo do ficheiro." });
  try {
    const buffer = decodeUpload(parsed.data.dataBase64);
    const extracted = await extractUpload(parsed.data.filename, parsed.data.mimeType, buffer);
    if (!extracted.text) {
      return reply.code(400).send({ error: "invalid", message: "Não foi possível extrair texto deste ficheiro." });
    }
    const created = await pool.query(
      `INSERT INTO assistant_documents (
         company_id, scope_type, scope_id, filename, mime_type, file_size, extracted_text, page_count
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id::text, filename, file_size AS "fileSize", page_count AS "pageCount",
                 char_length(extracted_text) AS "charCount", created_at AS "createdAt"`,
      [
        companyId,
        scope.scopeType,
        scope.scopeId,
        parsed.data.filename,
        parsed.data.mimeType,
        buffer.length,
        extracted.text,
        extracted.pageCount,
      ],
    );
    return reply.code(201).send({ document: created.rows[0] });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Não foi possível ler o ficheiro.";
    return reply.code(400).send({ error: "invalid", message });
  }
}

async function removeDocument(companyId: string, scope: Scope, docId: string, reply: FastifyReply) {
  const removed = await pool.query(
    `DELETE FROM assistant_documents
      WHERE id = $1 AND company_id = $2 AND scope_type = $3 AND scope_id = $4`,
    [docId, companyId, scope.scopeType, scope.scopeId],
  );
  if (!removed.rowCount) return reply.code(404).send({ error: "not_found", message: "Documento desconhecido." });
  return reply.code(204).send();
}
