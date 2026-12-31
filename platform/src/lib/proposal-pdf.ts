import { jsPDF } from "jspdf"
import { DEFAULT_LAYOUT, formatProposalTitle, sectionHtml, type ProposalLayout } from "@/lib/proposal-document"

export type ProposalPdfInput = {
  title: string
  companyName: string
  nipc: string
  tenderReference: string
  tenderTitle: string
  authority: string
  municipality?: string
  documents: { title: string; html: string }[]
  annexes?: { name: string; typeLabel: string; validityLabel: string; expiresAt: string | null }[]
  layout?: ProposalLayout
}

type Run = {
  text: string
  bold: boolean
  italic: boolean
  underline: boolean
  strike: boolean
  size: number
  color: [number, number, number]
  highlight?: [number, number, number]
  font: "times" | "helvetica" | "courier"
}

const MARGINS = { normal: 20, estreita: 12, larga: 28 }

export async function downloadProposalPdf(input: ProposalPdfInput, filename: string) {
  const layout = input.layout ?? DEFAULT_LAYOUT
  const landscape = layout.orientation === "horizontal"
  const pageWidth = landscape ? 297 : 210
  const pageHeight = landscape ? 210 : 297
  const margin = MARGINS[layout.margins]
  const contentWidth = pageWidth - margin * 2
  const doc = new jsPDF({ unit: "mm", format: "a4", orientation: landscape ? "landscape" : "portrait" })
  const cursor = { page: 1, y: layout.headerFooter ? margin + 10 : margin }
  const headingColor: [number, number, number] =
    layout.theme === "portico" ? [27, 79, 156] : layout.theme === "minimal" ? [70, 70, 70] : [20, 20, 20]

  const header = () => {
    if (!layout.headerFooter) return
    doc.setFont("times", "bold")
    doc.setFontSize(11)
    doc.setTextColor(20, 20, 20)
    doc.text(input.companyName || "Empresa", margin, margin - 8)
    doc.setFont("times", "normal")
    doc.setFontSize(9)
    doc.text(input.nipc ? `NIPC ${input.nipc}` : "NIPC por indicar", margin, margin - 3)
    doc.setDrawColor(120, 84, 48)
    doc.line(margin, margin, pageWidth - margin, margin)
  }

  const footer = () => {
    if (!layout.headerFooter) return
    doc.setFont("times", "normal")
    doc.setFontSize(9)
    doc.setTextColor(80, 80, 80)
    doc.text(`Página ${cursor.page}`, pageWidth / 2, pageHeight - 8, { align: "center" })
  }

  const ensure = (height: number) => {
    if (cursor.y + height <= pageHeight - margin) return
    footer()
    doc.addPage()
    cursor.page += 1
    cursor.y = layout.headerFooter ? margin + 10 : margin
    header()
  }

  header()
  doc.setTextColor(...headingColor)
  doc.setFont("times", "bold")
  doc.setFontSize(16)
  const titleLines = doc.splitTextToSize(formatProposalTitle(input.title), contentWidth) as string[]
  doc.text(titleLines, margin, cursor.y)
  cursor.y += titleLines.length * 7 + 2
  doc.setTextColor(40, 40, 40)
  doc.setFont("times", "normal")
  doc.setFontSize(10)
  const meta = [
    input.tenderReference ? `Procedimento: ${input.tenderReference}` : null,
    input.municipality ? `Local: ${input.municipality}` : null,
    input.tenderTitle ? `Objeto: ${input.tenderTitle}` : null,
    input.authority ? `Entidade adjudicante: ${input.authority}` : null,
  ].filter((line): line is string => Boolean(line))
  for (const line of meta) {
    const wrapped = doc.splitTextToSize(line, contentWidth) as string[]
    ensure(wrapped.length * 5)
    doc.text(wrapped, margin, cursor.y)
    cursor.y += wrapped.length * 5
  }
  cursor.y += 4

  for (const [index, document] of input.documents.entries()) {
    ensure(12)
    doc.setTextColor(...headingColor)
    doc.setFont("times", "bold")
    doc.setFontSize(13)
    if (index > 0) {
      doc.addPage()
      cursor.page += 1
      cursor.y = layout.headerFooter ? margin + 10 : margin
      header()
    }
    const heading = document.title
    const headingLines = doc.splitTextToSize(heading, contentWidth) as string[]
    doc.text(headingLines, margin, cursor.y)
    cursor.y += headingLines.length * 6 + 2
    await writeHtml(doc, sectionHtml(document.html), {
      margin,
      pageWidth,
      contentWidth,
      cursor,
      ensure,
      headingColor,
    })
    cursor.y += 4
  }

  if (input.annexes && input.annexes.length > 0) {
    ensure(16)
    doc.setTextColor(...headingColor)
    doc.setFont("times", "bold")
    doc.setFontSize(13)
    doc.text("Anexos do Cofre", margin, cursor.y)
    cursor.y += 8
    doc.setTextColor(40, 40, 40)
    doc.setFont("times", "normal")
    doc.setFontSize(10)
    for (const annex of input.annexes) {
      const line = `${annex.name} · ${annex.typeLabel} · ${annex.validityLabel}${annex.expiresAt ? ` · validade ${annex.expiresAt}` : ""}`
      const wrapped = doc.splitTextToSize(line, contentWidth) as string[]
      ensure(wrapped.length * 5)
      doc.text(wrapped, margin, cursor.y)
      cursor.y += wrapped.length * 5
    }
  }

  footer()
  doc.save(filename)
}

