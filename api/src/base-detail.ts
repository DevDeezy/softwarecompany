const BASE = "https://www.base.gov.pt";
const USER_AGENT = "Portico/1.0 (+https://www.diogomendes.me)";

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

export async function fetchBaseDetail(kind: "contratos" | "anuncios", id: string) {
  const jar = new Map<string, string>();
  const pageUrl = `${BASE}/Base4/pt/detalhe/?type=${kind}&id=${encodeURIComponent(id)}`;
  const page = await fetch(pageUrl, {
    headers: { "user-agent": USER_AGENT, accept: "text/html" },
    signal: AbortSignal.timeout(45_000),
  });
  cookiesFrom(page, jar);
  if (!page.ok) throw new Error(`BASE respondeu HTTP ${page.status} ao abrir o detalhe.`);
  await new Promise((resolve) => setTimeout(resolve, 3000));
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
      version: "0.0",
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
