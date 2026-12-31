import { pool } from "./db.js";
import { assembleProposalContext, completeChat, resolveProvider, unconfiguredMessage } from "./ai-assistant.js";
import { parseModelJson, sanitizeProposalHtml } from "./proposal-html.js";
import { listSectionTitles, persistGeneratedProposal } from "./proposal-generate.js";
import { separateEmbeddedDocuments } from "./proposal-documents.js";

export type FillAction = "start" | "answer" | "skip" | "stop" | "resume";

type FillSession = {
  documentId: string;
  status: "asking" | "stopped" | "done";
  question: string | null;
  suggestions: string[];
  filled: string[];
  openItems: string[];
};

export async function runFillInterview(input: {
  companyId: string;
  proposalId: string;
  authorId: string;
  documentId: string;
  action: FillAction;
  answer?: string;
  saveToNotes?: boolean;
  complete?: typeof completeChat;
}) {
  const config = resolveProvider();
  if (!config.configured) {
    return { status: 503 as const, body: { error: "unconfigured", message: unconfiguredMessage(config) } };
  }
  const latest = await pool.query<{ sections: Record<string, string> }>(
    `SELECT v.sections
       FROM proposal_versions v
       JOIN proposals p ON p.id = v.proposal_id
      WHERE p.id = $1 AND p.company_id = $2
      ORDER BY v.version_number DESC LIMIT 1`,
    [input.proposalId, input.companyId],
  );
  if (!latest.rows[0]) return { status: 404 as const, body: { error: "not_found", message: "Proposta desconhecida." } };
  const documents = listSectionTitles(latest.rows[0].sections);
  const document = documents.find((item) => item.id === input.documentId);
  if (!document) return { status: 400 as const, body: { error: "invalid", message: "Indique o documento a preencher." } };

  const existing = await readSession(input.proposalId, input.documentId);
  if (input.action === "stop") {
    const stopped = await writeSession(input.proposalId, {
      documentId: input.documentId,
      status: "stopped",
      question: existing?.question ?? null,
      suggestions: existing?.suggestions ?? [],
      filled: existing?.filled ?? [],
      openItems: existing?.openItems ?? [],
    });
    return { status: 200 as const, body: { session: stopped, message: "Parei o preenchimento. Pode retomar mais tarde." } };
  }
  if (input.action === "resume" && existing?.status === "asking" && existing.question) {
    return { status: 200 as const, body: { session: existing, message: existing.question, suggestions: existing.suggestions } };
  }

  const assembled = await assembleProposalContext(input.companyId, input.proposalId);
  const notes = await readNotes(input.proposalId);
  const html = latest.rows[0].sections[document.id] ?? "";
  const complete = input.complete ?? completeChat;
  const answer = input.action === "skip" ? "(saltar esta pergunta)" : input.answer?.trim() ?? "";

  if ((input.action === "answer" || input.action === "skip") && answer) {
    const raw = await complete(
      config,
      [
        "Atualiza apenas este documento de proposta com a resposta do utilizador.",
        "Devolve JSON: {\"html\": string, \"filled\": string[], \"question\": string|null, \"suggestions\": string[], \"done\": boolean, \"summary\": string, \"open\": string[]}.",
        "O HTML é só deste documento. Não incluas títulos de outros documentos nem numeração global.",
        "Substitui os marcadores [A PREENCHER: ...] que a resposta resolve. Não inventes factos.",
        `Documento: ${document.title}`,
        `HTML atual:\n${html.slice(0, 12_000)}`,
        `Pergunta anterior: ${existing?.question ?? ""}`,
        `Notas:\n${notes}`,
        `Contexto:\n${assembled?.context.slice(0, 16_000) ?? ""}`,
      ].join("\n"),
      [{ role: "user", content: answer }],
      fetch,
      process.env,
      { json: true, maxTokens: 4_000 },
    );
    const parsed = parseModelJson(raw);
    const nextHtml = typeof parsed.html === "string" ? sanitizeProposalHtml(parsed.html) : html;
    const separated = separateEmbeddedDocuments(
      { ...latest.rows[0].sections, [document.id]: nextHtml },
      documents,
    );
    await persistGeneratedProposal(input.proposalId, input.authorId, latest.rows[0].sections, separated.sections, `Documento atualizado: ${document.title}.`);
    if (input.saveToNotes && input.answer?.trim()) {
      await appendNote(input.proposalId, document.id, input.answer.trim());
    }
    const done = parsed.done === true || !parsed.question;
    const session = await writeSession(input.proposalId, {
      documentId: document.id,
      status: done ? "done" : "asking",
      question: done ? null : String(parsed.question),
      suggestions: stringList(parsed.suggestions),
      filled: stringList(parsed.filled),
      openItems: stringList(parsed.open),
    });
    const message = done
      ? String(parsed.summary || `Terminei o preenchimento de ${document.title}.`)
      : String(parsed.question);
    return { status: 200 as const, body: { session, message, suggestions: session.suggestions, sections: separated.sections } };
  }

  const raw = await complete(
    config,
    [
      "Preencher com perguntas. Olha para este documento e diz o que falta.",
      "Devolve JSON: {\"question\": string, \"suggestions\": string[], \"missing\": string[], \"done\": boolean, \"summary\": string}.",
      "Faz UMA pergunta clara. Se não faltar nada, done=true e um resumo.",
      "Se o documento estiver vazio ou só tiver o título, não o dês como concluído. Pergunta o que deve incluir, a periodicidade, o formato e os dados em falta.",
      `Documento: ${document.title}`,
      `HTML:\n${html.slice(0, 12_000)}`,
      `Notas:\n${notes}`,
      `Contexto:\n${assembled?.context.slice(0, 16_000) ?? ""}`,
    ].join("\n"),
    [{ role: "user", content: "Qual é a próxima pergunta para preencher este documento?" }],
    fetch,
    process.env,
    { json: true, maxTokens: 800 },
  );
  const parsed = parseModelJson(raw);
  const plain = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  const empty = plain.length < 40 || plain.toLowerCase() === document.title.toLowerCase();
  if (empty && (parsed.done === true || typeof parsed.question !== "string" || !parsed.question.trim())) {
    parsed.done = false;
    parsed.question = `O documento «${document.title}» ainda está vazio. O que deve incluir, com que periodicidade e em que formato?`;
    parsed.suggestions = ["Relatório após cada intervenção", "Relatório mensal", "Modelo pedido pela entidade"];
    parsed.missing = ["conteúdo", "periodicidade", "formato"];
  }
  const done = parsed.done === true || typeof parsed.question !== "string" || !parsed.question.trim();
  const session = await writeSession(input.proposalId, {
    documentId: document.id,
    status: done ? "done" : "asking",
    question: done ? null : String(parsed.question),
    suggestions: stringList(parsed.suggestions),
    filled: existing?.filled ?? [],
    openItems: stringList(parsed.missing),
  });
  return {
    status: 200 as const,
    body: {
      session,
      message: done ? String(parsed.summary || "Este documento já está preenchido.") : session.question,
      suggestions: session.suggestions,
    },
  };
}

