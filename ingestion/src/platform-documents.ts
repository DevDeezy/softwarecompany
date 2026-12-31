export const BROWSER_USER_AGENT =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

export type ProcurementPlatform = {
  id: string;
  name: string;
};

export type PublicPlatformFile = {
  filename: string;
  downloadUrl: string;
};

export type PlatformHtmlDecision =
  | { kind: "files"; files: PublicPlatformFile[] }
  | { kind: "requires_login"; platform: ProcurementPlatform; message: string; openUrl: string }
  | { kind: "external_platform"; platform: ProcurementPlatform; message: string; openUrl: string }
  | { kind: "unresolved" };

const PLATFORMS: { id: string; name: string; test: (host: string) => boolean }[] = [
  { id: "vortal", name: "Vortal", test: (host) => host === "vortal.biz" || host.endsWith(".vortal.biz") },
  { id: "acingov", name: "AcinGov", test: (host) => host === "acingov.pt" || host.endsWith(".acingov.pt") },
  { id: "anogov", name: "anoGov", test: (host) => host === "anogov.com" || host.endsWith(".anogov.com") || host === "anogov.pt" || host.endsWith(".anogov.pt") },
  { id: "saphety", name: "Saphety", test: (host) => host.includes("saphety") || host.includes("gatewit") },
  { id: "compraspublicas", name: "Compras Públicas", test: (host) => host.includes("compraspublicas") },
  { id: "compraspt", name: "ComprasPT", test: (host) => host === "compraspt.com" || host.endsWith(".compraspt.com") },
  { id: "ecomprasp", name: "eCompras", test: (host) => host.includes("ecomprasp") || host.includes("ecompras") },
];

export function detectProcurementPlatform(url: string): ProcurementPlatform | null {
  try {
    const host = new URL(url).hostname.replace(/^www\./i, "").toLowerCase();
    const found = PLATFORMS.find((platform) => platform.test(host));
    return found ? { id: found.id, name: found.name } : null;
  } catch {
    return null;
  }
}

export function requiresLoginMessage(platform: ProcurementPlatform) {
  if (platform.id === "vortal") return "Disponível apenas na Vortal (requer conta de fornecedor)";
  return `Disponível apenas na ${platform.name} (requer conta de fornecedor)`;
}

export function externalPlatformMessage(platform: ProcurementPlatform) {
  return `Disponível na plataforma ${platform.name}`;
}

export function vortalPublicKey(url: string) {
  try {
    const parsed = new URL(url);
    const match = parsed.pathname.match(/\/public-tender-documents\/([^/]+)/i);
    return match?.[1] ? decodeURIComponent(match[1]) : null;
  } catch {
    return null;
  }
}

export function vortalNoticeId(url: string) {
  try {
    const parsed = new URL(url);
    const match = parsed.pathname.match(/\/contract-notice-view\/([^/]+)/i);
    return match?.[1] ? decodeURIComponent(match[1]) : null;
  } catch {
    return null;
  }
}

