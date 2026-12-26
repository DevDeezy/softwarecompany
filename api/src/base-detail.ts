const BASE = "https://www.base.gov.pt";
const USER_AGENT = "Portico/1.0 (+https://www.diogomendes.me)";
// BASE serves version "0.0" to non-browser user agents; a browser UA receives the live version.
const PAGE_USER_AGENT = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
export const BASE_VERSION_FALLBACK = "159.0";

function cookiesFrom(response: Response, jar: Map<string, string>) {
  for (const line of response.headers.getSetCookie?.() ?? []) {
    const pair = line.split(";")[0] ?? "";
    const eq = pair.indexOf("=");
    if (eq <= 0) continue;
    jar.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
  }
}

function cookieHeader(jar: Map<string, string>) {
  return [...jar.entries()].map(([key, value]) => `${key}=${value}`).join("; ");
}

export function extractBaseVersion(html: string) {
  const matches = [...html.matchAll(/version\s*[:=]\s*["']([0-9]+(?:\.[0-9]+)*)["']/gi)].map((match) => match[1] ?? "");
  return matches.find((version) => version && version !== "0.0") ?? BASE_VERSION_FALLBACK;
}

function detailDelayMs() {
  const raw = process.env.BASE_DETAIL_DELAY_MS;
  if (raw == null || raw === "") return 3000;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 3000;
}

export async function fetchBaseDetail(kind: "contratos" | "anuncios", id: string) {
  const jar = new Map<string, string>();
  const pageUrl = `${BASE}/Base4/pt/detalhe/?type=${kind}&id=${encodeURIComponent(id)}`;
  const page = await fetch(pageUrl, {
    headers: { "user-agent": PAGE_USER_AGENT, accept: "text/html" },
    signal: AbortSignal.timeout(45_000),
  });
  cookiesFrom(page, jar);
  if (!page.ok) throw new Error(`BASE respondeu HTTP ${page.status} ao abrir o detalhe.`);
  const html = await page.text();
  const version = extractBaseVersion(html);
  await new Promise((resolve) => setTimeout(resolve, detailDelayMs()));
  const detail = await fetch(`${BASE}/Base4/pt/resultados/`, {
    method: "POST",
    headers: {
      "user-agent": USER_AGENT,
      accept: "text/plain, */*; q=0.01",
      "content-type": "application/x-www-form-urlencoded; charset=UTF-8",
      origin: BASE,
      referer: pageUrl,
      "x-requested-with": "XMLHttpRequest",
      cookie: cookieHeader(jar),
    },
    body: new URLSearchParams({
      type: kind === "contratos" ? "detail_contratos" : "detail_anuncios",
      version,
      id,
    }),
    signal: AbortSignal.timeout(45_000),
  });
  const body = (await detail.text()).trim();
  if (!detail.ok || !body) throw new Error("BASE não devolveu o detalhe com os documentos.");
  const parsed = JSON.parse(body) as unknown;
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("BASE devolveu um detalhe sem documentos.");
  }
  return parsed as Record<string, unknown>;
}