async function writeHtml(
  doc: jsPDF,
  html: string,
  ctx: {
    margin: number
    pageWidth: number
    contentWidth: number
    cursor: { y: number }
    ensure: (height: number) => void
    headingColor: [number, number, number]
  },
) {
  const parsed = new DOMParser().parseFromString(`<div>${html}</div>`, "text/html")
  const root = parsed.body.firstElementChild
  if (!root) return
  for (const node of [...root.childNodes]) await writeNode(doc, node, ctx, "left")
}

async function writeNode(
  doc: jsPDF,
  node: ChildNode,
  ctx: {
    margin: number
    pageWidth: number
    contentWidth: number
    cursor: { y: number }
    ensure: (height: number) => void
    headingColor: [number, number, number]
  },
  align: "left" | "center" | "right" | "justify",
) {
  if (node.nodeType === Node.TEXT_NODE) {
    const text = node.textContent?.trim()
    if (text) writeRuns(doc, [{ text, bold: false, italic: false, underline: false, strike: false, size: 11, color: [20, 20, 20], font: "times" }], ctx, align)
    return
  }
  if (!(node instanceof HTMLElement)) return
  if (node.dataset.pageBreak === "true") {
    ctx.ensure(10_000)
    return
  }
  if (node.tagName === "HR") {
    ctx.ensure(6)
    doc.setDrawColor(160, 160, 160)
    doc.line(ctx.margin, ctx.cursor.y, ctx.pageWidth - ctx.margin, ctx.cursor.y)
    ctx.cursor.y += 6
    return
  }
  const nextAlign = readAlign(node) ?? align
  if (node.tagName === "IMG") {
    await writeImage(doc, node, ctx, nextAlign)
    return
  }
  if (node.tagName === "FIGURE") {
    for (const child of [...node.childNodes]) await writeNode(doc, child, ctx, nextAlign)
    return
  }
  if (node.tagName === "P" && node.querySelector("img")) {
    for (const child of [...node.childNodes]) await writeNode(doc, child, ctx, nextAlign)
    return
  }
  if (node.tagName === "TABLE") {
    writeTable(doc, node, ctx)
    return
  }
  if (node.tagName === "UL" || node.tagName === "OL") {
    ;[...node.children].forEach((item, index) => {
      const prefix = node.tagName === "OL" ? `${index + 1}. ` : "• "
      const runs = collectRuns(item, { bold: false, italic: false, underline: false, strike: false, size: 11, color: [20, 20, 20], font: "times" })
      if (runs[0]) runs[0] = { ...runs[0], text: prefix + runs[0].text }
      else runs.push({ text: prefix, bold: false, italic: false, underline: false, strike: false, size: 11, color: [20, 20, 20], font: "times" })
      writeRuns(doc, runs, ctx, nextAlign)
    })
    return
  }
  if (node.tagName === "H1" || node.tagName === "H2" || node.tagName === "H3") {
    const size = node.tagName === "H1" ? 16 : node.tagName === "H2" ? 14 : 12
    writeRuns(doc, collectRuns(node, { bold: true, italic: false, underline: false, strike: false, size, color: ctx.headingColor, font: "times" }), ctx, nextAlign)
    return
  }
  if (node.tagName === "BLOCKQUOTE") {
    writeRuns(doc, collectRuns(node, { bold: false, italic: true, underline: false, strike: false, size: 11, color: [70, 70, 70], font: "times" }), ctx, nextAlign)
    return
  }
  writeRuns(doc, collectRuns(node, { bold: false, italic: false, underline: false, strike: false, size: 11, color: [20, 20, 20], font: "times" }), ctx, nextAlign)
}