export async function readNotes(proposalId: string) {
  const row = await pool.query<{ body: string; documentNotes: Record<string, string> }>(
    `SELECT body, document_notes AS "documentNotes" FROM proposal_notes WHERE proposal_id = $1`,
    [proposalId],
  );
  const notes = row.rows[0];
  if (!notes) return "Sem notas.";
  const perDocument = Object.entries(notes.documentNotes ?? {}).map(([id, text]) => `${id}: ${text}`).join("\n");
  return [notes.body, perDocument].filter(Boolean).join("\n") || "Sem notas.";
}

async function appendNote(proposalId: string, documentId: string, answer: string) {
  await pool.query(
    `INSERT INTO proposal_notes (proposal_id, body, document_notes)
     VALUES ($1, '', jsonb_build_object($2::text, $3::text))
     ON CONFLICT (proposal_id) DO UPDATE SET
       document_notes = proposal_notes.document_notes || jsonb_build_object($2::text, concat_ws(E'\\n', proposal_notes.document_notes->>$2, $3::text)),
       updated_at = now()`,
    [proposalId, documentId, answer],
  );
}

async function readSession(proposalId: string, documentId: string): Promise<FillSession | null> {
  const row = await pool.query<FillSession>(
    `SELECT document_id AS "documentId", status, question, suggestions, filled, open_items AS "openItems"
       FROM proposal_fill_sessions WHERE proposal_id = $1 AND document_id = $2`,
    [proposalId, documentId],
  );
  return row.rows[0] ?? null;
}

async function writeSession(proposalId: string, session: FillSession) {
  await pool.query(
    `INSERT INTO proposal_fill_sessions (proposal_id, document_id, status, question, suggestions, filled, open_items, updated_at)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7::jsonb, now())
     ON CONFLICT (proposal_id, document_id) DO UPDATE SET
       status = EXCLUDED.status, question = EXCLUDED.question, suggestions = EXCLUDED.suggestions,
       filled = EXCLUDED.filled, open_items = EXCLUDED.open_items, updated_at = now()`,
    [proposalId, session.documentId, session.status, session.question, JSON.stringify(session.suggestions), JSON.stringify(session.filled), JSON.stringify(session.openItems)],
  );
  return session;
}

function stringList(value: unknown) {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string").slice(0, 8) : [];
}
