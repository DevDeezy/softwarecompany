import { extractText } from "unpdf";
import { pool } from "./db.js";
import { tenderInsights } from "./tender-insights.js";
import { vaultValidity, VAULT_TYPE_LABEL, VAULT_VALIDITY_LABEL, isVaultType } from "./vault-status.js";
import { drNumberFromExtra, getPublicTenderReference, replaceInternalTenderId } from "./tender-reference.js";
import { loadSourceDocumentTexts, sourceDocumentsBlock } from "./source-documents.js";

export type AiProvider = "gemini" | "openai" | "anthropic" | "ollama";

export type ProviderConfig = {
  configured: boolean;
  provider: AiProvider | null;
  model: string | null;
  missing: string | null;
};

export type ChatTurn = { role: "user" | "assistant"; content: string };

const DEFAULT_MODELS: Record<AiProvider, string> = {
  gemini: "gemini-2.5-flash",
  openai: "gpt-4o-mini",
  anthropic: "claude-3-5-haiku-latest",
  ollama: "llama3.1",
};

const MAX_FILE_BYTES = 15 * 1024 * 1024;
const DOC_CHAR_LIMIT = 18_000;
const CONTEXT_CHAR_LIMIT = 70_000;

export const SYSTEM_PROMPT = [
  "És um assistente especialista em Contratação Pública portuguesa (CCP) para empresas de construção.",
  "Responde em português europeu.",
  "Baseia cada resposta estritamente no contexto do concurso, do contrato, da proposta e dos documentos carregados ou transferidos da fonte.",
  "Cita o campo, a secção ou o nome do ficheiro de onde tiraste cada facto.",
  "Não inventes cláusulas, preços, prazos, habilitações nem requisitos que não estejam no contexto.",
  "Se o contexto não chegar para responder, diz isso claramente e indica o que falta.",
].join(" ");

type Env = Record<string, string | undefined>;

export function resolveProvider(env: Env = process.env): ProviderConfig {
  const requested = env.AI_PROVIDER?.trim().toLowerCase();
  const order: AiProvider[] = ["gemini", "openai", "anthropic", "ollama"];
  const provider = requested && isProvider(requested)
    ? requested
    : order.find((item) => providerReady(item, env)) ?? null;

  if (requested && !isProvider(requested)) {
    return { configured: false, provider: null, model: null, missing: "AI_PROVIDER deve ser gemini, openai, anthropic ou ollama." };
  }
  if (!provider || !providerReady(provider, env)) {
    return {
      configured: false,
      provider,
      model: null,
      missing: missingVariable(provider),
    };
  }
  const model = env.AI_MODEL?.trim()
    || (provider === "ollama" ? env.OLLAMA_MODEL?.trim() : "")
    || DEFAULT_MODELS[provider];
  return { configured: true, provider, model, missing: null };
}

export function unconfiguredMessage(config: ProviderConfig) {
  if (config.missing?.startsWith("AI_PROVIDER")) return config.missing;
  return `O assistente ainda não tem um modelo configurado. Adicione ${config.missing ?? "GEMINI_API_KEY, OPENAI_API_KEY, ANTHROPIC_API_KEY ou OLLAMA_BASE_URL"} ao ficheiro .env e reinicie a API.`;
}

function isProvider(value: string): value is AiProvider {
  return value === "gemini" || value === "openai" || value === "anthropic" || value === "ollama";
}

function providerReady(provider: AiProvider, env: Env) {
  if (provider === "gemini") return Boolean(env.GEMINI_API_KEY?.trim());
  if (provider === "openai") return Boolean(env.OPENAI_API_KEY?.trim());
  if (provider === "anthropic") return Boolean(env.ANTHROPIC_API_KEY?.trim());
  return Boolean(env.OLLAMA_BASE_URL?.trim());
}

function missingVariable(provider: AiProvider | null) {
  if (provider === "gemini") return "GEMINI_API_KEY";
  if (provider === "openai") return "OPENAI_API_KEY";
  if (provider === "anthropic") return "ANTHROPIC_API_KEY";
  if (provider === "ollama") return "OLLAMA_BASE_URL";
  return "GEMINI_API_KEY, OPENAI_API_KEY, ANTHROPIC_API_KEY ou OLLAMA_BASE_URL";
}

