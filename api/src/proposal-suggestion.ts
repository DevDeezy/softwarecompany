import { pool } from "./db.js";
import { generateProposalContent, listSectionTitles } from "./proposal-generate.js";
import { getPublicTenderReference, drNumberFromExtra } from "./tender-reference.js";
import { normalizeChecklist } from "./proposal-checklist.js";

export type SuggestionKind = "document" | "attachment" | "review";

export function classifySuggestion(label: string): SuggestionKind {
  if (/certid|finan[cç]as|seguran[cç]a social|alvar[aá]|registo criminal|cofre/i.test(label)) return "attachment";
  if (/revis[aã]o|pre[cç]o e prazo/i.test(label)) return "review";
  return "document";
}

export function matchDocumentTitle(label: string, titles: string[]) {
  const needle = normalize(label);
  return titles.find((title) => {
    const hay = normalize(title);
    return hay === needle || hay.includes(needle) || needle.includes(hay);
  }) ?? null;
}

export function anexoIHtml(input: {
  companyName: string;
  nipc: string;
  address: string;
  representative: string;
  reference: string;
  authority: string;
}) {
  const representative = input.representative.trim() || "[A PREENCHER: representante legal]";
  return [
    "<h1>Declaração Anexo I</h1>",
    `<p>${escapeHtml(representative)}, na qualidade de representante legal de ${escapeHtml(input.companyName)}, NIF ${escapeHtml(input.nipc)}, com sede em ${escapeHtml(input.address || "[A PREENCHER: morada]")}, declara, sob compromisso de honra, nos termos do artigo 57.º, n.º 1, alínea a), do Código dos Contratos Públicos, aprovado pelo Decreto-Lei n.º 18/2008, que a representada não se encontra em nenhuma das situações de impedimento previstas no artigo 55.º do mesmo Código.</p>`,
    `<p>A presente declaração destina-se ao procedimento ${escapeHtml(input.reference)}, da entidade ${escapeHtml(input.authority || "[A PREENCHER: entidade adjudicante]")}.</p>`,
    "<p>Cargo: [A PREENCHER: cargo]</p>",
    "<p>Data: [A PREENCHER: data]</p>",
  ].join("");
}

export async function createSuggestionDocument(input: {
  companyId: string;
  proposalId: string;
  authorId: string;
  label: string;
  complete?: typeof generateProposalContent;
}) {
  const kind = classifySuggestion(input.label);
  if (kind !== "document") {
    return { status: 400 as const, body: { error: "invalid", message: "Este item não é um documento a redigir." } };
  }
  const latest = await pool.query<{ sections: Record<string, string>; tenderId: string }>(
    `SELECT v.sections, p.tender_id::text AS "tenderId"
       FROM proposal_versions v
       JOIN proposals p ON p.id = v.proposal_id
      WHERE p.id = $1 AND p.company_id = $2
      ORDER BY v.version_number DESC LIMIT 1`,
    [input.proposalId, input.companyId],
  );
  const row = latest.rows[0];
  if (!row) return { status: 404 as const, body: { error: "not_found", message: "Proposta desconhecida." } };
  const documents = listSectionTitles(row.sections);
  const existingTitle = matchDocumentTitle(input.label, documents.map((document) => document.title));
  if (existingTitle) {
    const existing = documents.find((document) => document.title === existingTitle)!;
    return { status: 200 as const, body: { created: false, documentId: existing.id, title: existing.title, message: `${existing.title} já existe na proposta.` } };
  }

  const company = await pool.query<{ name: string; nipc: string; address: string | null }>(
    `SELECT name, nipc, address FROM companies WHERE id = $1`,
    [input.companyId],
  );
  const tender = await pool.query<{
    announcementNumber: string | null;
    procedureCode: string | null;
    externalId: string | null;
    title: string;
    authority: string | null;
    extra: unknown;
  }>(
    `SELECT announcement_number AS "announcementNumber", procedure_code AS "procedureCode",
            external_id AS "externalId", title, contracting_authority_name AS authority, extra
       FROM tenders WHERE id = $1`,
    [row.tenderId],
  );
  const reference = getPublicTenderReference({
    announcementNumber: tender.rows[0]?.announcementNumber,
    procedureCode: tender.rows[0]?.procedureCode,
    externalId: tender.rows[0]?.externalId,
    drNumber: drNumberFromExtra(tender.rows[0]?.extra),
    title: tender.rows[0]?.title,
  });
  const documentId = `custom-${crypto.randomUUID()}`;
  const title = input.label.trim();
  const html = /anexo i/i.test(title)
    ? anexoIHtml({
        companyName: company.rows[0]?.name ?? "Empresa",
        nipc: company.rows[0]?.nipc ?? "",
        address: company.rows[0]?.address ?? "",
        representative: "",
        reference,
        authority: tender.rows[0]?.authority ?? "",
      })
    : `<h1>${escapeHtml(title)}</h1><p>[A PREENCHER: conteúdo]</p>`;
  const nextDocs = [...documents, { id: documentId, title }];
  const sections = { ...row.sections, [documentId]: html };
  sections.__documents = JSON.stringify({
    version: 2,
    order: nextDocs.map((document) => document.id),
    titles: Object.fromEntries(nextDocs.map((document) => [document.id, document.title])),
    layout: {},
  });
  await pool.query(
    `INSERT INTO proposal_versions (proposal_id, version_number, author_id, note, sections)
     SELECT $1, COALESCE(MAX(version_number), 0) + 1, $2, $3, $4::jsonb
       FROM proposal_versions WHERE proposal_id = $1`,
    [input.proposalId, input.authorId, `Documento criado: ${title}.`, JSON.stringify(sections)],
  );

  if (!/anexo i/i.test(title)) {
    const generated = await generateProposalContent(input.companyId, input.proposalId, input.authorId, {
      mode: "section",
      sectionKey: documentId,
      instructions: `Redige o documento «${title}» para ${reference}. Usa a referência pública. Não uses identificadores internos.`,
    });
    if (generated.status !== 200) {
      return { status: generated.status, body: generated.body };
    }
  }

  const checklistRow = await pool.query<{ checklist: unknown }>(`SELECT checklist FROM proposals WHERE id = $1`, [input.proposalId]);
  const checklist = normalizeChecklist(checklistRow.rows[0]?.checklist).map((item) => (
    matchDocumentTitle(item.label, [title]) ? { ...item, done: true } : item
  ));
  await pool.query(`UPDATE proposals SET checklist = $2::jsonb, updated_at = now() WHERE id = $1`, [input.proposalId, JSON.stringify(checklist)]);

  const message = `Criei a ${title}. Preenchi a empresa, o NIF e a referência ${reference}. Faltam o representante legal, o cargo e a data.`;
  return {
    status: 200 as const,
    body: { created: true, documentId, title, message, checklist, reference },
  };
}

function normalize(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function escapeHtml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
