import { PROPOSAL_SECTIONS } from "@/lib/draft"

export const DOCUMENT_META_KEY = "__documents"

export type ProposalDocument = {
  id: string
  title: string
  custom: boolean
}

export type DocAlign = "left" | "center" | "right" | "justify"

export type DocBlock = {
  type: "h1" | "h2" | "h3" | "p" | "ul" | "ol" | "hr"
  align: DocAlign
  html: string
  items: string[]
}

type DocumentMeta = {
  order: string[]
  titles: Record<string, string>
}

const ALLOWED = new Set(["P", "H1", "H2", "H3", "UL", "OL", "LI", "BR", "HR", "STRONG", "B", "EM", "I", "U", "DIV", "SPAN"])

export function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
}

export function looksLikeHtml(value: string) {
  return /<\/?(p|h1|h2|h3|ul|ol|li|br|hr|strong|em|u|div)\b/i.test(value)
}

export function plainTextToHtml(value: string) {
  const text = value.replace(/\r\n/g, "\n").trim()
  if (!text) return "<p></p>"
  return text
    .split(/\n{2,}/)
    .map((paragraph) => `<p>${escapeHtml(paragraph).replace(/\n/g, "<br>")}</p>`)
    .join("")
}

export function sectionHtml(value: string | undefined) {
  const text = value ?? ""
  return looksLikeHtml(text) ? sanitizeHtml(text) : plainTextToHtml(text)
}

export function sanitizeHtml(value: string) {
  if (typeof DOMParser === "undefined") return plainTextToHtml(value.replace(/<[^>]+>/g, " "))
  const parsed = new DOMParser().parseFromString(`<div>${value}</div>`, "text/html")
  const root = parsed.body.firstElementChild
  if (!root) return "<p></p>"
  cleanNode(root)
  return root.innerHTML || "<p></p>"
}

function cleanNode(node: Element) {
  for (const child of [...node.children]) {
    if (!ALLOWED.has(child.tagName)) {
      child.replaceWith(...child.childNodes)
      continue
    }
    const align = child instanceof HTMLElement ? child.style.textAlign : ""
    for (const attr of [...child.attributes]) child.removeAttribute(attr.name)
    if (align === "center" || align === "right" || align === "justify" || align === "left") {
      child.setAttribute("style", `text-align:${align}`)
    }
    cleanNode(child)
  }
}

function readMeta(sections: Record<string, string>): DocumentMeta {
  const raw = sections[DOCUMENT_META_KEY]
  if (!raw) return { order: [], titles: {} }
  try {
    const parsed = JSON.parse(raw) as DocumentMeta
    return {
      order: Array.isArray(parsed.order) ? parsed.order.filter((id) => typeof id === "string") : [],
      titles: parsed.titles && typeof parsed.titles === "object" ? parsed.titles : {},
    }
  } catch {
    return { order: [], titles: {} }
  }
}

export function listDocuments(sections: Record<string, string>): ProposalDocument[] {
  const meta = readMeta(sections)
  const standard = PROPOSAL_SECTIONS.map((section) => ({
    id: section.id,
    title: meta.titles[section.id] || section.title,
    custom: false,
  }))
  const customIds = [
    ...meta.order.filter((id) => id.startsWith("custom-")),
    ...Object.keys(sections).filter((id) => id.startsWith("custom-") && !meta.order.includes(id)),
  ]
  const custom = [...new Set(customIds)].map((id) => ({
    id,
    title: meta.titles[id] || "Documento",
    custom: true,
  }))
  return [...standard, ...custom]
}

export function writeDocuments(sections: Record<string, string>, documents: ProposalDocument[]) {
  const next: Record<string, string> = {}
  for (const document of documents) {
    next[document.id] = sections[document.id] ?? ""
  }
  next[DOCUMENT_META_KEY] = JSON.stringify({
    order: documents.filter((document) => document.custom).map((document) => document.id),
    titles: Object.fromEntries(documents.filter((document) => document.custom).map((document) => [document.id, document.title])),
  })
  return next
}

export function htmlToBlocks(html: string): DocBlock[] {
  if (typeof DOMParser === "undefined") {
    return html
      .replace(/<[^>]+>/g, "\n")
      .split(/\n+/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => ({ type: "p" as const, align: "left" as const, html: escapeHtml(line), items: [] }))
  }
  const parsed = new DOMParser().parseFromString(`<div>${sectionHtml(html)}</div>`, "text/html")
  const root = parsed.body.firstElementChild
  if (!root) return []
  const blocks: DocBlock[] = []
  for (const node of [...root.childNodes]) {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent?.trim()
      if (text) blocks.push({ type: "p", align: "left", html: escapeHtml(text), items: [] })
      continue
    }
    if (!(node instanceof HTMLElement)) continue
    const align = readAlign(node)
    if (node.tagName === "HR") {
      blocks.push({ type: "hr", align: "left", html: "", items: [] })
      continue
    }
    if (node.tagName === "UL" || node.tagName === "OL") {
      blocks.push({
        type: node.tagName === "OL" ? "ol" : "ul",
        align,
        html: "",
        items: [...node.querySelectorAll(":scope > li")].map((item) => sanitizeInline(item.innerHTML)),
      })
      continue
    }
    const type = node.tagName === "H1" || node.tagName === "H2" || node.tagName === "H3" ? (node.tagName.toLowerCase() as "h1" | "h2" | "h3") : "p"
    blocks.push({ type, align, html: sanitizeInline(node.innerHTML), items: [] })
  }
  return blocks.length > 0 ? blocks : [{ type: "p", align: "left", html: "", items: [] }]
}

function readAlign(node: HTMLElement): DocAlign {
  const align = node.style.textAlign
  if (align === "center" || align === "right" || align === "justify") return align
  return "left"
}

function sanitizeInline(html: string) {
  return sanitizeHtml(`<p>${html}</p>`).replace(/^<p>/, "").replace(/<\/p>$/, "")
}

export function inlineText(html: string) {
  if (typeof DOMParser === "undefined") return html.replace(/<[^>]+>/g, "")
  const parsed = new DOMParser().parseFromString(`<div>${html}</div>`, "text/html")
  return parsed.body.textContent ?? ""
}
