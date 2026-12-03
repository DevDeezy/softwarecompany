import pg from "pg";

const { Pool } = pg;

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 10,
});

export type AuthUser = {
  id: string;
  email: string;
  name: string;
  role: "admin" | "gestor" | "colaborador";
  jobTitle: string | null;
  persona: boolean;
  companyId: string;
  companyName: string;
  plan: string;
};

export async function findUserById(id: string): Promise<AuthUser | null> {
  const result = await pool.query<AuthUser>(
    `SELECT u.id,
            u.email,
            u.name,
            u.role,
            u.job_title AS "jobTitle",
            u.persona,
            u.company_id AS "companyId",
            c.name AS "companyName",
            COALESCE(s.plan_code, 'core') AS plan
       FROM users u
       JOIN companies c ON c.id = u.company_id
       LEFT JOIN subscriptions s
         ON s.company_id = c.id AND s.status = 'active'
      WHERE u.id = $1`,
    [id],
  );
  return result.rows[0] ?? null;
}

export async function listUsers(): Promise<AuthUser[]> {
  const result = await pool.query<AuthUser>(
    `SELECT u.id,
            u.email,
            u.name,
            u.role,
            u.job_title AS "jobTitle",
            u.persona,
            u.company_id AS "companyId",
            c.name AS "companyName",
            COALESCE(s.plan_code, 'core') AS plan
       FROM users u
       JOIN companies c ON c.id = u.company_id
       LEFT JOIN subscriptions s
         ON s.company_id = c.id AND s.status = 'active'
      ORDER BY u.name`,
  );
  return result.rows;
}
