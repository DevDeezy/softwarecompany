import { randomBytes, randomUUID } from "node:crypto";
import { findUserById, pool, type AuthUser } from "./db.js";
import { hashPassword } from "./passwords.js";

export class AccountError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export function registrationEnabled() {
  const raw = (process.env.REGISTRATION_ENABLED ?? "true").trim().toLowerCase();
  return raw !== "false" && raw !== "0" && raw !== "no";
}

export async function registerAccount(input: {
  email: string;
  password: string;
  name: string;
  companyName: string;
}): Promise<AuthUser> {
  if (!registrationEnabled()) {
    throw new AccountError(403, "closed", "O registo está fechado.");
  }
  const passwordHash = await hashPassword(input.password);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const companyId = randomUUID();
    const nipc = `reg${randomBytes(8).toString("hex")}`;
    const shortName = input.companyName.slice(0, 80);
    await client.query(
      `INSERT INTO companies (id, name, short_name, nipc)
       VALUES ($1, $2, $3, $4)`,
      [companyId, input.companyName, shortName, nipc],
    );
    await client.query(
      `INSERT INTO subscriptions (company_id, plan_code, status)
       VALUES ($1, 'full', 'active')`,
      [companyId],
    );
    const inserted = await client.query<{ id: string }>(
      `INSERT INTO users (company_id, email, name, role, password_hash, persona)
       VALUES ($1, $2, $3, 'admin', $4, false)
       RETURNING id`,
      [companyId, input.email, input.name, passwordHash],
    );
    await client.query("COMMIT");
    const user = await findUserById(inserted.rows[0].id);
    if (!user) throw new AccountError(500, "error", "Não foi possível criar a conta.");
    return user;
  } catch (error) {
    await client.query("ROLLBACK");
    if (isUnique(error)) {
      throw new AccountError(409, "conflict", "Já existe uma conta com este email.");
    }
    throw error;
  } finally {
    client.release();
  }
}

export async function ensureBootstrapAdmin() {
  const email = process.env.ADMIN_EMAIL?.trim() ?? "";
  const password = process.env.ADMIN_PASSWORD ?? "";
  if (!email || !password) return;
  if (password.length < 10) {
    console.warn("ADMIN_PASSWORD tem menos de 10 caracteres; administrador inicial ignorado.");
    return;
  }
  const existing = await pool.query(`SELECT 1 FROM users WHERE email = $1`, [email]);
  if (existing.rowCount) return;
  const previous = process.env.REGISTRATION_ENABLED;
  process.env.REGISTRATION_ENABLED = "true";
  try {
    await registerAccount({
      email,
      password,
      name: "Administrador",
      companyName: "Pórtico",
    });
  } finally {
    if (previous === undefined) delete process.env.REGISTRATION_ENABLED;
    else process.env.REGISTRATION_ENABLED = previous;
  }
}

function isUnique(error: unknown) {
  return typeof error === "object" && error !== null && "code" in error && error.code === "23505";
}
