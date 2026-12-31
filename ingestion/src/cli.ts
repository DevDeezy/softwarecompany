import cron from "node-cron";
import { pool } from "./store.js";
import { syncContracts } from "./contracts-sync.js";
import { notifyAlerts } from "./notify-alerts.js";
import { notifyEmailAlerts } from "./notify-email.js";
import { syncDr } from "./dr-sync.js";
import { syncPortalContracts, syncPortalTenders } from "./portal-sync.js";
import { reprocess, syncYear } from "./sync.js";
import { downloadPendingSourceDocuments } from "./source-documents.js";

function arg(name: string) {
  const index = process.argv.indexOf(name);
  if (index === -1) return undefined;
  return process.argv[index + 1];
}

function daysFromArgs(max = 7) {
  const value = arg("--days");
  const days = value ? Number(value) : Math.min(7, max);
  if (!Number.isInteger(days) || days < 1 || days > max) {
    throw new Error(`Intervalo inválido: ${value ?? days}. O máximo é ${max} dias.`);
  }
  return days;
}

function yearFromArgs() {
  const value = arg("--year");
  const year = value ? Number(value) : new Date().getUTCFullYear();
  if (!Number.isInteger(year) || year < 2012 || year > 2100) {
    throw new Error(`Ano inválido: ${value}`);
  }
  return year;
}

async function claimJob() {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const picked = await client.query<{ id: string; payload: { year?: number; full?: boolean } }>(
      `SELECT id, payload FROM jobs
        WHERE status = 'queued' AND type = 'sync'
        ORDER BY created_at
        FOR UPDATE SKIP LOCKED
        LIMIT 1`,
    );
    const job = picked.rows[0];
    if (!job) {
      await client.query("COMMIT");
      return null;
    }
    await client.query(`UPDATE jobs SET status = 'running', started_at = now() WHERE id = $1`, [job.id]);
    await client.query("COMMIT");
    return job;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function runJob(job: { id: string; payload: { year?: number; full?: boolean } }) {
  try {
    await syncYear({
      year: job.payload.year ?? new Date().getUTCFullYear(),
      full: Boolean(job.payload.full),
      jobId: job.id,
    });
    await pool.query(`UPDATE jobs SET status = 'succeeded', finished_at = now() WHERE id = $1`, [job.id]);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await pool.query(`UPDATE jobs SET status = 'failed', finished_at = now(), error = $2 WHERE id = $1`, [
      job.id,
      message,
    ]);
  }
}

async function daemon() {
  const expression = process.env.SYNC_CRON || "0 */6 * * *";
  console.log(JSON.stringify({ event: "daemon", cron: expression }));
  cron.schedule(expression, () => {
    syncYear({ year: new Date().getUTCFullYear(), full: false })
      .then(() => downloadPendingSourceDocuments())
      .then(() => notifyAlerts())
      .then(() => notifyEmailAlerts())
      .catch((error) => {
        console.error(JSON.stringify({ event: "cron-failed", message: String(error) }));
      });
  });
  cron.schedule(process.env.DR_SYNC_CRON || "30 6 * * *", () => {
    syncDr(3)
      .then(() => downloadPendingSourceDocuments())
      .then(() => notifyAlerts())
      .then(() => notifyEmailAlerts())
      .catch((error) => {
        console.error(JSON.stringify({ event: "dr-cron-failed", message: String(error) }));
      });
  });
  for (;;) {
    const job = await claimJob();
    if (job) await runJob(job);
    else await new Promise((resolve) => setTimeout(resolve, 15_000));
  }
}

const command = process.argv[2] || "daemon";

try {
  if (command === "daemon") await daemon();
  else if (command === "sync" && process.argv.includes("--portal")) {
    await syncPortalTenders(daysFromArgs());
    await downloadPendingSourceDocuments();
    await notifyAlerts();
    await notifyEmailAlerts();
  } else if (command === "sync") {
    await syncYear({ year: yearFromArgs(), full: process.argv.includes("--full") });
    await downloadPendingSourceDocuments();
    await notifyAlerts();
    await notifyEmailAlerts();
  } else if (command === "reprocess") {
    await reprocess();
    await downloadPendingSourceDocuments();
  } else if (command === "contracts" && process.argv.includes("--portal")) {
    await syncPortalContracts(daysFromArgs());
    await downloadPendingSourceDocuments();
  } else if (command === "contracts") {
    await syncContracts({ year: yearFromArgs(), full: process.argv.includes("--full") });
    await downloadPendingSourceDocuments();
  } else if (command === "dr") {
    await syncDr(daysFromArgs(30));
    await downloadPendingSourceDocuments();
    await notifyAlerts();
    await notifyEmailAlerts();
  } else if (command === "documents") {
    await downloadPendingSourceDocuments();
  } else if (command === "notify-alerts") {
    await notifyAlerts();
    await notifyEmailAlerts();
  } else {
    console.error(
      "Comandos: daemon | sync [--full] [--year YYYY] | sync --portal [--days 7] | contracts [--full] [--year YYYY] | contracts --portal [--days 7] | dr [--days 7] | documents | notify-alerts | reprocess",
    );
    process.exitCode = 2;
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  if (command !== "daemon") await pool.end();
}
