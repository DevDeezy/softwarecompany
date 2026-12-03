/**
 * BASE search shape captured from the real pesquisa UI (Playwright, before
 * requests were stopped): POST https://www.base.gov.pt/Base4/pt/resultados/
 * as application/x-www-form-urlencoded.
 *
 * Contracts query:
 *   tipo=0&tipocontrato=0&desdedatapublicacao=YYYY-MM-DD&atedatapublicacao=YYYY-MM-DD&pais=0&distrito=0&concelho=0
 *   sort=-publicationDate, page 0-based, size 25, version from the page (152.0 / 158.0).
 * Announcements query:
 *   tipocontrato=0&desdedatapublicacao=YYYY-MM-DD&atedatapublicacao=YYYY-MM-DD&tipoacto=0&tipomodelo=0
 *   sort=-drPublicationDate.
 * The live response was not re-checked after BASE started returning 404.
 */

const BASE = "https://www.base.gov.pt";
const SEARCH_PAGE = `${BASE}/Base4/pt/pesquisa/`;
const RESULTS = `${BASE}/Base4/pt/resultados/`;

export const PORTAL_USER_AGENT = "Portico/1.0 (+https://www.diogomendes.me)";
export const REFUSAL_MESSAGE = "BASE refused, stopping until next run";
export const RETRY_WAIT_MS = 30_000;
const PAGE_SIZE = "25";

export class BaseRefusedError extends Error {
  constructor() {
    super(REFUSAL_MESSAGE);
    this.name = "BaseRefusedError";
  }
}

export function isBaseRefusal(status: number, body: string) {
  if (status === 403 || status === 404 || status === 429) return true;
  const trimmed = body.trim();
  if (!trimmed || trimmed === "null") return true;
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) return false;
  const head = trimmed.slice(0, 2000).toLowerCase();
  return head.includes("access denied")
    || head.includes("request rejected")
    || head.includes("the requested url was rejected")
    || head.includes("captcha")
    || head.includes("attention required");
}

/** 3–5 seconds, plus up to half a second of jitter. `random` is in [0, 1). */
export function nextDelayMs(random: () => number = Math.random) {
  const base = 3000 + Math.floor(random() * 2001);
  const jitter = Math.floor(random() * 501);
  return base + jitter;
}

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;
type Sleeper = (ms: number) => Promise<void>;

type Deps = {
  fetchImpl: FetchLike;
  sleep: Sleeper;
  random: () => number;
  log: (line: string) => void;
};

let deps: Deps = {
  fetchImpl: globalThis.fetch,
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  random: Math.random,
  log: (line) => console.error(line),
};

let requested = false;
const jar = new Map<string, string>();

export function configurePortal(overrides: Partial<Deps>) {
  deps = { ...deps, ...overrides };
}

export function resetPortalForTests() {
  requested = false;
  jar.clear();
  deps = {
    fetchImpl: globalThis.fetch,
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    random: Math.random,
    log: (line) => console.error(line),
  };
}

export type PortalKind = "contratos" | "anuncios";

const SEARCH_TYPE: Record<PortalKind, string> = {
  contratos: "search_contratos",
  anuncios: "search_anuncios",
};

const DETAIL_TYPE: Record<PortalKind, string> = {
  contratos: "detail_contratos",
  anuncios: "detail_anuncios",
};

const SORT: Record<PortalKind, string> = {
  contratos: "-publicationDate",
  anuncios: "-drPublicationDate",
};

export type PortalListItem = Record<string, unknown> & { id?: number | string };

export function formQuery(kind: PortalKind, from: string, to: string) {
  if (kind === "contratos") {
    return [
      "tipo=0",
      "tipocontrato=0",
      `desdedatapublicacao=${from}`,
      `atedatapublicacao=${to}`,
      "pais=0",
      "distrito=0",
      "concelho=0",
    ].join("&");
  }
  return [
    "tipocontrato=0",
    `desdedatapublicacao=${from}`,
    `atedatapublicacao=${to}`,
    "tipoacto=0",
    "tipomodelo=0",
  ].join("&");
}

function searchReferer(kind: PortalKind, from: string, to: string) {
  if (kind === "contratos") {
    const params = new URLSearchParams({
      type: "contratos",
      texto: "",
      adjudicante: "",
      adjudicataria: "",
      tipo: "0",
      tipocontrato: "0",
      cpv: "",
      aqinfo: "",
      desdeprazoexecucao: "",
      ateprazoexecucao: "",
      sel_price: "price_11",
      desdeprecocontrato: "",
      ateprecocontrato: "",
      desdeprecoefectivo: "",
      ateprecoefectivo: "",
      sel_date: "date_11",
      desdedatacontrato: "",
      atedatacontrato: "",
      desdedatapublicacao: from,
      atedatapublicacao: to,
      desdedatafecho: "",
      atedatafecho: "",
      pais: "0",
      distrito: "0",
      concelho: "0",
    });
    return `${SEARCH_PAGE}?${params.toString()}`;
  }
  const params = new URLSearchParams({
    type: "anuncios",
    texto2: "",
    numeroanuncio: "",
    emissora: "",
    tipocontrato: "0",
    desdedatapublicacao: from,
    atedatapublicacao: to,
    tipoacto: "0",
    tipomodelo: "0",
    cpv: "",
    desdeprecobase: "",
    ateprecobase: "",
  });
  return `${SEARCH_PAGE}?${params.toString()}`;
}

