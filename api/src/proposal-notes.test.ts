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

test("proposal notes can be saved and read back", async (t) => {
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
  const proposals = await fetch(`${base}/api/v1/proposals`, { headers });
  if (proposals.status === 403) {
    t.skip("Plano sem propostas");
    return;
  }
  const list = await proposals.json() as { data: { id: string }[] };
  const proposalId = list.data[0]?.id;
  if (!proposalId) {
    t.skip("Sem propostas");
    return;
  }
  const saved = await fetch(`${base}/api/v1/proposals/${proposalId}/notes`, {
    method: "PUT",
    headers,
    body: JSON.stringify({ body: "Prazo combinado: 30 dias.", documentNotes: { memoria: "Equipa própria." } }),
  });
  assert.equal(saved.status, 200);
  const read = await fetch(`${base}/api/v1/proposals/${proposalId}/notes`, { headers });
  assert.equal(read.status, 200);
  const body = await read.json() as { notes: { body: string; documentNotes: Record<string, string> } };
  assert.equal(body.notes.body, "Prazo combinado: 30 dias.");
  assert.equal(body.notes.documentNotes.memoria, "Equipa própria.");
});
