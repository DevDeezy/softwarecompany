const ALLOWED = new Set(["h1", "h2", "h3", "p", "ul", "ol", "li", "table", "thead", "tbody", "tr", "th", "td", "strong", "em", "br", "b", "i"]);

export function sanitizeProposalHtml(value: string) {
  const withoutDanger = value
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/javascript:/gi, "");
  const cleaned = withoutDanger.replace(/<\/?([a-z0-9]+)(\s[^>]*)?>/gi, (full, rawTag: string) => {
    const tag = rawTag.toLowerCase();
    if (!ALLOWED.has(tag)) return "";
    if (tag === "br") return "<br>";
    return full.startsWith("</") ? `</${tag}>` : `<${tag}>`;
  });
  const text = cleaned.replace(/<[^>]+>/g, "").trim();
  if (!text) return "<p></p>";
  if (!/<[a-z]/i.test(cleaned)) return `<p>${escapeHtml(cleaned.trim())}</p>`;
  return cleaned.trim();
}

export function escapeHtml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function parseModelJson(text: string) {
  const stripped = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "");
  const start = stripped.indexOf("{");
  const end = stripped.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("O modelo não devolveu JSON.");
  return JSON.parse(stripped.slice(start, end + 1)) as Record<string, unknown>;
}
