import { applyContractRecord } from "./contracts-sync.js";
import { portalAnuncioToRaw, portalContractToRaw } from "./portal-map.js";
import {
  fetchPortalDetail,
  readDetailVersion,
  searchPortal,
  type PortalKind,
  type PortalListItem,
} from "./portal-client.js";
import { mapAnuncio } from "./mapper.js";
import { mapContract } from "./contracts-map.js";
import { applyRecord, finishRun, loadHashes, pool, startRun, type RunCounts } from "./store.js";

function datesFor(days: number) {
  const today = new Date();
  const end = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  const dates: string[] = [];
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const day = new Date(end);
    day.setUTCDate(end.getUTCDate() - offset);
    dates.push(day.toISOString().slice(0, 10));
  }
  return dates;
}

function bump(days: Record<string, number>, day: string | null) {
  const key = day ?? "unknown";
  days[key] = (days[key] ?? 0) + 1;
}

async function collectDay(kind: PortalKind, day: string) {
  const search = await searchPortal(kind, day, day);
  const first = search.items[0];
  const version = first
    ? await readDetailVersion(kind, String(first.id), search.version)
    : { version: search.version, referer: search.referer };
  return { items: search.items, version: version.version, referer: version.referer };
}

export async function syncPortalTenders(daysCount: number) {
  detailFailures = 0;
  const dates = datesFor(daysCount);
  const from = dates[0];
  const to = dates[dates.length - 1];
  const runId = await startRun("portal-tenders");
  const counts: RunCounts = { fetched: 0, newCount: 0, updatedCount: 0, unchangedCount: 0, failedCount: 0 };
  const byDay: Record<string, number> = {};
  const hashes = await loadHashes("dados-gov");
  const client = await pool.connect();
  try {
    const nullDays: string[] = [];
    for (const day of dates) {
      try {
        const { items, version, referer } = await collectDay("anuncios", day);
        for (const item of items) {
          const outcome = await ingestTender(client, item, version, referer, hashes, runId, byDay);
          tally(counts, outcome);
        }
      } catch (error) {
        nullDays.push(day);
        console.error(JSON.stringify({
          event: "portal-day-failed",
          kind: "anuncios",
          day,
          message: error instanceof Error ? error.message : String(error),
        }));
      }
    }
    if (counts.fetched === 0 && nullDays.length === dates.length) {
      throw new Error(`BASE search_anuncios returned null for every day ${from}..${to}`);
    }
    const status = counts.failedCount > 0 ? "partial" : "succeeded";
    await finishRun(runId, status, counts, { from, to, byDay, source: "base.gov.pt" });
    console.log(JSON.stringify({ event: "portal-done", kind: "anuncios", from, to, ...counts, byDay }));
    return { counts, byDay, from, to };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await finishRun(runId, "failed", counts, { from, to, byDay }, message);
    throw error;
  } finally {
    client.release();
  }
}

export async function syncPortalContracts(daysCount: number) {
  detailFailures = 0;
  const dates = datesFor(daysCount);
  const from = dates[0];
  const to = dates[dates.length - 1];
  const runId = await startRun("portal-contracts");
  const counts: RunCounts = { fetched: 0, newCount: 0, updatedCount: 0, unchangedCount: 0, failedCount: 0 };
  const byDay: Record<string, number> = {};
  const hashRows = await pool.query<{ external_id: string; content_hash: string | null }>(
    `SELECT external_id, content_hash FROM contracts WHERE source = 'dados-gov'`,
  );
  const hashes = new Map(hashRows.rows.map((row) => [row.external_id, row.content_hash ?? ""]));
  const client = await pool.connect();
  try {
    const nullDays: string[] = [];
    for (const day of dates) {
      try {
        const { items, version, referer } = await collectDay("contratos", day);
        for (const item of items) {
          const outcome = await ingestContract(client, item, version, referer, hashes, runId, byDay);
          tally(counts, outcome);
        }
      } catch (error) {
        nullDays.push(day);
        console.error(JSON.stringify({
          event: "portal-day-failed",
          kind: "contratos",
          day,
          message: error instanceof Error ? error.message : String(error),
        }));
      }
    }
    if (counts.fetched === 0 && nullDays.length === dates.length) {
      throw new Error(`BASE search_contratos returned null for every day ${from}..${to}`);
    }
    const status = counts.failedCount > 0 ? "partial" : "succeeded";
    await finishRun(runId, status, counts, { from, to, byDay, source: "base.gov.pt" });
    console.log(JSON.stringify({ event: "portal-done", kind: "contratos", from, to, ...counts, byDay }));
    return { counts, byDay, from, to };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await finishRun(runId, "failed", counts, { from, to, byDay }, message);
    throw error;
  } finally {
    client.release();
  }
}

function tally(counts: RunCounts, outcome: "new" | "updated" | "unchanged" | "failed") {
  counts.fetched += 1;
  if (outcome === "new") counts.newCount += 1;
  else if (outcome === "updated") counts.updatedCount += 1;
  else if (outcome === "unchanged") counts.unchangedCount += 1;
  else counts.failedCount += 1;
}

let detailFailures = 0;

async function loadDetail(kind: PortalKind, id: string, version: string, referer: string) {
  if (detailFailures >= 5) return null;
  try {
    const detail = await fetchPortalDetail(kind, id, version, referer);
    if (detail) detailFailures = 0;
    else detailFailures += 1;
    return detail;
  } catch (error) {
    detailFailures += 1;
    if (detailFailures === 5) {
      console.log(JSON.stringify({
        event: "portal-detail-skipped",
        kind,
        message: "Detail requests are failing; remaining rows use the search list.",
      }));
    }
    console.error(JSON.stringify({ event: "portal-detail-failed", kind, id, message: String(error) }));
    return null;
  }
}

async function ingestTender(
  client: import("pg").PoolClient,
  item: PortalListItem,
  version: string,
  referer: string,
  hashes: Map<string, string>,
  runId: string,
  byDay: Record<string, number>,
) {
  try {
    const detail = await loadDetail("anuncios", String(item.id), version, referer);
    const raw = portalAnuncioToRaw(detail, item);
    const mapped = mapAnuncio(raw);
    bump(byDay, mapped?.publicationDate ?? null);
    return await applyRecord(client, raw, hashes, runId);
  } catch (error) {
    console.error(JSON.stringify({ event: "portal-tender-failed", id: item.id, message: String(error) }));
    return "failed" as const;
  }
}

async function ingestContract(
  client: import("pg").PoolClient,
  item: PortalListItem,
  version: string,
  referer: string,
  hashes: Map<string, string>,
  runId: string,
  byDay: Record<string, number>,
) {
  try {
    const detail = await loadDetail("contratos", String(item.id), version, referer);
    const raw = portalContractToRaw(detail, item);
    const mapped = mapContract(raw);
    bump(byDay, mapped?.publicationDate ?? null);
    return await applyContractRecord(client, raw, hashes, runId);
  } catch (error) {
    console.error(JSON.stringify({ event: "portal-contract-failed", id: item.id, message: String(error) }));
    return "failed" as const;
  }
}