export type CompleteOptions = {
  json?: boolean;
  maxTokens?: number;
};

export async function completeChat(
  config: ProviderConfig,
  system: string,
  turns: ChatTurn[],
  fetchImpl: typeof fetch = fetch,
  env: Env = process.env,
  options: CompleteOptions = {},
) {
  if (!config.configured || !config.provider || !config.model) {
    throw new Error(unconfiguredMessage(config));
  }
  if (config.provider === "gemini") return completeGemini(config.model, system, turns, fetchImpl, env, options);
  if (config.provider === "openai") return completeOpenAi(config.model, system, turns, fetchImpl, env, options);
  if (config.provider === "anthropic") return completeAnthropic(config.model, system, turns, fetchImpl, env, options);
  return completeOllama(config.model, system, turns, fetchImpl, env, options);
}

async function completeGemini(model: string, system: string, turns: ChatTurn[], fetchImpl: typeof fetch, env: Env, options: CompleteOptions) {
  const response = await fetchImpl(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY ?? "")}`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: turns.map((turn) => ({
          role: turn.role === "assistant" ? "model" : "user",
          parts: [{ text: turn.content }],
        })),
        generationConfig: {
          ...(options.maxTokens ? { maxOutputTokens: options.maxTokens } : {}),
          ...(options.json ? { responseMimeType: "application/json" } : {}),
        },
      }),
    },
  );
  const body = await readJson(response);
  const text = body?.candidates?.[0]?.content?.parts?.map((part: { text?: string }) => part.text ?? "").join("") ?? "";
  return requireText(response, text, "Gemini");
}

async function completeOpenAi(model: string, system: string, turns: ChatTurn[], fetchImpl: typeof fetch, env: Env, options: CompleteOptions) {
  const base = (env.OPENAI_BASE_URL ?? "https://api.openai.com").replace(/\/$/, "");
  const response = await fetchImpl(`${base}/v1/chat/completions`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${env.OPENAI_API_KEY ?? ""}`,
    },
    body: JSON.stringify({
      model,
      messages: [{ role: "system", content: system }, ...turns],
      ...(options.maxTokens ? { max_tokens: options.maxTokens } : {}),
      ...(options.json ? { response_format: { type: "json_object" } } : {}),
    }),
  });
  const body = await readJson(response);
  return requireText(response, body?.choices?.[0]?.message?.content ?? "", "OpenAI");
}

async function completeAnthropic(model: string, system: string, turns: ChatTurn[], fetchImpl: typeof fetch, env: Env, options: CompleteOptions) {
  const response = await fetchImpl("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": env.ANTHROPIC_API_KEY ?? "",
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model,
      max_tokens: options.maxTokens ?? 2048,
      system,
      messages: turns.map((turn) => ({ role: turn.role, content: turn.content })),
    }),
  });
  const body = await readJson(response);
  const text = Array.isArray(body?.content)
    ? body.content.map((part: { text?: string }) => part.text ?? "").join("")
    : "";
  return requireText(response, text, "Anthropic");
}

async function completeOllama(model: string, system: string, turns: ChatTurn[], fetchImpl: typeof fetch, env: Env, options: CompleteOptions) {
  const base = (env.OLLAMA_BASE_URL ?? "").replace(/\/$/, "");
  const response = await fetchImpl(`${base}/api/chat`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      model,
      stream: false,
      messages: [{ role: "system", content: system }, ...turns],
      ...(options.json ? { format: "json" } : {}),
    }),
  });
  const body = await readJson(response);
  return requireText(response, body?.message?.content ?? "", "Ollama");
}

async function readJson(response: Response) {
  try {
    return await response.json() as Record<string, any>;
  } catch {
    return null;
  }
}

function requireText(response: Response, text: string, provider: string) {
  const clean = text.trim();
  if (!response.ok || !clean) {
    throw new Error(`${provider} não devolveu uma resposta utilizável (${response.status}).`);
  }
  return clean;
}

export function decodeUpload(dataBase64: string) {
  const clean = dataBase64.includes(",") ? dataBase64.slice(dataBase64.indexOf(",") + 1) : dataBase64;
  const buffer = Buffer.from(clean, "base64");
  if (buffer.length === 0) throw new Error("O ficheiro está vazio.");
  if (buffer.length > MAX_FILE_BYTES) throw new Error("O ficheiro excede 15 MB.");
  return buffer;
}

