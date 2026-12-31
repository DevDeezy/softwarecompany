"use client"

import Link from "next/link"
import { useEffect, useRef, useState } from "react"
import { ExternalLink, Search } from "lucide-react"
import { EmptyState, PageHeader } from "@/components/common"
import { CpvField } from "@/components/cpv-field"
import { FieldSelect } from "@/components/field-select"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { formatDateShort, formatEUR } from "@/lib/format"
import { baseContractUrl, contractPath } from "@/lib/paths"
import { CONTRACT_QUERY_KEYS, contractQueryValues, parseCpvList } from "@/lib/list-params"
import { useContractListUrl, writeManagedQuery } from "@/lib/list-url"
import { fetchRemoteContracts, isRemoteEnabled, type RemoteContract } from "@/lib/remote-api"
import { useDelayedFlag } from "@/lib/use-delayed-flag"
import { ContractListSkeleton, ListRowsSkeleton } from "@/components/skeletons/page-skeletons"
import { CONTRACT_LABELS } from "@/mock/taxonomy"

const PAGE_SIZE = 25
const numberFormat = new Intl.NumberFormat("pt-PT")

export function ContractList() {
  const remote = isRemoteEnabled()
  const [qInput, setQInput] = useState("")
  const [q, setQ] = useState("")
  const [cpvCodes, setCpvCodes] = useState<string[]>([])
  const [includeSubcodes, setIncludeSubcodes] = useState(true)
  const [contractType, setContractType] = useState("todos")
  const [procedure, setProcedure] = useState("")
  const [minPrice, setMinPrice] = useState("")
  const [maxPrice, setMaxPrice] = useState("")
  const [dateFrom, setDateFrom] = useState("")
  const [dateTo, setDateTo] = useState("")
  const [locationInput, setLocationInput] = useState("")
  const [location, setLocation] = useState("")
  const [sort, setSort] = useState("published-desc")
  const [page, setPage] = useState(1)
  const [ready, setReady] = useState(false)
  const pageResetArmed = useRef(false)
  const initialUrl = useContractListUrl()
  const [rows, setRows] = useState<RemoteContract[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const pending = Boolean(remote) && (!ready || loading)
  const showInitialSkeleton = useDelayedFlag(pending && rows.length === 0 && !error)
  const showRowsSkeleton = useDelayedFlag(loading && rows.length > 0)

  useEffect(() => {
    const timer = window.setTimeout(() => setQ(qInput.trim()), 300)
    return () => window.clearTimeout(timer)
  }, [qInput])

  useEffect(() => {
    const timer = window.setTimeout(() => setLocation(locationInput.trim()), 300)
    return () => window.clearTimeout(timer)
  }, [locationInput])

  useEffect(() => {
    if (!initialUrl) return
    setQInput(initialUrl.q)
    setQ(initialUrl.q)
    setCpvCodes(parseCpvList(initialUrl.cpv))
    setIncludeSubcodes(initialUrl.includeSubcodes)
    setContractType(initialUrl.contractType)
    setProcedure(initialUrl.procedure)
    setMinPrice(initialUrl.minPrice)
    setMaxPrice(initialUrl.maxPrice)
    setDateFrom(initialUrl.dateFrom)
    setDateTo(initialUrl.dateTo)
    setLocationInput(initialUrl.location)
    setLocation(initialUrl.location)
    setSort(initialUrl.sort)
    setPage(initialUrl.page)
    setReady(true)
  }, [initialUrl])

  useEffect(() => {
    if (!ready) return
    writeManagedQuery(
      CONTRACT_QUERY_KEYS,
      contractQueryValues({
        q,
        cpv: cpvCodes.join(","),
        contractType,
        procedure,
        minPrice,
        maxPrice,
        dateFrom,
        dateTo,
        sort,
        page,
        includeSubcodes,
        location,
      }),
    )
  }, [ready, q, cpvCodes, contractType, procedure, minPrice, maxPrice, dateFrom, dateTo, sort, page, includeSubcodes, location])

  useEffect(() => {
    if (!ready) return
    if (!pageResetArmed.current) {
      pageResetArmed.current = true
      return
    }
    setPage(1)
  }, [ready, q, [...cpvCodes].sort().join(","), includeSubcodes, location, contractType, procedure, minPrice, maxPrice, dateFrom, dateTo, sort])

  useEffect(() => {
    if (!remote || !ready) return
    let cancelled = false
    setLoading(true)
    fetchRemoteContracts({
      q: q || undefined,
      cpv: cpvCodes.length ? cpvCodes : undefined,
      cpvSub: includeSubcodes ? undefined : "0",
      contractType: contractType !== "todos" ? contractType : undefined,
      procedure: procedure || undefined,
      minPrice: minPrice || undefined,
      maxPrice: maxPrice || undefined,
      dateFrom: dateFrom || undefined,
      dateTo: dateTo || undefined,
      location: location || undefined,
      sort: sort as "published-desc" | "price-desc" | "price-asc" | "signed-desc",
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
        setError(caught instanceof Error ? caught.message : "Não foi possível carregar os contratos.")
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [remote, ready, q, cpvCodes, includeSubcodes, location, contractType, procedure, minPrice, maxPrice, dateFrom, dateTo, sort, page])

  if (remote && pending && rows.length === 0 && !error) {
    return showInitialSkeleton ? <ContractListSkeleton /> : null
  }

  if (!remote) {
    return (
      <EmptyState
        title="É necessária a API"
        description="Defina NEXT_PUBLIC_API_URL para consultar os contratos importados de dados.gov.pt."
      />
    )
  }

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE))
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <PageHeader
        eyebrow="Contratos"
        title="Contratos adjudicados"
        description="Contratos públicos importados do ficheiro anual de dados.gov.pt. A pesquisa corre na API."
      />
      <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={qInput}
            onChange={(event) => setQInput(event.target.value)}
            placeholder="Objeto, adjudicante, adjudicatário, NIF ou CPV"
            className="h-9 pl-8"
            aria-label="Pesquisar contratos"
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
            label="Tipo de contrato"
            value={contractType}
            onChange={setContractType}
            options={[
              { value: "todos", label: "Todos os tipos" },
              ...Object.entries(CONTRACT_LABELS).map(([value, label]) => ({ value, label })),
            ]}
          />
          <div className="flex flex-col gap-1.5">
            <Label className="text-xs font-medium text-muted-foreground">Procedimento</Label>
            <Input value={procedure} onChange={(event) => setProcedure(event.target.value)} placeholder="Ex. Ajuste Direto" className="h-8" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label className="text-xs font-medium text-muted-foreground">Preço mínimo (€)</Label>
            <Input value={minPrice} onChange={(event) => setMinPrice(event.target.value.replace(/[^\d]/g, ""))} className="h-8" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label className="text-xs font-medium text-muted-foreground">Preço máximo (€)</Label>
            <Input value={maxPrice} onChange={(event) => setMaxPrice(event.target.value.replace(/[^\d]/g, ""))} className="h-8" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label className="text-xs font-medium text-muted-foreground">Local</Label>
            <Input
              value={locationInput}
              onChange={(event) => setLocationInput(event.target.value)}
              placeholder="Concelho ou local de execução"
              className="h-8"
              aria-label="Filtrar contratos por local"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label className="text-xs font-medium text-muted-foreground">Publicação desde</Label>
            <Input type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} className="h-8" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label className="text-xs font-medium text-muted-foreground">Publicação até</Label>
            <Input type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} className="h-8" />
          </div>
          <FieldSelect
            label="Ordenar"
            value={sort}
            onChange={setSort}
            options={[
              { value: "published-desc", label: "Publicação mais recente" },
              { value: "price-desc", label: "Maior preço" },
              { value: "price-asc", label: "Menor preço" },
              { value: "signed-desc", label: "Celebração mais recente" },
            ]}
          />
        </div>
        <div className="mt-4 flex items-center justify-between gap-3 border-t pt-3 text-sm text-muted-foreground">
          <span>{loading ? <span className="skeleton-block inline-block h-3 w-16" aria-hidden="true" /> : `${numberFormat.format(rows.length)} de ${numberFormat.format(total)}`}</span>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setQInput("")
              setQ("")
              setCpvCodes([])
              setIncludeSubcodes(true)
              setContractType("todos")
              setProcedure("")
              setMinPrice("")
              setMaxPrice("")
              setDateFrom("")
              setDateTo("")
              setLocationInput("")
              setLocation("")
              setSort("published-desc")
              setPage(1)
            }}
          >
            Limpar filtros
          </Button>
        </div>
      </section>
      {error ? (
        <EmptyState title="Não foi possível listar os contratos" description={error} />
      ) : rows.length === 0 && !loading ? (
        <EmptyState title="Nenhum contrato com estes filtros" description="Alargue as datas ou o texto da pesquisa." />
      ) : showRowsSkeleton ? (
        <ListRowsSkeleton />
      ) : (
        <div className="flex flex-col gap-3">
          {rows.map((contract) => (
            <div key={contract.id} className="flex items-start gap-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
              <Link href={contractPath(contract.id)} className="min-w-0 flex-1">
                <span className="block font-medium">{contract.object || contract.externalId}</span>
                <span className="mt-1 block text-sm text-muted-foreground">
                  {contract.authorityName || "Adjudicante"} · {contract.winnerNames || "Adjudicatário"}
                </span>
                <span className="mt-2 block text-sm">
                  {contract.price ? formatEUR(Number(contract.price)) : "Sem preço"}
                  {contract.publicationDate ? ` · ${formatDateShort(String(contract.publicationDate).slice(0, 10))}` : ""}
                </span>
              </Link>
              <a
                href={contract.baseUrl || baseContractUrl(contract.externalId)}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Ver no BASE"
                className="mt-0.5 inline-flex shrink-0 items-center gap-1 text-xs text-muted-foreground underline-offset-4 hover:underline"
              >
                <ExternalLink className="size-3.5" />
                BASE
              </a>
            </div>
          ))}
          <div className="flex items-center justify-between text-sm">
            <Button variant="outline" size="sm" disabled={page <= 1 || loading} onClick={() => setPage((current) => current - 1)}>
              Anterior
            </Button>
            <span className="text-muted-foreground">Página {page} de {pageCount}</span>
            <Button variant="outline" size="sm" disabled={page >= pageCount || loading} onClick={() => setPage((current) => current + 1)}>
              Seguinte
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
