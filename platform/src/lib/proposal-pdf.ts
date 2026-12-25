import { jsPDF } from "jspdf"
import { htmlToBlocks, inlineText, type DocBlock } from "@/lib/proposal-document"

export type ProposalPdfInput = {
  title: string
  companyName: string
  nipc: string
  tenderReference: string
  tenderTitle: string
  authority: string
  documents: { title: string; html: string }[]
}

const PAGE_WIDTH = 210
const PAGE_HEIGHT = 297
const MARGIN_X = 20
const MARGIN_TOP = 28
const MARGIN_BOTTOM = 22
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_X * 2

export function downloadProposalPdf(input: ProposalPdfInput, filename: string) {
  const doc = new jsPDF({ unit: "mm", format: "a4" })
  const cursor = { page: 1, y: MARGIN_TOP }

  const header = () => {
    doc.setFont("times", "bold")
    doc.setFontSize(11)
    doc.text(input.companyName || "Empresa", MARGIN_X, 14)
    doc.setFont("times", "normal")
    doc.setFontSize(9)
    doc.text(input.nipc ? `NIPC ${input.nipc}` : "NIPC por indicar", MARGIN_X, 19)
    doc.setDrawColor(120, 84, 48)
    doc.line(MARGIN_X, 22, PAGE_WIDTH - MARGIN_X, 22)
  }

  const footer = () => {
    doc.setFont("times", "normal")
    doc.setFontSize(9)
    doc.text(`Página ${cursor.page}`, PAGE_WIDTH / 2, PAGE_HEIGHT - 10, { align: "center" })
  }

  const ensure = (height: number) => {
    if (cursor.y + height <= PAGE_HEIGHT - MARGIN_BOTTOM) return
    footer()
    doc.addPage()
    cursor.page += 1
    cursor.y = MARGIN_TOP
    header()
  }

  header()
  doc.setFont("times", "bold")
  doc.setFontSize(16)
  const titleLines = doc.splitTextToSize(input.title, CONTENT_WIDTH) as string[]
  doc.text(titleLines, MARGIN_X, cursor.y)
  cursor.y += titleLines.length * 7 + 2
  doc.setFont("times", "normal")
  doc.setFontSize(10)
  const meta = [
    input.tenderReference ? `Procedimento: ${input.tenderReference}` : null,
    input.tenderTitle ? `Objeto: ${input.tenderTitle}` : null,
    input.authority ? `Entidade adjudicante: ${input.authority}` : null,
  ].filter((line): line is string => Boolean(line))
  for (const line of meta) {
    const wrapped = doc.splitTextToSize(line, CONTENT_WIDTH) as string[]
    ensure(wrapped.length * 5)
    doc.text(wrapped, MARGIN_X, cursor.y)
    cursor.y += wrapped.length * 5
  }
  cursor.y += 4

  input.documents.forEach((document, index) => {
    ensure(12)
    doc.setFont("times", "bold")
    doc.setFontSize(13)
    const heading = `${index + 1}. ${document.title}`
    const headingLines = doc.splitTextToSize(heading, CONTENT_WIDTH) as string[]
    doc.text(headingLines, MARGIN_X, cursor.y)
    cursor.y += headingLines.length * 6 + 2
    for (const block of htmlToBlocks(document.html)) writeBlock(doc, block, cursor, ensure)
    cursor.y += 4
  })

  footer()
  doc.save(filename)
}

function writeBlock(
  doc: jsPDF,
  block: DocBlock,
  cursor: { y: number },
  ensure: (height: number) => void,
) {
  if (block.type === "hr") {
    ensure(6)
    doc.setDrawColor(160, 160, 160)
    doc.line(MARGIN_X, cursor.y, PAGE_WIDTH - MARGIN_X, cursor.y)
    cursor.y += 6
    return
  }
  if (block.type === "ul" || block.type === "ol") {
    doc.setFont("times", "normal")
    doc.setFontSize(11)
    block.items.forEach((item, index) => {
      const prefix = block.type === "ol" ? `${index + 1}. ` : "• "
      const lines = doc.splitTextToSize(prefix + inlineText(item), CONTENT_WIDTH - 4) as string[]
      ensure(lines.length * 5.5)
      doc.text(lines, MARGIN_X + 2, cursor.y)
      cursor.y += lines.length * 5.5
    })
    cursor.y += 2
    return
  }
  const size = block.type === "h1" ? 14 : block.type === "h2" ? 12 : 11
  doc.setFont("times", block.type === "p" ? "normal" : "bold")
  doc.setFontSize(size)
  const lines = doc.splitTextToSize(inlineText(block.html) || " ", CONTENT_WIDTH) as string[]
  const lineHeight = size * 0.45
  ensure(lines.length * lineHeight + 1)
  const align = block.align === "justify" ? "left" : block.align
  const x = align === "center" ? PAGE_WIDTH / 2 : align === "right" ? PAGE_WIDTH - MARGIN_X : MARGIN_X
  doc.text(lines, x, cursor.y, { align })
  cursor.y += lines.length * lineHeight + 2
}