export function htmlLooksLikeLogin(html: string) {
  const hasPassword = /<input[^>]+type=["']password["']/i.test(html);
  const asksLogin = /iniciar sess[aã]o|sign in|log in|autentic/i.test(html);
  return hasPassword && asksLogin;
}

export function publicFileLinksFromHtml(html: string, baseUrl: string): PublicPlatformFile[] {
  const files: PublicPlatformFile[] = [];
  const seen = new Set<string>();
  const pattern = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  for (const match of html.matchAll(pattern)) {
    const attrs = match[1] ?? "";
    const href = attrs.match(/href\s*=\s*["']([^"']+)["']/i)?.[1];
    if (!href) continue;
    let absolute = "";
    try {
      absolute = new URL(href.replace(/&amp;/g, "&"), baseUrl).toString();
    } catch {
      continue;
    }
    if (!isPublicFileHref(absolute, attrs)) continue;
    if (seen.has(absolute)) continue;
    seen.add(absolute);
    files.push({ filename: filenameNearLink(html, match.index ?? 0, absolute), downloadUrl: absolute });
  }
  return files;
}

function isPublicFileHref(url: string, attrs: string) {
  if (/decryptservlet/i.test(url) && /download document|descarregar/i.test(attrs)) return true;
  if (/PublicDownload\/download/i.test(url)) return true;
  if (/\.(pdf|zip|docx?|xlsx?|odt)(\?|#|$)/i.test(url)) return true;
  if (/downloadProcedurePiece|donwloadProcedurePiece|procedure\/download/i.test(url)) return true;
  return false;
}

function filenameNearLink(html: string, index: number, url: string) {
  const before = html.slice(Math.max(0, index - 240), index);
  const cell = before.match(/<td[^>]*>\s*([^<]{1,180})\s*$/i)?.[1]?.trim();
  if (cell) return decodeHtml(cell);
  try {
    const name = decodeURIComponent(new URL(url).pathname.split("/").pop() || "");
    if (name && /\.[a-z0-9]{2,5}$/i.test(name)) return name;
  } catch {
    // Keep the fallback name when the URL cannot be parsed.
  }
  return "documento";
}

function decodeHtml(value: string) {
  return value
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&ccedil;/g, "ç")
    .replace(/&atilde;/g, "ã")
    .replace(/&otilde;/g, "õ")
    .replace(/&aacute;/g, "á")
    .replace(/&eacute;/g, "é")
    .replace(/&iacute;/g, "í")
    .replace(/&oacute;/g, "ó")
    .replace(/&uacute;/g, "ú")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .trim();
}

export function parseVortalDocumentList(payload: unknown): PublicPlatformFile[] {
  const rows = Array.isArray(payload)
    ? payload
    : payload && typeof payload === "object" && Array.isArray((payload as { documentList?: unknown }).documentList)
      ? (payload as { documentList: unknown[] }).documentList
      : [];
  const files: PublicPlatformFile[] = [];
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const item = row as { name?: unknown; description?: unknown; downloadUrl?: unknown };
    const downloadUrl = String(item.downloadUrl ?? "").trim();
    const filename = String(item.name ?? item.description ?? "").trim() || "documento";
    if (!/^https?:\/\//i.test(downloadUrl)) continue;
    files.push({ filename, downloadUrl });
  }
  return files;
}

export function parseVortalTenderInfo(payload: unknown) {
  if (!payload || typeof payload !== "object") {
    return { files: [] as PublicPlatformFile[], noticeUrl: null as string | null, downloadAllUrl: null as string | null };
  }
  const row = payload as { documentList?: unknown; contractNoticeUrl?: unknown; downloadAllUrl?: unknown };
  const noticeUrl = typeof row.contractNoticeUrl === "string" && row.contractNoticeUrl.trim() ? row.contractNoticeUrl.trim() : null;
  const downloadAllUrl = typeof row.downloadAllUrl === "string" && row.downloadAllUrl.trim() ? row.downloadAllUrl.trim() : null;
  return { files: parseVortalDocumentList(payload), noticeUrl, downloadAllUrl };
}

export function decideHtmlPlatform(url: string, html: string): PlatformHtmlDecision {
  const platform = detectProcurementPlatform(url);
  const files = publicFileLinksFromHtml(html, url);
  if (files.length > 0) return { kind: "files", files };
  if (!platform) return { kind: "unresolved" };
  if (htmlLooksLikeLogin(html)) {
    return {
      kind: "requires_login",
      platform,
      message: requiresLoginMessage(platform),
      openUrl: url,
    };
  }
  return {
    kind: "external_platform",
    platform,
    message: externalPlatformMessage(platform),
    openUrl: url,
  };
}

export class CookieSession {
  private cookies = new Map<string, string>();

  header() {
    return [...this.cookies.entries()].map(([name, value]) => `${name}=${value}`).join("; ");
  }

  absorb(response: Response) {
    const raw = typeof response.headers.getSetCookie === "function" ? response.headers.getSetCookie() : [];
    const fallback = response.headers.get("set-cookie");
    const lines = raw.length > 0 ? raw : fallback ? [fallback] : [];
    for (const line of lines) {
      const pair = line.split(";")[0] ?? "";
      const index = pair.indexOf("=");
      if (index <= 0) continue;
      this.cookies.set(pair.slice(0, index).trim(), pair.slice(index + 1).trim());
    }
  }
}

export async function fetchPublic(url: string, session: CookieSession, accept: string) {
  const headers: Record<string, string> = {
    "user-agent": BROWSER_USER_AGENT,
    accept,
  };
  const cookie = session.header();
  if (cookie) headers.cookie = cookie;
  const response = await fetch(url, {
    headers,
    redirect: "follow",
    signal: AbortSignal.timeout(180_000),
  });
  session.absorb(response);
  return response;
}
