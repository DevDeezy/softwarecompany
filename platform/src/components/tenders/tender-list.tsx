"use client"

import Link from "next/link"
import { useEffect, useMemo, useState } from "react"
import { Search } from "lucide-react"
import { EmptyState, PageHeader, StatusPill } from "@/components/common"
import { FieldSelect } from "@/components/field-select"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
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
import {
  coverageFor,
  DEFAULT_FILTERS,
  filterTenders,
  habilitacao,
  tenderStatus,
  type TenderFilters,
} from "@/lib/queries"
import {
  CATEGORIES,
  CONTRACT_LABELS,
  DISTRITOS,
  PROCEDURE_LABELS,
  SUBCATEGORIES,
} from "@/mock/taxonomy"
import { tenders } from "@/mock/tenders"
import { fetchRemoteTenders, isRemoteEnabled } from "@/lib/remote-api"
import type { Tender } from "@/lib/types"

export function TenderList() {
  const [filters, setFilters] = useState<TenderFilters>(DEFAULT_FILTERS)
  const remote = isRemoteEnabled()
  const [remoteResults, setRemoteResults] = useState<Tender[] | null>(null)
  const localResults = useMemo(() => filterTenders(filters), [filters])

  useEffect(() => {
    if (!remote) return
    let cancelled = false
    fetchRemoteTenders({
      q: filters.q || undefined,
      region: filters.distrito !== "todos" ? filters.distrito : undefined,
      alvaraCategory: filters.categoryId !== "todas" ? filters.categoryId : undefined,
      deadlineTo: filters.deadlineUntil || undefined,
    })
      .then((rows) => {
        if (!cancelled) setRemoteResults(rows)
      })
      .catch(() => {
        if (!cancelled) setRemoteResults([])
      })
    return () => {
      cancelled = true
    }
  }, [remote, filters.q, filters.distrito, filters.categoryId, filters.deadlineUntil])

  const results = remote && remoteResults ? remoteResults : localResults

  function patch(partial: Partial<TenderFilters>) {
    setFilters((current) => {
      const next = { ...current, ...partial }
      if (partial.categoryId && partial.categoryId !== current.categoryId) {
        next.subcategoryId = "todas"
      }
      return next
    })
  }

  const subcategories =
    filters.categoryId === "todas"
      ? SUBCATEGORIES
      : SUBCATEGORIES.filter((item) => item.categoryId === filters.categoryId)

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <PageHeader
        eyebrow="Base de concursos"
        title="Concursos"
        description="Pesquisa simulada sobre anúncios de obras. Os filtros correm neste browser, sem serviço de pesquisa."
      />

      <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={filters.q}
            onChange={(event) => patch({ q: event.target.value })}
            placeholder="Objeto, entidade, anúncio, CPV ou concelho"
            className="h-9 pl-8"
            aria-label="Pesquisar concursos"
          />
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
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
              ...Object.entries(CONTRACT_LABELS).map(([value, label]) => ({
                value,
                label,
              })),
            ]}
          />
          <FieldSelect
            label="Classe mínima exigida"
            value={filters.minClass}
            onChange={(minClass) => patch({ minClass })}
            options={[
              { value: "todas", label: "Qualquer classe" },
              ...Array.from({ length: 9 }, (_, index) => ({
                value: String(index + 1),
                label: `Classe ${index + 1} ou superior`,
              })),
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
            <Label className="text-xs font-medium text-muted-foreground">
              Prazo até
            </Label>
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
              ...Object.entries(PROCEDURE_LABELS).map(([value, label]) => ({
                value,
                label,
              })),
            ]}
          />
          <FieldSelect
            label="Estado"
            value={filters.status}
            onChange={(status) => patch({ status })}
            options={[
              { value: "abertos", label: "Em aberto" },
              { value: "a-encerrar", label: "A encerrar (7 dias)" },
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
          <label className="flex items-center gap-2 text-sm">
            <Switch
              checked={filters.coveredOnly}
              onCheckedChange={(checked) => patch({ coveredOnly: checked })}
            />
            Só concursos cobertos pelo nosso alvará
          </label>
          <div className="flex items-center gap-3 text-sm text-muted-foreground">
            <span>
              {results.length} de {tenders.length}
            </span>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setFilters(DEFAULT_FILTERS)}
            >
              Limpar filtros
            </Button>
          </div>
        </div>
      </section>

      {results.length === 0 ? (
        <EmptyState
          title="Nenhum concurso com estes filtros"
          description="Alargue o distrito, a classe ou o prazo. A base de demonstração tem 14 procedimentos."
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
                    <TableHead>Alvará exigido</TableHead>
                    <TableHead className="text-right">Preço base</TableHead>
                    <TableHead>Prazo</TableHead>
                    <TableHead>Estado</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {results.map((tender) => {
                    const status = tenderStatus(tender)
                    const licence = habilitacao(tender.subcategoryId, tender.alvaraClass)
                    const cover = coverageFor(tender)
                    return (
                      <TableRow key={tender.id}>
                        <TableCell className="max-w-sm whitespace-normal">
                          <Link
                            href={`/concursos/${tender.id}`}
                            className="font-medium underline-offset-4 hover:underline"
                          >
                            {tender.title}
                          </Link>
                          <span className="mt-0.5 block text-xs text-muted-foreground">
                            {tender.entity} · {tender.reference}
                          </span>
                        </TableCell>
                        <TableCell>{tender.distrito}</TableCell>
                        <TableCell className="whitespace-normal">
                          <span className="block">{licence.short}</span>
                          <span className="text-xs text-muted-foreground">
                            {cover.ok ? "Coberto" : "Fora do alvará"}
                          </span>
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {formatEUR(tender.estimatedValue)}
                        </TableCell>
                        <TableCell>
                          <span className="block">{formatDateShort(tender.deadline)}</span>
                          <span className="text-xs text-muted-foreground">
                            {deadlinePhrase(tender.deadline)}
                          </span>
                        </TableCell>
                        <TableCell>
                          <StatusPill tone={toneForTender(status)}>
                            {TENDER_STATUS_LABEL[status]}
                          </StatusPill>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>
          </div>
          <div className="flex flex-col gap-3 md:hidden">
            {results.map((tender) => {
              const status = tenderStatus(tender)
              const licence = habilitacao(tender.subcategoryId, tender.alvaraClass)
              return (
                <Link
                  key={tender.id}
                  href={`/concursos/${tender.id}`}
                  className="rounded-xl bg-card p-4 ring-1 ring-foreground/10"
                >
                  <span className="flex items-start justify-between gap-2">
                    <span className="font-medium">{tender.title}</span>
                    <StatusPill tone={toneForTender(status)}>
                      {TENDER_STATUS_LABEL[status]}
                    </StatusPill>
                  </span>
                  <span className="mt-1 block text-xs text-muted-foreground">
                    {tender.entity} · {tender.distrito}
                  </span>
                  <span className="mt-3 flex items-end justify-between text-sm">
                    <span>{licence.short}</span>
                    <span className="text-right">
                      <span className="block font-medium tabular-nums">
                        {formatEUR(tender.estimatedValue)}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {formatDateShort(tender.deadline)}
                      </span>
                    </span>
                  </span>
                </Link>
              )
            })}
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
