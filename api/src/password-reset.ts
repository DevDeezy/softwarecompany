import { createHash, randomBytes } from "node:crypto";
import nodemailer from "nodemailer";
import { pool } from "./db.js";
import { hashPassword } from "./passwords.js";

export const PASSWORD_MIN_LENGTH = 10;
export const RESET_TOKEN_TTL_MS = 60 * 60 * 1000;
export const GENERIC_FORGOT_MESSAGE =
  "Se existir uma conta com este email, enviámos instruções para redefinir a palavra-passe.";

const DEFAULT_PUBLIC_APP_URL = "https://www.diogomendes.me/softwarecompany/platform";

export function publicAppUrl() {
  const raw = process.env.PUBLIC_APP_URL?.trim() || DEFAULT_PUBLIC_APP_URL;
  return raw.replace(/\/$/, "");
}

export function hashResetToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function createResetToken() {
  return randomBytes(32).toString("hex");
}

export function resetPasswordUrl(token: string) {
  return `${publicAppUrl()}/redefinir-palavra-passe/?token=${encodeURIComponent(token)}`;
}

export function smtpConfigured() {
  return Boolean(process.env.SMTP_HOST?.trim());
}

export async function findAccountIdByEmail(email: string) {
  const result = await pool.query<{ id: string }>(
    `SELECT id FROM users WHERE email = $1 AND password_hash IS NOT NULL`,
    [email],
  );
  return result.rows[0]?.id ?? null;
}

export async function storeResetToken(accountId: string, tokenHash: string, expiresAt: Date) {
  await pool.query(
    `INSERT INTO password_reset_tokens (account_id, token_hash, expires_at)
     VALUES ($1, $2, $3)`,
    [accountId, tokenHash, expiresAt.toISOString()],
  );
}

export async function deliverResetLink(email: string, resetUrl: string, log: { info: (obj: unknown, msg?: string) => void; error: (obj: unknown, msg?: string) => void }) {
  if (!smtpConfigured()) {
    log.info({ resetUrl, email }, "password reset URL (SMTP_HOST not set)");
    return;
  }
  const port = Number(process.env.SMTP_PORT || 587);
  const secure = parseSmtpSecure(process.env.SMTP_SECURE, port);
  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure,
    auth:
      process.env.SMTP_USER || process.env.SMTP_PASS
        ? {
            user: process.env.SMTP_USER ?? "",
            pass: process.env.SMTP_PASS ?? "",
          }
        : undefined,
  });
  const from = process.env.SMTP_FROM?.trim() || process.env.SMTP_USER?.trim() || "noreply@localhost";
  try {
    await transporter.sendMail({
      from,
      to: email,
      subject: "Redefinir a palavra-passe do Pórtico",
      text: [
        "Recebemos um pedido para redefinir a palavra-passe da sua conta Pórtico.",
        "",
        "Abra este endereço para escolher uma nova palavra-passe. O pedido expira dentro de uma hora:",
        resetUrl,
        "",
        "Se não pediu esta alteração, ignore este email.",
      ].join("\n"),
    });
  } catch (error) {
    log.error({ err: error, resetUrl, email }, "password reset email failed");
    log.info({ resetUrl, email }, "password reset URL (email delivery failed)");
  }
}

export async function consumeResetToken(token: string, password: string) {
  const tokenHash = hashResetToken(token);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const found = await client.query<{
      id: string;
      account_id: string;
      expires_at: Date;
      used_at: Date | null;
    }>(
      `SELECT id, account_id, expires_at, used_at
         FROM password_reset_tokens
        WHERE token_hash = $1
        FOR UPDATE`,
      [tokenHash],
    );
    const row = found.rows[0];
    if (!row || row.used_at || new Date(row.expires_at).getTime() <= Date.now()) {
      await client.query("ROLLBACK");
      return false;
    }
    const passwordHash = await hashPassword(password);
    await client.query(`UPDATE users SET password_hash = $2, updated_at = now() WHERE id = $1`, [
      row.account_id,
      passwordHash,
    ]);
    await client.query(`UPDATE password_reset_tokens SET used_at = now() WHERE id = $1`, [row.id]);
    await client.query(
      `UPDATE password_reset_tokens
          SET used_at = now()
        WHERE account_id = $1
          AND used_at IS NULL`,
      [row.account_id],
    );
    await client.query("COMMIT");
    return true;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function readPasswordHash(accountId: string) {
  const result = await pool.query<{ password_hash: string }>(
    `SELECT password_hash FROM users WHERE id = $1 AND password_hash IS NOT NULL`,
    [accountId],
  );
  return result.rows[0]?.password_hash ?? null;
}

export async function updatePasswordHash(accountId: string, passwordHash: string) {
  await pool.query(`UPDATE users SET password_hash = $2, updated_at = now() WHERE id = $1`, [
    accountId,
    passwordHash,
  ]);
}

function parseSmtpSecure(raw: string | undefined, port: number) {
  if (raw == null || raw.trim() === "") return port === 465;
  const value = raw.trim().toLowerCase();
  return value === "true" || value === "1" || value === "yes";
}
