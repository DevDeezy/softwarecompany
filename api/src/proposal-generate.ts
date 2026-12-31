import { pool } from "./db.js";
import {
  assembleProposalContext,
  clip,
  completeChat,
  htmlToText,
  resolveProvider,
  unconfiguredMessage,
} from "./ai-assistant.js";
import { parseModelJson, sanitizeProposalHtml } from "./proposal-html.js";
import { vaultValidity, VAULT_TYPE_LABEL, VAULT_VALIDITY_LABEL, isVaultType } from "./vault-status.js";
import { documentHasBody, separateEmbeddedDocuments } from "./proposal-documents.js";

export const STANDARD_SECTIONS = [
  { id: "identificacao", title: "Identificação do concorrente" },
  { id: "preco", title: "Preço e prazo" },
  { id: "memoria", title: "Memória descritiva" },
  { id: "meios", title: "Meios humanos e equipamento" },
  { id: "seguranca", title: "Segurança e saúde" },
  { id: "declaracoes", title: "Habilitação e declarações" },
] as const;

const META_KEY = "__documents";

export type GenerateMode = "all" | "section" | "new_document";

export type GenerateRequest = {
  mode: GenerateMode;
  sectionKey?: string;
  title?: string;
  instructions?: string;
};

export async function assembleGenerationContext(companyId: string, proposalId: string, instructions?: string) {
  const base = await assembleProposalContext(companyId, proposalId);
  if (!base) return null;
  const company = await pool.query<{ name: string; nipc: string; alvaraNumber: string | null }>(
    `SELECT name, nipc, alvara_number AS "alvaraNumber" FROM companies WHERE id = $1`,
    [companyId],
  );
  const nipc = company.rows[0]?.nipc ?? "";
  const [qualifications, vault, contracts, latest] = await Promise.all([
    pool.query<{ subcategoryId: string; classe: number; subcategory: string; category: string }>(
      `SELECT q.subcategory_id AS "subcategoryId", q.classe,
              s.name AS subcategory, c.name AS category
         FROM company_qualifications q
         JOIN alvara_subcategories s ON s.id = q.subcategory_id
         JOIN alvara_categories c ON c.id = s.category_id
        WHERE q.company_id = $1
        ORDER BY q.subcategory_id`,
      [companyId],
    ),
    pool.query<{ name: string; docType: string; expiresAt: string | null; indefinite: boolean }>(
      `SELECT name, doc_type AS "docType", expires_at::text AS "expiresAt", indefinite
         FROM vault_documents WHERE company_id = $1 ORDER BY name`,
      [companyId],
    ),
    nipc
      ? pool.query<{ object: string | null; price: string | null; signingDate: string | null; authorityName: string | null }>(
          `SELECT object, price::text, signing_date::text AS "signingDate", authority_name AS "authorityName"
             FROM contracts
            WHERE $1 = ANY (winner_nifs)
            ORDER BY signing_date DESC NULLS LAST
            LIMIT 5`,
          [nipc],
        )
      : Promise.resolve({ rows: [] as { object: string | null; price: string | null; signingDate: string | null; authorityName: string | null }[] }),
    pool.query<{ sections: Record<string, string> }>(
      `SELECT sections FROM proposal_versions WHERE proposal_id = $1 ORDER BY version_number DESC LIMIT 1`,
      [proposalId],
    ),
  ]);
  const sections = latest.rows[0]?.sections ?? {};
  const documents = listSectionTitles(sections);
  const sectionSummary = documents.map((document) => {
    const text = clip(htmlToText(sections[document.id] ?? ""), 1_200);
    return `- ${document.id} · ${document.title}\n${text || "(vazio)"}`;
  }).join("\n\n");
  const alvara = qualifications.rows.length === 0
    ? "Sem habilitações gravadas."
    : qualifications.rows.map((item) => `${item.category} / ${item.subcategory} (${item.subcategoryId}), classe ${item.classe}`).join("; ");
  const vaultText = vault.rows.length === 0
    ? "O Cofre não tem documentos."
    : vault.rows.map((document) => {
        const type = isVaultType(document.docType) ? VAULT_TYPE_LABEL[document.docType] : document.docType;
        return `${document.name} · ${type} · ${VAULT_VALIDITY_LABEL[vaultValidity(document)]}`;
      }).join("\n");
  const experience = contracts.rows.length === 0
    ? "Não há contratos ganhos por este NIPC na base. Não inventes obras anteriores."
    : contracts.rows.map((row) => `${row.signingDate ?? "data por indicar"} · ${row.authorityName ?? "entidade por indicar"} · ${row.object ?? "objeto por indicar"} · ${row.price ?? "preço por indicar"}`).join("\n");
  const context = [
    base.context,
    `Alvará da empresa: n.º ${company.rows[0]?.alvaraNumber ?? "por indicar"}`,
    `Habilitações detalhadas: ${alvara}`,
    `Documentos do Cofre:\n${vaultText}`,
    `Contratos ganhos pelo NIPC ${nipc || "por indicar"}:\n${experience}`,
    `Documentos atuais da proposta:\n${sectionSummary || "A proposta ainda não tem documentos preenchidos."}`,
    `Notas da proposta:\n${await loadProposalNotes(proposalId)}`,
    instructions?.trim() ? `Instruções do utilizador:\n${instructions.trim()}` : "",
  ].filter(Boolean).join("\n\n");
  return { context: clip(context, 70_000), sections, documents };
}

