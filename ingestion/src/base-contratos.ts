import { fetchWithRetry } from "./http.js";

const SEARCH_URL = "https://www.base.gov.pt/Base4/pt/resultados/";

export type PortalPage = {
  ok: boolean;
  detail: string;
  total: number;
  items: Record<string, unknown>[];
};

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function fetchContractPage(page: number, size: number, query: string): Promise<PortalPage> {
  const body = new URLSearchParams({
    type: "search_contratos",
    version: "0.0",
    query,
    sort: "-publicationDate",
    page: String(page),
    size: String(size),
  });
  const response = await fetchWithRetry(SEARCH_URL, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded; charset=UTF-8",
      accept: "*/*",
      referer: "https://www.base.gov.pt/Base4/pt/pesquisa/?type=contratos",
      "x-requested-with": "XMLHttpRequest",
    },
    body,
    signal: AbortSignal.timeout(60_000),
  });
  const text = await response.text();
  if (!text.trim()) {
    return {
      ok: false,
      detail: "base.gov.pt search_contratos returned an empty body",
      total: 0,
      items: [],
    };
  }
  try {
    const parsed = JSON.parse(text) as { total?: number; items?: Record<string, unknown>[] };
    const items = Array.isArray(parsed.items) ? parsed.items : Array.isArray(parsed) ? (parsed as Record<string, unknown>[]) : [];
    return {
      ok: true,
      detail: "ok",
      total: Number(parsed.total ?? items.length),
      items,
    };
  } catch {
    return {
      ok: false,
      detail: "base.gov.pt search_contratos returned a body that is not JSON",
      total: 0,
      items: [],
    };
  }
}

export async function pullPortalWindow(from: string, to: string, resumePage = 0) {
  const query = `publicationDate:[${from} TO ${to}]`;
  const size = 25;
  const pages: PortalPage[] = [];
  let page = resumePage;
  const first = await fetchContractPage(page, size, query);
  if (!first.ok) {
    const bare = await fetchContractPage(0, 25, "");
    return {
      ok: false,
      detail: bare.ok ? first.detail : `${first.detail}; unfiltered probe: ${bare.detail}`,
      pagesFetched: bare.ok ? 1 : 1,
      items: [] as Record<string, unknown>[],
    };
  }
  pages.push(first);
  const total = first.total;
  const pageCount = Math.ceil(total / size);
  while (page + 1 < pageCount) {
    page += 1;
    await sleep(1000);
    const next = await fetchContractPage(page, size, query);
    pages.push(next);
    if (!next.ok) {
      return {
        ok: false,
        detail: next.detail,
        pagesFetched: pages.length,
        items: pages.flatMap((item) => item.items),
        resumePage: page,
      };
    }
  }
  return {
    ok: true,
    detail: "ok",
    pagesFetched: pages.length,
    items: pages.flatMap((item) => item.items),
    resumePage: page,
  };
}