export async function extractUpload(filename: string, mimeType: string, buffer: Buffer) {
  const lower = filename.toLowerCase();
  const mime = mimeType.toLowerCase();
  if (mime === "application/pdf" || lower.endsWith(".pdf")) {
    const extracted = await extractText(new Uint8Array(buffer), { mergePages: true });
    const text = Array.isArray(extracted.text) ? extracted.text.join("\n") : String(extracted.text ?? "");
    return { text: text.trim(), pageCount: extracted.totalPages ?? null };
  }
  if (
    mime.startsWith("text/")
    || mime === "application/csv"
    || lower.endsWith(".txt")
    || lower.endsWith(".md")
    || lower.endsWith(".csv")
  ) {
    return { text: buffer.toString("utf8").trim(), pageCount: null };
  }
  throw new Error("Só são aceites ficheiros PDF, TXT, MD ou CSV.");
}

export function clip(text: string, limit: number) {
  if (text.length <= limit) return text;
  return `${text.slice(0, limit)}\n[texto truncado]`;
}

export function htmlToText(html: string) {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|h1|h2|h3|li|tr)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

export async function resolveTenderId(id: string) {
  const found = await pool.query<{ id: string }>(
    `SELECT id::text FROM tenders WHERE id::text = $1 OR slug = $1`,
    [id],
  );
  return found.rows[0]?.id ?? null;
}

export async function assembleTenderContext(companyId: string, tenderId: string) {
  const tender = await loadTender(tenderId);
  if (!tender) return null;
  const resolvedId = String(tender.id);
  const [company, documents, insights, sourceDocuments] = await Promise.all([
    loadCompanyContext(companyId),
    loadDocuments(companyId, "tender", resolvedId),
    tenderInsights(resolvedId).catch(() => null),
    loadSourceDocumentTexts("tender", resolvedId),
  ]);
  const blocks = [
    tenderBlock(tender),
    company,
    insightsBlock(insights),
    sourceDocumentsBlock(sourceDocuments, "Documento da fonte do concurso"),
    documentsBlock(documents),
  ];
  return { tenderId: resolvedId, context: clip(blocks.filter(Boolean).join("\n\n"), CONTEXT_CHAR_LIMIT) };
}

export async function resolveContractId(id: string) {
  const found = await pool.query<{ id: string }>(
    `SELECT id::text FROM contracts WHERE id::text = $1 OR external_id = $1`,
    [id],
  );
  return found.rows[0]?.id ?? null;
}

export async function assembleContractContext(companyId: string, contractId: string) {
  const result = await pool.query<Record<string, unknown>>(
    `SELECT id::text, source, external_id AS "externalId", object, procedure_type AS "procedureType",
            contract_types AS "contractTypes", cpv_codes AS "cpvCodes", cpv_labels AS "cpvLabels",
            authority_name AS "authorityName", authority_nif AS "authorityNif",
            winner_names AS "winnerNames", winner_nifs AS "winnerNifs", winners,
            price, base_price AS "basePrice", signing_date::text AS "signingDate",
            publication_date::text AS "publicationDate", execution_days AS "executionDays",
            execution_place AS "executionPlace", announcement_number AS "announcementNumber",
            source_url AS "sourceUrl", raw
       FROM contracts
      WHERE id::text = $1 OR external_id = $1`,
    [contractId],
  );
  const contract = result.rows[0];
  if (!contract) return null;
  const resolvedId = String(contract.id);
  const [company, documents, sourceDocuments] = await Promise.all([
    loadCompanyContext(companyId),
    loadDocuments(companyId, "contract", resolvedId),
    loadSourceDocumentTexts("contract", resolvedId),
  ]);
  const blocks = [
    contractBlock(contract),
    company,
    sourceDocumentsBlock(sourceDocuments, "Documento da fonte do contrato"),
    documentsBlock(documents, "Documentos carregados no contrato"),
  ];
  return { contractId: resolvedId, context: clip(blocks.filter(Boolean).join("\n\n"), CONTEXT_CHAR_LIMIT) };
}

