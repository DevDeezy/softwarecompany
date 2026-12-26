import assert from "node:assert/strict";
import test from "node:test";

const base = process.env.API_TEST_URL ?? "http://127.0.0.1:8080";

async function login() {
  const response = await fetch(`${base}/api/v1/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "detalhe.ui@example.com", password: "senha-segura-10" }),
  });
  if (!response.ok) return null;
  const body = await response.json() as { token: string };
  return body.token;
}

test("assistant endpoints persist uploads and history, and refuse chat when no provider is configured", async (t) => {
  const health = await fetch(`${base}/api/v1/health`).catch(() => null);
  if (!health?.ok) {
    t.skip("API local indisponível");
    return;
  }
  const token = await login();
  if (!token) {
    t.skip("Conta de teste local indisponível");
    return;
  }
  const headers = { authorization: `Bearer ${token}`, "content-type": "application/json" };
  const tenders = await fetch(`${base}/api/v1/tenders?limit=1&status=all`, { headers });
  const page = await tenders.json() as { data: { id: string }[] };
  const tenderId = page.data[0]?.id;
  assert.ok(tenderId);

  const status = await fetch(`${base}/api/v1/tenders/${tenderId}/chat`, { headers });
  assert.equal(status.status, 200);
  const state = await status.json() as { configured: boolean; messages: unknown[]; documents: unknown[] };
  assert.equal(typeof state.configured, "boolean");

  const upload = await fetch(`${base}/api/v1/tenders/${tenderId}/chat/documents`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      filename: "programa.txt",
      mimeType: "text/plain",
      dataBase64: Buffer.from("Programa do concurso: entrega até às 17 horas.", "utf8").toString("base64"),
    }),
  });
  assert.equal(upload.status, 201);
  const created = await upload.json() as { document: { id: string; charCount: number; filename: string } };
  assert.equal(created.document.filename, "programa.txt");
  assert.ok(created.document.charCount > 10);

  const afterUpload = await fetch(`${base}/api/v1/tenders/${tenderId}/chat`, { headers });
  const uploaded = await afterUpload.json() as { documents: { id: string }[] };
  assert.equal(uploaded.documents.some((document) => document.id === created.document.id), true);

  if (!state.configured) {
    const chat = await fetch(`${base}/api/v1/tenders/${tenderId}/chat`, {
      method: "POST",
      headers,
      body: JSON.stringify({ message: "Qual é o prazo?" }),
    });
    assert.equal(chat.status, 503);
    const refused = await chat.json() as { message: string };
    assert.match(refused.message, /GEMINI_API_KEY|OPENAI_API_KEY|ANTHROPIC_API_KEY|OLLAMA_BASE_URL|\.env/);
  }

  const auth = { authorization: `Bearer ${token}` };
  const cleared = await fetch(`${base}/api/v1/tenders/${tenderId}/chat`, { method: "DELETE", headers: auth });
  assert.equal(cleared.status, 204);
  const removed = await fetch(`${base}/api/v1/tenders/${tenderId}/chat/documents/${created.document.id}`, { method: "DELETE", headers: auth });
  assert.equal(removed.status, 204);

  const contracts = await fetch(`${base}/api/v1/contracts?limit=1`, { headers });
  const contractPage = await contracts.json() as { data: { id: string }[] };
  const contractId = contractPage.data[0]?.id;
  assert.ok(contractId);

  const contractStatus = await fetch(`${base}/api/v1/contracts/${contractId}/chat`, { headers });
  assert.equal(contractStatus.status, 200);
  const contractState = await contractStatus.json() as { configured: boolean };

  const contractUpload = await fetch(`${base}/api/v1/contracts/${contractId}/chat/documents`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      filename: "contrato.txt",
      mimeType: "text/plain",
      dataBase64: Buffer.from("Contrato: preço contratual confirmado no texto.", "utf8").toString("base64"),
    }),
  });
  assert.equal(contractUpload.status, 201);
  const contractDoc = await contractUpload.json() as { document: { id: string } };

  if (!contractState.configured) {
    const chat = await fetch(`${base}/api/v1/contracts/${contractId}/chat`, {
      method: "POST",
      headers,
      body: JSON.stringify({ message: "Resume este contrato." }),
    });
    assert.equal(chat.status, 503);
  }

  const contractCleared = await fetch(`${base}/api/v1/contracts/${contractId}/chat`, { method: "DELETE", headers: auth });
  assert.equal(contractCleared.status, 204);
  const contractRemoved = await fetch(`${base}/api/v1/contracts/${contractId}/chat/documents/${contractDoc.document.id}`, { method: "DELETE", headers: auth });
  assert.equal(contractRemoved.status, 204);
});
