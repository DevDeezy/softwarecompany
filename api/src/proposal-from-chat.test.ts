import assert from "node:assert/strict";
import test from "node:test";
import { pool } from "./db.js";
import { createProposalFromChat, documentsFromAssistantText, looksLikeCreateRequest, parseRequiredDocuments } from "./proposal-from-chat.js";
import type { ProviderConfig } from "./ai-assistant.js";

test("create intent fallback recognises explicit requests and ignores document questions", () => {
  assert.equal(looksLikeCreateRequest("cria-os"), true);
  assert.equal(looksLikeCreateRequest("cria esses documentos"), true);
  assert.equal(looksLikeCreateRequest("create them"), true);
  assert.equal(looksLikeCreateRequest("gera a proposta com esses documentos"), true);
  assert.equal(looksLikeCreateRequest("que documentos preciso criar para concorrer?"), false);
});

test("document list parsing keeps writable documents and drops certificates from the create list", () => {
  const parsed = parseRequiredDocuments({
    create: [
      { title: "Proposta técnica", purpose: "Descrever a solução" },
      { title: "Certidão das Finanças", purpose: "Anexar" },
      { title: "Memória descritiva e justificativa", purpose: "Justificar os meios" },
    ],
    attach: [{ title: "Certidão da Segurança Social" }],
  });
  assert.deepEqual(parsed.create.map((item) => item.title), ["Proposta técnica", "Memória descritiva e justificativa"]);
  assert.equal(parsed.attach[0]?.title, "Certidão da Segurança Social");
});

test("assistant answers can be parsed into document titles", () => {
  const documents = documentsFromAssistantText([
    "Para concorrer precisa de:",
    "- Proposta Técnica e Financeira: preço e solução",
    "- Declaração Anexo I",
    "- Certidão das Finanças",
  ].join("\n"));
  assert.deepEqual(documents.map((item) => item.title), ["Proposta Técnica e Financeira", "Declaração Anexo I"]);
});

test("chat proposal creation writes documents once and uses the public tender reference", async (t) => {
  if (!process.env.DATABASE_URL) {
    t.skip("DATABASE_URL indisponível");
    return;
  }
  process.env.AI_PROVIDER = "openai";
  process.env.OPENAI_API_KEY = process.env.OPENAI_API_KEY || "test-key";
  const user = await pool.query<{ id: string; companyId: string }>(
    `SELECT id::text, company_id::text AS "companyId" FROM users WHERE email = 'detalhe.ui@example.com'`,
  );
  const tender = await pool.query<{ id: string; announcement: string | null }>(
    `SELECT id::text, announcement_number AS announcement FROM tenders WHERE announcement_number = '29248/2026' LIMIT 1`,
  );
  if (!user.rows[0] || !tender.rows[0]) {
    t.skip("Dados de teste indisponíveis");
    return;
  }
  const complete = async (_config: ProviderConfig, system: string) => {
    if (system.includes("Extrai a lista")) {
      return JSON.stringify({
        create: [
          { title: "Proposta técnica", purpose: "Descrever o serviço" },
          { title: "Proposta financeira", purpose: "Indicar o preço" },
        ],
        attach: [{ title: "Certidão das Finanças" }],
      });
    }
    const key = system.match(/documento (\S+) \(/)?.[1] ?? "custom";
    return JSON.stringify({
      title: "Documento",
      sections: { [key]: `<p>Documento para o anúncio n.º ${tender.rows[0].announcement}.</p>` },
    });
  };
  await pool.query(`DELETE FROM proposals WHERE company_id = $1 AND tender_id = $2 AND title LIKE 'Proposta — Aquisição de serviços de recolha%'`, [
    user.rows[0].companyId,
    tender.rows[0].id,
  ]);
  const first = await createProposalFromChat({
    companyId: user.rows[0].companyId,
    userId: user.rows[0].id,
    scopeType: "tender",
    scopeId: tender.rows[0].id,
    mode: "new",
    complete,
  });
  assert.equal(first.status, 200);
  if (first.status !== 200 || "needsChoice" in first.body) throw new Error("A proposta não foi criada.");
  assert.match(first.body.message, /anúncio n\.º 29248\/2026/);
  assert.doesNotMatch(first.body.message, new RegExp(tender.rows[0].id));
  const sections = await pool.query<{ sections: Record<string, string> }>(
    `SELECT sections FROM proposal_versions WHERE proposal_id = $1 ORDER BY version_number DESC LIMIT 1`,
    [first.body.proposalId],
  );
  const meta = JSON.parse(sections.rows[0].sections.__documents) as { titles: Record<string, string> };
  assert.deepEqual(Object.values(meta.titles).sort(), ["Proposta financeira", "Proposta técnica"]);
  const html = Object.entries(sections.rows[0].sections).filter(([key]) => key !== "__documents").map(([, value]) => value).join("\n");
  assert.match(html, /29248\/2026/);
  assert.doesNotMatch(html, new RegExp(tender.rows[0].id));

  const second = await createProposalFromChat({
    companyId: user.rows[0].companyId,
    userId: user.rows[0].id,
    scopeType: "tender",
    scopeId: tender.rows[0].id,
    mode: "add",
    documents: first.body.documents,
    complete,
  });
  assert.equal(second.status, 200);
  if (second.status !== 200 || "needsChoice" in second.body) throw new Error("A segunda chamada falhou.");
  assert.equal(second.body.proposalId, first.body.proposalId);
  const again = await pool.query<{ sections: Record<string, string> }>(
    `SELECT sections FROM proposal_versions WHERE proposal_id = $1 ORDER BY version_number DESC LIMIT 1`,
    [first.body.proposalId],
  );
  const againMeta = JSON.parse(again.rows[0].sections.__documents) as { order: string[] };
  assert.equal(againMeta.order.length, 2);
  await pool.query(`DELETE FROM proposals WHERE id = $1`, [first.body.proposalId]);
});