async function loadProposalNotes(proposalId: string) {
  try {
    const row = await pool.query<{ body: string }>(
      `SELECT body FROM proposal_notes WHERE proposal_id = $1`,
      [proposalId],
    );
    return row.rows[0]?.body?.trim() || "Sem notas.";
  } catch {
    return "Sem notas.";
  }
}

const STANDARD_TITLES = new Map(STANDARD_SECTIONS.map((section) => [section.id, section.title]));

export function listSectionTitles(sections: Record<string, string>) {
  const meta = readMeta(sections);
  if ((meta.version ?? 0) >= 2) {
    return meta.order
      .filter((id) => id && id !== META_KEY)
      .map((id) => ({ id, title: meta.titles[id] || STANDARD_TITLES.get(id as typeof STANDARD_SECTIONS[number]["id"]) || "Documento" }));
  }
  const standard = STANDARD_SECTIONS.map((section) => ({ id: section.id, title: meta.titles[section.id] || section.title }));
  const customIds = [
    ...meta.order.filter((id) => id.startsWith("custom-")),
    ...Object.keys(sections).filter((id) => id.startsWith("custom-") && !meta.order.includes(id)),
  ];
  const custom = [...new Set(customIds)].map((id) => ({ id, title: meta.titles[id] || "Documento" }));
  const known = new Set([...standard, ...custom].map((item) => item.id));
  const extra = Object.keys(sections)
    .filter((id) => id !== META_KEY && !known.has(id))
    .map((id) => ({ id, title: meta.titles[id] || id }));
  return [...standard, ...custom, ...extra];
}

