export type InsertOperation = "replace_selection" | "replace_section" | "replace_placeholder" | "replace_document" | "append"

export type InsertPlan = {
  chatMessage: string
  insertableContent: string
  operation: InsertOperation
  target: string
}

const FILLER = /^(ol[aá]\b|se pretender\b|posso ajudar\b|consulte sempre\b|espero que\b|diga-me\b|se quiser\b|caso pretenda\b)/i

export function stripChatFiller(text: string) {
  const lines = text.split(/\n+/).map((line) => line.trim()).filter(Boolean)
  const kept = lines.filter((line) => !FILLER.test(line) && !/posso ajudar a adaptar/i.test(line) && !/reduzir extens[aã]o/i.test(line))
  return kept.join("\n").trim()
}

export function planFromMessage(content: string, metadata?: { insertableContent?: string; operation?: string; target?: string } | null): InsertPlan {
  const operation = isOperation(metadata?.operation) ? metadata.operation : "append"
  const insertable = metadata?.insertableContent?.trim() || stripChatFiller(content)
  return {
    chatMessage: content,
    insertableContent: insertable,
    operation: metadata?.insertableContent ? operation : "append",
    target: metadata?.target?.trim() ?? "",
  }
}

export function applyInsert(html: string, plan: InsertPlan, choice: "replace" | "cursor" | "end", selectionText = "") {
  const content = toHtml(plan.insertableContent)
  if (choice === "end" || (choice === "replace" && plan.operation === "append" && !plan.target && !selectionText)) {
    return { html: `${html}${content}`, replaced: "", applied: choice === "end" ? "end" : "end" as const }
  }
  if (choice === "cursor") return { html: `${html}${content}`, replaced: "", applied: "cursor" as const, cursor: true }
  if (plan.operation === "replace_document") return { html: content, replaced: plain(html), applied: "replace" as const }
  if (plan.operation === "replace_placeholder" && plan.target) {
    if (!html.includes(plan.target) && !plain(html).includes(plan.target)) return { html, replaced: "", applied: "missing" as const }
    return { html: html.split(plan.target).join(plan.insertableContent), replaced: plan.target, applied: "replace" as const }
  }
  if (plan.operation === "replace_section" && plan.target) {
    const next = replaceSection(html, plan.target, content)
    if (next) return { html: next.html, replaced: next.replaced, applied: "replace" as const }
  }
  const anchor = selectionText || plan.target
  if (anchor) {
    const next = replaceAnchor(html, anchor, content)
    if (next) return { html: next.html, replaced: next.replaced, applied: "replace" as const }
  }
  return { html, replaced: "", applied: "missing" as const }
}

export function normalizeText(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim()
}

function replaceSection(html: string, heading: string, content: string) {
  const pattern = new RegExp(`<(h[1-3])[^>]*>\\s*${escapeReg(heading)}\\s*</\\1>`, "i")
  const match = pattern.exec(html)
  if (!match) return null
  const start = match.index + match[0].length
  const rest = html.slice(start)
  const nextHeading = rest.search(/<h[1-3][\s>]/i)
  const body = nextHeading >= 0 ? rest.slice(0, nextHeading) : rest
  return { html: `${html.slice(0, start)}${content}${nextHeading >= 0 ? rest.slice(nextHeading) : ""}`, replaced: plain(body) }
}

function replaceAnchor(html: string, anchor: string, content: string) {
  const blocks = html.split(/(?=<(?:p|h[1-3]|li)\b)/i)
  const needle = normalizeText(anchor)
  if (!needle) return null
  const index = blocks.findIndex((block) => normalizeText(plain(block)).includes(needle) || needle.includes(normalizeText(plain(block))))
  if (index < 0) return null
  const replaced = plain(blocks[index])
  blocks[index] = content
  return { html: blocks.join(""), replaced }
}

function toHtml(value: string) {
  if (/<[a-z][\s\S]*>/i.test(value)) return value
  return value.split(/\n{2,}/).map((part) => `<p>${escapeHtml(part).replace(/\n/g, "<br>")}</p>`).join("")
}

function plain(html: string) {
  return html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()
}

function escapeHtml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
}

function escapeReg(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

function isOperation(value: string | undefined): value is InsertOperation {
  return value === "replace_selection" || value === "replace_section" || value === "replace_placeholder" || value === "replace_document" || value === "append"
}
