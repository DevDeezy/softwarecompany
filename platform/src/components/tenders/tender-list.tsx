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
import { deadlinePhrase, formatDateShort, formatEUR } from "@/lib/format"
import { TENDER_STATUS_LABEL, toneForTender } from "@/lib/labels"
import { tenderPath } from "@/lib/paths"
import {
  DEFAULT_FILTERS,
  habilitacao,
  tenderStatus,
  type TenderFilters,
} from "@/lib/queries"
import { useListUrl, usePublishListUrl } from "@/lib/list-url"
import { fetchRemoteTenders, isRemoteEnabled } from "@/lib/remote-api"
import type { Tender } from "@/lib/types"
import {
  CATEGORIES,
  CONTRACT_LABELS,
  DISTRITOS,
  PROCEDURE_LABELS,
  SUBCATEGORIES,
} from "@/mock/taxonomy"

const PAGE_SIZE = 25

const numberFormat = new Intl.NumberFormat("pt-PT")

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
  const [cpvInput, setCpvInput] = useState("")
  const [debouncedCpv, setDebouncedCpv] = useState("")
  const [page, setPage] = useState(1)
  const [ready, setReady] = useState(false)
  const pageResetArmed = useRef(false)
  const initialUrl = useListUrl()
  const [rows, setRows] = useState<Tender[]>([])
  const [total, setTotal] = useState(0)
  const [hasDistricts, setHasDistricts] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQ(qInput.trim()), 300)
    return () => window.clearTimeout(timer)
  }, [qInput])

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedCpv(cpvInput.trim()), 300)
    return () => window.clearTimeout(timer)
  }, [cpvInput])

  useEffect(() => {
    if (!initialUrl) return
    setCpvInput(initialUrl.cpv)
    setDebouncedCpv(initialUrl.cpv)
    setPage(initialUrl.page)
    setReady(true)
  }, [initialUrl])

  usePublishListUrl(debouncedCpv, page, ready)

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
    debouncedCpv,
    filters.distrito,
    filters.categoryId,
    filters.subcategoryId,
    filters.contractType,
    filters.procedure,
    filters.minValue,
    filters.maxValue,
    filters.deadlineUntil,
    filters.status,
    filters.sort,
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
      cpv: debouncedCpv || undefined,
      region: hasDistricts && filters.distrito !== "todos" ? filters.distrito : undefined,
      alvaraCategory: alvara,
      deadlineTo: filters.deadlineUntil || undefined,
      contractType: filters.contractType !== "todos" ? filters.contractType : undefined,
      procedure: filters.procedure !== "todos" ? filters.procedure : undefined,
      minValue: filters.minValue || undefined,
      maxValue: filters.maxValue || undefined,
      status: statusParam(filters.status),
      sort: sortParam(filters.sort),
      limit: PAGE_SIZE,
      offset: (page - 1) * PAGE_SIZE,
    })
      .then((result) => {
        if (cancelled) return
        setRows(result.data)
        setTotal(result.total)
        setHasDistricts(result.hasDistricts)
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
  }, [remote, ready, debouncedQ, debouncedCpv, filters, page, hasDistricts])

  function patch(partial: Partial<TenderFilters>) {
    setFilters((current) => {
      const next = { ...current, ...partial }
      if (partial.categoryId && partial.categoryId !== current.categoryId) {
        next.subcategoryId = "todas"
      }
      return next
    })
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
          <CpvField value={cpvInput} onChange={setCpvInput} />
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
            label="Distrito"
            value={filters.distrito}
            onChange={(distrito) => patch({ distrito })}
            disabled={!hasDistricts}
            hint={hasDistricts ? undefined : "Os anúncios BASE não trazem distrito."}
            options={[
              { value: "todos", label: "Todos os distritos" },
              ...DISTRITOS.map((distrito) => ({ value: distrito, label: distrito })),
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
          <FieldSelect
            label="Classe mínima exigida"
            value="todas"
            onChange={() => undefined}
            disabled
            hint="A BASE não publica a classe de alvará."
            options={[{ value: "todas", label: "Indisponível" }]}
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
            hint="O estado «a encerrar em 7 dias» não está na API."
            options={[
              { value: "abertos", label: "Em aberto" },
              { value: "encerrados", label: "Encerrados" },
              { value: "todos", label: "Todos" },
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
        <div className="mt-4 flex flex-col gap-3 border-t pt-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-muted-foreground">
            O filtro «só cobertos pelo nosso alvará» fica de fora: a classe exigida não vem na BASE.
          </p>
          <div className="flex items-center gap-3 text-sm text-muted-foreground">
            <span>
              {loading ? "A carregar…" : `${numberFormat.format(shown)} de ${numberFormat.format(total)}`}
            </span>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setFilters(DEFAULT_FILTERS)
                setQInput("")
                setDebouncedQ("")
                setCpvInput("")
                setDebouncedCpv("")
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
                        </TableCell>
                        <TableCell>{tender.distrito || "—"}</TableCell>
                        <TableCell className="whitespace-normal">
                          {tender.subcategoryId ? habilitacao(tender.subcategoryId, tender.alvaraClass || 1).short : "Não indicado"}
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
                  <span className="mt-1 block text-xs text-muted-foreground">
                    {tender.entity}
                    {tender.distrito ? ` · ${tender.distrito}` : ""}
                  </span>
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
