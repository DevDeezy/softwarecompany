import assert from "node:assert/strict";
import test from "node:test";
import { parseModelJson, sanitizeProposalHtml } from "./proposal-html.js";
import { assembleGenerationContext, persistGeneratedProposal } from "./proposal-generate.js";
import { pool } from "./db.js";

test("generated html keeps proposal tags and drops scripts", () => {
  const html = sanitizeProposalHtml('<h1>Memória</h1><script>alert(1)</script><p>Prazo <strong>12 meses</strong></p><a href="https://example.com">x</a>');
  assert.match(html, /<h1>Memória<\/h1>/);
  assert.match(html, /<strong>12 meses<\/strong>/);
  assert.equal(html.includes("script"), false);
  assert.equal(html.includes("<a"), false);
});

test("model json parser strips markdown fences", () => {
  const parsed = parseModelJson('```json\n{"sections":{"memoria":"<p>Obra</p>"}}\n```');
  assert.equal((parsed.sections as { memoria: string }).memoria, "<p>Obra</p>");
});

test("generation context includes the tender, company, and alvará", async (t) => {
  const proposal = await pool.query<{ id: string; companyId: string; title: string }>(
    `SELECT p.id::text, p.company_id::text AS "companyId", t.title
       FROM proposals p JOIN tenders t ON t.id = p.tender_id
       ORDER BY p.updated_at DESC LIMIT 1`,
  ).catch(() => null);
  if (!proposal?.rows[0]) {
    t.skip("Sem propostas na base local");
    return;
  }
  const assembled = await assembleGenerationContext(proposal.rows[0].companyId, proposal.rows[0].id, "Focar no prazo");
  assert.ok(assembled);
  assert.match(assembled.context, new RegExp(proposal.rows[0].title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.match(assembled.context, /Empresa:/);
  assert.match(assembled.context, /Alvará da empresa:/);
  assert.match(assembled.context, /Habilitações detalhadas:/);
  assert.match(assembled.context, /Focar no prazo/);
});

test("generation saves a history snapshot before the new sections", async (t) => {
  const proposal = await pool.query<{ id: string; authorId: string | null }>(
    `SELECT id::text, author_id::text AS "authorId" FROM proposals ORDER BY updated_at DESC LIMIT 1`,
  ).catch(() => null);
  if (!proposal?.rows[0]?.authorId) {
    t.skip("Sem proposta com autor");
    return;
  }
  const latest = await pool.query<{ sections: Record<string, string>; version: number }>(
    `SELECT sections, version_number AS version FROM proposal_versions WHERE proposal_id = $1 ORDER BY version_number DESC LIMIT 1`,
    [proposal.rows[0].id],
  );
  const current = latest.rows[0]?.sections ?? {};
  const next = { ...current, memoria: "<p>Texto de teste da geração.</p>" };
  const saved = await persistGeneratedProposal(proposal.rows[0].id, proposal.rows[0].authorId, current, next, "Teste de geração.");
  assert.equal(saved.versionNumber, saved.snapshotVersion + 1);
  const versions = await pool.query<{ note: string; sections: Record<string, string> }>(
    `SELECT note, sections FROM proposal_versions WHERE proposal_id = $1 AND version_number IN ($2, $3) ORDER BY version_number`,
    [proposal.rows[0].id, saved.snapshotVersion, saved.versionNumber],
  );
  assert.equal(versions.rows[0]?.note, "Cópia antes da geração com IA.");
  assert.equal(versions.rows[1]?.sections.memoria, "<p>Texto de teste da geração.</p>");
  await pool.query(
    `INSERT INTO proposal_versions (proposal_id, version_number, author_id, note, sections)
     SELECT $1, COALESCE(MAX(version_number), 0) + 1, $2, $3, $4::jsonb
       FROM proposal_versions WHERE proposal_id = $1`,
    [proposal.rows[0].id, proposal.rows[0].authorId, "Reposição após teste de geração.", JSON.stringify(current)],
  );
});

const base = process.env.API_TEST_URL ?? "http://127.0.0.1:8080";

test("ai-generate refuses to invent a proposal when no provider is configured", async (t) => {
  const health = await fetch(`${base}/api/v1/health`).catch(() => null);
  if (!health?.ok) {
    t.skip("API local indisponível");
    return;
  }
  const login = await fetch(`${base}/api/v1/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "detalhe.ui@example.com", password: "senha-segura-10" }),
  });
  if (!login.ok) {
    t.skip("Conta de teste local indisponível");
    return;
  }
  const { token } = await login.json() as { token: string };
  const headers = { authorization: `Bearer ${token}`, "content-type": "application/json" };
  const proposals = await fetch(`${base}/api/v1/proposals`, { headers });
  const list = await proposals.json() as { data: { id: string }[] };
  const proposalId = list.data[0]?.id;
  assert.ok(proposalId);
  const status = await fetch(`${base}/api/v1/proposals/${proposalId}/chat`, { headers });
  const chat = status.ok ? await status.json() as { configured?: boolean } : { configured: false };
  for (const mode of ["all", "section", "new_document"] as const) {
    const response = await fetch(`${base}/api/v1/proposals/${proposalId}/ai-generate`, {
      method: "POST",
      headers,
      body: JSON.stringify({ mode, sectionKey: "memoria", title: "Plano de segurança" }),
    });
    if (chat.configured) {
      assert.equal([200, 502].includes(response.status), true);
    } else {
      assert.equal(response.status, 503);
      const body = await response.json() as { message: string };
      assert.match(body.message, /GEMINI_API_KEY|OPENAI_API_KEY|ANTHROPIC_API_KEY|OLLAMA_BASE_URL|\.env/);
    }
  }
});
