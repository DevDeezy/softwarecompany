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
      { type: "h2" as const, align: "left" as const, html: `${index + 1}. ${section.title}`, items: [] },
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
      const height = Math.max(18, probe.getBoundingClientRect().height)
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

export function syncEditPageBreaks(root: HTMLElement, pageHeightPx: number, gapPx = PAGE_GAP_PX) {
  root.querySelectorAll("[data-auto-page-break]").forEach((node) => node.remove())
  const editors = [...root.querySelectorAll<HTMLElement>("[contenteditable]")]
  const hosts = editors.length > 0 ? editors : [root]
  let used = 0
  let page = 1
  for (const host of hosts) {
    const blocks = [...host.children].filter((node): node is HTMLElement => node instanceof HTMLElement && !node.dataset.autoPageBreak)
    for (const block of blocks) {
      const height = block.offsetHeight
      if (used > 0 && used + height > pageHeightPx - 36) {
        page += 1
        const gap = root.ownerDocument.createElement("div")
        gap.dataset.autoPageBreak = "true"
        gap.contentEditable = "false"
        gap.className = "proposal-auto-page-break"
        gap.style.height = `${Math.max(gapPx, pageHeightPx - used + gapPx)}px`
        gap.textContent = `Página ${page}`
        host.insertBefore(gap, block)
        used = 0
      }
      used += height
    }
  }
  return page
}
