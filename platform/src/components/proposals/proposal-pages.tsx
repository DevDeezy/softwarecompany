"use client"

import { useLayoutEffect, useRef, useState } from "react"
import { formatProposalTitle, htmlToBlocks, type DocBlock, type ProposalLayout } from "@/lib/proposal-document"
import { cn } from "@/lib/utils"
import type { WordHeader } from "@/components/proposals/proposal-word"

export const PAGE_GAP_PX = 36

export function pageBox(layout: ProposalLayout) {
  const landscape = layout.orientation === "horizontal"
  return {
    widthMm: landscape ? 297 : 210,
    heightMm: landscape ? 210 : 297,
    marginMm: layout.margins === "estreita" ? 12 : layout.margins === "larga" ? 28 : 20,
  }
}

export function mmToPx(mm: number) {
  return (mm / 25.4) * 96
}

export function pageHeightPx(layout: ProposalLayout) {
  return mmToPx(pageBox(layout).heightMm)
}

export function ProposalPagedSheets({
  header,
  sections,
  layout,
  zoom,
  onPageCount,
}: {
  header: WordHeader
  sections: { id: string; title: string; html: string }[]
  layout: ProposalLayout
  zoom: number
  onPageCount?: (count: number) => void
}) {
  const box = pageBox(layout)
  const measureRef = useRef<HTMLDivElement>(null)
  const [pages, setPages] = useState<DocBlock[][]>([])

  useLayoutEffect(() => {
    const blocks = sections.flatMap((section, index) => [
      ...(index > 0 ? [{ type: "hr" as const, align: "left" as const, html: "page", items: [] }] : []),
      { type: "h2" as const, align: "left" as const, html: section.title, items: [] },
      ...htmlToBlocks(section.html),
    ])
    const host = measureRef.current
    if (!host) {
      setPages([blocks])
      onPageCount?.(1)
      return
    }
    const limit = host.clientHeight
    const packed: DocBlock[][] = [[]]
    let used = 0
    for (const block of blocks) {
      if (block.type === "hr" && block.html === "page") {
        if (packed[packed.length - 1].length > 0) packed.push([])
        used = 0
        continue
      }
      const probe = host.querySelector("[data-probe]") as HTMLDivElement | null
      if (!probe) break
      probe.innerHTML = blockMarkup(block)
      const height = Math.max(18, probe.offsetHeight)
      if (used + height > limit && packed[packed.length - 1].length > 0) {
        packed.push([])
        used = 0
      }
      packed[packed.length - 1].push(block)
      used += height
    }
    const next = packed.length > 0 ? packed : [[]]
    setPages(next)
    onPageCount?.(next.length)
  }, [sections, layout.margins, layout.orientation, layout.headerFooter, onPageCount])

  const contentHeight = `calc(${box.heightMm}mm - ${box.marginMm * 2}mm - ${layout.headerFooter ? "28mm" : "0mm"})`

  return (
    <div className="flex w-full flex-col items-center" style={{ gap: PAGE_GAP_PX }} data-proposal-pages="">
      <div
        ref={measureRef}
        className="pointer-events-none absolute -left-[9999px] overflow-hidden"
        style={{ height: contentHeight, width: `calc(${box.widthMm}mm - ${box.marginMm * 2}mm)` }}
      >
        <div data-probe className="proposal-sheet-body" />
      </div>
      {(pages.length > 0 ? pages : [[]]).map((page, index) => (
        <article
          key={index}
          data-proposal-sheet="page"
          data-proposal-page={index + 1}
          className={cn("proposal-sheet shrink-0 bg-white text-neutral-900 shadow-md", `proposal-theme-${layout.theme}`)}
          style={{
            width: `${box.widthMm}mm`,
            height: `${box.heightMm}mm`,
            transform: `scale(${zoom})`,
            transformOrigin: "top center",
            marginBottom: `${(zoom - 1) * box.heightMm}mm`,
          }}
        >
          {layout.headerFooter ? (
            <header className="border-b border-neutral-300 pb-3" style={{ padding: `${box.marginMm}mm ${box.marginMm}mm 12px` }}>
              <p className="text-sm font-semibold">{header.companyName || "Empresa"}</p>
              <p className="text-xs text-neutral-600">{header.nipc ? `NIPC ${header.nipc}` : "NIPC por indicar"}</p>
              <h2 className="mt-2 font-serif text-xl leading-tight">{formatProposalTitle(header.title)}</h2>
              <p className="text-xs text-neutral-600">{[header.tenderReference, header.municipality].filter(Boolean).join(" · ")}</p>
            </header>
          ) : null}
          <div className="proposal-sheet-body overflow-hidden" style={{ padding: `${layout.headerFooter ? 12 : box.marginMm}px ${box.marginMm}mm`, height: contentHeight }}>
            {page.map((block, blockIndex) => (
              <div key={blockIndex} dangerouslySetInnerHTML={{ __html: blockMarkup(block) }} />
            ))}
          </div>
          {layout.headerFooter ? (
            <p className="absolute right-0 bottom-3 left-0 text-center text-xs text-neutral-500">Página {index + 1} de {Math.max(pages.length, 1)}</p>
          ) : null}
        </article>
      ))}
    </div>
  )
}

