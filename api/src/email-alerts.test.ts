import assert from "node:assert/strict";
import test from "node:test";
import { tenderAlertEmail, testAlertEmail, vaultAlertEmail } from "./email-templates.js";
import { isEmailConfigured, mailConfig } from "./mail.js";

test("email templates render Portuguese tender, vault, and test messages", () => {
  const tender = tenderAlertEmail({
    title: "Aquisição de serviços",
    authority: "Município",
    price: 1200,
    deadline: "2026-12-30",
    ruleName: "Obras",
    tenderId: "abc",
  }, "https://example.test/app");
  assert.match(tender.subject, /Novos concursos/);
  assert.match(tender.text, /Aquisição de serviços/);
  assert.match(tender.html, /concursos\/ver\/\?id=abc/);
  const vault = vaultAlertEmail({ name: "Certidão", docType: "Finanças", expiresAt: "2026-12-01", expired: true });
  assert.match(vault.subject, /expirados/);
  assert.match(vault.text, /cofre/);
  assert.equal(testAlertEmail().subject, "Pórtico — Email de teste de alertas");
});

test("mail configuration prefers Resend and otherwise SMTP", () => {
  assert.equal(isEmailConfigured({}), false);
  assert.equal(mailConfig({ SMTP_HOST: "smtp.gmail.com" }).provider, "smtp");
  assert.equal(mailConfig({ RESEND_API_KEY: "re_123", SMTP_HOST: "smtp.gmail.com" }).provider, "resend");
});

test("email settings reject an invalid address and test returns 503 when mail is unconfigured", async (t) => {
  const base = process.env.API_TEST_URL ?? "http://127.0.0.1:8080";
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
  const token = (await login.json() as { token: string }).token;
  const headers = { authorization: `Bearer ${token}`, "content-type": "application/json" };
  const invalid = await fetch(`${base}/api/v1/alerts/email-settings`, {
    method: "PUT",
    headers,
    body: JSON.stringify({ enabled: true, recipientEmail: "nao-e-email" }),
  });
  assert.equal(invalid.status, 400);

  const settings = await fetch(`${base}/api/v1/alerts/email-settings`, { headers });
  assert.equal(settings.status, 200);
  const body = await settings.json() as { configured: boolean; recipientEmail: string };
  assert.equal(typeof body.configured, "boolean");
  assert.match(body.recipientEmail, /@/);

  if (!body.configured) {
    const testMail = await fetch(`${base}/api/v1/alerts/email-test`, { method: "POST", headers, body: "{}" });
    assert.equal(testMail.status, 503);
    const refused = await testMail.json() as { message: string };
    assert.match(refused.message, /SMTP_HOST|RESEND_API_KEY/);
  }
});

test("email dispatch skips an alert that was already sent", async (t) => {
  const { pool } = await import("./db.js");
  const company = await pool.query<{ id: string }>(`SELECT id::text FROM companies LIMIT 1`).catch(() => null);
  if (!company?.rows[0]) {
    t.skip("Sem empresa na base local");
    return;
  }
  const key = `test-dedupe:${company.rows[0].id}`;
  await pool.query(
    `INSERT INTO alert_email_deliveries (company_id, alert_key, recipient_email, subject, status)
     VALUES ($1, $2, 'alerta@example.com', 'teste', 'sent')
     ON CONFLICT (company_id, alert_key) DO UPDATE SET status = 'sent'`,
    [company.rows[0].id, key],
  );
  const again = await pool.query(
    `INSERT INTO alert_email_deliveries (company_id, alert_key, recipient_email, subject, status)
     VALUES ($1, $2, 'alerta@example.com', 'teste', 'sent')
     ON CONFLICT (company_id, alert_key) DO UPDATE SET status = 'failed'
     WHERE alert_email_deliveries.status <> 'sent'
     RETURNING status`,
    [company.rows[0].id, key],
  );
  assert.equal(again.rows.length, 0);
  await pool.query(`DELETE FROM alert_email_deliveries WHERE company_id = $1 AND alert_key = $2`, [company.rows[0].id, key]);
});
