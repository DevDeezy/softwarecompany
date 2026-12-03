const BASE = "https://www.base.gov.pt";
const SEARCH_PAGE = `${BASE}/Base4/pt/pesquisa/`;
const RESULTS = `${BASE}/Base4/pt/resultados/`;
// BASE answers version "0.0" and an empty body unless the client looks like a browser.
const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const jar = new Map<string, string>();

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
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

async function request(url: string, init: RequestInit = {}, timeoutMs = 20_000) {
  let lastError: unknown;
  let wait = 500;
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    try {
      const response = await fetch(url, {
        ...init,
        signal: AbortSignal.timeout(timeoutMs),
        headers: {
          "user-agent": USER_AGENT,
          accept: "text/plain, */*; q=0.01",
          ...(cookieHeader() ? { cookie: cookieHeader() } : {}),
          ...(init.headers ?? {}),
        },
        redirect: "follow",
      });
      storeCookies(response);
      if (response.status === 429 || response.status >= 500) {
        lastError = new Error(`HTTP ${response.status} for ${url}`);
      } else {
        return response;
      }
    } catch (error) {
      lastError = error;
    }
    if (attempt === 4) break;
    await sleep(wait);
    wait *= 2;
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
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

async function openSession(kind: PortalKind, from: string, to: string) {
  const query = `desdedatapublicacao=${from}&atedatapublicacao=${to}`;
  const pageUrl = `${SEARCH_PAGE}?type=${kind}&${query}`;
  await sleep(1000);
  const response = await request(pageUrl);
  if (!response.ok) throw new Error(`BASE search page HTTP ${response.status}`);
  const html = await response.text();
  const match = html.match(
    new RegExp(
      `type:\\s*"${SEARCH_TYPE[kind]}"\\s*,\\s*version:\\s*"([^"]+)"\\s*,\\s*query:\\s*"([^"]*)"`,
    ),
  );
  if (!match) throw new Error(`BASE page did not publish a version for ${kind}.`);
  console.log(JSON.stringify({ event: "portal-session", kind, version: match[1], query: match[2] || query }));
  return { version: match[1], query: match[2] || query, referer: pageUrl };
}

async function postForm(body: Record<string, string>, referer: string, timeoutMs = 45_000) {
  await sleep(1000);
  const response = await request(RESULTS, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded; charset=UTF-8",
      origin: BASE,
      referer,
      "x-requested-with": "XMLHttpRequest",
    },
    body: new URLSearchParams(body),
  }, timeoutMs);
  const text = await response.text();
  if (!response.ok) throw new Error(`BASE resultados HTTP ${response.status}`);
  const trimmed = text.trim();
  if (!trimmed || trimmed === "null") {
    throw new Error(
      `BASE ${body.type} returned ${JSON.stringify(text.slice(0, 40))} (version ${body.version})`,
    );
  }
  return JSON.parse(trimmed) as unknown;
}

const PAGE_SIZES = ["25", "10", "5"];

async function postSearchPage(
  kind: PortalKind,
  session: { version: string; query: string; referer: string },
  page: number,
  size: string,
) {
  return (await postForm(
    {
      type: SEARCH_TYPE[kind],
      version: session.version,
      query: session.query,
      sort: SORT[kind],
      page: String(page),
      size,
    },
    session.referer,
  )) as { total?: number; items?: PortalListItem[] };
}

export async function searchPortal(kind: PortalKind, from: string, to: string) {
  let session = await openSession(kind, from, to);
  const items: PortalListItem[] = [];
  let page = 0;
  let total = 0;
  let size = PAGE_SIZES[0];
  for (;;) {
    let payload: { total?: number; items?: PortalListItem[] } | null = null;
    let lastError: unknown;
    for (let attempt = 0; attempt < PAGE_SIZES.length && !payload; attempt += 1) {
      const candidate = PAGE_SIZES[attempt];
      try {
        payload = await postSearchPage(kind, session, page, candidate);
        size = candidate;
      } catch (error) {
        lastError = error;
        console.log(JSON.stringify({
          event: "portal-null",
          kind,
          from,
          to,
          page,
          size: candidate,
          version: session.version,
          attempt: attempt + 1,
          message: error instanceof Error ? error.message : String(error),
        }));
        await sleep(2000 * (attempt + 1));
        session = await openSession(kind, from, to);
      }
    }
    if (!payload) {
      throw lastError instanceof Error ? lastError : new Error(String(lastError));
    }
    const batch = payload.items ?? [];
    total = Number(payload.total ?? total);
    items.push(...batch);
    console.log(JSON.stringify({ event: "portal-page", kind, from, to, page, size, batch: batch.length, total }));
    page += 1;
    if (batch.length === 0 || items.length >= total) break;
  }
  return { version: session.version, referer: session.referer, total, items };
}

export async function readDetailVersion(kind: PortalKind, id: string, fallback: string) {
  await sleep(1000);
  const url = `${BASE}/Base4/pt/detalhe/?type=${kind}&id=${encodeURIComponent(id)}`;
  const response = await request(url);
  const html = await response.text();
  const match = html.match(
    new RegExp(`type:\\s*"${DETAIL_TYPE[kind]}"\\s*,\\s*version:\\s*"([^"]+)"`),
  );
  return { version: match?.[1] ?? fallback, referer: url };
}

export async function fetchPortalDetail(kind: PortalKind, id: string, version: string, referer: string) {
  const payload = await postForm(
    { type: DETAIL_TYPE[kind], version, id },
    referer,
    12_000,
  );
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
  return payload as Record<string, unknown>;
}
