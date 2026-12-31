import assert from "node:assert/strict";
import test from "node:test";
import { pool } from "./db.js";
import { runFillInterview } from "./proposal-fill.js";
import type { ProviderConfig } from "./ai-assistant.js";

test("fill interview asks one question and writes the answer into that document only", async (t) => {
  if (!process.env.DATABASE_URL) {
    t.skip("DATABASE_URL indisponível");
    return;
  }
  process.env.AI_PROVIDER = "openai";
  process.env.OPENAI_API_KEY = process.env.OPENAI_API_KEY || "test-key";
  const user = await pool.query<{ id: string; companyId: string }>(
    `SELECT id::text, company_id::text AS "companyId" FROM users WHERE email = 'detalhe.ui@example.com'`,
  );
  const proposal = await pool.query<{ id: string; sections: Record<string, string> }>(
    `SELECT p.id::text, v.sections
       FROM proposals p
       JOIN proposal_versions v ON v.proposal_id = p.id
      WHERE p.company_id = $1
      ORDER BY v.version_number DESC
      LIMIT 1`,
    [user.rows[0]?.companyId],
  );
  if (!user.rows[0] || !proposal.rows[0]) {
    t.skip("Proposta de teste indisponível");
    return;
  }
  const meta = JSON.parse(proposal.rows[0].sections.__documents ?? "{}") as { order?: string[] };
  const documentId = meta.order?.[0] ?? Object.keys(proposal.rows[0].sections).find((key) => key !== "__documents");
  if (!documentId) {
    t.skip("Documento indisponível");
    return;
  }
  let step = 0;
  const complete = async (_config: ProviderConfig, system: string) => {
    step += 1;
    if (system.includes("Qual é a próxima pergunta") || system.includes("Preencher com perguntas")) {
      return JSON.stringify({ question: "Qual é o preço proposto?", suggestions: ["36 180 €"], missing: ["preço"], done: false });
    }
    return JSON.stringify({
      html: "<p>O preço proposto é 36 180 € para o anúncio n.º 29248/2026.</p>",
      filled: ["preço"],
      question: "Qual é o prazo de execução?",
      suggestions: ["30 dias"],
      done: false,
      summary: "",
      open: ["prazo"],
    });
  };
  const started = await runFillInterview({
    companyId: user.rows[0].companyId,
    proposalId: proposal.rows[0].id,
    authorId: user.rows[0].id,
    documentId,
    action: "start",
    complete,
  });
  assert.equal(started.status, 200);
  if (started.status !== 200) return;
  assert.match(String(started.body.message), /preço/i);
  const answered = await runFillInterview({
    companyId: user.rows[0].companyId,
    proposalId: proposal.rows[0].id,
    authorId: user.rows[0].id,
    documentId,
    action: "answer",
    answer: "36 180 €",
    complete,
  });
  assert.equal(answered.status, 200);
  if (answered.status !== 200) return;
  assert.match(String(answered.body.message), /prazo/i);
  const latest = await pool.query<{ sections: Record<string, string> }>(
    `SELECT sections FROM proposal_versions WHERE proposal_id = $1 ORDER BY version_number DESC LIMIT 1`,
    [proposal.rows[0].id],
  );
  assert.match(latest.rows[0].sections[documentId] ?? "", /36 180/);
  assert.doesNotMatch(latest.rows[0].sections[documentId] ?? "", /2\. /);
  assert.ok(step >= 2);
  await pool.query(
    `INSERT INTO proposal_versions (proposal_id, version_number, author_id, note, sections)
     SELECT $1, COALESCE(MAX(version_number), 0) + 1, $2, 'Restauro após teste de preenchimento.', $3::jsonb
       FROM proposal_versions WHERE proposal_id = $1`,
    [proposal.rows[0].id, user.rows[0].id, JSON.stringify(proposal.rows[0].sections)],
  );
});
