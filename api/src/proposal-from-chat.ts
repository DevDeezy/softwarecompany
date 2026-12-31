import { pool } from "./db.js";
import {
  assembleContractContext,
  assembleTenderContext,
  completeChat,
  resolveProvider,
  unconfiguredMessage,
  type ChatTurn,
  type ProviderConfig,
} from "./ai-assistant.js";
import { parseModelJson } from "./proposal-html.js";
import { generateProposalContent, listSectionTitles } from "./proposal-generate.js";
import { getPublicTenderReference, drNumberFromExtra } from "./tender-reference.js";
import { loadSourceDocumentTexts } from "./source-documents.js";

export type RequiredDocument = { title: string; purpose: string };
export type AttachItem = { title: string; vaultName: string | null; vaultId: string | null };

export type ChatProposalResult = {
  proposalId: string;
  created: boolean;
  addedToExisting: boolean;
  documents: RequiredDocument[];
  attach: AttachItem[];
  publicReference: string;
  message: string;
};

const ATTACH_ONLY = /certid[aã]o|finan[cç]as|seguran[cç]a social|registo criminal|declara[cç][aã]o de n[aã]o d[ií]vida|alvar[aá]|seguro de acidentes/i;

export function looksLikeCreateRequest(text: string) {
  const clean = text.trim();
  if (/\?/.test(clean) && !/\b(cria-os|cria esses|create them)\b/i.test(clean)) return false;
  if (/^(sim,?\s*)?(cria|cria-os|cria-as|criar|create them|create)[.!]?$/i.test(clean)) return true;
  return /\b(cria(?:-os|-as)?|criar|gera(?:r)?|faz(?:er)?|prepara(?:r)?|create|generate)\b/i.test(clean)
    && /\b(os|as|isso|estes|estas|documentos|proposta|them|these)\b/i.test(clean);
}

export function parseRequiredDocuments(raw: unknown): { create: RequiredDocument[]; attach: AttachItem[] } {
  const record = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
  const create = Array.isArray(record.create) ? record.create : Array.isArray(record.documents) ? record.documents : [];
  const attach = Array.isArray(record.attach) ? record.attach : [];
  return {
    create: create.flatMap((item) => {
      if (!item || typeof item !== "object") return [];
      const row = item as { title?: unknown; purpose?: unknown };
      const title = typeof row.title === "string" ? row.title.trim() : "";
      if (title.length < 3 || ATTACH_ONLY.test(title)) return [];
      return [{ title: title.slice(0, 160), purpose: typeof row.purpose === "string" ? row.purpose.trim().slice(0, 300) : "" }];
    }),
    attach: attach.flatMap((item) => {
      if (!item || typeof item !== "object") return [];
      const row = item as { title?: unknown; vaultName?: unknown; vaultId?: unknown };
      const title = typeof row.title === "string" ? row.title.trim() : "";
      if (!title) return [];
      return [{
        title: title.slice(0, 160),
        vaultName: typeof row.vaultName === "string" ? row.vaultName : null,
        vaultId: typeof row.vaultId === "string" ? row.vaultId : null,
      }];
    }),
  };
}

export function documentsFromAssistantText(text: string): RequiredDocument[] {
  const lines = text.split(/\n+/).map((line) => line.replace(/^[-*•\d.)\s]+/, "").trim()).filter(Boolean);
  const found: RequiredDocument[] = [];
  for (const line of lines) {
    const title = line.split(/[:.–-]/)[0]?.trim() ?? "";
    if (title.length < 4 || title.length > 120) continue;
    if (!/proposta|declara|mem[oó]ria|plano|pre[cç]o|anexo|habilita/i.test(title)) continue;
    if (ATTACH_ONLY.test(title)) continue;
    if (found.some((item) => item.title.toLowerCase() === title.toLowerCase())) continue;
    found.push({ title, purpose: line.slice(title.length).replace(/^[:.–\-\s]+/, "").slice(0, 300) });
  }
  return found.slice(0, 12);
}

