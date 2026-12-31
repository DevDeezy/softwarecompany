"use client"

import { useEffect, useId, useMemo, useState } from "react"
import { ChevronRight, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Switch } from "@/components/ui/switch"
import { withBasePath } from "@/lib/base-path"
import {
  buildCpvTree,
  compactSelection,
  cpvCheckState,
  toggleCpv,
  type CpvCatalog,
  type CpvCheck,
  type CpvNode,
} from "@/lib/cpv-selection"

export { buildCpvTree }

let catalogPromise: Promise<CpvCatalog> | null = null

function fold(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
}

function loadCatalog() {
  catalogPromise ??= fetch(withBasePath("/cpv-2008-pt.json"))
    .then((response) => {
      if (!response.ok) throw new Error("Não foi possível carregar o vocabulário CPV.")
      return response.json() as Promise<[string, string, number][]>
    })
    .then(buildCpvTree)
  return catalogPromise
}

export function CpvField({
  value,
  onChange,
  includeSubcodes = true,
  onIncludeSubcodesChange,
}: {
  value: string[]
  onChange: (value: string[]) => void
  includeSubcodes?: boolean
  onIncludeSubcodesChange?: (value: boolean) => void
}) {
  const listId = useId()
  const toggleId = useId()
  const [open, setOpen] = useState(false)
  const [catalog, setCatalog] = useState<CpvCatalog | null>(null)
  const [error, setError] = useState("")
  const [query, setQuery] = useState("")
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set())
  const selected = useMemo(() => new Set(value), [value])

  useEffect(() => {
    if (!open && value.length === 0) return
    let cancelled = false
    loadCatalog()
      .then((loaded) => {
        if (!cancelled) setCatalog(loaded)
      })
      .catch((caught: unknown) => {
        if (!cancelled) setError(caught instanceof Error ? caught.message : "Vocabulário CPV indisponível.")
      })
    return () => {
      cancelled = true
    }
  }, [open, value.length])

  useEffect(() => {
    if (!catalog || !includeSubcodes) return
    const next = compactSelection(catalog, value)
    if (next.length === value.length && next.every((code, index) => code === value[index])) return
    onChange(next)
  }, [catalog, includeSubcodes, onChange, value])

  const needle = query.trim()
  const matches = useMemo(() => {
    if (!catalog || needle.length < 2) return []
    const folded = fold(needle)
    const digits = needle.replace(/\D/g, "")
    return catalog.flat
      .filter((node) => {
        if (digits.length >= 2 && node.stem.startsWith(digits)) return true
        return fold(node.label).includes(folded)
      })
      .slice(0, 80)
  }, [catalog, needle])

  function toggle(code: string) {
    if (!catalog) return
    onChange(toggleCpv(catalog, value, code, includeSubcodes))
  }

  function toggleExpanded(code: string) {
    setExpanded((current) => {
      const next = new Set(current)
      if (next.has(code)) next.delete(code)
      else next.add(code)
      return next
    })
  }

  function setIncludeSubcodes(next: boolean) {
    onIncludeSubcodesChange?.(next)
  }

  return (
    <div className="flex flex-col gap-1.5">
      <Label className="text-xs font-medium text-muted-foreground">CPV 2008</Label>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          render={
            <Button
              type="button"
              variant="outline"
              className="h-8 justify-between px-2.5 font-normal"
              aria-label="Escolher códigos CPV"
            />
          }
        >
          <span className="truncate">
            {value.length === 0 ? "Todos os códigos" : `${value.length} selecionado${value.length === 1 ? "" : "s"}`}
          </span>
          <ChevronRight className="size-3.5 rotate-90 text-muted-foreground" />
        </PopoverTrigger>
        <PopoverContent align="start" className="w-[min(36rem,calc(100vw-2rem))] gap-2 p-3">
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Código ou descrição, ex. 45 ou estradas"
            aria-label="Pesquisar CPV"
            autoComplete="off"
            className="h-8"
          />
          <div className="flex items-center justify-between gap-3 rounded-md bg-muted/60 px-2 py-1.5">
            <Label htmlFor={toggleId} className="text-sm font-medium">
              Incluir subcódigos
            </Label>
            <Switch
              id={toggleId}
              checked={includeSubcodes}
              onCheckedChange={(checked) => setIncludeSubcodes(checked === true)}
              aria-label="Incluir subcódigos"
            />
          </div>
          {error ? <p className="text-xs text-destructive">{error}</p> : null}
          {!catalog && !error ? (
            <div aria-busy="true" className="flex flex-col gap-2 py-1">
              <span className="sr-only">A carregar…</span>
              <div className="skeleton-block h-3 w-full" />
              <div className="skeleton-block h-3 w-5/6" />
              <div className="skeleton-block h-3 w-2/3" />
            </div>
          ) : null}
          <div id={listId} className="max-h-80 overflow-auto" role="tree">
            {needle.length >= 2
              ? matches.map((node) => (
                  <CpvRow
                    key={node.code}
                    node={node}
                    depth={0}
                    state={cpvCheckState(node, selected, includeSubcodes)}
                    expanded={expanded}
                    searching
                    onToggle={toggle}
                    onExpand={toggleExpanded}
                  />
                ))
              : catalog?.roots.map((node) => (
                  <CpvBranch
                    key={node.code}
                    node={node}
                    depth={0}
                    selected={selected}
                    includeSubcodes={includeSubcodes}
                    expanded={expanded}
                    onToggle={toggle}
                    onExpand={toggleExpanded}
                  />
                ))}
            {needle.length >= 2 && catalog && matches.length === 0 ? (
              <p className="px-1 py-2 text-xs text-muted-foreground">Nenhum código corresponde.</p>
            ) : null}
            {needle.length >= 2 && matches.length === 80 ? (
              <p className="px-1 py-2 text-xs text-muted-foreground">Mostram-se os primeiros 80 resultados. Afine a pesquisa.</p>
            ) : null}
          </div>
          {value.length > 0 ? (
            <Button type="button" variant="ghost" size="sm" className="self-start" onClick={() => onChange([])}>
              Limpar seleção
            </Button>
          ) : null}
        </PopoverContent>
      </Popover>
      {value.length > 0 ? (
        <ul className="flex flex-wrap gap-1">
          {value.map((code) => {
            const node = catalog?.byCode.get(code)
            const subtree = Boolean(includeSubcodes && node && node.children.length > 0)
            return (
              <li key={code}>
                <button
                  type="button"
                  className="inline-flex max-w-full items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-left text-xs"
                  onClick={() => toggle(code)}
                >
                  <span className="truncate">
                    <span className="font-medium">{code}</span>
                    {subtree ? " (+subcódigos)" : node ? ` ${node.label}` : ""}
                  </span>
                  <X className="size-3 shrink-0" />
                </button>
              </li>
            )
          })}
        </ul>
      ) : null}
    </div>
  )
}

