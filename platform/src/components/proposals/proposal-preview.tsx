"use client"

import { useLayoutEffect, useRef, useState } from "react"
import { formatProposalTitle, htmlToBlocks, type DocBlock } from "@/lib/proposal-document"

export type PreviewHeader = {
  companyName: string
  nipc: string
  title: string
  tenderReference: string
  tenderTitle: string
  authority: string
}

type PreviewSection = { title: string; html: string }

export function ProposalPreview({
  header,
  sections,
  zoom,
}: {
  header: PreviewHeader
  sections: PreviewSection[]
  zoom: number
}) {
  const measureRef = useRef<HTMLDivElement>(null)
  const frameRef = useRef<HTMLDivElement>(null)
  const [pages, setPages] = useState<DocBlock[][]>([])
  const [fit, setFit] = useState(1)

  useLayoutEffect(() => {
    const blocks = sections.flatMap((section, index) => [
      { type: "h2" as const, align: "left" as const, html: `${index + 1}. ${section.title}`, items: [] },
      ...htmlToBlocks(section.html),
    ])
    const host = measureRef.current
    if (!host) {
      setPages([blocks])
      return
    }
    const limit = host.clientHeight
    const packed: DocBlock[][] = [[]]
    let used = 0
    for (const block of blocks) {
      const probe = host.querySelector("[data-probe]") as HTMLDivElement | null
      if (!probe) break
      probe.innerHTML = blockMarkup(block)
      const height = probe.getBoundingClientRect().height
      if (used + height > limit && packed[packed.length - 1].length > 0) {
        packed.push([])
        used = 0
      }
      packed[packed.length - 1].push(block)
      used += height
    }
    setPages(packed)
  }, [sections])

  useLayoutEffect(() => {
    const frame = frameRef.current
    if (!frame) return
    const update = () => setFit(Math.min(1, frame.clientWidth / 794))
    update()
    const observer = new ResizeObserver(update)
    observer.observe(frame)
    return () => observer.disconnect()
  }, [])

  const scale = fit * zoom

  return (
    <div ref={frameRef} className="flex w-full flex-col items-center gap-6">
      <div ref={measureRef} className="pointer-events-none absolute -left-[9999px] h-[240mm] w-[170mm] overflow-hidden">
        <div data-probe className="proposal-sheet-body" />
      </div>
      {(pages.length > 0 ? pages : [[]]).map((page, index) => (
        <article
          key={index}
          className="proposal-sheet bg-white text-neutral-900 shadow-md"
          style={{ width: "210mm", minHeight: "297mm", transform: `scale(${scale})`, transformOrigin: "top center", marginBottom: `${(scale - 1) * 297}mm` }}
        >
          <header className="border-b border-neutral-300 px-[18mm] pt-[14mm] pb-3">
            <p className="font-serif text-sm font-semibold">{header.companyName || "Empresa"}</p>
            <p className="text-xs text-neutral-600">{header.nipc ? `NIPC ${header.nipc}` : "NIPC por indicar"}</p>
            <h2 className="mt-3 font-serif text-xl leading-tight">{formatProposalTitle(header.title)}</h2>
            <p className="mt-1 text-xs text-neutral-600">
              {[header.tenderReference, header.authority].filter(Boolean).join(" · ")}
            </p>
            {header.tenderTitle ? <p className="text-xs text-neutral-600">{header.tenderTitle}</p> : null}
          </header>
          <div className="proposal-sheet-body px-[18mm] py-4">
            {page.map((block, blockIndex) => (
              <div key={blockIndex} dangerouslySetInnerHTML={{ __html: blockMarkup(block) }} />
            ))}
          </div>
          <footer className="px-[18mm] pb-[12mm] text-center text-xs text-neutral-500">Página {index + 1}</footer>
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
