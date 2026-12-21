"use client"

import Link from "next/link"
import { useEffect, useState } from "react"
import { Search } from "lucide-react"
import { EmptyState, PageHeader } from "@/components/common"
import { FieldSelect } from "@/components/field-select"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { formatDateShort, formatEUR } from "@/lib/format"
import { writeManagedQuery } from "@/lib/list-url"
import { companyPath } from "@/lib/paths"
import { fetchCompanies, isRemoteEnabled, type CompanyHit } from "@/lib/remote-api"

const KEYS = ["q", "role", "page"] as const
const PAGE_SIZE = 25

export function CompanySearch() {
  const [qInput, setQInput] = useState("")
  const [q, setQ] = useState("")
  const [role, setRole] = useState("all")
  const [page, setPage] = useState(1)
  const [ready, setReady] = useState(false)
  const [rows, setRows] = useState<CompanyHit[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const nextQ = params.get("q")?.trim() ?? ""
    const nextRole = params.get("role")
    const nextPage = Number(params.get("page") ?? "1")
    setQInput(nextQ)
    setQ(nextQ)
    setRole(nextRole === "winner" || nextRole === "buyer" ? nextRole : "all")
    setPage(Number.isInteger(nextPage) && nextPage > 0 ? nextPage : 1)
    setReady(true)
  }, [])

  useEffect(() => {
    if (!ready) return
    const next = qInput.trim()
    if (next === q) return
    const timer = window.setTimeout(() => {
      setQ(next)
      setPage(1)
    }, 300)
    return () => window.clearTimeout(timer)
  }, [qInput, q, ready])

  useEffect(() => {
    if (!ready) return
    writeManagedQuery(KEYS, {
      q,
      role: role === "all" ? "" : role,
      page: page > 1 ? String(page) : "",
    })
  }, [ready, q, role, page])

  useEffect(() => {
    if (!ready || !isRemoteEnabled()) return
    const controller = new AbortController()
    setLoading(true)
    fetchCompanies({ q, role, page, limit: PAGE_SIZE }, controller.signal)
      .then((body) => {
        if (controller.signal.aborted) return
        setRows(body.data)
        setTotal(body.total)
        setError("")
      })
      .catch((caught: unknown) => {
        if (controller.signal.aborted) return
        setRows([])
        setTotal(0)
        setError(caught instanceof Error ? caught.message : "Não foi possível pesquisar empresas.")
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [ready, q, role, page])

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE))

  return (
    <div className="mx-auto flex w-full min-w-0 max-w-6xl flex-col gap-6">
      <PageHeader
        eyebrow="Empresas"
        title="Empresas e entidades"
        description="Pesquise por nome ou NIF e veja os contratos, as contrapartes e a comparação com a sua empresa."
      />
      <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_16rem]">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={qInput}
              onChange={(event) => setQInput(event.target.value)}
              placeholder="Nome ou NIF"
              className="h-9 pl-8"
              aria-label="Pesquisar empresa ou NIF"
            />
          </div>
          <FieldSelect
            label="Papel"
            value={role}
            onChange={(next) => {
              setRole(next)
              setPage(1)
            }}
            options={[
              { value: "all", label: "Todas" },
              { value: "winner", label: "Adjudicatárias" },
              { value: "buyer", label: "Entidades adjudicantes" },
            ]}
          />
        </div>
      </section>
      {error ? <EmptyState title="Não foi possível pesquisar" description={error} /> : null}
      {!error && !loading && rows.length === 0 ? (
        <EmptyState title="Nenhuma empresa com esta pesquisa" description="Experimente outro nome, o NIF completo ou o outro papel." />
      ) : null}
      <div className="flex flex-col gap-3">
        {rows.map((company) => (
          <Link key={company.nif} href={companyPath(company.nif)} className="min-w-0 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
            <span className="flex flex-wrap items-center gap-2">
              <span className="font-medium break-words [overflow-wrap:anywhere]">{company.name}</span>
              <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">{company.roleLabel}</span>
            </span>
            <span className="mt-1 block text-sm text-muted-foreground">NIF {company.nif}</span>
            <span className="mt-2 block text-sm">
              {company.contractCount} contratos · {formatEUR(company.totalValue)}
              {company.latestDate ? ` · último ${formatDateShort(company.latestDate)}` : ""}
            </span>
          </Link>
        ))}
      </div>
      {total > PAGE_SIZE ? (
        <div className="flex items-center justify-between text-sm">
          <Button variant="outline" size="sm" disabled={page <= 1 || loading} onClick={() => setPage((current) => current - 1)}>
            Anterior
          </Button>
          <span className="text-muted-foreground">Página {page} de {pageCount}</span>
          <Button variant="outline" size="sm" disabled={page >= pageCount || loading} onClick={() => setPage((current) => current + 1)}>
            Seguinte
          </Button>
        </div>
      ) : null}
    </div>
  )
}