async function writeImage(
  doc: jsPDF,
  image: HTMLElement,
  ctx: { margin: number; pageWidth: number; contentWidth: number; cursor: { y: number }; ensure: (height: number) => void },
  align: "left" | "center" | "right" | "justify",
) {
  const src = image.getAttribute("src") ?? ""
  if (!src.startsWith("data:image/")) return
  const loaded = await loadImage(src)
  const widthAttr = image.getAttribute("width") || image.style.width || "100%"
  const ratio = widthAttr.endsWith("%") ? Math.min(1, Number.parseFloat(widthAttr) / 100) : Math.min(1, Number.parseFloat(widthAttr) / loaded.width)
  const width = Math.max(12, ctx.contentWidth * (Number.isFinite(ratio) ? ratio : 1))
  const height = width * (loaded.height / loaded.width)
  ctx.ensure(height + 3)
  const parentAlign = image.parentElement ? readAlign(image.parentElement) : null
  const resolved = parentAlign ?? align
  const x = resolved === "center" ? (ctx.pageWidth - width) / 2 : resolved === "right" ? ctx.pageWidth - ctx.margin - width : ctx.margin
  const format = src.includes("image/png") ? "PNG" : src.includes("image/webp") ? "WEBP" : "JPEG"
  doc.addImage(src, format, x, ctx.cursor.y, width, height)
  ctx.cursor.y += height + 3
}

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error("Não foi possível ler a imagem."))
    image.src = src
  })
}

function writeTable(
  doc: jsPDF,
  table: HTMLElement,
  ctx: { margin: number; contentWidth: number; cursor: { y: number }; ensure: (height: number) => void },
) {
  const rows = [...table.querySelectorAll("tr")]
  const columns = Math.max(1, ...rows.map((row) => row.children.length))
  const width = ctx.contentWidth / columns
  for (const row of rows) {
    const cells = [...row.children].map((cell) => (cell.textContent ?? "").trim())
    const lines = cells.map((cell) => doc.splitTextToSize(cell || " ", width - 3) as string[])
    const height = Math.max(7, ...lines.map((line) => line.length * 5 + 2))
    ctx.ensure(height)
    cells.forEach((_, index) => {
      const x = ctx.margin + index * width
      doc.setDrawColor(180, 180, 180)
      doc.rect(x, ctx.cursor.y - 4, width, height)
      doc.setFont("times", row.children[index]?.tagName === "TH" ? "bold" : "normal")
      doc.setFontSize(10)
      doc.setTextColor(20, 20, 20)
      doc.text(lines[index] ?? [""], x + 1.5, ctx.cursor.y)
    })
    ctx.cursor.y += height
  }
  ctx.cursor.y += 2
}