export async function assembleProposalContext(companyId: string, proposalId: string) {
  const proposal = await pool.query<{
    id: string;
    title: string;
    status: string;
    tenderId: string;
    checklist: unknown;
  }>(
    `SELECT id::text, title, status, tender_id::text AS "tenderId", checklist
       FROM proposals WHERE id = $1 AND company_id = $2`,
    [proposalId, companyId],
  );
  const row = proposal.rows[0];
  if (!row) return null;
  const latest = await pool.query<{ sections: Record<string, string> }>(
    `SELECT sections FROM proposal_versions WHERE proposal_id = $1 ORDER BY version_number DESC LIMIT 1`,
    [proposalId],
  );
  const sections = latest.rows[0]?.sections ?? {};
  const [tender, company, tenderDocs, proposalDocs, vault] = await Promise.all([
    loadTender(row.tenderId),
    loadCompanyContext(companyId),
    loadDocuments(companyId, "tender", row.tenderId),
    loadDocuments(companyId, "proposal", row.id),
    pool.query<{ name: string; docType: string; expiresAt: string | null; indefinite: boolean }>(
      `SELECT d.name, d.doc_type AS "docType", d.expires_at::text AS "expiresAt", d.indefinite
         FROM proposal_documents pd
         JOIN vault_documents d ON d.id = pd.document_id
        WHERE pd.proposal_id = $1`,
      [proposalId],
    ),
  ]);
  const publicReference = tender
    ? getPublicTenderReference({
        announcementNumber: String(tender.announcementNumber ?? ""),
        procedureCode: String(tender.procedureCode ?? ""),
        externalId: String(tender.externalId ?? ""),
        drNumber: drNumberFromExtra(tender.extra),
        title: String(tender.title ?? ""),
      })
    : "";
  const sectionText = Object.entries(sections)
    .filter(([key]) => key !== "__documents")
    .map(([key, html]) => `Secção ${key}:\n${clip(replaceInternalTenderId(htmlToText(html), row.tenderId, publicReference), 6_000)}`)
    .join("\n\n");
  const checklist = Array.isArray(row.checklist)
    ? row.checklist.map((item) => {
        const entry = item as { label?: string; done?: boolean };
        return `- [${entry.done ? "x" : " "}] ${entry.label ?? ""}`;
      }).join("\n")
    : "Lista de verificação ainda não iniciada.";
  const vaultText = vault.rows.length === 0
    ? "Nenhum documento do Cofre anexado."
    : vault.rows.map((document) => {
        const type = isVaultType(document.docType) ? VAULT_TYPE_LABEL[document.docType] : document.docType;
        const validity = VAULT_VALIDITY_LABEL[vaultValidity(document)];
        return `- ${document.name} · ${type} · ${validity}${document.expiresAt ? ` · validade ${document.expiresAt}` : ""}`;
      }).join("\n");
  const blocks = [
    `Proposta: ${row.title}\nEstado: ${row.status}`,
    tender ? tenderBlock(tender) : "Concurso associado indisponível.",
    company,
    `Secções atuais da proposta:\n${sectionText || "Sem texto."}`,
    `Documentos do Cofre anexados:\n${vaultText}`,
    `Notas da proposta:\n${await proposalNotes(row.id)}`,
    `Lista de verificação:\n${checklist}`,
    sourceDocumentsBlock(await loadSourceDocumentTexts("tender", row.tenderId), "Documento da fonte do concurso"),
    documentsBlock(tenderDocs, "Documentos carregados no concurso"),
    documentsBlock(proposalDocs, "Documentos carregados na proposta"),
  ];
  return { proposalId: row.id, tenderId: row.tenderId, context: clip(blocks.filter(Boolean).join("\n\n"), CONTEXT_CHAR_LIMIT) };
}

async function proposalNotes(proposalId: string) {
  try {
    const row = await pool.query<{ body: string; documentNotes: Record<string, string> }>(
      `SELECT body, document_notes AS "documentNotes" FROM proposal_notes WHERE proposal_id = $1`,
      [proposalId],
    );
    const notes = row.rows[0];
    if (!notes) return "Sem notas.";
    const extra = Object.entries(notes.documentNotes ?? {}).map(([id, text]) => `${id}: ${text}`).join("\n");
    return [notes.body, extra].filter(Boolean).join("\n") || "Sem notas.";
  } catch {
    return "Sem notas.";
  }
}

