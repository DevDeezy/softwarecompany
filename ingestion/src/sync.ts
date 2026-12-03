import { createReadStream } from "node:fs";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { parser } = require("stream-json") as { parser: () => NodeJS.ReadWriteStream };
const StreamArray = require("stream-json/streamers/StreamArray.js") as {
  streamArray: () => NodeJS.ReadWriteStream;
};
import { resolveAnunciosResource } from "./dadosgov.js";
import { fetchWithRetry } from "./http.js";
import type { RawAnuncio } from "./mapper.js";
import {
  applyRecord,
  countSource,
  finishRun,
  getCursor,
  loadHashes,
  pool,
  saveCursor,
  startRun,
  type RunCounts,
} from "./store.js";
import { probeBaseV2 } from "./v2.js";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { createWriteStream } from "node:fs";

async function download(url: string, year: number, headers: Record<string, string>) {
  const response = await fetchWithRetry(url, { headers, signal: AbortSignal.timeout(10 * 60_000) });
  return response;
}

async function saveBody(response: Response, year: number) {
  const dir = process.env.DADOS_GOV_CACHE_DIR || path.join(os.tmpdir(), "portico-dados-gov");
  await mkdir(dir, { recursive: true });
  const filePath = path.join(dir, `anuncios${year}.json`);
  if (!response.body) throw new Error("Resposta sem corpo.");
  await pipeline(
    Readable.fromWeb(response.body as import("node:stream/web").ReadableStream),
    createWriteStream(filePath),
  );
  return filePath;
}

async function* readFile(filePath: string): AsyncGenerator<RawAnuncio> {
  const source = createReadStream(filePath);
  const rows = source.pipe(parser()).pipe(StreamArray.streamArray());
  for await (const chunk of rows) {
    const value = (chunk as { value?: RawAnuncio }).value;
    if (value) yield value;
  }
}

export async function syncYear(options: { year: number; full?: boolean; jobId?: string }) {
  const runId = await startRun("sync", options.jobId);
  const v2 = await probeBaseV2(process.env.IMPIC_API_TOKEN);
  const counts: RunCounts = {
    fetched: 0,
    newCount: 0,
    updatedCount: 0,
    unchangedCount: 0,
    failedCount: 0,
  };
  console.log(JSON.stringify({ event: "v2", ...v2 }));
  try {
    const resource = await resolveAnunciosResource(options.year);
    const cursor = await getCursor("dados-gov");
    const headers: Record<string, string> = {};
    if (!options.full && cursor.fileUrl === resource.url && cursor.lastModified) {
      headers["if-modified-since"] = cursor.lastModified;
    }
    const response = await download(resource.url, options.year, headers);
    if (response.status === 304) {
      counts.unchangedCount = await countSource("dados-gov");
      await saveCursor(
        "dados-gov",
        { ...cursor, year: String(options.year), fileUrl: resource.url },
        "succeeded",
      );
      await finishRun(runId, "succeeded", counts, { v2, notModified: true, year: options.year });
      console.log(JSON.stringify({ event: "sync-done", notModified: true, ...counts }));
      return counts;
    }
    if (!response.ok) throw new Error(`Transferência HTTP ${response.status}`);
    const lastModified = response.headers.get("last-modified") ?? "";
    const filePath = await saveBody(response, options.year);
    const hashes = await loadHashes("dados-gov");
    const client = await pool.connect();
    try {
      for await (const record of readFile(filePath)) {
        counts.fetched += 1;
        const outcome = await applyRecord(client, record, hashes, runId);
        if (outcome === "new") counts.newCount += 1;
        else if (outcome === "updated") counts.updatedCount += 1;
        else if (outcome === "unchanged") counts.unchangedCount += 1;
        else counts.failedCount += 1;
        if (counts.fetched % 2000 === 0) {
          console.log(JSON.stringify({ event: "sync-progress", ...counts }));
        }
      }
    } finally {
      client.release();
    }
    await saveCursor(
      "dados-gov",
      { year: String(options.year), fileUrl: resource.url, lastModified },
      counts.failedCount > 0 ? "partial" : "succeeded",
    );
    await finishRun(
      runId,
      counts.failedCount > 0 ? "partial" : "succeeded",
      counts,
      { v2, year: options.year, file: filePath },
    );
    console.log(JSON.stringify({ event: "sync-done", ...counts, v2: v2.status }));
    return counts;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await saveCursor("dados-gov", { year: String(options.year) }, "failed", message);
    await finishRun(runId, "failed", counts, { v2, year: options.year }, message);
    console.error(JSON.stringify({ event: "sync-failed", message }));
    throw error;
  }
}

export async function reprocess(jobId?: string) {
  const runId = await startRun("reprocess", jobId);
  const counts: RunCounts = {
    fetched: 0,
    newCount: 0,
    updatedCount: 0,
    unchangedCount: 0,
    failedCount: 0,
  };
  const v2 = { status: "skipped", detail: "reprocess does not call BASE V2" };
  try {
    const snapshots = await pool.query<{ payload: RawAnuncio }>(
      `SELECT DISTINCT ON (external_id) payload
         FROM base_snapshots
        WHERE source = 'dados-gov'
        ORDER BY external_id, fetched_at DESC`,
    );
    const hashes = await loadHashes("dados-gov");
    const client = await pool.connect();
    try {
      for (const row of snapshots.rows) {
        counts.fetched += 1;
        const outcome = await applyRecord(client, row.payload, hashes, runId);
        if (outcome === "new") counts.newCount += 1;
        else if (outcome === "updated") counts.updatedCount += 1;
        else if (outcome === "unchanged") counts.unchangedCount += 1;
        else counts.failedCount += 1;
      }
    } finally {
      client.release();
    }
    await finishRun(runId, counts.failedCount ? "partial" : "succeeded", counts, { v2 });
    console.log(JSON.stringify({ event: "reprocess-done", ...counts }));
    return counts;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await finishRun(runId, "failed", counts, { v2 }, message);
    throw error;
  }
}
