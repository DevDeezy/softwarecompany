"use client"

import { useEffect, useRef, useState, type ReactNode } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  DEFAULT_LAYOUT,
  formatProposalTitle,
  sanitizeHtml,
  sectionHtml,
  wordCount,
  type ProposalDocument,
  type ProposalLayout,
} from "@/lib/proposal-document"
import { fileToProposalImage, imageHtml, isProposalImage } from "@/lib/proposal-image"
import { coverPageCount, editorHtmlWithoutBreaks, pageBox, pageHeightPx, ProposalPagedSheets, syncEditPageBreaks } from "@/components/proposals/proposal-pages"
import { applyInsert } from "@/lib/proposal-insert"
import { cn } from "@/lib/utils"

export type WordHeader = {
  companyName: string
  nipc: string
  title: string
  tenderReference: string
  tenderTitle: string
  authority: string
  municipality: string
  deadline: string
}

type RibbonTab = "base" | "inserir" | "estrutura" | "esquema" | "ver"

const FONTS = ["Calibri", "Arial", "Georgia", "Times New Roman", "Inter", "Courier New"]
const SIZES = [9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 36]

export function ProposalWord({
  canEdit,
  dirty,
  note,
  onNote,
  header,
  documents,
  sections,
  activeId,
  layout,
  zoom,
  mode,
  scope,
  onActive,
  onSections,
  onLayout,
  onZoom,
  onMode,
  onScope,
  onSave,
  onNewDocument,
  onPdfDocument,
  onPdfAll,
}: {
  canEdit: boolean
  dirty: boolean
  note: string
  onNote: (note: string) => void
  header: WordHeader
  documents: ProposalDocument[]
  sections: Record<string, string>
  activeId: string
  layout: ProposalLayout
  zoom: number
  mode: "editar" | "previsualizar" | "lado"
  scope: "documento" | "proposta"
  onActive: (id: string) => void
  onSections: (sections: Record<string, string>) => void
  onLayout: (layout: ProposalLayout) => void
  onZoom: (zoom: number) => void
  onMode: (mode: "editar" | "previsualizar" | "lado") => void
  onScope: (scope: "documento" | "proposta") => void
  onSave: () => void
  onNewDocument: () => void
  onPdfDocument: () => void
  onPdfAll: () => void
}) {
  const [tab, setTab] = useState<RibbonTab>("base")
  const [fileOpen, setFileOpen] = useState(false)
  const [shareOpen, setShareOpen] = useState(false)
  const [findOpen, setFindOpen] = useState<"find" | "replace" | null>(null)
  const [findText, setFindText] = useState("")
  const [replaceText, setReplaceText] = useState("")
  const [tableOpen, setTableOpen] = useState(false)
  const [saveOpen, setSaveOpen] = useState(false)
  const [fieldsOpen, setFieldsOpen] = useState(false)
  const [dropActive, setDropActive] = useState(false)
  const [selectedImage, setSelectedImage] = useState<HTMLImageElement | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const editors = useRef<Record<string, HTMLDivElement | null>>({})
  const painter = useRef<string | null>(null)
  const sheetRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLDivElement>(null)
  const fitted = useRef(false)
  const [pages, setPages] = useState(1)
  const [currentPage, setCurrentPage] = useState(1)
  const [words, setWords] = useState(0)

  const visible = scope === "documento" ? documents.filter((document) => document.id === activeId) : documents
  const visibleKey = visible.map((document) => document.id).join("|")
  const activeHtml = sectionHtml(sections[activeId])

  useEffect(() => {
    for (const document of visible) {
      const editor = editors.current[document.id]
      const html = sectionHtml(sections[document.id])
      if (editor && window.document.activeElement !== editor && editorHtmlWithoutBreaks(editor) !== html) editor.innerHTML = html
    }
  }, [sections, visible])

  useEffect(() => {
    function close() {
      setFileOpen(false)
      setShareOpen(false)
    }
    window.addEventListener("click", close)
    return () => window.removeEventListener("click", close)
  }, [])

  useEffect(() => {
    setWords(visible.reduce((sum, document) => sum + wordCount(sections[document.id] ?? ""), 0))
  }, [sections, visible])

  useEffect(() => {
    if (mode === "previsualizar") return
    const sheet = sheetRef.current
    if (!sheet) return
    let frame = 0
    let running = false
    const paginate = () => {
      window.cancelAnimationFrame(frame)
      frame = window.requestAnimationFrame(() => {
        const current = sheetRef.current
        if (!current || running) return
        running = true
        const selection = window.getSelection()
        const anchor = selection?.anchorNode ?? null
        const focus = selection?.focusNode ?? null
        const anchorOffset = selection?.anchorOffset ?? 0
        const focusOffset = selection?.focusOffset ?? 0
        const box = pageBox(layout)
        const height = pageHeightPx(layout)
        const count = syncEditPageBreaks(current, height, undefined, box.marginMm)
        const next = Math.max(count, coverPageCount(current, height))
        setPages((currentPages) => (currentPages === next ? currentPages : next))
        if (selection && anchor && focus && current.contains(anchor) && anchor.isConnected && focus.isConnected) {
          try {
            selection.setBaseAndExtent(anchor, Math.min(anchorOffset, anchor.textContent?.length ?? anchorOffset), focus, Math.min(focusOffset, focus.textContent?.length ?? focusOffset))
          } catch {
            // Keep the current caret if the previous nodes were rebuilt.
          }
        }
        running = false
      })
    }
    paginate()
    const observer = new ResizeObserver(paginate)
    observer.observe(sheet)
    sheet.addEventListener("input", paginate)
    return () => {
      window.cancelAnimationFrame(frame)
      observer.disconnect()
      sheet.removeEventListener("input", paginate)
    }
  }, [sections, visibleKey, layout, scope, mode, activeHtml, zoom])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || fitted.current) return
    const box = pageBox(layout)
    const pageWidthPx = (box.widthMm / 25.4) * 96
    const next = Math.min(1, Math.max(0.55, Number(((canvas.clientWidth - 72) / pageWidthPx).toFixed(2))))
    fitted.current = true
    if (Math.abs(next - zoom) > 0.02) onZoom(next)
  }, [layout, onZoom, zoom])

  function trackPage() {
    const canvas = canvasRef.current
    if (!canvas) return
    const sheets = [...canvas.querySelectorAll<HTMLElement>("[data-proposal-page], [data-auto-page-break]")]
    if (sheets.length === 0) {
      setCurrentPage(1)
      return
    }
    const top = canvas.getBoundingClientRect().top + 24
    let page = 1
    for (const sheet of canvas.querySelectorAll<HTMLElement>("[data-proposal-page]")) {
      if (sheet.getBoundingClientRect().top <= top + 40) page = Number(sheet.dataset.proposalPage || page)
    }
    if (!canvas.querySelector("[data-proposal-page]")) {
      const breaks = [...canvas.querySelectorAll("[data-auto-page-break]")]
      page = 1 + breaks.filter((node) => node.getBoundingClientRect().top < top).length
    }
    setCurrentPage(page)
  }

  function activeEditor() {
    return editors.current[activeId] ?? null
  }

  useEffect(() => {
    function onApply(event: Event) {
      const plan = (event as CustomEvent<{ insertableContent: string; operation: string; target: string; choice: "replace" | "cursor" | "end" }>).detail
      const editor = editors.current[activeId]
      if (!editor || !plan) return
      const selectionText = window.getSelection()?.toString() ?? ""
      const result = applyInsert(editor.innerHTML, {
        chatMessage: "",
        insertableContent: plan.insertableContent,
        operation: (plan.operation as "replace_selection" | "replace_section" | "replace_placeholder" | "replace_document" | "append") || "append",
        target: plan.target,
      }, plan.choice, selectionText)
      if (result.applied === "missing" && plan.choice === "replace") {
        window.alert("Não encontrei o texto a substituir. Use Inserir no cursor ou Adicionar no fim.")
        return
      }
      editor.focus()
      const nextHtml = result.applied === "cursor" || result.applied === "end" || plan.choice !== "replace"
        ? `${editor.innerHTML}${plan.insertableContent.startsWith("<") ? plan.insertableContent : `<p>${plan.insertableContent}</p>`}`
        : result.html
      const applied = document.execCommand("selectAll") && document.execCommand("insertHTML", false, nextHtml)
      if (!applied) editor.innerHTML = nextHtml
      const mark = editor.querySelector("p, h1, h2, h3")
      mark?.scrollIntoView({ block: "center" })
      editor.style.outline = "2px solid #86efac"
      window.setTimeout(() => { editor.style.outline = "" }, 1200)
      commit(activeId)
    }
    window.addEventListener("portico-apply-insert", onApply)
    return () => window.removeEventListener("portico-apply-insert", onApply)
  })

  function commit(id = activeId) {
    const editor = editors.current[id]
    if (!editor) return
    const clone = editor.cloneNode(true) as HTMLElement
    clone.querySelectorAll("[data-auto-page-break]").forEach((node) => node.remove())
    onSections({ ...sections, [id]: sanitizeHtml(clone.innerHTML) })
  }

  function command(name: string, value?: string) {
    activeEditor()?.focus()
    document.execCommand(name, false, value)
    commit()
  }

  function applySpan(style: Partial<CSSStyleDeclaration>) {
    const editor = activeEditor()
    const selection = window.getSelection()
    if (!editor || !selection || selection.rangeCount === 0 || selection.isCollapsed) return
    const range = selection.getRangeAt(0)
    const span = window.document.createElement("span")
    Object.assign(span.style, style)
    try {
      range.surroundContents(span)
    } catch {
      const fragment = range.extractContents()
      span.appendChild(fragment)
      range.insertNode(span)
    }
    commit()
  }

  async function copyText(cut: boolean) {
    const text = window.getSelection()?.toString() ?? ""
    if (!text) return
    await navigator.clipboard.writeText(text)
    if (cut && canEdit) command("delete")
  }

  async function pasteText() {
    try {
      const items = await navigator.clipboard.read()
      for (const item of items) {
        const type = item.types.find((entry) => entry.startsWith("image/"))
        if (!type) continue
        const blob = await item.getType(type)
        await insertImageFiles([new File([blob], "imagem", { type })])
        return
      }
    } catch {
      // Clipboard image access can be blocked; fall back to text.
    }
    const text = await navigator.clipboard.readText()
    command("insertText", text)
  }

  async function insertImageFiles(files: File[]) {
    const images = files.filter(isProposalImage)
    if (images.length === 0) return
    for (const file of images) {
      const image = await fileToProposalImage(file)
      insertHtml(imageHtml(image.dataUrl, image.alt))
    }
  }

  function selectImage(target: EventTarget | null) {
    if (target instanceof HTMLImageElement) setSelectedImage(target)
    else setSelectedImage(null)
  }

  function updateSelectedImage(change: (image: HTMLImageElement) => void) {
    if (!selectedImage) return
    change(selectedImage)
    commit(activeId)
    setSelectedImage(selectedImage)
  }

  function capturePainter() {
    const selection = window.getSelection()
    const node = selection?.anchorNode?.parentElement
    if (!node) return
    painter.current = node.getAttribute("style") || ""
    toast.success("Formatação copiada. Selecione o texto de destino.")
  }

  function applyPainter() {
    if (painter.current == null) return
    applySpan(cssToStyle(painter.current))
    painter.current = null
  }

  function findNext() {
    const editor = activeEditor()
    if (!editor || !findText) return
    const walker = window.document.createTreeWalker(editor, NodeFilter.SHOW_TEXT)
    let node = walker.nextNode()
    while (node) {
      const index = node.textContent?.toLocaleLowerCase("pt-PT").indexOf(findText.toLocaleLowerCase("pt-PT")) ?? -1
      if (index >= 0) {
        const range = window.document.createRange()
        range.setStart(node, index)
        range.setEnd(node, index + findText.length)
        const selection = window.getSelection()
        selection?.removeAllRanges()
        selection?.addRange(range)
        node.parentElement?.scrollIntoView({ block: "center" })
        return
      }
      node = walker.nextNode()
    }
    toast.error("Texto não encontrado.")
  }

  function replaceCurrent() {
    const selection = window.getSelection()
    if (!selection || selection.toString().toLocaleLowerCase("pt-PT") !== findText.toLocaleLowerCase("pt-PT")) {
      findNext()
      return
    }
    command("insertText", replaceText)
    findNext()
  }

  function insertHtml(html: string) {
    activeEditor()?.focus()
    document.execCommand("insertHTML", false, html)
    commit()
  }

  function plainText() {
    return visible.map((document, index) => `${index + 1}. ${document.title}\n${editors.current[document.id]?.innerText ?? ""}`).join("\n\n")
  }

  const marginClass = layout.margins === "estreita" ? "px-[12mm]" : layout.margins === "larga" ? "px-[28mm]" : "px-[20mm]"
  const sheetMax = layout.orientation === "horizontal" ? "max-w-[1123px]" : "max-w-[794px]"
  const sheetMin = layout.orientation === "horizontal" ? "210mm" : "297mm"
  const sheetClass = cn("proposal-sheet w-full min-w-0 bg-white text-neutral-900 shadow-md", sheetMax, `proposal-theme-${layout.theme}`)

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border border-[#d8dde6] bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 bg-[#185abd] px-3 py-2 text-white">
        <div className="flex min-w-0 items-center gap-2">
          <span className="grid size-6 place-items-center rounded bg-white text-xs font-bold text-[#185abd]">W</span>
          <span className="truncate text-sm font-semibold">{documents.find((document) => document.id === activeId)?.title ?? "Documento"}.docx</span>
          <span className="text-xs text-white/80">{dirty ? "Por guardar" : "Guardado"}</span>
          <div className="relative">
            <button type="button" className="rounded bg-white/15 px-2 py-0.5 text-xs" onClick={() => setSaveOpen((open) => !open)}>
              Guardar
            </button>
            {saveOpen ? (
              <div className="absolute z-20 mt-1 w-64 rounded-md border bg-white p-2 text-neutral-900 shadow-md">
                <Input value={note} onChange={(event) => onNote(event.target.value)} placeholder="Nota desta versão (opcional)" className="h-8" />
                <Button type="button" size="sm" className="mt-2 w-full" onClick={() => { onSave(); setSaveOpen(false) }}>
                  Guardar versão
                </Button>
              </div>
            ) : null}
          </div>
        </div>
        <div className="flex rounded-md bg-white/15 p-0.5 text-xs">
          <button type="button" className={cn("rounded px-2 py-1", scope === "documento" && "bg-white text-[#185abd]")} onClick={() => onScope("documento")}>Documento atual</button>
          <button type="button" className={cn("rounded px-2 py-1", scope === "proposta" && "bg-white text-[#185abd]")} onClick={() => onScope("proposta")}>Proposta completa</button>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-1 border-b border-[#d8dde6] bg-white px-2 py-1.5">
        <div className="relative">
          <button type="button" className="rounded-full bg-[#1b4f9c] px-3 py-1 text-sm text-white" onClick={(event) => { event.stopPropagation(); setFileOpen((open) => !open) }}>
            Ficheiro
          </button>
          {fileOpen ? (
            <Menu
              items={[
                ["Guardar versão", onSave],
                ["Novo documento", onNewDocument],
                ["Descarregar PDF do documento", onPdfDocument],
                ["Descarregar PDF completo", onPdfAll],
                ["Imprimir", () => window.print()],
                ["Copiar texto simples", () => void navigator.clipboard.writeText(plainText()).then(() => toast.success("Texto copiado."))],
              ]}
              onClose={() => setFileOpen(false)}
            />
          ) : null}
        </div>
        {([
          ["base", "Base"],
          ["inserir", "Inserir"],
          ["estrutura", "Estrutura"],
          ["esquema", "Esquema"],
          ["ver", "Ver"],
        ] as const).map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={cn("border-b-2 px-3 py-1 text-sm", tab === id ? "border-[#1b4f9c] font-medium text-[#1b4f9c]" : "border-transparent")}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
        <div className="relative ml-auto">
          <button type="button" className="rounded-md bg-[#1b4f9c] px-3 py-1 text-sm text-white" onClick={(event) => { event.stopPropagation(); setShareOpen((open) => !open) }}>
            Partilhar ▾
          </button>
          {shareOpen ? (
            <Menu
              items={[
                ["Copiar ligação da proposta", () => void navigator.clipboard.writeText(window.location.href).then(() => toast.success("Ligação copiada."))],
                ["Descarregar PDF do documento", onPdfDocument],
                ["Descarregar PDF completo", onPdfAll],
                ["Imprimir", () => window.print()],
              ]}
              onClose={() => setShareOpen(false)}
            />
          ) : null}
        </div>
      </div>

      <div className="flex flex-nowrap gap-0 overflow-x-auto border-b border-[#d8dde6] bg-[#f7f8fa] px-2 py-2">
        {tab === "base" ? (
          <>
            <Group label="Área de Transferência">
              <RibbonButton label="Colar" onClick={() => void pasteText()} disabled={!canEdit} />
              <div className="flex flex-col">
                <RibbonButton label="Cortar" onClick={() => void copyText(true)} disabled={!canEdit} />
                <RibbonButton label="Copiar" onClick={() => void copyText(false)} />
                <RibbonButton label="Pincel" onClick={capturePainter} disabled={!canEdit} />
              </div>
            </Group>
            <Group label="Tipo de Letra">
              <div className="flex flex-col gap-1">
                <div className="flex gap-1">
                  <select className="h-7 rounded border bg-white px-1 text-xs" defaultValue="Calibri" onChange={(event) => applySpan({ fontFamily: event.target.value })} disabled={!canEdit}>
                    {FONTS.map((font) => <option key={font}>{font}</option>)}
                  </select>
                  <select className="h-7 w-14 rounded border bg-white px-1 text-xs" defaultValue="11" onChange={(event) => applySpan({ fontSize: `${event.target.value}px` })} disabled={!canEdit}>
                    {SIZES.map((size) => <option key={size}>{size}</option>)}
                  </select>
                  <RibbonButton label="A↑" onClick={() => applySpan({ fontSize: "16px" })} disabled={!canEdit} />
                  <RibbonButton label="A↓" onClick={() => applySpan({ fontSize: "10px" })} disabled={!canEdit} />
                  <RibbonButton label="Limpar" onClick={() => command("removeFormat")} disabled={!canEdit} />
                </div>
                <div className="flex flex-wrap gap-1">
                  <RibbonButton label="B" onClick={() => command("bold")} disabled={!canEdit} />
                  <RibbonButton label="I" onClick={() => command("italic")} disabled={!canEdit} />
                  <RibbonButton label="U" onClick={() => command("underline")} disabled={!canEdit} />
                  <RibbonButton label="S" onClick={() => command("strikeThrough")} disabled={!canEdit} />
                  <RibbonButton label="x₂" onClick={() => command("subscript")} disabled={!canEdit} />
                  <RibbonButton label="x²" onClick={() => command("superscript")} disabled={!canEdit} />
                  <input aria-label="Cor de destaque" type="color" defaultValue="#fff3a3" className="h-7 w-8" onChange={(event) => applySpan({ backgroundColor: event.target.value })} disabled={!canEdit} />
                  <input aria-label="Cor do texto" type="color" defaultValue="#1b4f9c" className="h-7 w-8" onChange={(event) => applySpan({ color: event.target.value })} disabled={!canEdit} />
                </div>
              </div>
            </Group>
            <Group label="Parágrafo">
              <div className="flex flex-col gap-1">
                <div className="flex gap-1">
                  <RibbonButton label="• Lista" onClick={() => command("insertUnorderedList")} disabled={!canEdit} />
                  <RibbonButton label="1. Lista" onClick={() => command("insertOrderedList")} disabled={!canEdit} />
                  <RibbonButton label="⇤" onClick={() => command("outdent")} disabled={!canEdit} />
                  <RibbonButton label="⇥" onClick={() => command("indent")} disabled={!canEdit} />
                  <select className="h-7 rounded border bg-white px-1 text-xs" defaultValue="1.15" onChange={(event) => applySpan({ lineHeight: event.target.value })} disabled={!canEdit}>
                    {["1.0", "1.15", "1.5", "2.0"].map((value) => <option key={value}>{value}</option>)}
                  </select>
                </div>
                <div className="flex gap-1">
                  <RibbonButton label="Esq." onClick={() => command("justifyLeft")} disabled={!canEdit} />
                  <RibbonButton label="Centro" onClick={() => command("justifyCenter")} disabled={!canEdit} />
                  <RibbonButton label="Dir." onClick={() => command("justifyRight")} disabled={!canEdit} />
                  <RibbonButton label="Just." onClick={() => command("justifyFull")} disabled={!canEdit} />
                  <RibbonButton label="Linha" onClick={() => command("insertHorizontalRule")} disabled={!canEdit} />
                </div>
              </div>
            </Group>
            <Group label="Estilos">
              <StyleCard label="Normal" sample="AaBbCc" onClick={() => command("formatBlock", "p")} active={false} />
              <StyleCard label="Sem Espaç." sample="AaBbCc" onClick={() => { command("formatBlock", "p"); applySpan({ lineHeight: "1" }) }} />
              <StyleCard label="Título 1" sample="AaBbCc" tone="text-[#185abd]" onClick={() => command("formatBlock", "h1")} />
              <StyleCard label="Título 2" sample="AaBbCc" tone="text-[#185abd]" onClick={() => command("formatBlock", "h2")} />
            </Group>
            <Group label="Edição">
              <div className="flex flex-col">
                <RibbonButton label="Localizar" onClick={() => setFindOpen("find")} />
                <RibbonButton label="Substituir" onClick={() => setFindOpen("replace")} disabled={!canEdit} />
                <RibbonButton label="Selecionar" onClick={() => command("selectAll")} />
              </div>
            </Group>
          </>
        ) : null}
        {tab === "inserir" ? (
          <Group label="Inserir">
            <div className="relative">
              <RibbonButton label="Imagem" onClick={() => fileRef.current?.click()} disabled={!canEdit} />
            <RibbonButton label="Anexar do Cofre" onClick={() => document.getElementById("anexar-cofre")?.click()} disabled={!canEdit} />
            <RibbonButton label="Tabela" onClick={() => setTableOpen((open) => !open)} disabled={!canEdit} />
              {tableOpen ? (
                <div className="absolute z-10 mt-1 grid grid-cols-4 gap-1 rounded border bg-white p-2">
                  {Array.from({ length: 16 }, (_, index) => {
                    const rows = Math.floor(index / 4) + 1
                    const cols = (index % 4) + 1
                    return (
                      <button
                        key={index}
                        type="button"
                        className="h-5 w-5 border"
                        aria-label={`${rows} por ${cols}`}
                        onClick={() => {
                          insertHtml(tableHtml(rows, cols))
                          setTableOpen(false)
                        }}
                      />
                    )
                  })}
                </div>
              ) : null}
            </div>
            <RibbonButton label="Linha" onClick={() => command("insertHorizontalRule")} disabled={!canEdit} />
            <RibbonButton label="Quebra de página" onClick={() => insertHtml('<div data-page-break="true">Quebra de página</div><p></p>')} disabled={!canEdit} />
            <RibbonButton label="Data" onClick={() => insertHtml(new Intl.DateTimeFormat("pt-PT", { dateStyle: "long" }).format(new Date()))} disabled={!canEdit} />
            <div className="relative">
              <RibbonButton label="Dados do concurso" onClick={() => setFieldsOpen((open) => !open)} disabled={!canEdit} />
              {fieldsOpen ? (
                <Menu
                  items={[
                    ["Nome da empresa", () => insertHtml(header.companyName)],
                    ["NIPC", () => insertHtml(header.nipc)],
                    ["Referência", () => insertHtml(header.tenderReference)],
                    ["Entidade adjudicante", () => insertHtml(header.authority)],
                    ["Prazo", () => insertHtml(header.deadline)],
                  ]}
                  onClose={() => setFieldsOpen(false)}
                />
              ) : null}
            </div>
          </Group>
        ) : null}
        {tab === "estrutura" ? (
          <Group label="Estilo do documento">
            <RibbonButton label="Clássico Word" onClick={() => onLayout({ ...layout, theme: "classico" })} />
            <RibbonButton label="Pórtico Executivo" onClick={() => onLayout({ ...layout, theme: "portico" })} />
            <RibbonButton label="Minimalista" onClick={() => onLayout({ ...layout, theme: "minimal" })} />
          </Group>
        ) : null}
        {tab === "esquema" ? (
          <Group label="Esquema">
            <RibbonButton label="Margens normais" onClick={() => onLayout({ ...layout, margins: "normal" })} />
            <RibbonButton label="Margens estreitas" onClick={() => onLayout({ ...layout, margins: "estreita" })} />
            <RibbonButton label="Margens largas" onClick={() => onLayout({ ...layout, margins: "larga" })} />
            <RibbonButton label="Vertical" onClick={() => onLayout({ ...layout, orientation: "vertical" })} />
            <RibbonButton label="Horizontal" onClick={() => onLayout({ ...layout, orientation: "horizontal" })} />
            <RibbonButton label={layout.headerFooter ? "Ocultar cabeçalho" : "Mostrar cabeçalho"} onClick={() => onLayout({ ...layout, headerFooter: !layout.headerFooter })} />
          </Group>
        ) : null}
        {tab === "ver" ? (
          <Group label="Ver">
            <RibbonButton label="Editar" onClick={() => onMode("editar")} />
            <RibbonButton label="Pré-visualizar" onClick={() => onMode("previsualizar")} />
            <RibbonButton label="Lado a lado" onClick={() => onMode("lado")} />
            <RibbonButton label="Documento atual" onClick={() => onScope("documento")} />
            <RibbonButton label="Proposta completa" onClick={() => onScope("proposta")} />
            <RibbonButton label="75%" onClick={() => onZoom(0.75)} />
            <RibbonButton label="100%" onClick={() => onZoom(1)} />
            <RibbonButton label="125%" onClick={() => onZoom(1.25)} />
            <RibbonButton label="Ajustar à largura" onClick={() => onZoom(1)} />
          </Group>
        ) : null}
      </div>

      {findOpen ? (
        <div className="flex flex-wrap items-center gap-2 border-b border-[#d8dde6] bg-white px-3 py-2">
          <Input value={findText} onChange={(event) => setFindText(event.target.value)} placeholder="Localizar" className="h-8 w-48" />
          {findOpen === "replace" ? <Input value={replaceText} onChange={(event) => setReplaceText(event.target.value)} placeholder="Substituir por" className="h-8 w-48" /> : null}
          <Button type="button" size="sm" onClick={findNext}>Seguinte</Button>
          {findOpen === "replace" ? <Button type="button" size="sm" variant="outline" onClick={replaceCurrent}>Substituir</Button> : null}
          <Button type="button" size="sm" variant="ghost" onClick={() => setFindOpen(null)}>Fechar</Button>
        </div>
      ) : null}

      <input
        ref={fileRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        multiple
        className="hidden"
        onChange={(event) => {
          void insertImageFiles([...(event.target.files ?? [])])
          event.target.value = ""
        }}
      />
      {selectedImage && canEdit ? (
        <div className="flex flex-wrap items-center gap-2 border-b border-[#d8dde6] bg-white px-3 py-2 text-xs">
          <span>Imagem</span>
          {["25%", "50%", "75%", "100%"].map((width) => (
            <button key={width} type="button" onClick={() => updateSelectedImage((image) => { image.style.width = width; image.style.maxWidth = "100%"; image.setAttribute("width", width) })}>
              {width}
            </button>
          ))}
          <button type="button" onClick={() => updateSelectedImage((image) => { image.style.display = "block"; image.style.marginLeft = "0"; image.style.marginRight = "auto" })}>Esquerda</button>
          <button type="button" onClick={() => updateSelectedImage((image) => { image.style.display = "block"; image.style.marginLeft = "auto"; image.style.marginRight = "auto" })}>Centro</button>
          <button type="button" onClick={() => updateSelectedImage((image) => { image.style.display = "block"; image.style.marginLeft = "auto"; image.style.marginRight = "0" })}>Direita</button>
          <button type="button" onClick={() => { selectedImage.remove(); setSelectedImage(null); commit(activeId) }}>Remover</button>
        </div>
      ) : null}
      <div
        className={cn("grid min-h-0 min-w-0 flex-1 gap-4 bg-[#e8ebf0]", dropActive && "ring-2 ring-[#1b4f9c]")}
        onDragOver={(event) => {
          if (!canEdit) return
          event.preventDefault()
          setDropActive(true)
        }}
        onDragLeave={() => setDropActive(false)}
        onDrop={(event) => {
          if (!canEdit) return
          event.preventDefault()
          setDropActive(false)
          void insertImageFiles([...event.dataTransfer.files])
        }}
      >
        {mode !== "previsualizar" ? (
          <WordFrame layout={layout} canvasRef={canvasRef} onScroll={trackPage}>
            <div
              className="relative"
              style={{
                width: layout.orientation === "horizontal" ? "297mm" : "210mm",
                minHeight: `calc(${Math.max(pages, 1)} * ${layout.orientation === "horizontal" ? "210mm" : "297mm"} + ${Math.max(pages - 1, 0) * 36}px)`,
                transform: `scale(${zoom})`,
                transformOrigin: "top center",
                marginBottom: `${(zoom - 1) * Math.max(pages, 1) * (layout.orientation === "horizontal" ? 210 : 297)}mm`,
              }}
            >
              {Array.from({ length: Math.max(pages, 1) }, (_, index) => (
                <div
                  key={index}
                  data-proposal-page={index + 1}
                  className="absolute right-0 left-0 bg-white shadow-md"
                  style={{
                    top: `calc(${index} * (${layout.orientation === "horizontal" ? "210mm" : "297mm"} + 36px))`,
                    height: index === Math.max(pages, 1) - 1
                      ? `max(${layout.orientation === "horizontal" ? "210mm" : "297mm"}, calc(100% - ${index} * (${layout.orientation === "horizontal" ? "210mm" : "297mm"} + 36px)))`
                      : layout.orientation === "horizontal" ? "210mm" : "297mm",
                  }}
                />
              ))}
            <article
              ref={sheetRef}
              data-proposal-sheet="edit"
              className={cn(sheetClass, "relative z-10 bg-transparent shadow-none")}
              style={{ minHeight: sheetMin }}
              onMouseUp={applyPainter}
              onClick={(event) => selectImage(event.target)}
              onPointerDown={(event) => {
                if (!(event.target instanceof HTMLImageElement) || !canEdit) return
                const image = event.target
                const startX = event.clientX
                const startWidth = image.getBoundingClientRect().width
                const parentWidth = image.parentElement?.getBoundingClientRect().width || startWidth
                function move(moveEvent: PointerEvent) {
                  const next = Math.max(15, Math.min(100, ((startWidth + moveEvent.clientX - startX) / parentWidth) * 100))
                  image.style.width = `${Math.round(next)}%`
                  image.style.maxWidth = "100%"
                  image.setAttribute("width", `${Math.round(next)}%`)
                }
                function stop() {
                  window.removeEventListener("pointermove", move)
                  window.removeEventListener("pointerup", stop)
                  commit(activeId)
                }
                window.addEventListener("pointermove", move)
                window.addEventListener("pointerup", stop)
              }}
              onPaste={(event) => {
                const files = [...event.clipboardData.files]
                if (files.some(isProposalImage)) {
                  event.preventDefault()
                  void insertImageFiles(files)
                }
              }}
            >
              {layout.headerFooter ? <Letterhead header={header} marginClass={marginClass} /> : null}
              <div className={cn("proposal-sheet-body py-4", marginClass)}>
                {visible.length === 0 ? (
                  <p className="py-10 text-center text-sm text-neutral-500">Não há documentos nesta proposta. Adicione um documento na lista à esquerda.</p>
                ) : visible.map((document, index) => (
                  <section key={document.id} className="mb-5">
                    {scope === "proposta" && index > 0 ? <div data-page-break="true" className="h-0" /> : null}
                    <button type="button" className="mb-2 text-left font-serif text-lg font-semibold" onClick={() => onActive(document.id)}>
                      {scope === "proposta" ? document.title : document.title}
                    </button>
                    <div
                      ref={(node) => {
                        editors.current[document.id] = node
                      }}
                      contentEditable={canEdit}
                      suppressContentEditableWarning
                      className="min-h-24 outline-none"
                      onFocus={() => onActive(document.id)}
                      onInput={() => commit(document.id)}
                      onBlur={() => commit(document.id)}
                    />
                    {index === visible.length - 1 ? null : <hr />}
                  </section>
                ))}
              </div>
            </article>
            </div>
          </WordFrame>
        ) : null}
        {mode !== "editar" ? (
          <WordFrame layout={layout} canvasRef={canvasRef} onScroll={trackPage}>
            <ProposalPagedSheets
              header={header}
              layout={layout}
              zoom={zoom}
              sections={visible.map((document) => ({ id: document.id, title: document.title, html: sections[document.id] ?? "" }))}
              onPageCount={setPages}
            />
          </WordFrame>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#d8dde6] bg-[#f3f4f6] px-3 py-1.5 text-xs text-neutral-600">
        <p>Página {currentPage} de {pages} · {words} palavras · Português (Portugal)</p>
        <div className="flex items-center gap-2">
          {canEdit ? <button type="button" onClick={onSave}>Guardar versão</button> : null}
          <button type="button" onClick={() => onMode("editar")}>Editar</button>
          <button type="button" onClick={() => onMode("previsualizar")}>Pré-visualizar</button>
          <button type="button" onClick={() => onMode("lado")}>Lado a lado</button>
          <button type="button" onClick={() => onZoom(Math.max(0.35, Number((zoom - 0.1).toFixed(2))))}>−</button>
          <input type="range" min={0.35} max={1.5} step={0.05} value={zoom} onChange={(event) => onZoom(Number(event.target.value))} />
          <button type="button" onClick={() => onZoom(Math.min(1.5, Number((zoom + 0.1).toFixed(2))))}>+</button>
          <span>{Math.round(zoom * 100)}%</span>
        </div>
      </div>
    </div>
  )
}

function WordFrame({
  layout,
  children,
  canvasRef,
  onScroll,
}: {
  layout: ProposalLayout
  children: ReactNode
  canvasRef: React.RefObject<HTMLDivElement | null>
  onScroll: () => void
}) {
  const widthCm = layout.orientation === "horizontal" ? 29 : 21
  const heightCm = layout.orientation === "horizontal" ? 21 : 29
  const marginCm = layout.margins === "estreita" ? 1.2 : layout.margins === "larga" ? 2.8 : 2
  return (
    <div className="h-full min-h-0 min-w-0 overflow-hidden">
      <div className="grid h-full min-h-0 min-w-0 grid-cols-[0px_minmax(0,1fr)] grid-rows-[0px_minmax(0,1fr)] md:grid-cols-[20px_minmax(0,1fr)] md:grid-rows-[20px_minmax(0,1fr)]">
        <div className="col-start-1 row-start-1 hidden place-items-center overflow-hidden border border-[#d8dde6] bg-[#f3f5f8] text-[10px] md:grid">L</div>
        <div className="relative col-start-2 row-start-1 hidden min-w-0 overflow-hidden border border-[#d8dde6] bg-[#f3f5f8] md:block" data-proposal-ruler="horizontal">
          <div className="absolute inset-y-0 left-0 bg-[#d9dee7]" style={{ width: `${(marginCm / widthCm) * 100}%` }} />
          <div className="absolute inset-y-0 right-0 bg-[#d9dee7]" style={{ width: `${(marginCm / widthCm) * 100}%` }} />
          <div className="relative flex h-full items-end justify-between px-1 text-[9px] text-neutral-500">
            {Array.from({ length: widthCm }, (_, index) => <span key={index}>{index + 1}</span>)}
          </div>
        </div>
        <div className="relative col-start-1 row-start-2 hidden min-h-0 overflow-hidden border border-[#d8dde6] bg-[#f3f5f8] md:block" data-proposal-ruler="vertical">
          <div className="absolute inset-x-0 top-0 bg-[#d9dee7]" style={{ height: `${(marginCm / heightCm) * 100}%` }} />
          <div className="absolute inset-x-0 bottom-0 bg-[#d9dee7]" style={{ height: `${(marginCm / heightCm) * 100}%` }} />
          <div className="flex h-full flex-col justify-between py-1 text-center text-[9px] text-neutral-500">
            {Array.from({ length: heightCm }, (_, index) => <span key={index}>{index + 1}</span>)}
          </div>
        </div>
        <div ref={canvasRef} onScroll={onScroll} className="col-start-2 row-start-2 min-h-0 min-w-0 overflow-auto bg-[#eef0f4] p-6" data-proposal-canvas="">
          <div className="flex min-w-0 justify-center">{children}</div>
        </div>
      </div>
    </div>
  )
}

function Letterhead({ header, marginClass }: { header: WordHeader; marginClass: string }) {
  return (
    <header className={cn("border-b border-neutral-300 pt-6 pb-3", marginClass)}>
      <p className="text-sm font-semibold">{header.companyName || "Empresa"}</p>
      <p className="text-xs text-neutral-600">{header.nipc ? `NIPC ${header.nipc}` : "NIPC por indicar"}</p>
      <h2 className="mt-3 font-serif text-xl">{formatProposalTitle(header.title)}</h2>
      <p className="text-xs text-neutral-600">{[header.tenderReference, header.municipality].filter(Boolean).join(" · ")}</p>
      {header.tenderTitle ? <p className="text-xs text-neutral-600">{header.tenderTitle}</p> : null}
    </header>
  )
}

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-28 flex-col border-r border-[#d8dde6] px-2">
      <div className="flex flex-1 items-start gap-1">{children}</div>
      <p className="mt-1 text-center text-[10px] text-neutral-500">{label}</p>
    </div>
  )
}

function RibbonButton({ label, onClick, disabled }: { label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" disabled={disabled} onClick={onClick} className="rounded px-1.5 py-0.5 text-xs hover:bg-white disabled:opacity-40">
      {label}
    </button>
  )
}

function StyleCard({ label, sample, onClick, tone, active }: { label: string; sample: string; onClick: () => void; tone?: string; active?: boolean }) {
  return (
    <button type="button" onClick={onClick} className={cn("min-w-16 rounded border bg-white px-2 py-1 text-left", active && "border-[#1b4f9c]")}>
      <span className={cn("block text-sm", tone)}>{sample}</span>
      <span className="block text-[10px] text-neutral-500">{label}</span>
    </button>
  )
}

function Menu({ items, onClose }: { items: [string, () => void][]; onClose: () => void }) {
  return (
    <div className="absolute z-20 mt-1 min-w-56 rounded-md border bg-white py-1 shadow-md">
      {items.map(([label, action]) => (
        <button
          key={label}
          type="button"
          className="block w-full px-3 py-1.5 text-left text-sm hover:bg-[#f7f8fa]"
          onClick={() => {
            action()
            onClose()
          }}
        >
          {label}
        </button>
      ))}
    </div>
  )
}

function tableHtml(rows: number, cols: number) {
  const body = Array.from({ length: rows }, () => `<tr>${Array.from({ length: cols }, () => "<td> </td>").join("")}</tr>`).join("")
  return `<table>${body}</table><p></p>`
}

function cssToStyle(css: string): Partial<CSSStyleDeclaration> {
  const style: Record<string, string> = {}
  for (const part of css.split(";")) {
    const [key, value] = part.split(":").map((item) => item.trim())
    if (!key || !value) continue
    const camel = key.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase())
    style[camel] = value
  }
  return style as Partial<CSSStyleDeclaration>
}

export { DEFAULT_LAYOUT }