function writeRuns(
  doc: jsPDF,
  runs: Run[],
  ctx: { margin: number; pageWidth: number; contentWidth: number; cursor: { y: number }; ensure: (height: number) => void },
  align: "left" | "center" | "right" | "justify",
) {
  const lines: Run[][] = [[]]
  let width = 0
  for (const run of runs) {
    const words = run.text.split(/(\s+)/)
    for (const word of words) {
      if (!word) continue
      doc.setFont(run.font, fontStyle(run))
      doc.setFontSize(run.size)
      const wordWidth = doc.getTextWidth(word)
      if (width + wordWidth > ctx.contentWidth && lines[lines.length - 1].length > 0) {
        lines.push([])
        width = 0
      }
      lines[lines.length - 1].push({ ...run, text: word })
      width += wordWidth
    }
  }
  for (const line of lines) {
    const size = Math.max(11, ...line.map((run) => run.size))
    const lineHeight = size * 0.45
    ctx.ensure(lineHeight + 1)
    const lineWidth = line.reduce((sum, run) => {
      doc.setFont(run.font, fontStyle(run))
      doc.setFontSize(run.size)
      return sum + doc.getTextWidth(run.text)
    }, 0)
    let x = align === "center" ? (ctx.pageWidth - lineWidth) / 2 : align === "right" ? ctx.pageWidth - ctx.margin - lineWidth : ctx.margin
    for (const run of line) {
      doc.setFont(run.font, fontStyle(run))
      doc.setFontSize(run.size)
      doc.setTextColor(...run.color)
      const runWidth = doc.getTextWidth(run.text)
      if (run.highlight) {
        doc.setFillColor(...run.highlight)
        doc.rect(x, ctx.cursor.y - run.size * 0.32, runWidth, run.size * 0.42, "F")
      }
      doc.text(run.text, x, ctx.cursor.y)
      if (run.underline || run.strike) {
        const y = run.strike ? ctx.cursor.y - run.size * 0.12 : ctx.cursor.y + 0.6
        doc.setDrawColor(...run.color)
        doc.line(x, y, x + runWidth, y)
      }
      x += runWidth
    }
    ctx.cursor.y += lineHeight
  }
  ctx.cursor.y += 1.5
}

function collectRuns(node: Node, inherited: Omit<Run, "text">): Run[] {
  const runs: Run[] = []
  for (const child of [...node.childNodes]) {
    if (child.nodeType === Node.TEXT_NODE) {
      const text = child.textContent ?? ""
      if (text) runs.push({ ...inherited, text })
      continue
    }
    if (!(child instanceof HTMLElement)) continue
    if (child.tagName === "BR") {
      runs.push({ ...inherited, text: "\n" })
      continue
    }
    runs.push(...collectRuns(child, styleFrom(child, inherited)))
  }
  return runs
}

function styleFrom(element: HTMLElement, inherited: Omit<Run, "text">): Omit<Run, "text"> {
  const family = element.style.fontFamily.toLowerCase()
  const size = Number.parseFloat(element.style.fontSize)
  return {
    bold: inherited.bold || element.tagName === "STRONG" || element.tagName === "B" || element.style.fontWeight === "bold" || Number(element.style.fontWeight) >= 600,
    italic: inherited.italic || element.tagName === "EM" || element.tagName === "I" || element.style.fontStyle === "italic",
    underline: inherited.underline || element.tagName === "U" || element.style.textDecoration.includes("underline"),
    strike: inherited.strike || element.tagName === "S" || element.tagName === "STRIKE" || element.style.textDecoration.includes("line-through"),
    size: Number.isFinite(size) && size > 0 ? size * 0.75 : inherited.size,
    color: parseColor(element.style.color) ?? inherited.color,
    highlight: parseColor(element.style.backgroundColor) ?? inherited.highlight,
    font: family.includes("courier") ? "courier" : family.includes("arial") || family.includes("calibri") || family.includes("inter") ? "helvetica" : family.includes("times") || family.includes("georgia") ? "times" : inherited.font,
  }
}

function fontStyle(run: Run) {
  if (run.bold && run.italic) return "bolditalic"
  if (run.bold) return "bold"
  if (run.italic) return "italic"
  return "normal"
}

function readAlign(node: HTMLElement): "left" | "center" | "right" | "justify" | null {
  const align = node.style.textAlign
  if (align === "center" || align === "right" || align === "justify" || align === "left") return align
  return null
}

function parseColor(value: string): [number, number, number] | undefined {
  if (!value) return undefined
  const hex = value.match(/^#([0-9a-f]{6})$/i)
  if (hex) {
    return [Number.parseInt(hex[1].slice(0, 2), 16), Number.parseInt(hex[1].slice(2, 4), 16), Number.parseInt(hex[1].slice(4, 6), 16)]
  }
  const rgb = value.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/)
  if (!rgb) return undefined
  return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])]
}
