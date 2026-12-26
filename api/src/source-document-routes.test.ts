import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { sourceDocumentsDir } from "./source-documents.js";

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

test("source document download streams a stored pdf and sync lists tender documents", async (t) => {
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
  const headers = { authorization: `Bearer ${token}` };
  const tenders = await fetch(`${base}/api/v1/tenders?limit=1&status=all`, { headers });
  const page = await tenders.json() as { data: { id: string }[] };
  const tenderId = page.data[0]?.id;
  assert.ok(tenderId);

  const { pool } = await import("./db.js");
  const relative = path.join("tender", tenderId, "route-test.pdf");
  const absolute = path.join(sourceDocumentsDir(), relative);
  await mkdir(path.dirname(absolute), { recursive: true });
  await writeFile(absolute, Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n"));
  const inserted = await pool.query<{ id: string }>(
    `INSERT INTO source_documents (
       scope_type, scope_id, source_url, filename, mime_type, doc_kind,
       storage_path, file_size, download_status, extracted_text, downloaded_at
     ) VALUES (
       'tender', $1, 'https://files.diariodarepublica.pt/route-test.pdf',
       'route-test.pdf', 'application/pdf', 'anuncio',
       $2, 40, 'downloaded', 'Texto do anúncio de teste.', now()
     )
     ON CONFLICT (scope_type, scope_id, source_url) DO UPDATE SET
       storage_path = EXCLUDED.storage_path,
       download_status = 'downloaded'
     RETURNING id::text`,
    [tenderId, relative],
  );

  try {
    const download = await fetch(`${base}/api/v1/source-documents/${inserted.rows[0].id}/download`, { headers });
    assert.equal(download.status, 200);
    assert.match(download.headers.get("content-type") ?? "", /pdf/);
    assert.match(download.headers.get("content-disposition") ?? "", /route-test\.pdf/);
    const bytes = Buffer.from(await download.arrayBuffer());
    assert.equal(bytes.subarray(0, 5).toString("latin1"), "%PDF-");

    const anonymous = await fetch(`${base}/api/v1/source-documents/${inserted.rows[0].id}/download`);
    assert.equal(anonymous.status, 401);

    const detail = await fetch(`${base}/api/v1/tenders/${tenderId}`, { headers });
    const body = await detail.json() as { tender: { sourceDocuments?: { id: string }[] } };
    assert.equal(body.tender.sourceDocuments?.some((document) => document.id === inserted.rows[0].id), true);

    const sync = await fetch(`${base}/api/v1/tenders/${tenderId}/source-documents/sync`, { method: "POST", headers });
    assert.equal(sync.status, 200);
    const synced = await sync.json() as { sourceDocuments: { filename: string; downloadStatus: string }[] };
    assert.equal(Array.isArray(synced.sourceDocuments), true);
  } finally {
    await pool.query(`DELETE FROM source_documents WHERE id = $1`, [inserted.rows[0].id]);
  }
});

test("source document sync accepts empty POST bodies with or without JSON content type", async (t) => {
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
  const auth = { authorization: `Bearer ${token}` };
  const tenders = await fetch(`${base}/api/v1/tenders?limit=1&status=all`, { headers: auth });
  const tenderPage = await tenders.json() as { data: { id: string }[] };
  const tenderId = tenderPage.data[0]?.id;
  assert.ok(tenderId);
  const contracts = await fetch(`${base}/api/v1/contracts?limit=1`, { headers: auth });
  const contractPage = await contracts.json() as { data: { id: string }[] };
  const contractId = contractPage.data[0]?.id;
  assert.ok(contractId);

  const cases: { path: string; init: RequestInit }[] = [
    { path: `/api/v1/tenders/${tenderId}/source-documents/sync`, init: { method: "POST", headers: auth } },
    { path: `/api/v1/tenders/${tenderId}/source-documents/sync`, init: { method: "POST", headers: { ...auth, "content-type": "application/json" }, body: "{}" } },
    { path: `/api/v1/tenders/${tenderId}/source-documents/sync`, init: { method: "POST", headers: { ...auth, "content-type": "application/json" } } },
    { path: `/api/v1/contracts/${contractId}/source-documents/sync`, init: { method: "POST", headers: auth } },
    { path: `/api/v1/contracts/${contractId}/source-documents/sync`, init: { method: "POST", headers: { ...auth, "content-type": "application/json" }, body: "{}" } },
    { path: `/api/v1/contracts/${contractId}/source-documents/sync`, init: { method: "POST", headers: { ...auth, "content-type": "application/json" } } },
  ];
  for (const item of cases) {
    const response = await fetch(`${base}${item.path}`, item.init);
    assert.notEqual(response.status, 415, item.path);
    assert.notEqual(response.status, 400, item.path);
    assert.equal(response.status, 200, `${item.path} ${response.status}`);
    const body = await response.json() as { sourceDocuments?: unknown[] };
    assert.equal(Array.isArray(body.sourceDocuments), true);
  }
});