async function loadTender(id: string) {
  const result = await pool.query<Record<string, unknown>>(
    `SELECT t.id::text, t.title, t.object, t.ai_summary AS "aiSummary",
            t.announcement_number AS "announcementNumber",
            t.procedure_code AS "procedureCode",
            t.external_id AS "externalId",
            t.contracting_authority_name AS "authorityName",
            t.contracting_authority_nif AS "authorityNif",
            t.cpv_codes AS "cpvCodes", t.cpv_labels AS "cpvLabels",
            t.estimated_value AS "estimatedValue", t.price_label AS "priceLabel",
            t.deadline::text AS deadline, t.deadline_time AS "deadlineTime",
            t.execution_months AS "executionMonths",
            t.district, t.municipality, t.source_url AS "sourceUrl",
            t.procedure_label AS "procedureLabel", t.extra,
            COALESCE(
              json_agg(json_build_object('subcategoryId', ar.subcategory_id, 'classe', ar.classe))
                FILTER (WHERE ar.tender_id IS NOT NULL),
              '[]'
            ) AS alvara
       FROM tenders t
       LEFT JOIN tender_alvara_requirements ar ON ar.tender_id = t.id
      WHERE t.id::text = $1 OR t.slug = $1
      GROUP BY t.id`,
    [id],
  );
  return result.rows[0] ?? null;
}

function tenderBlock(tender: Record<string, unknown>) {
  const extra = tender.extra && typeof tender.extra === "object" ? JSON.stringify(tender.extra).slice(0, 4_000) : "";
  return [
    "Concurso",
    `Título: ${text(tender.title)}`,
    `Referência: ${getPublicTenderReference({
      announcementNumber: text(tender.announcementNumber),
      procedureCode: text(tender.procedureCode),
      externalId: text(tender.externalId),
      drNumber: drNumberFromExtra(tender.extra),
      title: text(tender.title),
    })}`,
    `Entidade adjudicante: ${text(tender.authorityName)}`,
    `NIF: ${text(tender.authorityNif)}`,
    `Procedimento: ${text(tender.procedureLabel)}`,
    `CPV: ${Array.isArray(tender.cpvCodes) ? tender.cpvCodes.join(", ") : ""} ${Array.isArray(tender.cpvLabels) ? tender.cpvLabels.join("; ") : ""}`,
    `Preço base: ${text(tender.estimatedValue)} ${text(tender.priceLabel)}`,
    `Prazo: ${text(tender.deadline)} ${text(tender.deadlineTime)}`,
    `Prazo de execução (meses): ${text(tender.executionMonths)}`,
    `Local: ${[text(tender.municipality), text(tender.district)].filter(Boolean).join(", ")}`,
    `URL: ${text(tender.sourceUrl)}`,
    `Descrição: ${clip(text(tender.object) || text(tender.aiSummary), 8_000)}`,
    `Alvará exigido: ${JSON.stringify(tender.alvara ?? [])}`,
    extra ? `Detalhe adicional importado: ${extra}` : "",
  ].filter(Boolean).join("\n");
}

async function loadCompanyContext(companyId: string) {
  const [company, qualifications] = await Promise.all([
    pool.query<{ name: string; nipc: string; alvaraNumber: string | null; address: string | null }>(
      `SELECT name, nipc, alvara_number AS "alvaraNumber", address FROM companies WHERE id = $1`,
      [companyId],
    ),
    pool.query<{ subcategoryId: string; classe: number }>(
      `SELECT subcategory_id AS "subcategoryId", classe FROM company_qualifications WHERE company_id = $1 ORDER BY subcategory_id`,
      [companyId],
    ),
  ]);
  const profile = company.rows[0];
  const alvara = qualifications.rows.map((item) => `${item.subcategoryId} classe ${item.classe}`).join(", ") || "sem habilitações gravadas";
  return `Empresa: ${profile?.name ?? ""} · NIPC ${profile?.nipc ?? ""} · alvará ${profile?.alvaraNumber ?? "por indicar"}\nMorada: ${profile?.address ?? ""}\nHabilitações: ${alvara}`;
}