export async function detectCreateIntent(
  config: ProviderConfig,
  turns: ChatTurn[],
  complete: typeof completeChat = completeChat,
) {
  const last = turns.at(-1)?.content ?? "";
  try {
    const raw = await complete(
      config,
      [
        "Classifica a intenção do utilizador numa conversa sobre um concurso público.",
        "Devolve apenas JSON: {\"intent\":\"create_proposal\"|\"answer\"}.",
        "Usa create_proposal só quando o utilizador pede para criar, gerar ou preparar os documentos ou a proposta já discutidos.",
        "Perguntas sobre quais documentos são precisos são intent answer.",
      ].join(" "),
      turns.slice(-6),
      fetch,
      process.env,
      { json: true, maxTokens: 200 },
    );
    const parsed = parseModelJson(raw);
    if (parsed.intent === "create_proposal" || parsed.intent === "answer") return parsed.intent;
  } catch {
    // Fall through to the explicit-request fallback.
  }
  return looksLikeCreateRequest(last) ? "create_proposal" : "answer";
}

export async function extractRequiredDocuments(
  config: ProviderConfig,
  context: string,
  turns: ChatTurn[],
  complete: typeof completeChat = completeChat,
) {
  try {
    const raw = await complete(
      config,
      [
        "Extrai a lista de documentos que a empresa deve redigir para concorrer.",
        "Devolve apenas JSON: {\"create\":[{\"title\":\"...\",\"purpose\":\"...\"}],\"attach\":[{\"title\":\"...\"}]}.",
        "Em create inclui só peças que a empresa escreve: propostas, declarações, memórias, planos, anexos do programa.",
        "Em attach inclui certidões, registos e outros documentos que a empresa junta mas não redige.",
        "Não inventes documentos que não estejam na conversa ou no contexto.",
        `Contexto:\n${context.slice(0, 24_000)}`,
      ].join(" "),
      turns.slice(-8),
      fetch,
      process.env,
      { json: true, maxTokens: 1_200 },
    );
    const parsed = parseRequiredDocuments(parseModelJson(raw));
    if (parsed.create.length > 0) return parsed;
  } catch {
    // Use the previous assistant answer when the model does not return JSON.
  }
  const previous = [...turns].reverse().find((turn) => turn.role === "assistant")?.content ?? "";
  return { create: documentsFromAssistantText(previous), attach: [] as AttachItem[] };
}

async function vaultMatches(companyId: string, attach: AttachItem[]) {
  const vault = await pool.query<{ id: string; name: string; docType: string }>(
    `SELECT id::text, name, doc_type AS "docType" FROM vault_documents WHERE company_id = $1 ORDER BY name`,
    [companyId],
  );
  return attach.map((item) => {
    const needle = item.title.toLowerCase();
    const match = vault.rows.find((row) => {
      const hay = `${row.name} ${row.docType}`.toLowerCase();
      if (/finan/.test(needle) && /finan/.test(hay)) return true;
      if (/seguran/.test(needle) && /seguran|social/.test(hay)) return true;
      if (/criminal/.test(needle) && /criminal/.test(hay)) return true;
      if (/alvar/.test(needle) && /alvar/.test(hay)) return true;
      return hay.includes(needle.slice(0, 18));
    });
    return { title: item.title, vaultName: match?.name ?? null, vaultId: match?.id ?? null };
  });
}

async function resolveTenderForScope(scopeType: "tender" | "contract", scopeId: string) {
  if (scopeType === "tender") return scopeId;
  const contract = await pool.query<{ announcementNumber: string | null }>(
    `SELECT announcement_number AS "announcementNumber" FROM contracts WHERE id = $1`,
    [scopeId],
  );
  const announcement = contract.rows[0]?.announcementNumber?.trim();
  if (!announcement) return null;
  const tender = await pool.query<{ id: string }>(
    `SELECT id::text FROM tenders WHERE announcement_number = $1 ORDER BY publication_date DESC NULLS LAST LIMIT 1`,
    [announcement],
  );
  return tender.rows[0]?.id ?? null;
}

