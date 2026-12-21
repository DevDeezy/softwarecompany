import { applyContractRecord, refreshCompanyDirectory } from "./contracts-sync.js";
import { portalAnuncioToRaw, portalContractToRaw } from "./portal-map.js";
import { BaseRefusedError, fetchPortalDetail, searchPortal, type PortalKind, type PortalListItem } from "./portal-client.js";
import { gapDays, runDaysUntilRefusal, todayIso } from "./portal-gap.js";
import { mapAnuncio } from "./mapper.js";
import { mapContract } from "./contracts-map.js";
import { applyRecord, finishRun, loadHashes, pool, startRun, type RunCounts } from "./store.js";

function bump(days: Record<string, number>, day: string | null) {
  const key = day ?? "unknown";
  days[key] = (days[key] ?? 0) + 1;
}

async function latestPublication(kind: PortalKind) {
  const sql = kind === "contratos"
    ? `SELECT to_char(max(publication_date), 'YYYY-MM-DD') AS day FROM contracts`
    : `SELECT to_char(max(publication_date), 'YYYY-MM-DD') AS day FROM tenders WHERE source = 'dados-gov'`;
  const result = await pool.query<{ day: string | null }>(sql);
  return result.rows[0]?.day ?? null;
}

async function collectDay(kind: PortalKind, day: string) {
  const search = await searchPortal(kind, day, day);
  return { items: search.items, version: search.version };
}

async function syncKind(kind: PortalKind, cap: number) {
  const latest = await latestPublication(kind);
  const today = todayIso();
  const dates = gapDays(latest, today, cap);
  const from = dates[0] ?? today;
  const to = dates[dates.length - 1] ?? today;
  const runName = kind === "contratos" ? "portal-contracts" : "portal-tenders";
  const runId = await startRun(runName);
  const counts: RunCounts = { fetched: 0, newCount: 0, updatedCount: 0, unchangedCount: 0, failedCount: 0 };
  const byDay: Record<string, number> = {};
  const hashes = kind === "anuncios"
    ? await loadHashes("dados-gov")
    : new Map((await pool.query<{ external_id: string; content_hash: string | null }>(
      `SELECT external_id, content_hash FROM contracts WHERE source = 'dados-gov'`,
    )).rows.map((row) => [row.external_id, row.content_hash ?? ""]));
  const client = await pool.connect();
  try {
    if (dates.length === 0) {
      console.log(JSON.stringify({ event: "portal-caught-up", kind, latest, today }));
      await finishRun(runId, "succeeded", counts, { from: latest, to: today, byDay, source: "base.gov.pt" });
      return { counts, byDay, from: latest, to: today };
    }
    await runDaysUntilRefusal(dates, async (day) => {
      const { items, version } = await collectDay(kind, day);
      for (const item of items) {
        const outcome = kind === "anuncios"
          ? await ingestTender(client, item, version, hashes, runId, byDay)
          : await ingestContract(client, item, version, hashes, runId, byDay);
        tally(counts, outcome);
      }
    });
    const status = counts.failedCount > 0 ? "partial" : "succeeded";
    await finishRun(runId, status, counts, { from, to, byDay, source: "base.gov.pt" });
    if (kind === "contratos") await refreshCompanyDirectory();
    console.log(JSON.stringify({ event: "portal-done", kind, from, to, latest, ...counts, byDay }));
    return { counts, byDay, from, to };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await finishRun(runId, "failed", counts, { from, to, byDay, latest }, message);
    throw error;
  } finally {
    client.release();
  }
}

export async function syncPortalTenders(cap: number) {
  return syncKind("anuncios", cap);
}

export async function syncPortalContracts(cap: number) {
  return syncKind("contratos", cap);
}

function tally(counts: RunCounts, outcome: "new" | "updated" | "unchanged" | "failed") {
  counts.fetched += 1;
  if (outcome === "new") counts.newCount += 1;
  else if (outcome === "updated") counts.updatedCount += 1;
  else if (outcome === "unchanged") counts.unchangedCount += 1;
  else counts.failedCount += 1;
}

async function ingestTender(
  client: import("pg").PoolClient,
  item: PortalListItem,
  version: string,
  hashes: Map<string, string>,
  runId: string,
  byDay: Record<string, number>,
) {
  try {
    const detail = await fetchPortalDetail("anuncios", String(item.id), version);
    const raw = portalAnuncioToRaw(detail, item);
    raw.portal = detail;
    const mapped = mapAnuncio(raw);
    bump(byDay, mapped?.publicationDate ?? null);
    return await applyRecord(client, raw, hashes, runId);
  } catch (error) {
    if (error instanceof BaseRefusedError) throw error;
    console.error(JSON.stringify({ event: "portal-tender-failed", id: item.id, message: String(error) }));
    return "failed" as const;
  }
}

async function ingestContract(
  client: import("pg").PoolClient,
  item: PortalListItem,
  version: string,
  hashes: Map<string, string>,
  runId: string,
  byDay: Record<string, number>,
) {
  try {
    const detail = await fetchPortalDetail("contratos", String(item.id), version);
    const raw = portalContractToRaw(detail, item);
    raw.portal = detail;
    const mapped = mapContract(raw);
    bump(byDay, mapped?.publicationDate ?? null);
    return await applyContractRecord(client, raw, hashes, runId);
  } catch (error) {
    if (error instanceof BaseRefusedError) throw error;
    console.error(JSON.stringify({ event: "portal-contract-failed", id: item.id, message: String(error) }));
    return "failed" as const;
  }
}
