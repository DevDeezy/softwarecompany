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

export type ProposalLayout = {
  theme: "classico" | "portico" | "minimal"
  margins: "normal" | "estreita" | "larga"
  orientation: "vertical" | "horizontal"
  headerFooter: boolean
}

export const DEFAULT_LAYOUT: ProposalLayout = {
  theme: "classico",
  margins: "normal",
  orientation: "vertical",
  headerFooter: true,
}

export function formatProposalTitle(title: string) {
  const clean = title.trim()
  if (!clean) return "Proposta"
  if (/^proposta\s*[-—–]\s*/i.test(clean)) return clean
  return `Proposta — ${clean}`
}

type DocumentMeta = {
  version?: number
  order: string[]
  titles: Record<string, string>
  layout?: Partial<ProposalLayout>
}

const ALLOWED = new Set([
  "P", "H1", "H2", "H3", "UL", "OL", "LI", "BR", "HR", "STRONG", "B", "EM", "I", "U", "S", "STRIKE",
  "SUB", "SUP", "DIV", "SPAN", "TABLE", "THEAD", "TBODY", "TR", "TD", "TH", "BLOCKQUOTE", "MARK", "IMG", "FIGURE",
])

const STYLE_PROPS = ["textAlign", "fontFamily", "fontSize", "color", "backgroundColor", "fontWeight", "fontStyle", "textDecoration", "lineHeight", "marginLeft", "width", "maxWidth", "display", "marginRight", "margin"] as const

export function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
}

export function looksLikeHtml(value: string) {
  return /<\/?(p|h1|h2|h3|ul|ol|li|br|hr|strong|em|u|div|table|span|blockquote|img|figure)\b/i.test(value)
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
    if (child instanceof HTMLElement && child.dataset.autoPageBreak === "true") {
      child.remove()
      continue
    }
    if (!ALLOWED.has(child.tagName)) {
      child.replaceWith(...child.childNodes)
      continue
    }
    const kept = child instanceof HTMLElement ? keptStyle(child) : ""
    const pageBreak = child instanceof HTMLElement && child.dataset.pageBreak === "true"
    const image = child.tagName === "IMG" ? safeImage(child) : null
    for (const attr of [...child.attributes]) child.removeAttribute(attr.name)
    if (child.tagName === "IMG") {
      if (!image) {
        child.remove()
        continue
      }
      child.setAttribute("src", image.src)
      if (image.alt) child.setAttribute("alt", image.alt)
      if (image.width) child.setAttribute("width", image.width)
    }
    if (kept) child.setAttribute("style", kept)
    if (pageBreak) child.setAttribute("data-page-break", "true")
    cleanNode(child)
  }
}

function safeImage(element: Element) {
  const src = element.getAttribute("src") ?? ""
  if (!/^data:image\/(png|jpeg|jpg|webp|gif);base64,[a-z0-9+/=\s]+$/i.test(src)) return null
  const width = element.getAttribute("width") ?? ""
  return {
    src,
    alt: (element.getAttribute("alt") ?? "").slice(0, 200),
    width: /^\d{1,3}%$/.test(width) || /^\d{1,4}$/.test(width) ? width : "",
  }
}

function keptStyle(element: HTMLElement) {
  return STYLE_PROPS.map((prop) => {
    const value = element.style[prop]
    if (!value || /url\(|expression|javascript/i.test(value)) return ""
    const css = prop.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)
    return `${css}:${value}`
  })
    .filter(Boolean)
    .join(";")
}

function readMeta(sections: Record<string, string>): DocumentMeta {
  const raw = sections[DOCUMENT_META_KEY]
  if (!raw) return { order: [], titles: {} }
  try {
    const parsed = JSON.parse(raw) as DocumentMeta
    return {
      version: typeof parsed.version === "number" ? parsed.version : undefined,
      order: Array.isArray(parsed.order) ? parsed.order.filter((id) => typeof id === "string") : [],
      titles: parsed.titles && typeof parsed.titles === "object" ? parsed.titles : {},
      layout: parsed.layout,
    }
  } catch {
    return { order: [], titles: {} }
  }
}

export function readLayout(sections: Record<string, string>): ProposalLayout {
  const layout = readMeta(sections).layout ?? {}
  return {
    theme: layout.theme === "portico" || layout.theme === "minimal" ? layout.theme : "classico",
    margins: layout.margins === "estreita" || layout.margins === "larga" ? layout.margins : "normal",
    orientation: layout.orientation === "horizontal" ? "horizontal" : "vertical",
    headerFooter: layout.headerFooter !== false,
  }
}

const STANDARD_TITLES = new Map(PROPOSAL_SECTIONS.map((section) => [section.id, section.title]))

function documentFromId(id: string, titles: Record<string, string>): ProposalDocument {
  return {
    id,
    title: titles[id] || STANDARD_TITLES.get(id as (typeof PROPOSAL_SECTIONS)[number]["id"]) || "Documento",
    custom: !STANDARD_TITLES.has(id as (typeof PROPOSAL_SECTIONS)[number]["id"]),
  }
}

export function listDocuments(sections: Record<string, string>): ProposalDocument[] {
  const meta = readMeta(sections)
  if ((meta.version ?? 0) >= 2) {
    return meta.order.filter((id) => id && id !== DOCUMENT_META_KEY).map((id) => documentFromId(id, meta.titles))
  }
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

export function writeDocuments(sections: Record<string, string>, documents: ProposalDocument[]): Record<string, string> {
  const next: Record<string, string> = {}
  for (const document of documents) {
    next[document.id] = sections[document.id] ?? ""
  }
  next[DOCUMENT_META_KEY] = JSON.stringify({
    version: 2,
    order: documents.map((document) => document.id),
    titles: Object.fromEntries(documents.map((document) => [document.id, document.title])),
    layout: readLayout(sections),
  })
  return next
}

export function writeLayout(sections: Record<string, string>, layout: ProposalLayout): Record<string, string> {
  const meta = readMeta(sections)
  return {
    ...sections,
    [DOCUMENT_META_KEY]: JSON.stringify({ ...meta, layout }),
  }
}

export function wordCount(html: string) {
  const text = inlineText(sectionHtml(html)).trim()
  if (!text) return 0
  return text.split(/\s+/).filter(Boolean).length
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
    if (node.tagName === "HR" || node.dataset.pageBreak === "true") {
      blocks.push({ type: "hr", align: "left", html: node.dataset.pageBreak === "true" ? "page" : "", items: [] })
      continue
    }
    if (node.tagName === "TABLE") {
      blocks.push({ type: "p", align: "left", html: node.outerHTML, items: [] })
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
