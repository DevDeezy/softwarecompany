import { createWriteStream } from "node:fs";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createRequire } from "node:module";
import { contentHash } from "./canonical.js";
import { pullPortalWindow } from "./base-contratos.js";
import { mapContract, type RawContract } from "./contracts-map.js";
import { fetchWithRetry } from "./http.js";
import { finishRun, getCursor, pool, saveCursor, startRun, type RunCounts } from "./store.js";

const require = createRequire(import.meta.url);
const yauzl = require("yauzl") as typeof import("yauzl");
const { parser } = require("stream-json") as { parser: () => NodeJS.ReadWriteStream };
const StreamArray = require("stream-json/streamers/StreamArray.js") as {
  streamArray: () => NodeJS.ReadWriteStream;
};

const DATASET_URL =
  "https://dados.gov.pt/api/1/datasets/contratos-publicos-portal-base-impic-contratos-de-2012-a-2026/";
const SOURCE = "dados-gov";

type ZipEntry = { fileName: string };

function importLimit() {
  const raw = process.env.CONTRACTS_IMPORT_LIMIT?.trim();
  if (!raw) return null;
  const value = Number(raw);
  return Number.isInteger(value) && value > 0 ? value : null;
}

async function resolveZip(year: number) {
  const response = await fetchWithRetry(DATASET_URL, { signal: AbortSignal.timeout(60_000) });
  if (!response.ok) throw new Error(`dados.gov.pt metadata HTTP ${response.status}`);
  const body = (await response.json()) as {
    resources?: { title?: string; format?: string; url?: string }[];
  };
  const name = `contratos${year}.zip`;
  const match = (body.resources ?? []).find(
    (resource) => resource.format === "zip" && (resource.title === name || resource.url?.includes(`/${name}`)),
  );
  if (!match?.url) throw new Error(`Recurso ${name} não encontrado.`);
  return match.url;
}

async function downloadZip(url: string, year: number, full: boolean, lastModified?: string) {
  const headers: Record<string, string> = {};
  if (!full && lastModified) headers["if-modified-since"] = lastModified;
  const response = await fetchWithRetry(url, { headers, signal: AbortSignal.timeout(15 * 60_000) });
  if (response.status === 304) return { notModified: true as const, filePath: "", lastModified };
  if (!response.ok || !response.body) throw new Error(`download HTTP ${response.status}`);
  const cacheDir = process.env.DADOS_GOV_CACHE_DIR || "/tmp/portico-dados-gov";
  await mkdir(cacheDir, { recursive: true });
  const filePath = path.join(cacheDir, `contratos${year}.zip`);
  await pipeline(Readable.fromWeb(response.body as import("stream/web").ReadableStream), createWriteStream(filePath));
  return {
    notModified: false as const,
    filePath,
    lastModified: response.headers.get("last-modified") ?? lastModified ?? "",
  };
}

function openJson(zipPath: string) {
  return new Promise<NodeJS.ReadableStream>((resolve, reject) => {
    yauzl.open(zipPath, { lazyEntries: true }, (error, zip) => {
      if (error || !zip) return reject(error ?? new Error("zip"));
      zip.readEntry();
      zip.on("entry", (entry: ZipEntry) => {
        if (!entry.fileName.toLowerCase().endsWith(".json")) {
          zip.readEntry();
          return;
        }
        zip.openReadStream(entry as never, (streamError, stream) => {
          if (streamError || !stream) return reject(streamError ?? new Error("zip stream"));
          resolve(stream);
        });
      });
      zip.on("error", reject);
      zip.on("end", () => reject(new Error("O zip não contém JSON.")));
    });
  });
}

async function loadHashes() {
  const result = await pool.query<{ external_id: string; content_hash: string | null }>(
    `SELECT external_id, content_hash FROM contracts WHERE source = $1`,
    [SOURCE],
  );
  return new Map(result.rows.map((row) => [row.external_id, row.content_hash ?? ""]));
}

export async function applyContractRecord(
  client: import("pg").PoolClient,
  raw: RawContract,
  hashes: Map<string, string>,
  runId: string,
) {
  const mapped = mapContract(raw);
  if (!mapped) return "failed" as const;
  const hash = contentHash(raw);
  if (hashes.get(mapped.externalId) === hash) return "unchanged" as const;
  const previous = hashes.get(mapped.externalId);
  try {
    await client.query("BEGIN");
    await client.query(
      `INSERT INTO contract_snapshots (external_id, content_hash, payload, source, run_id)
       VALUES ($1, $2, $3::jsonb, $4, $5)
       ON CONFLICT (external_id, content_hash) DO NOTHING`,
      [mapped.externalId, hash, JSON.stringify(raw), SOURCE, runId],
    );
    await client.query(
      `INSERT INTO contracts (
         source, external_id, object, procedure_type, contract_types, cpv_codes, cpv_labels,
         authority_name, authority_nif, winner_names, winner_nifs, winners, price, base_price,
         signing_date, publication_date, execution_days, execution_place, announcement_number,
         source_url, content_hash, raw
       ) VALUES (
         $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22::jsonb
       )
       ON CONFLICT (external_id) DO UPDATE SET
         object = EXCLUDED.object,
         procedure_type = EXCLUDED.procedure_type,
         contract_types = EXCLUDED.contract_types,
         cpv_codes = EXCLUDED.cpv_codes,
         cpv_labels = EXCLUDED.cpv_labels,
         authority_name = EXCLUDED.authority_name,
         authority_nif = EXCLUDED.authority_nif,
         winner_names = EXCLUDED.winner_names,
         winner_nifs = EXCLUDED.winner_nifs,
         winners = EXCLUDED.winners,
         price = EXCLUDED.price,
         base_price = EXCLUDED.base_price,
         signing_date = EXCLUDED.signing_date,
         publication_date = EXCLUDED.publication_date,
         execution_days = EXCLUDED.execution_days,
         execution_place = EXCLUDED.execution_place,
         announcement_number = EXCLUDED.announcement_number,
         source_url = EXCLUDED.source_url,
         content_hash = EXCLUDED.content_hash,
         raw = EXCLUDED.raw,
         updated_at = now()`,
      [
        SOURCE,
        mapped.externalId,
        mapped.object,
        mapped.procedureType,
        mapped.contractTypes,
        mapped.cpvCodes,
        mapped.cpvLabels,
        mapped.authorityName,
        mapped.authorityNif,
        mapped.winnerNames,
        mapped.winnerNifs,
        JSON.stringify(mapped.winners),
        mapped.price,
        mapped.basePrice,
        mapped.signingDate,
        mapped.publicationDate,
        mapped.executionDays,
        mapped.executionPlace,
        mapped.announcementNumber,
        mapped.sourceUrl,
        hash,
        JSON.stringify(raw),
      ],
    );
    await client.query("COMMIT");
    hashes.set(mapped.externalId, hash);
    return previous ? ("updated" as const) : ("new" as const);
  } catch (error) {
    await client.query("ROLLBACK");
    console.error(JSON.stringify({ event: "contract-failed", id: mapped.externalId, message: String(error) }));
    return "failed" as const;
  }
}

