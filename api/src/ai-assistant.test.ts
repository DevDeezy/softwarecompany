import assert from "node:assert/strict";
import test from "node:test";
import {
  assembleContractContext,
  assembleTenderContext,
  completeChat,
  extractUpload,
  htmlToText,
  resolveProvider,
  unconfiguredMessage,
} from "./ai-assistant.js";

test("provider auto-detection prefers gemini, then openai, anthropic, and ollama", () => {
  assert.equal(resolveProvider({}).configured, false);
  assert.equal(resolveProvider({ OLLAMA_BASE_URL: "http://127.0.0.1:11434", OPENAI_API_KEY: "sk" }).provider, "openai");
  assert.equal(resolveProvider({ GEMINI_API_KEY: "g", OPENAI_API_KEY: "sk" }).provider, "gemini");
  assert.equal(resolveProvider({ AI_PROVIDER: "ollama", OLLAMA_BASE_URL: "http://127.0.0.1:11434", OLLAMA_MODEL: "mistral" }).model, "mistral");
  assert.equal(resolveProvider({ AI_PROVIDER: "anthropic" }).configured, false);
  assert.match(unconfiguredMessage(resolveProvider({})), /GEMINI_API_KEY/);
});

test("plain text extraction and html stripping keep the source wording", async () => {
  const text = await extractUpload("notas.md", "text/markdown", Buffer.from("Prazo de execução: 12 meses", "utf8"));
  assert.equal(text.text, "Prazo de execução: 12 meses");
  assert.equal(htmlToText("<p>Preço base <strong>1000</strong></p>"), "Preço base 1000");
});

test("pdf extraction reads text from a real pdf", async () => {
  const pdf = minimalPdf("Caderno de Encargos");
  const extracted = await extractUpload("caderno.pdf", "application/pdf", pdf);
  assert.match(extracted.text, /Caderno de Encargos/);
  assert.equal(extracted.pageCount, 1);
});

test("the model call uses the provider http api and does not invent a reply", async () => {
  const calls: string[] = [];
  const fakeFetch: typeof fetch = async (input) => {
    calls.push(String(input));
    return new Response(JSON.stringify({ choices: [{ message: { content: "O preço base está no campo Preço base." } }] }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };
  const reply = await completeChat(
    { configured: true, provider: "openai", model: "gpt-4o-mini", missing: null },
    "sistema",
    [{ role: "user", content: "Qual é o preço base?" }],
    fakeFetch,
    { OPENAI_API_KEY: "sk-test" },
  );
  assert.equal(reply, "O preço base está no campo Preço base.");
  assert.equal(calls[0], "https://api.openai.com/v1/chat/completions");
});

test("contract context includes the stored object, prices, and winners when the database is available", async (t) => {
  const { pool } = await import("./db.js");
  const contract = await pool.query<{ id: string; object: string | null; winnerNames: string | null }>(
    `SELECT id::text, object, winner_names AS "winnerNames" FROM contracts ORDER BY publication_date DESC NULLS LAST LIMIT 1`,
  ).catch(() => null);
  if (!contract?.rows[0]) {
    t.skip("Sem contratos na base local");
    return;
  }
  const company = await pool.query<{ id: string }>(`SELECT id::text FROM companies LIMIT 1`);
  const assembled = await assembleContractContext(company.rows[0].id, contract.rows[0].id);
  assert.ok(assembled?.context.includes(contract.rows[0].object ?? ""));
  assert.match(assembled?.context ?? "", /Preço contratual:/);
  assert.match(assembled?.context ?? "", /Adjudicatários:/);
  if (contract.rows[0].winnerNames) assert.ok(assembled?.context.includes(contract.rows[0].winnerNames));
});

test("tender context includes the stored tender title when the database is available", async (t) => {
  if (!process.env.DATABASE_URL && !process.env.PGHOST) {
    // The local API process uses DATABASE_URL; tests import the pool through the same default.
  }
  const { pool } = await import("./db.js");
  const tender = await pool.query<{ id: string; title: string }>(`SELECT id::text, title FROM tenders ORDER BY publication_date DESC NULLS LAST LIMIT 1`).catch(() => null);
  if (!tender?.rows[0]) {
    t.skip("Sem concursos na base local");
    return;
  }
  const company = await pool.query<{ id: string }>(`SELECT id::text FROM companies LIMIT 1`);
  const assembled = await assembleTenderContext(company.rows[0].id, tender.rows[0].id);
  assert.ok(assembled?.context.includes(tender.rows[0].title));
  assert.match(assembled?.context ?? "", /Empresa:/);
});

function minimalPdf(text: string) {
  const stream = `BT /F1 12 Tf 20 100 Td (${text}) Tj ET`;
  const objects = [
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n",
    "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n",
    "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 300 144] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n",
    `4 0 obj << /Length ${stream.length} >> stream\n${stream}\nendstream endobj\n`,
    "5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n",
  ];
  let body = "%PDF-1.1\n";
  const offsets = [0];
  for (const object of objects) {
    offsets.push(body.length);
    body += object;
  }
  const xref = body.length;
  body += `xref\n0 6\n0000000000 65535 f \n${offsets.slice(1).map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("")}`;
  body += `trailer << /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body, "utf8");
}