export async function persistGeneratedProposal(
  proposalId: string,
  authorId: string,
  current: Record<string, string>,
  next: Record<string, string>,
  note: string,
) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const snapshot = await client.query<{ versionNumber: number }>(
      `INSERT INTO proposal_versions (proposal_id, version_number, author_id, note, sections)
       SELECT $1, COALESCE(MAX(version_number), 0) + 1, $2, $3, $4::jsonb
         FROM proposal_versions WHERE proposal_id = $1
       RETURNING version_number AS "versionNumber"`,
      [proposalId, authorId, "Cópia antes da geração com IA.", JSON.stringify(current)],
    );
    const saved = await client.query<{ versionNumber: number }>(
      `INSERT INTO proposal_versions (proposal_id, version_number, author_id, note, sections)
       SELECT $1, COALESCE(MAX(version_number), 0) + 1, $2, $3, $4::jsonb
         FROM proposal_versions WHERE proposal_id = $1
       RETURNING version_number AS "versionNumber"`,
      [proposalId, authorId, note, JSON.stringify(next)],
    );
    await client.query(`UPDATE proposals SET updated_at = now() WHERE id = $1`, [proposalId]);
    await client.query("COMMIT");
    return { snapshotVersion: snapshot.rows[0].versionNumber, versionNumber: saved.rows[0].versionNumber };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function generateProposalContent(
  companyId: string,
  proposalId: string,
  authorId: string,
  request: GenerateRequest,
  complete: typeof completeChat = completeChat,
) {
  const config = resolveProvider();
  if (!config.configured) {
    return { status: 503 as const, body: { error: "unconfigured", message: unconfiguredMessage(config) } };
  }
  const assembled = await assembleGenerationContext(companyId, proposalId, request.instructions);
  if (!assembled) return { status: 404 as const, body: { error: "not_found", message: "Proposta desconhecida." } };

  const documents = assembled.documents;
  if (request.mode === "section" && !documents.some((document) => document.id === request.sectionKey)) {
    return { status: 400 as const, body: { error: "invalid", message: "Indique o documento a preencher." } };
  }

  const target = request.mode === "all"
    ? documents
    : request.mode === "section"
      ? documents.filter((document) => document.id === request.sectionKey)
      : [{ id: `custom-${crypto.randomUUID()}`, title: request.title?.trim() || "" }];

  const next = { ...assembled.sections };
  const jobs = request.mode === "all" ? target : [target[0]];
  for (const document of jobs) {
    const prompt = [
      "Redige documentos de uma proposta de construção em português europeu, com linguagem de contratação pública.",
      "Devolve apenas JSON válido com a forma {\"title\": string, \"sections\": { \"chave\": \"html\" }}.",
      "O HTML só pode usar h1, h2, h3, p, ul, ol, li, table, thead, tbody, tr, th, td, strong.",
      "Usa apenas factos presentes no contexto. Quando faltar um preço, prazo, certificação, meio ou obra da empresa, escreve [A PREENCHER: ...].",
      "Não inventes contratos, valores, nem habilitações.",
      "Cada documento é um ficheiro independente. O HTML de um documento não pode incluir o título, o número nem o texto de outro documento.",
      request.mode === "new_document"
        ? `Cria um documento novo. ${document.title ? `Título pedido: ${document.title}.` : "Sugere um título adequado."} Usa a chave ${document.id}.`
        : `Preenche apenas o documento ${document.id} (${document.title}). Não menciones os outros documentos.`,
      request.instructions?.trim() ? `Instruções adicionais: ${request.instructions.trim()}` : "",
    ].filter(Boolean).join("\n");
    const raw = await complete(
      config,
      `${prompt}\n\nContexto:\n${assembled.context}`,
      [{ role: "user", content: "Gera o JSON pedido." }],
      fetch,
      process.env,
      { json: true, maxTokens: 8_000 },
    );
    const parsed = parseModelJson(raw);
    const generated = parsed.sections && typeof parsed.sections === "object" ? parsed.sections as Record<string, unknown> : {};
    const html = typeof generated[document.id] === "string"
      ? generated[document.id] as string
      : typeof parsed.html === "string"
        ? parsed.html
        : "";
    if (!html.trim()) throw new Error(`O modelo não devolveu o documento ${document.title || "novo"}.`);
    next[document.id] = sanitizeProposalHtml(html);
    if (request.mode === "new_document") {
      const title = (typeof parsed.title === "string" && parsed.title.trim()) || document.title || "Documento";
      next[META_KEY] = writeMeta(assembled.sections, document.id, title);
    }
  }
  if (request.mode !== "new_document") {
    const separated = separateEmbeddedDocuments(next, listSectionTitles(next));
    Object.assign(next, separated.sections);
    for (const document of target) {
      if (!documentHasBody(next[document.id] ?? "")) {
        throw new Error(`O documento ${document.title} ficou sem texto.`);
      }
    }
  }

  const saved = await persistGeneratedProposal(
    proposalId,
    authorId,
    assembled.sections,
    next,
    request.mode === "all"
      ? "Documentos gerados com IA."
      : request.mode === "section"
        ? "Documento preenchido com IA."
        : "Documento criado com IA.",
  );
  return {
    status: 200 as const,
    body: {
      sections: next,
      snapshotVersion: saved.snapshotVersion,
      versionNumber: saved.versionNumber,
      provider: config.provider,
      model: config.model,
    },
  };
}

function readMeta(sections: Record<string, string>) {
  try {
    const parsed = JSON.parse(sections[META_KEY] ?? "{}") as { version?: number; order?: string[]; titles?: Record<string, string>; layout?: unknown };
    return { version: parsed.version, order: parsed.order ?? [], titles: parsed.titles ?? {}, layout: parsed.layout };
  } catch {
    return { version: undefined, order: [] as string[], titles: {} as Record<string, string>, layout: undefined };
  }
}

function writeMeta(sections: Record<string, string>, id: string, title: string) {
  const meta = readMeta(sections);
  const current = listSectionTitles(sections);
  const order = [...current.map((document) => document.id).filter((item) => item !== id), id];
  const titles = Object.fromEntries(current.map((document) => [document.id, document.title]));
  titles[id] = title;
  return JSON.stringify({
    version: 2,
    order,
    titles,
    layout: meta.layout,
  });
}
