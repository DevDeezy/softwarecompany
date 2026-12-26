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

test("workspace endpoints persist templates, vault attachments, checklist, fit, and insights", async (t) => {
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

  const createdDoc = await fetch(`${base}/api/v1/vault/documents`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      name: "Certidão Finanças teste",
      docType: "financas",
      expiresAt: "2026-12-20",
      indefinite: false,
    }),
  });
  assert.equal(createdDoc.status, 201);
  const vault = await createdDoc.json() as { id: string; data: { id: string; validity: string; typeLabel: string }[] };
  const stored = vault.data.find((item) => item.id === vault.id);
  assert.equal(stored?.typeLabel, "Certidão Finanças");
  assert.equal(stored?.validity, "expirado");

  const download = await fetch(`${base}/api/v1/vault/documents/${vault.id}/download`, { headers });
  assert.equal(download.status, 200);
  assert.match(await download.text(), /Expirado/);

  const alerts = await fetch(`${base}/api/v1/alerts`, { headers });
  const alertBody = await alerts.json() as { data: { id: string; title: string }[] };
  assert.equal(alertBody.data.some((alert) => alert.id === `doc:${vault.id}`), true);

  const template = await fetch(`${base}/api/v1/proposal-templates`, {
    method: "POST",
    headers,
    body: JSON.stringify({ name: "Modelo de teste", kind: "section", sections: { identificacao: "<p>Texto real do modelo</p>" } }),
  });
  assert.equal(template.status, 201);
  const templateBody = await template.json() as { template: { id: string } };
  const listed = await fetch(`${base}/api/v1/proposal-templates`, { headers });
  const listedBody = await listed.json() as { data: { id: string }[] };
  assert.equal(listedBody.data.some((item) => item.id === templateBody.template.id), true);

  const proposals = await fetch(`${base}/api/v1/proposals`, { headers });
  const proposalBody = await proposals.json() as { data: { id: string }[] };
  const proposalId = proposalBody.data[0]?.id;
  assert.ok(proposalId);

  const attached = await fetch(`${base}/api/v1/proposals/${proposalId}/attachments`, {
    method: "POST",
    headers,
    body: JSON.stringify({ documentId: vault.id }),
  });
  assert.equal(attached.status, 201);
  const proposal = await fetch(`${base}/api/v1/proposals/${proposalId}`, { headers });
  const proposalDetail = await proposal.json() as {
    proposal: { attachments: { id: string; validityLabel: string }[]; checklist: { id: string; label: string; done: boolean; custom: boolean }[] };
  };
  assert.equal(proposalDetail.proposal.attachments.some((item) => item.id === vault.id && item.validityLabel === "Expirado"), true);
  assert.equal(proposalDetail.proposal.checklist.length >= 5, true);

  const checklist = proposalDetail.proposal.checklist.map((item, index) => ({ ...item, done: index === 0 }));
  const savedChecklist = await fetch(`${base}/api/v1/proposals/${proposalId}/checklist`, {
    method: "PATCH",
    headers,
    body: JSON.stringify({ items: checklist }),
  });
  assert.equal(savedChecklist.status, 200);

  const tenders = await fetch(`${base}/api/v1/tenders?limit=5&compatibleOnly=1`, { headers });
  assert.equal(tenders.status, 200);
  const tenderPage = await tenders.json() as { data: { id: string; alvaraFit: { label: string } }[]; total: number };
  assert.equal(tenderPage.data.every((row) => row.alvaraFit.label !== "Alvará em falta"), true);

  const anyTender = await fetch(`${base}/api/v1/tenders?limit=1&status=all`, { headers });
  const anyPage = await anyTender.json() as { data: { id: string }[] };
  const tenderId = anyPage.data[0]?.id;
  assert.ok(tenderId);
  const insights = await fetch(`${base}/api/v1/tenders/${tenderId}/insights`, { headers });
  assert.equal(insights.status, 200);
  const insightBody = await insights.json() as { insights: { matchedContracts: number; winners: unknown[]; similarTenders: { id: string }[]; similarTenderCount: number } };
  assert.equal(typeof insightBody.insights.matchedContracts, "number");
  assert.equal(Array.isArray(insightBody.insights.winners), true);
  assert.equal(Array.isArray(insightBody.insights.similarTenders), true);
  assert.equal(typeof insightBody.insights.similarTenderCount, "number");
  assert.equal(insightBody.insights.similarTenders.every((item) => item.id !== tenderId), true);

  await fetch(`${base}/api/v1/proposals/${proposalId}/attachments/${vault.id}`, { method: "DELETE", headers });
  await fetch(`${base}/api/v1/proposal-templates/${templateBody.template.id}`, { method: "DELETE", headers });
  await fetch(`${base}/api/v1/vault/documents/${vault.id}`, { method: "DELETE", headers });
});
