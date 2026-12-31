export type ProposalDoc = { id: string; title: string };

const META_KEY = "__documents";

export function separateEmbeddedDocuments(
  sections: Record<string, string>,
  documents: ProposalDoc[],
): { sections: Record<string, string>; changed: boolean } {
  const next = { ...sections };
  let changed = false;
  for (const source of documents) {
    let html = next[source.id] ?? "";
    const others = documents.filter((document) => document.id !== source.id);
    const hits = others
      .map((document) => ({ document, match: findHeading(html, document.title) }))
      .filter((item) => item.match)
      .sort((a, b) => (a.match?.index ?? 0) - (b.match?.index ?? 0));
    if (hits.length === 0) continue;
    for (let index = hits.length - 1; index >= 0; index -= 1) {
      const hit = hits[index];
      const match = hit.match;
      if (!match) continue;
      const start = match.index;
      const end = index + 1 < hits.length ? (hits[index + 1].match?.index ?? html.length) : html.length;
      const block = html.slice(match.index + match[0].length, end);
      const text = plain(block);
      if (text) {
        const current = plain(next[hit.document.id] ?? "");
        if (!current) next[hit.document.id] = block.trim() || `<p>${text}</p>`;
        else if (!current.includes(text)) next[hit.document.id] = `${next[hit.document.id]}${block}`;
      }
      html = `${html.slice(0, start)}${html.slice(end)}`;
      changed = true;
    }
    next[source.id] = html.trim() || "<p></p>";
  }
  if (changed) next[META_KEY] = sections[META_KEY] ?? next[META_KEY];
  return { sections: next, changed };
}

export function documentHasBody(html: string) {
  return plain(html).length >= 12;
}

function findHeading(html: string, title: string) {
  const escaped = title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`<h([1-3])[^>]*>\\s*(?:\\d+\\.\\s*)?${escaped}\\s*</h\\1>`, "i");
  return pattern.exec(html);
}

function plain(html: string) {
  return html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}