function insightsBlock(insights: Awaited<ReturnType<typeof tenderInsights>>) {
  if (!insights || insights.matchedContracts === 0) {
    return "Histórico de contratos: sem contratos correspondentes na base.";
  }
  const winners = insights.winners.map((winner) => `${winner.name} (${winner.wins})`).join(", ");
  return [
    "Histórico de contratos",
    `Contratos analisados: ${insights.matchedContracts} · ${insights.scopeLabel}`,
    insights.averageAwardedValue != null ? `Valor médio adjudicado: ${insights.averageAwardedValue}` : "",
    insights.averageDiscount != null ? `Desconto médio: ${(insights.averageDiscount * 100).toFixed(1)}%` : "",
    insights.averageExecutionDays != null ? `Prazo médio de execução: ${Math.round(insights.averageExecutionDays)} dias` : "",
    winners ? `Adjudicatários: ${winners}` : "",
  ].filter(Boolean).join("\n");
}

function contractBlock(contract: Record<string, unknown>) {
  const base = Number(contract.basePrice);
  const price = Number(contract.price);
  const discount = Number.isFinite(base) && base > 0 && Number.isFinite(price)
    ? `${(((base - price) / base) * 100).toFixed(1)}%`
    : "";
  const winners = Array.isArray(contract.winners)
    ? contract.winners.map((item) => {
        const row = item as { name?: string; nif?: string };
        return [row.name, row.nif ? `NIF ${row.nif}` : ""].filter(Boolean).join(" · ");
      }).filter(Boolean).join("; ")
    : text(contract.winnerNames);
  const raw = contract.raw && typeof contract.raw === "object" ? JSON.stringify(contract.raw).slice(0, 8_000) : "";
  return [
    "Contrato",
    `Objeto: ${text(contract.object)}`,
    `Procedimento: ${text(contract.procedureType)}`,
    `Tipo de contrato: ${Array.isArray(contract.contractTypes) ? contract.contractTypes.join(", ") : text(contract.contractTypes)}`,
    `ID BASE: ${text(contract.externalId)}`,
    `Anúncio associado: ${text(contract.announcementNumber)}`,
    `Entidade adjudicante: ${text(contract.authorityName)}`,
    `NIF da entidade: ${text(contract.authorityNif)}`,
    `Adjudicatários: ${winners || text(contract.winnerNames)}`,
    `NIF dos adjudicatários: ${Array.isArray(contract.winnerNifs) ? contract.winnerNifs.join(", ") : ""}`,
    `Preço base: ${text(contract.basePrice)}`,
    `Preço contratual: ${text(contract.price)}`,
    discount ? `Desvio face ao preço base: ${discount}` : "",
    `Data de celebração: ${text(contract.signingDate)}`,
    `Data de publicação: ${text(contract.publicationDate)}`,
    `Prazo de execução (dias): ${text(contract.executionDays)}`,
    `Local de execução: ${text(contract.executionPlace)}`,
    `CPV: ${Array.isArray(contract.cpvCodes) ? contract.cpvCodes.join(", ") : ""} ${Array.isArray(contract.cpvLabels) ? contract.cpvLabels.join("; ") : ""}`,
    `Fonte: ${text(contract.source)}`,
    `URL: ${text(contract.sourceUrl)}`,
    raw ? `Campos originais: ${raw}` : "",
  ].filter(Boolean).join("\n");
}

async function loadDocuments(companyId: string, scopeType: "tender" | "proposal" | "contract", scopeId: string) {
  const result = await pool.query<{ filename: string; extractedText: string; pageCount: number | null }>(
    `SELECT filename, extracted_text AS "extractedText", page_count AS "pageCount"
       FROM assistant_documents
      WHERE company_id = $1 AND scope_type = $2 AND scope_id = $3
      ORDER BY created_at`,
    [companyId, scopeType, scopeId],
  );
  return result.rows;
}

function documentsBlock(
  documents: { filename: string; extractedText: string; pageCount: number | null }[],
  title = "Documentos carregados",
) {
  if (documents.length === 0) return `${title}: nenhum ficheiro carregado.`;
  return documents.map((document) => {
    const pages = document.pageCount != null ? ` · ${document.pageCount} páginas` : "";
    return `${title}: ${document.filename}${pages}\n${clip(document.extractedText, DOC_CHAR_LIMIT)}`;
  }).join("\n\n");
}

function text(value: unknown) {
  if (value == null) return "";
  return String(value);
}
