"use client"

import Link from "next/link"
import { useEffect, useRef, useState } from "react"
import { Search } from "lucide-react"
import { EmptyState, PageHeader, StatusPill } from "@/components/common"
import { CpvField } from "@/components/cpv-field"
import { FieldSelect } from "@/components/field-select"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { toast } from "sonner"
import { deadlinePhrase, formatDateShort, formatEUR } from "@/lib/format"
import { TENDER_STATUS_LABEL, toneForTender } from "@/lib/labels"
import { tenderPath } from "@/lib/paths"
import {
  DEFAULT_FILTERS,
  habilitacao,
  tenderStatus,
  type TenderFilters,
} from "@/lib/queries"
import { parseCpvList, TENDER_QUERY_KEYS, tenderQueryValues } from "@/lib/list-params"
import { useTenderListUrl, writeManagedQuery } from "@/lib/list-url"
import { ApiError, fetchRemoteTenders, isRemoteEnabled, saveAlertRule } from "@/lib/remote-api"
import { useDelayedFlag } from "@/lib/use-delayed-flag"
import { TableRowsSkeleton, TenderListSkeleton } from "@/components/skeletons/page-skeletons"
import type { Tender } from "@/lib/types"
import {
  CATEGORIES,
  CONTRACT_LABELS,
  PROCEDURE_LABELS,
  SUBCATEGORIES,
} from "@/mock/taxonomy"

const PAGE_SIZE = 25

const numberFormat = new Intl.NumberFormat("pt-PT")

function FitBadge({ tender }: { tender: Tender }) {
  const fit = tender.alvaraFit
  if (!fit) return <span className="text-xs text-muted-foreground">Sem avaliação</span>
  const tone = fit.status === "compativel" ? "success" : fit.status === "em-falta" ? "warning" : "neutral"
  return (
    <span title={fit.detail}>
      <StatusPill tone={tone}>{fit.label}</StatusPill>
    </span>
  )
}

function statusParam(status: string): "open" | "closed" | "all" {
  if (status === "encerrados") return "closed"
  if (status === "todos") return "all"
  return "open"
}

function sortParam(sort: string): "deadline-asc" | "value-desc" | "value-asc" | "published-desc" {
  if (sort === "valor-desc") return "value-desc"
  if (sort === "valor-asc") return "value-asc"
  if (sort === "publicacao") return "published-desc"
  return "deadline-asc"
}