function normalizeTitle(title: string) {
  return title.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export async function createProposalFromChat(input: {
  companyId: string;
  userId: string;
  scopeType: "tender" | "contract";
  scopeId: string;
  documents?: RequiredDocument[];
  mode?: "add" | "new";
  complete?: typeof completeChat;
}) {
  const config = resolveProvider();
  if (!config.configured) {
    return { status: 503 as const, body: { error: "unconfigured", message: unconfiguredMessage(config) } };
  }
  const tenderId = await resolveTenderForScope(input.scopeType, input.scopeId);
  if (!tenderId) {
    return { status: 400 as const, body: { error: "invalid", message: "Não encontrei o concurso deste contrato para criar a proposta." } };
  }
  const tender = await pool.query<{
    title: string;
    announcementNumber: string | null;
    procedureCode: string | null;
    externalId: string | null;
    extra: unknown;
  }>(
    `SELECT title, announcement_number AS "announcementNumber", procedure_code AS "procedureCode",
            external_id AS "externalId", extra
       FROM tenders WHERE id = $1`,
    [tenderId],
  );
  const row = tender.rows[0];
  if (!row) return { status: 404 as const, body: { error: "not_found", message: "Concurso desconhecido." } };
  const publicReference = getPublicTenderReference({
    announcementNumber: row.announcementNumber,
    procedureCode: row.procedureCode,
    externalId: row.externalId,
    drNumber: drNumberFromExtra(row.extra),
    title: row.title,
  });

  const assembled = input.scopeType === "tender"
    ? await assembleTenderContext(input.companyId, tenderId)
    : await assembleContractContext(input.companyId, input.scopeId);
  const history = await pool.query<ChatTurn>(
    `SELECT role, content FROM assistant_messages
      WHERE company_id = $1 AND scope_type = $2 AND scope_id = $3
      ORDER BY created_at DESC LIMIT 12`,
    [input.companyId, input.scopeType, input.scopeId],
  );
  const turns = history.rows.reverse();
  const complete = input.complete ?? completeChat;
  const extracted = input.documents?.length
    ? { create: input.documents, attach: [] as AttachItem[] }
    : await extractRequiredDocuments(config, assembled?.context ?? "", turns, complete);
  const sourceTexts = await loadSourceDocumentTexts("tender", tenderId);
  if (extracted.create.length === 0 && sourceTexts.length > 0) {
    const again = await extractRequiredDocuments(
      config,
      `${assembled?.context ?? ""}\n${sourceTexts.map((document) => document.extractedText.slice(0, 4_000)).join("\n")}`,
      turns,
      complete,
    );
    extracted.create = again.create;
    extracted.attach = again.attach;
  }
  if (extracted.create.length === 0) {
    return { status: 400 as const, body: { error: "invalid", message: "Não encontrei documentos para criar. Peça primeiro a lista de documentos do concurso." } };
  }
  const attach = await vaultMatches(input.companyId, extracted.attach.length > 0 ? extracted.attach : [
    { title: "Certidão de não dívida às Finanças", vaultName: null, vaultId: null },
    { title: "Certidão de não dívida à Segurança Social", vaultName: null, vaultId: null },
  ]);

  const existing = await pool.query<{ id: string; title: string }>(
    `SELECT id::text, title FROM proposals
      WHERE company_id = $1 AND tender_id = $2 AND status IN ('rascunho', 'em-revisao')
      ORDER BY updated_at DESC LIMIT 1`,
    [input.companyId, tenderId],
  );
  if (existing.rows[0] && !input.mode) {
    return {
      status: 200 as const,
      body: {
        needsChoice: true,
        existingProposalId: existing.rows[0].id,
        existingTitle: existing.rows[0].title,
        documents: extracted.create,
        attach,
        publicReference,
      },
    };
  }

  let proposalId = existing.rows[0]?.id ?? "";
  let created = false;
  if (!proposalId || input.mode === "new") {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        `UPDATE proposals SET position = position + 1 WHERE company_id = $1 AND status = 'rascunho'`,
        [input.companyId],
      );
      const inserted = await client.query<{ id: string }>(
        `INSERT INTO proposals (company_id, tender_id, author_id, title, status, position, checklist)
         VALUES ($1, $2, $3, $4, 'rascunho', 0, '[]'::jsonb)
         RETURNING id::text`,
        [input.companyId, tenderId, input.userId, `Proposta — ${row.title}`.slice(0, 300)],
      );
      proposalId = inserted.rows[0].id;
      const sections = sectionsForDocuments(extracted.create, publicReference);
      await client.query(
        `INSERT INTO proposal_versions (proposal_id, version_number, author_id, note, sections)
         VALUES ($1, 1, $2, $3, $4::jsonb)`,
        [proposalId, input.userId, "Proposta criada a partir do assistente.", JSON.stringify(sections)],
      );
      await client.query("COMMIT");
      created = true;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  } else {
    await addMissingDocuments(proposalId, input.userId, extracted.create, publicReference);
  }

  const latest = await pool.query<{ sections: Record<string, string> }>(
    `SELECT sections FROM proposal_versions WHERE proposal_id = $1 ORDER BY version_number DESC LIMIT 1`,
    [proposalId],
  );
  const current = listSectionTitles(latest.rows[0]?.sections ?? {});
  const missing = extracted.create.filter((document) => {
    const match = current.find((item) => normalizeTitle(item.title) === normalizeTitle(document.title));
    const html = match ? latest.rows[0]?.sections[match.id] ?? "" : "";
    return !html.replace(/<[^>]+>/g, "").trim();
  });
  for (const document of missing) {
    const key = current.find((item) => normalizeTitle(item.title) === normalizeTitle(document.title))?.id;
    if (!key) continue;
    const generated = await generateProposalContent(input.companyId, proposalId, input.userId, {
      mode: "section",
      sectionKey: key,
      instructions: `Redige o documento «${document.title}». ${document.purpose} Usa a referência pública ${publicReference}. Não uses identificadores internos.`,
    }, complete);
    if (generated.status !== 200) {
      throw new Error("message" in generated.body ? generated.body.message : "Não foi possível preencher os documentos.");
    }
  }

  const result: ChatProposalResult = {
    proposalId,
    created,
    addedToExisting: !created,
    documents: extracted.create,
    attach,
    publicReference,
    message: summaryMessage(created, extracted.create, attach, publicReference),
  };
  return { status: 200 as const, body: result };
}