function CpvBranch({
  node,
  depth,
  selected,
  includeSubcodes,
  expanded,
  onToggle,
  onExpand,
}: {
  node: CpvNode
  depth: number
  selected: Set<string>
  includeSubcodes: boolean
  expanded: Set<string>
  onToggle: (code: string) => void
  onExpand: (code: string) => void
}) {
  const isOpen = expanded.has(node.code)
  return (
    <>
      <CpvRow
        node={node}
        depth={depth}
        state={cpvCheckState(node, selected, includeSubcodes)}
        expanded={expanded}
        onToggle={onToggle}
        onExpand={onExpand}
      />
      {isOpen
        ? node.children.map((child) => (
            <CpvBranch
              key={child.code}
              node={child}
              depth={depth + 1}
              selected={selected}
              includeSubcodes={includeSubcodes}
              expanded={expanded}
              onToggle={onToggle}
              onExpand={onExpand}
            />
          ))
        : null}
    </>
  )
}

function CpvRow({
  node,
  depth,
  state,
  expanded,
  searching,
  onToggle,
  onExpand,
}: {
  node: CpvNode
  depth: number
  state: CpvCheck
  expanded: Set<string>
  searching?: boolean
  onToggle: (code: string) => void
  onExpand: (code: string) => void
}) {
  const hasChildren = !searching && node.children.length > 0
  return (
    <div
      className="flex items-start gap-1 rounded-md py-0.5 hover:bg-muted"
      style={{ paddingLeft: depth * 12 }}
      role="treeitem"
      aria-expanded={hasChildren ? expanded.has(node.code) : undefined}
      aria-selected={state === "on"}
    >
      {hasChildren ? (
        <button
          type="button"
          className="mt-0.5 rounded p-0.5"
          aria-label={expanded.has(node.code) ? "Fechar" : "Abrir"}
          onClick={() => onExpand(node.code)}
        >
          <ChevronRight className={`size-3.5 transition-transform ${expanded.has(node.code) ? "rotate-90" : ""}`} />
        </button>
      ) : (
        <span className="w-4 shrink-0" />
      )}
      <label className="flex min-w-0 flex-1 items-start gap-2 text-sm">
        <input
          type="checkbox"
          className="mt-1"
          checked={state === "on"}
          ref={(element) => {
            if (element) element.indeterminate = state === "mixed"
          }}
          aria-checked={state === "mixed" ? "mixed" : state === "on"}
          onChange={() => onToggle(node.code)}
        />
        <span className="min-w-0">
          <span className="font-medium tabular-nums">{node.code}</span>{" "}
          <span className="text-muted-foreground">{node.label}</span>
        </span>
      </label>
    </div>
  )
}