export function TenderList() {
  const remote = isRemoteEnabled()
  const [filters, setFilters] = useState<TenderFilters>(DEFAULT_FILTERS)
  const [qInput, setQInput] = useState(DEFAULT_FILTERS.q)
  const [debouncedQ, setDebouncedQ] = useState(DEFAULT_FILTERS.q)
  const [cpvCodes, setCpvCodes] = useState<string[]>([])
  const [includeSubcodes, setIncludeSubcodes] = useState(true)
  const [locationInput, setLocationInput] = useState("")
  const [location, setLocation] = useState("")
  const [page, setPage] = useState(1)
  const [ready, setReady] = useState(false)
  const pageResetArmed = useRef(false)
  const initialUrl = useTenderListUrl()
  const [rows, setRows] = useState<Tender[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const pending = Boolean(remote) && (!ready || loading)
  const showInitialSkeleton = useDelayedFlag(pending && rows.length === 0 && !error)
  const showRowsSkeleton = useDelayedFlag(loading && rows.length > 0)

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQ(qInput.trim()), 300)
    return () => window.clearTimeout(timer)
  }, [qInput])

  useEffect(() => {
    const timer = window.setTimeout(() => setLocation(locationInput.trim()), 300)
    return () => window.clearTimeout(timer)
  }, [locationInput])

  useEffect(() => {
    if (!initialUrl) return
    setFilters(initialUrl.filters)
    setQInput(initialUrl.filters.q)
    setDebouncedQ(initialUrl.filters.q)
    setCpvCodes(parseCpvList(initialUrl.cpv))
    setIncludeSubcodes(initialUrl.includeSubcodes)
    setLocationInput(initialUrl.location)
    setLocation(initialUrl.location)
    setPage(initialUrl.page)
    setReady(true)
  }, [initialUrl])

  useEffect(() => {
    if (!ready) return
    writeManagedQuery(
      TENDER_QUERY_KEYS,
      tenderQueryValues({ ...filters, q: debouncedQ }, cpvCodes.join(","), page, includeSubcodes, location),
    )
  }, [ready, debouncedQ, cpvCodes, filters, page, includeSubcodes, location])

  useEffect(() => {
    if (!ready) return
    if (!pageResetArmed.current) {
      pageResetArmed.current = true
      return
    }
    setPage(1)
  }, [
    ready,
    debouncedQ,
    [...cpvCodes].sort().join(","),
    includeSubcodes,
    location,
    filters.categoryId,
    filters.subcategoryId,
    filters.contractType,
    filters.procedure,
    filters.minValue,
    filters.maxValue,
    filters.deadlineUntil,
    filters.status,
    filters.sort,
    filters.coveredOnly,
    filters.source,
  ])

  useEffect(() => {
    if (!remote || !ready) return
    let cancelled = false
    setLoading(true)
    const alvara =
      filters.subcategoryId !== "todas"
        ? filters.subcategoryId
        : filters.categoryId !== "todas"
          ? filters.categoryId
          : undefined
    fetchRemoteTenders({
      q: debouncedQ || undefined,
      cpv: cpvCodes.length ? cpvCodes : undefined,
      cpvSub: includeSubcodes ? undefined : "0",
      alvaraCategory: alvara,
      deadlineTo: filters.deadlineUntil || undefined,
      location: location || undefined,
      contractType: filters.contractType !== "todos" ? filters.contractType : undefined,
      procedure: filters.procedure !== "todos" ? filters.procedure : undefined,
      minValue: filters.minValue || undefined,
      maxValue: filters.maxValue || undefined,
      status: statusParam(filters.status),
      sort: sortParam(filters.sort),
      compatibleOnly: filters.coveredOnly || undefined,
      source: filters.source !== "todas" ? filters.source : undefined,
      limit: PAGE_SIZE,
      offset: (page - 1) * PAGE_SIZE,
    })
      .then((result) => {
        if (cancelled) return
        setRows(result.data)
        setTotal(result.total)
        setError("")
      })
      .catch((caught: unknown) => {
        if (cancelled) return
        setRows([])
        setTotal(0)
        setError(caught instanceof Error ? caught.message : "Não foi possível carregar os concursos.")
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [remote, ready, debouncedQ, cpvCodes, includeSubcodes, location, filters, page])

  function patch(partial: Partial<TenderFilters>) {
    setFilters((current) => {
      const next = { ...current, ...partial }
      if (partial.categoryId && partial.categoryId !== current.categoryId) {
        next.subcategoryId = "todas"
      }
      return next
    })
  }

  if (remote && pending && rows.length === 0 && !error) {
    return showInitialSkeleton ? <TenderListSkeleton /> : null
  }

  if (!remote) {
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
        <PageHeader
          eyebrow="Base de concursos"
          title="Concursos"
          description="Esta página lê os anúncios na base Postgres."
        />
        <EmptyState
          title="É necessária a API"
          description="Defina NEXT_PUBLIC_API_URL no build para consultar os anúncios importados de dados.gov.pt."
        />
      </div>
    )
  }

  const subcategories =
    filters.categoryId === "todas"
      ? SUBCATEGORIES
      : SUBCATEGORIES.filter((item) => item.categoryId === filters.categoryId)
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const shown = rows.length

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <PageHeader
        eyebrow="Base de concursos"
        title="Concursos"
        description="Anúncios públicos importados de dados.gov.pt. A pesquisa e os filtros correm na API."
      />

      <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={qInput}
            onChange={(event) => setQInput(event.target.value)}
            placeholder="Objeto, entidade, NIF, anúncio ou CPV"
            className="h-9 pl-8"
            aria-label="Pesquisar concursos"
          />
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <CpvField
            value={cpvCodes}
            onChange={setCpvCodes}
            includeSubcodes={includeSubcodes}
            onIncludeSubcodesChange={setIncludeSubcodes}
          />
          <FieldSelect
            label="Categoria de alvará"
            value={filters.categoryId}
            onChange={(categoryId) => patch({ categoryId })}
            options={[
              { value: "todas", label: "Todas as categorias" },
              ...CATEGORIES.map((item) => ({
                value: item.id,
                label: `${item.ordinal} — ${item.name}`,
              })),
            ]}
          />
          <FieldSelect
            label="Subcategoria"
            value={filters.subcategoryId}
            onChange={(subcategoryId) => patch({ subcategoryId })}
            options={[
              { value: "todas", label: "Todas as subcategorias" },
              ...subcategories.map((item) => ({
                value: item.id,
                label: `${item.ordinal} ${item.name}`,
              })),
            ]}
          />
          <FieldSelect
            label="Tipo de contrato"
            value={filters.contractType}
            onChange={(contractType) => patch({ contractType })}
            options={[
              { value: "todos", label: "Todos os tipos" },
              ...Object.entries(CONTRACT_LABELS).map(([value, label]) => ({ value, label })),
            ]}
          />
          <ValueField
            label="Valor mínimo (€)"
            value={filters.minValue}
            onChange={(minValue) => patch({ minValue })}
          />
          <ValueField
            label="Valor máximo (€)"
            value={filters.maxValue}
            onChange={(maxValue) => patch({ maxValue })}
          />
          <div className="flex flex-col gap-1.5">
            <Label className="text-xs font-medium text-muted-foreground">Local</Label>
            <Input
              value={locationInput}
              onChange={(event) => setLocationInput(event.target.value)}
              placeholder="Concelho, entidade ou texto do anúncio"
              className="h-8"
              aria-label="Filtrar concursos por local"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label className="text-xs font-medium text-muted-foreground">Prazo até</Label>
            <Input
              type="date"
              value={filters.deadlineUntil}
              onChange={(event) => patch({ deadlineUntil: event.target.value })}
              className="h-8"
            />
          </div>
          <FieldSelect
            label="Procedimento"
            value={filters.procedure}
            onChange={(procedure) => patch({ procedure })}
            options={[
              { value: "todos", label: "Todos os procedimentos" },
              ...Object.entries(PROCEDURE_LABELS).map(([value, label]) => ({ value, label })),
            ]}
          />
          <FieldSelect
            label="Estado"
            value={filters.status === "a-encerrar" ? "abertos" : filters.status}
            onChange={(status) => patch({ status })}
            options={[
              { value: "abertos", label: "Em aberto" },
              { value: "encerrados", label: "Encerrados" },
              { value: "todos", label: "Todos" },
            ]}
          />
          <label className="flex items-center gap-2 self-end pb-1 text-sm">
            <input
              type="checkbox"
              checked={filters.coveredOnly}
              onChange={(event) => patch({ coveredOnly: event.target.checked })}
            />
            Apenas compatíveis com o meu alvará
          </label>
          <FieldSelect
            label="Fonte"
            value={filters.source}
            onChange={(source) => patch({ source })}
            options={[
              { value: "todas", label: "Todas as fontes" },
              { value: "dre", label: "Diário da República" },
              { value: "dados-gov", label: "dados.gov / BASE" },
            ]}
          />
          <FieldSelect
            label="Ordenar"
            value={filters.sort}
            onChange={(sort) => patch({ sort })}
            options={[
              { value: "prazo", label: "Prazo mais próximo" },
              { value: "valor-desc", label: "Maior valor" },
              { value: "valor-asc", label: "Menor valor" },
              { value: "publicacao", label: "Publicação mais recente" },
            ]}
          />
        </div>
        <AlertFromFilters
          active={filtersAreActive(filters, debouncedQ, cpvCodes, location)}
          payload={alertPayload(filters, debouncedQ, cpvCodes, includeSubcodes, location)}
        />
        <div className="mt-4 flex items-center justify-end gap-3 border-t pt-3 text-sm text-muted-foreground">
          <div className="flex items-center gap-3">
            <span>
              {loading ? <span className="skeleton-block inline-block h-3 w-16" aria-hidden="true" /> : `${numberFormat.format(shown)} de ${numberFormat.format(total)}`}
            </span>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setFilters(DEFAULT_FILTERS)
                setQInput("")
                setDebouncedQ("")
                setCpvCodes([])
                setIncludeSubcodes(true)
                setLocationInput("")
                setLocation("")
                setPage(1)
              }}
            >
              Limpar filtros
            </Button>
          </div>
        </div>
      </section>

      {error ? (
        <EmptyState title="Não foi possível listar os concursos" description={error} />
      ) : rows.length === 0 && !loading ? (
        <EmptyState
          title="Nenhum concurso com estes filtros"
          description="Alargue o prazo, o valor ou o texto da pesquisa."
        />
      ) : showRowsSkeleton ? (
        <TableRowsSkeleton />
      ) : (
        <>
          <div className="hidden md:block">
            <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Procedimento</TableHead>
                    <TableHead>Distrito</TableHead>
                    <TableHead>Alvará</TableHead>
                    <TableHead>Adequação</TableHead>
                    <TableHead className="text-right">Preço base</TableHead>
                    <TableHead>Prazo</TableHead>
                    <TableHead>Estado</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((tender) => {
                    const status = tenderStatus(tender)
                    return (
                      <TableRow key={tender.id}>
                        <TableCell className="max-w-sm whitespace-normal">
                          <Link href={tenderPath(tender.id)} className="font-medium underline-offset-4 hover:underline">
                            {tender.title}
                          </Link>
                          <span className="mt-0.5 block text-xs text-muted-foreground">
                            {tender.entity}
                            {tender.reference ? ` · ${tender.reference}` : ""}
                          </span>
                          {isDrTender(tender) ? (
                            <span className="mt-1 inline-flex rounded-full bg-[#eff6ff] px-2 py-0.5 text-[11px] font-medium text-[#1d4ed8]">Diário da República</span>
                          ) : null}
                        </TableCell>
                        <TableCell>{tender.distrito || "—"}</TableCell>
                        <TableCell className="whitespace-normal">
                          {tender.subcategoryId ? habilitacao(tender.subcategoryId, tender.alvaraClass || 1).short : "Não indicado"}
                        </TableCell>
                        <TableCell className="whitespace-normal">
                          <FitBadge tender={tender} />
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {tender.estimatedValue ? formatEUR(tender.estimatedValue) : "—"}
                        </TableCell>
                        <TableCell>
                          <span className="block">{formatDateShort(tender.deadline)}</span>
                          {tender.deadline ? (
                            <span className="text-xs text-muted-foreground">{deadlinePhrase(tender.deadline)}</span>
                          ) : null}
                        </TableCell>
                        <TableCell>
                          <StatusPill tone={toneForTender(status)}>{TENDER_STATUS_LABEL[status]}</StatusPill>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>
          </div>
          <div className="flex flex-col gap-3 md:hidden">
            {rows.map((tender) => {
              const status = tenderStatus(tender)
              return (
                <Link
                  key={tender.id}
                  href={tenderPath(tender.id)}
                  className="rounded-xl bg-card p-4 ring-1 ring-foreground/10"
                >
                  <span className="flex items-start justify-between gap-2">
                    <span className="font-medium">{tender.title}</span>
                    <StatusPill tone={toneForTender(status)}>{TENDER_STATUS_LABEL[status]}</StatusPill>
                  </span>
                  <span className="mt-2 block"><FitBadge tender={tender} /></span>
                  <span className="mt-1 block text-xs text-muted-foreground">
                    {tender.entity}
                    {tender.distrito ? ` · ${tender.distrito}` : ""}
                  </span>
                  {isDrTender(tender) ? (
                    <span className="mt-2 inline-flex rounded-full bg-[#eff6ff] px-2 py-0.5 text-[11px] font-medium text-[#1d4ed8]">Diário da República</span>
                  ) : null}
                  <span className="mt-3 block text-right text-sm">
                    <span className="block font-medium tabular-nums">
                      {tender.estimatedValue ? formatEUR(tender.estimatedValue) : "—"}
                    </span>
                    <span className="text-xs text-muted-foreground">{formatDateShort(tender.deadline)}</span>
                  </span>
                </Link>
              )
            })}
          </div>
          <div className="flex items-center justify-between gap-3 text-sm">
            <Button variant="outline" size="sm" disabled={page <= 1 || loading} onClick={() => setPage((current) => current - 1)}>
              Anterior
            </Button>
            <span className="text-muted-foreground">
              Página {page} de {pageCount}
            </span>
            <Button
              variant="outline"
              size="sm"
              disabled={page >= pageCount || loading}
              onClick={() => setPage((current) => current + 1)}
            >
              Seguinte
            </Button>
          </div>
        </>
      )}
    </div>
  )
}

function ValueField({
  label,
  value,
  onChange,
}: {
  label: string
  value: string
  onChange: (value: string) => void
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label className="text-xs font-medium text-muted-foreground">{label}</Label>
      <Input
        inputMode="numeric"
        value={value}
        onChange={(event) => onChange(event.target.value.replace(/[^\d]/g, ""))}
        placeholder="Sem limite"
        className="h-8"
      />
    </div>
  )
}

function cpvAlertPrefix(code: string, includeSubcodes: boolean) {
  const compact = code.trim().replace(/\s+/g, "")
  const withCheck = compact.match(/^(\d{8})-(\d)$/)
  let digits = withCheck ? withCheck[1] : compact.replace(/\D/g, "")
  if (digits.length < 2) return null
  if (digits.length > 8) digits = digits.slice(0, 8)
  if (!includeSubcodes) return digits.length >= 2 ? digits : null
  if (digits.length === 8) {
    const significant = digits.replace(/0+$/, "")
    digits = significant.length >= 2 ? significant : digits.slice(0, 2)
  }
  return digits
}

function filtersAreActive(filters: TenderFilters, q: string, cpvCodes: string[], location: string) {
  return Boolean(
    q ||
      cpvCodes.length > 0 ||
      location ||
      filters.categoryId !== "todas" ||
      filters.subcategoryId !== "todas" ||
      filters.contractType !== "todos" ||
      filters.procedure !== "todos" ||
      filters.minValue ||
      filters.maxValue ||
      filters.deadlineUntil ||
      filters.status !== DEFAULT_FILTERS.status ||
      filters.coveredOnly ||
      filters.source !== DEFAULT_FILTERS.source,
  )
}

function isDrTender(tender: { source?: string | null; sourceUrl?: string | null }) {
  return tender.source === "dre" || Boolean(tender.sourceUrl?.includes("diariodarepublica.pt"))
}

function alertPayload(
  filters: TenderFilters,
  q: string,
  cpvCodes: string[],
  includeSubcodes: boolean,
  location: string,
) {
  const status = filters.status === "encerrados" ? "closed" : filters.status === "todos" ? "all" : "open"
  return {
    keywords: q,
    cpvPrefixes: cpvCodes.map((code) => cpvAlertPrefix(code, includeSubcodes)).filter((code): code is string => Boolean(code)),
    minValue: filters.minValue ? Number(filters.minValue) : null,
    maxValue: filters.maxValue ? Number(filters.maxValue) : null,
    location,
    contractType: filters.contractType !== "todos" ? filters.contractType : null,
    procedure: filters.procedure !== "todos" ? filters.procedure : null,
    tenderStatus: status as "open" | "closed" | "all",
    deadlineTo: filters.deadlineUntil || null,
    alvaraCategory:
      filters.subcategoryId !== "todas" ? filters.subcategoryId : filters.categoryId !== "todas" ? filters.categoryId : null,
  }
}

function AlertFromFilters({
  active,
  payload,
}: {
  active: boolean
  payload: ReturnType<typeof alertPayload>
}) {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState("")
  const [pending, setPending] = useState(false)
  if (!active) return null
  return (
    <div className="mt-4 border-t pt-3">
      {!open ? (
        <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
          Criar alerta com estes filtros
        </Button>
      ) : (
        <form
          className="flex flex-col gap-2 sm:flex-row sm:items-end"
          onSubmit={(event) => {
            event.preventDefault()
            if (name.trim().length < 2) {
              toast.error("Dê um nome ao alerta.")
              return
            }
            setPending(true)
            saveAlertRule({
              name: name.trim(),
              keywords: payload.keywords,
              cpvPrefixes: payload.cpvPrefixes,
              minValue: payload.minValue,
              maxValue: payload.maxValue,
              notifyWhatsapp: true,
              active: true,
              location: payload.location,
              contractType: payload.contractType,
              procedure: payload.procedure,
              tenderStatus: payload.tenderStatus,
              deadlineTo: payload.deadlineTo,
              alvaraCategory: payload.alvaraCategory,
            })
              .then(() => {
                toast.success("Alerta criado com estes filtros.")
                setOpen(false)
                setName("")
              })
              .catch((caught: unknown) => {
                toast.error(caught instanceof ApiError ? caught.message : "Não foi possível criar o alerta.")
              })
              .finally(() => setPending(false))
          }}
        >
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <Label className="text-xs font-medium text-muted-foreground">Nome do alerta</Label>
            <Input value={name} onChange={(event) => setName(event.target.value)} className="h-9" placeholder="Ex.: Escolas em Braga" />
          </div>
          <Button type="submit" disabled={pending}>
            Guardar alerta
          </Button>
          <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
            Cancelar
          </Button>
        </form>
      )}
    </div>
  )
}