function sectionsForDocuments(documents: RequiredDocument[], _publicReference: string) {
  const order: string[] = [];
  const titles: Record<string, string> = {};
  const sections: Record<string, string> = {};
  for (const document of documents) {
    const id = `custom-${crypto.randomUUID()}`;
    order.push(id);
    titles[id] = document.title;
    sections[id] = "";
  }
  sections.__documents = JSON.stringify({ version: 2, order, titles, layout: {} });
  return sections;
}

async function addMissingDocuments(proposalId: string, userId: string, documents: RequiredDocument[], _publicReference: string) {
  const latest = await pool.query<{ sections: Record<string, string>; version: number }>(
    `SELECT sections, version_number AS version FROM proposal_versions WHERE proposal_id = $1 ORDER BY version_number DESC LIMIT 1`,
    [proposalId],
  );
  const sections = { ...(latest.rows[0]?.sections ?? {}) };
  const current = listSectionTitles(sections);
  const nextDocs = [...current];
  for (const document of documents) {
    if (nextDocs.some((item) => normalizeTitle(item.title) === normalizeTitle(document.title))) continue;
    const id = `custom-${crypto.randomUUID()}`;
    nextDocs.push({ id, title: document.title });
    sections[id] = "";
  }
  sections.__documents = JSON.stringify({
    version: 2,
    order: nextDocs.map((item) => item.id),
    titles: Object.fromEntries(nextDocs.map((item) => [item.id, item.title])),
    layout: {},
  });
  await pool.query(
    `INSERT INTO proposal_versions (proposal_id, version_number, author_id, note, sections)
     SELECT $1, COALESCE(MAX(version_number), 0) + 1, $2, $3, $4::jsonb
       FROM proposal_versions WHERE proposal_id = $1`,
    [proposalId, userId, "Documentos acrescentados a partir do assistente.", JSON.stringify(sections)],
  );
}

function summaryMessage(created: boolean, documents: RequiredDocument[], attach: AttachItem[], publicReference: string) {
  const createdLines = documents.map((document) => `• ${document.title}`).join("\n");
  const attachLines = attach.map((item) => item.vaultName ? `• ${item.title} — Cofre: ${item.vaultName}` : `• ${item.title}`).join("\n");
  return [
    created ? `Criei a proposta para ${publicReference} com estes documentos:` : `Acrescentei à proposta de ${publicReference} os documentos em falta:`,
    createdLines,
    attachLines ? `Para anexar:\n${attachLines}` : "",
  ].filter(Boolean).join("\n");
}