async function importFile(filePath: string, runId: string, skip: number) {
  const hashes = await loadHashes();
  const counts: RunCounts = { fetched: 0, newCount: 0, updatedCount: 0, unchangedCount: 0, failedCount: 0 };
  const limit = importLimit();
  const source = await openJson(filePath);
  const rows = source.pipe(parser()).pipe(StreamArray.streamArray());
  const client = await pool.connect();
  let index = 0;
  try {
    for await (const chunk of rows as AsyncIterable<{ value: RawContract }>) {
      if (index < skip) {
        index += 1;
        continue;
      }
      if (limit !== null && counts.fetched >= limit) break;
      const outcome = await applyContractRecord(client, chunk.value, hashes, runId);
      counts.fetched += 1;
      if (outcome === "new") counts.newCount += 1;
      else if (outcome === "updated") counts.updatedCount += 1;
      else if (outcome === "unchanged") counts.unchangedCount += 1;
      else counts.failedCount += 1;
      index += 1;
      if (counts.fetched % 2000 === 0) {
        console.log(JSON.stringify({ event: "contracts-progress", ...counts, index }));
        await saveCursor("contratos-dados-gov", { processed: String(index) }, "running");
      }
    }
  } finally {
    client.release();
  }
  return { counts, index };
}

function isoDaysAgo(days: number) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}

export async function syncContracts(options: { year: number; full: boolean }) {
  const runId = await startRun("contracts");
  const counts: RunCounts = { fetched: 0, newCount: 0, updatedCount: 0, unchangedCount: 0, failedCount: 0 };
  const cursor = await getCursor("contratos-dados-gov");
  let portal: { ok: boolean; detail: string; pagesFetched: number } = {
    ok: false,
    detail: "not requested",
    pagesFetched: 0,
  };
  try {
    if (!options.full) {
      const since = cursor.lastPublication
        ? shiftDate(String(cursor.lastPublication), -3)
        : isoDaysAgo(7);
      const today = isoDaysAgo(0);
      const pulled = await pullPortalWindow(since, today, Number(cursor.portalPage ?? 0) || 0);
      portal = { ok: pulled.ok, detail: pulled.detail, pagesFetched: pulled.pagesFetched };
      console.log(JSON.stringify({ event: "contracts-portal", ...portal, since, today }));
      if (!pulled.ok) {
        console.log(JSON.stringify({
          event: "contracts-portal-fallback",
          detail: "base.gov.pt search is unusable; refreshing the dados.gov.pt yearly file",
        }));
      }
    }
    const url = await resolveZip(options.year);
    const downloaded = await downloadZip(url, options.year, options.full, cursor.lastModified);
    if (downloaded.notModified) {
      const existing = await pool.query<{ count: string }>(
        `SELECT count(*)::text AS count FROM contracts WHERE source = $1`,
        [SOURCE],
      );
      counts.unchangedCount = Number(existing.rows[0]?.count ?? 0);
      counts.fetched = counts.unchangedCount;
      await saveCursor(
        "contratos-dados-gov",
        { ...cursor, fileUrl: url, lastModified: downloaded.lastModified ?? "", complete: "true" },
        "succeeded",
      );
      await finishRun(runId, "succeeded", counts, { portal, file: "not-modified" });
      console.log(JSON.stringify({ event: "contracts-done", ...counts, file: "not-modified" }));
      return counts;
    }
    const skip = options.full || cursor.fileUrl !== url ? 0 : Number(cursor.processed ?? 0) || 0;
    const imported = await importFile(downloaded.filePath, runId, skip);
    Object.assign(counts, imported.counts);
    const status = counts.failedCount > 0 ? "partial" : "succeeded";
    await saveCursor(
      "contratos-dados-gov",
      {
        fileUrl: url,
        lastModified: downloaded.lastModified,
        processed: String(imported.index),
        complete: importLimit() ? "false" : "true",
        lastPublication: isoDaysAgo(0),
      },
      status,
    );
    await finishRun(runId, status, counts, { portal, year: options.year });
    console.log(JSON.stringify({ event: "contracts-done", ...counts, portal: portal.detail }));
    return counts;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await finishRun(runId, "failed", counts, { portal }, message);
    throw error;
  }
}

function shiftDate(iso: string, days: number) {
  const date = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