function blockMarkup(block: DocBlock) {
  if (block.type === "hr") return "<hr />"
  if (block.type === "ul" || block.type === "ol") {
    const items = block.items.map((item) => `<li>${item}</li>`).join("")
    return `<${block.type} style="text-align:${block.align}">${items}</${block.type}>`
  }
  return `<${block.type} style="text-align:${block.align}">${block.html}</${block.type}>`
}

function flowBlocks(root: HTMLElement) {
  const blocks: HTMLElement[] = []
  const visit = (node: HTMLElement) => {
    if (node.dataset.autoPageBreak === "true") return
    if (node.matches("[contenteditable]")) {
      for (const child of [...node.children]) {
        if (child instanceof HTMLElement) visit(child)
      }
      return
    }
    if (node.matches("section, .proposal-sheet-body, article, header")) {
      for (const child of [...node.children]) {
        if (child instanceof HTMLElement) visit(child)
      }
      return
    }
    blocks.push(node)
  }
  visit(root)
  return blocks
}

function unscaledBox(root: HTMLElement, node: HTMLElement) {
  const rootRect = root.getBoundingClientRect()
  const rect = node.getBoundingClientRect()
  const scale = root.offsetWidth > 0 ? rootRect.width / root.offsetWidth : 1
  const safe = scale > 0.05 ? scale : 1
  return {
    top: (rect.top - rootRect.top) / safe,
    bottom: (rect.bottom - rootRect.top) / safe,
    height: rect.height / safe,
  }
}

function insertBreak(block: HTMLElement, height: number, page: number, marginMm: number) {
  const gap = block.ownerDocument.createElement("div")
  gap.dataset.autoPageBreak = "true"
  gap.contentEditable = "false"
  gap.className = "proposal-auto-page-break"
  gap.style.height = `${Math.max(PAGE_GAP_PX, height)}px`
  gap.style.marginLeft = `-${marginMm}mm`
  gap.style.marginRight = `-${marginMm}mm`
  gap.textContent = `Página ${page}`
  block.parentElement?.insertBefore(gap, block)
}

export function editorHtmlWithoutBreaks(editor: HTMLElement) {
  const clone = editor.cloneNode(true) as HTMLElement
  clone.querySelectorAll("[data-auto-page-break]").forEach((node) => node.remove())
  return clone.innerHTML
}

export function syncEditPageBreaks(root: HTMLElement, pageHeight: number, gapPx = PAGE_GAP_PX, marginMm = 20) {
  root.querySelectorAll("[data-auto-page-break]").forEach((node) => node.remove())
  const marginPx = mmToPx(marginMm)
  const blocks = flowBlocks(root)
  let page = 1
  let pageOrigin = 0
  for (const block of blocks) {
    let box = unscaledBox(root, block)
    const limit = pageOrigin + pageHeight - marginPx
    if (block.dataset.pageBreak === "true" && box.top > pageOrigin + 8) {
      const spacer = Math.max(gapPx, pageOrigin + pageHeight - box.top + gapPx + marginPx)
      insertBreak(block, spacer, page + 1, marginMm)
      page += 1
      pageOrigin += pageHeight + gapPx
      box = unscaledBox(root, block)
    }
    if (box.top > pageOrigin + 8 && box.bottom > limit) {
      const spacer = Math.max(gapPx, pageOrigin + pageHeight - box.top + gapPx + marginPx)
      insertBreak(block, spacer, page + 1, marginMm)
      page += 1
      pageOrigin += pageHeight + gapPx
      box = unscaledBox(root, block)
    }
    if (box.bottom > pageOrigin + pageHeight) {
      page = Math.max(page, Math.ceil((box.bottom + gapPx) / (pageHeight + gapPx)))
    }
  }
  return Math.max(page, coverPageCount(root, pageHeight, gapPx))
}

export function coverPageCount(root: HTMLElement, pageHeight: number, gapPx = PAGE_GAP_PX) {
  const height = Math.max(root.scrollHeight, root.offsetHeight)
  if (height <= pageHeight + 6) return 1
  const stride = pageHeight + gapPx
  return Math.max(1, Math.ceil((height - 6) / stride))
}