function storeCookies(response: Response) {
  const lines = response.headers.getSetCookie?.() ?? [];
  for (const line of lines) {
    const pair = line.split(";")[0] ?? "";
    const eq = pair.indexOf("=");
    if (eq <= 0) continue;
    jar.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
  }
}

function cookieHeader() {
  return [...jar.entries()].map(([key, value]) => `${key}=${value}`).join("; ");
}

async function pace(skip: boolean) {
  if (skip) return;
  if (requested) await deps.sleep(nextDelayMs(deps.random));
  requested = true;
}

async function attempt(
  url: string,
  init: RequestInit,
  skipPace: boolean,
): Promise<{ status: number; body: string }> {
  await pace(skipPace);
  const headers = new Headers(init.headers);
  headers.set("user-agent", PORTAL_USER_AGENT);
  headers.set("accept-language", "pt-PT");
  if (!headers.has("accept")) headers.set("accept", "text/plain, */*; q=0.01");
  const cookie = cookieHeader();
  if (cookie) headers.set("cookie", cookie);
  const response = await deps.fetchImpl(url, {
    ...init,
    headers,
    redirect: "follow",
    signal: AbortSignal.timeout(45_000),
  });
  storeCookies(response);
  return { status: response.status, body: await response.text() };
}

async function politeCall(url: string, init: RequestInit) {
  let sawRefusal = false;
  let networkError: unknown;
  try {
    const first = await attempt(url, init, false);
    if (!isBaseRefusal(first.status, first.body) && first.status < 400) return first;
    if (isBaseRefusal(first.status, first.body)) sawRefusal = true;
  } catch (error) {
    networkError = error;
  }
  await deps.sleep(RETRY_WAIT_MS);
  try {
    const second = await attempt(url, init, true);
    if (!isBaseRefusal(second.status, second.body) && second.status < 400) return second;
    if (isBaseRefusal(second.status, second.body)) sawRefusal = true;
  } catch (error) {
    networkError = networkError ?? error;
  }
  if (sawRefusal) {
    deps.log(REFUSAL_MESSAGE);
    throw new BaseRefusedError();
  }
  throw networkError instanceof Error ? networkError : new Error("BASE request failed");
}

async function openSession(kind: PortalKind, from: string, to: string) {
  const query = formQuery(kind, from, to);
  const pageUrl = searchReferer(kind, from, to);
  const load = async () => {
    const response = await politeCall(pageUrl, {
      headers: { accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8" },
    });
    const match = response.body.match(
      new RegExp(
        `type:\\s*"${SEARCH_TYPE[kind]}"\\s*,\\s*version:\\s*"([^"]+)"\\s*,\\s*query:\\s*"([^"]*)"`,
      ),
    );
    if (!match || match[1] === "0.0") return null;
    return { version: match[1], query, referer: pageUrl };
  };
  const first = await load();
  if (first) return first;
  await deps.sleep(RETRY_WAIT_MS);
  const second = await load();
  if (second) return second;
  deps.log(REFUSAL_MESSAGE);
  throw new BaseRefusedError();
}

async function postForm(body: Record<string, string>, referer: string) {
  const response = await politeCall(RESULTS, {
    method: "POST",
    headers: {
      accept: "text/plain, */*; q=0.01",
      "content-type": "application/x-www-form-urlencoded; charset=UTF-8",
      origin: BASE,
      referer,
      "x-requested-with": "XMLHttpRequest",
    },
    body: new URLSearchParams(body),
  });
  return JSON.parse(response.body.trim()) as unknown;
}

export async function searchPortal(kind: PortalKind, from: string, to: string) {
  const session = await openSession(kind, from, to);
  const items: PortalListItem[] = [];
  let page = 0;
  let total = 0;
  for (;;) {
    const payload = (await postForm(
      {
        type: SEARCH_TYPE[kind],
        version: session.version,
        query: session.query,
        sort: SORT[kind],
        page: String(page),
        size: PAGE_SIZE,
      },
      session.referer,
    )) as { total?: number; items?: PortalListItem[] };
    const batch = payload.items ?? [];
    total = Number(payload.total ?? total);
    items.push(...batch);
    console.log(JSON.stringify({
      event: "portal-page",
      kind,
      from,
      to,
      page,
      size: PAGE_SIZE,
      batch: batch.length,
      total,
    }));
    page += 1;
    if (batch.length === 0 || items.length >= total) break;
  }
  return { version: session.version, referer: session.referer, total, items };
}

export async function fetchPortalDetail(kind: PortalKind, id: string, version: string) {
  const referer = `${BASE}/Base4/pt/detalhe/?type=${kind}&id=${encodeURIComponent(id)}`;
  const payload = await postForm({ type: DETAIL_TYPE[kind], version, id }, referer);
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    deps.log(REFUSAL_MESSAGE);
    throw new BaseRefusedError();
  }
  return payload as Record<string, unknown>;
}
