import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { parser } = require("stream-json") as { parser: () => NodeJS.ReadWriteStream };
const StreamArray = require("stream-json/streamers/StreamArray.js") as {
  streamArray: () => NodeJS.ReadWriteStream;
};
import { fetchWithRetry } from "./http.js";
import type { RawAnuncio } from "./mapper.js";

const DATASET_URL =
  "https://dados.gov.pt/api/1/datasets/contratos-publicos-portal-base-impic-anuncios-de-2012-a-2026/";

export type Resource = {
  url: string;
  title: string;
  etag?: string;
  lastModified?: string;
};

type DatasetResource = {
  title?: string;
  format?: string;
  url?: string;
  filesize?: number;
};

export async function resolveAnunciosResource(year: number): Promise<Resource> {
  const response = await fetchWithRetry(DATASET_URL, { signal: AbortSignal.timeout(60_000) });
  if (!response.ok) throw new Error(`dados.gov.pt metadata HTTP ${response.status}`);
  const body = (await response.json()) as { resources?: DatasetResource[] };
  const name = `anuncios${year}.json`;
  const match = (body.resources ?? []).find(
    (resource) =>
      resource.format === "json" &&
      (resource.title === name || resource.url?.includes(`/${name}`)),
  );
  if (!match?.url) throw new Error(`Recurso ${name} não encontrado no dataset IMPIC.`);
  return { url: match.url, title: match.title ?? name };
}

export async function openAnunciosStream(
  resource: Resource,
  options: { full: boolean; etag?: string; lastModified?: string },
): Promise<{ response: Response; filePath?: string }> {
  const headers: Record<string, string> = {};
  if (!options.full && options.etag) headers["if-none-match"] = options.etag;
  if (!options.full && options.lastModified) headers["if-modified-since"] = options.lastModified;
  const response = await fetchWithRetry(resource.url, {
    headers,
    signal: AbortSignal.timeout(10 * 60_000),
  });
  return { response };
}

export async function cacheResponse(response: Response, year: number): Promise<string | undefined> {
  const cacheDir = process.env.DADOS_GOV_CACHE_DIR;
  if (!cacheDir || !response.body) return undefined;
  await mkdir(cacheDir, { recursive: true });
  const filePath = path.join(cacheDir, `anuncios${year}.json`);
  await pipeline(Readable.fromWeb(response.body as import("stream/web").ReadableStream), createWriteStream(filePath));
  return filePath;
}

export async function cachedFile(year: number) {
  const cacheDir = process.env.DADOS_GOV_CACHE_DIR;
  if (!cacheDir) return undefined;
  const filePath = path.join(cacheDir, `anuncios${year}.json`);
  try {
    const info = await stat(filePath);
    if (info.size > 0) return filePath;
  } catch {
    return undefined;
  }
  return undefined;
}

export async function* iterateAnuncios(source: NodeJS.ReadableStream | Readable): AsyncGenerator<RawAnuncio> {
  const stream = parser().pipe(StreamArray.streamArray());
  const readable = source instanceof Readable ? source : Readable.from(source);
  readable.pipe(stream);
  for await (const chunk of stream) {
    const row = chunk as { value?: RawAnuncio };
    if (row.value && typeof row.value === "object") yield row.value;
  }
}

export function fileStream(filePath: string) {
  return createReadStream(filePath);
}
