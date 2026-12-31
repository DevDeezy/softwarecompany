"use client"

import Link from "next/link"
import { useEffect, useState } from "react"
import { useSearchParams } from "next/navigation"
import { EmptyState } from "@/components/common"
import { BackLink } from "@/components/shell/back-link"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { formatDateShort, formatEUR } from "@/lib/format"
import { writeManagedQuery } from "@/lib/list-url"
import { companyPath, contractPath } from "@/lib/paths"
import {
  ApiError,
  fetchCompanies,
  fetchCompany,
  fetchCompanyCompare,
  fetchCompanyProfile,
  fetchFollows,
  followEntity,
  isRemoteEnabled,
  unfollowEntity,
  type CompanyHit,
  type CompanySummary,
} from "@/lib/remote-api"
import { toast } from "sonner"
import { useDelayedFlag } from "@/lib/use-delayed-flag"
import { CompanyDetailSkeleton } from "@/components/skeletons/page-skeletons"

function CompanyDetailLoading() {
  const showSkeleton = useDelayedFlag(true)
  return showSkeleton ? <CompanyDetailSkeleton /> : null
}

const KEYS = ["nif", "pq", "pp", "cq", "cp", "comparar"] as const

function roleLabel(role: string) {
  if (role === "winner") return "Adjudicatária"
  if (role === "buyer") return "Entidade adjudicante"
  return "Ambas"
}

export function CompanyDetail() {
  const nif = (useSearchParams().get("nif") ?? "").replace(/\D/g, "")
  const [partyQ, setPartyQ] = useState("")
  const [partyInput, setPartyInput] = useState("")
  const [partyPage, setPartyPage] = useState(1)
  const [contractQ, setContractQ] = useState("")
  const [contractInput, setContractInput] = useState("")
  const [contractPage, setContractPage] = useState(1)
  const [compareNif, setCompareNif] = useState("")
  const [ownNif, setOwnNif] = useState("")
  const [ownNipc, setOwnNipc] = useState("")
  const [compareHint, setCompareHint] = useState("")
  const [following, setFollowing] = useState(false)
  const [ready, setReady] = useState(false)
  const [profile, setProfile] = useState<Awaited<ReturnType<typeof fetchCompanyProfile>> | null>(null)
  const [compare, setCompare] = useState<Awaited<ReturnType<typeof fetchCompanyCompare>> | null>(null)
  const [picker, setPicker] = useState("")
  const [hits, setHits] = useState<CompanyHit[]>([])
  const [error, setError] = useState("")

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    setPartyInput(params.get("pq") ?? "")
    setPartyQ(params.get("pq") ?? "")
    setPartyPage(Math.max(1, Number(params.get("pp") ?? "1") || 1))
    setContractInput(params.get("cq") ?? "")
    setContractQ(params.get("cq") ?? "")
    setContractPage(Math.max(1, Number(params.get("cp") ?? "1") || 1))
    setCompareNif((params.get("comparar") ?? "").replace(/\D/g, ""))
    setReady(true)
  }, [])

  useEffect(() => {
    if (!ready) return
    const next = partyInput.trim()
    if (next === partyQ) return
    const timer = window.setTimeout(() => {
      setPartyQ(next)
      setPartyPage(1)
    }, 300)
    return () => window.clearTimeout(timer)
  }, [partyInput, partyQ, ready])

  useEffect(() => {
    if (!ready) return
    const next = contractInput.trim()
    if (next === contractQ) return
    const timer = window.setTimeout(() => {
      setContractQ(next)
      setContractPage(1)
    }, 300)
    return () => window.clearTimeout(timer)
  }, [contractInput, contractQ, ready])

  useEffect(() => {
    if (!ready) return
    writeManagedQuery(KEYS, {
      nif,
      pq: partyQ,
      pp: partyPage > 1 ? String(partyPage) : "",
      cq: contractQ,
      cp: contractPage > 1 ? String(contractPage) : "",
      comparar: compareNif,
    })
  }, [ready, nif, partyQ, partyPage, contractQ, contractPage, compareNif])

  useEffect(() => {
    if (!ready || !nif || !isRemoteEnabled()) return
    const controller = new AbortController()
    fetchCompanyProfile(nif, { partyQ, partyPage, contractQ, contractPage }, controller.signal)
      .then((body) => {
        if (!controller.signal.aborted) {
          setProfile(body)
          setError("")
        }
      })
      .catch((caught: unknown) => {
        if (!controller.signal.aborted) {
          setProfile(null)
          setError(caught instanceof Error ? caught.message : "Empresa não encontrada.")
        }
      })
    return () => controller.abort()
  }, [ready, nif, partyQ, partyPage, contractQ, contractPage])

  useEffect(() => {
    if (!isRemoteEnabled()) return
    const controller = new AbortController()
    fetchCompany()
      .then((body) => {
        if (!controller.signal.aborted) {
          setOwnNipc(body.company.nipc ?? "")
          setOwnNif((body.company.nipc ?? "").replace(/\D/g, ""))
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setOwnNif("")
      })
    return () => controller.abort()
  }, [])

  useEffect(() => {
    if (!nif || !compareNif || compareNif === nif) {
      setCompare(null)
      return
    }
    const controller = new AbortController()
    fetchCompanyCompare(nif, compareNif, controller.signal)
      .then((body) => {
        if (!controller.signal.aborted) {
          setCompare(body)
          setCompareHint("")
        }
      })
      .catch((caught: unknown) => {
        if (controller.signal.aborted) return
        setCompare(null)
        if (compareNif === ownNif) {
          setCompareHint(
            caught instanceof ApiError && caught.status === 404
              ? "O NIPC da sua empresa não aparece nos contratos públicos, por isso ainda não é possível comparar. Confirme o NIPC em Definições."
              : "Não foi possível comparar as empresas.",
          )
        }
      })
    return () => controller.abort()
  }, [nif, compareNif, ownNif])

  useEffect(() => {
    if (!nif || !isRemoteEnabled()) return
    const controller = new AbortController()
    fetchFollows(controller.signal)
      .then((body) => {
        if (!controller.signal.aborted) setFollowing(body.data.some((item) => item.nif === nif))
      })
      .catch(() => {
        if (!controller.signal.aborted) setFollowing(false)
      })
    return () => controller.abort()
  }, [nif])

  useEffect(() => {
    const q = picker.trim()
    if (q.length < 2) {
      setHits([])
      return
    }
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      fetchCompanies({ q, limit: 6 }, controller.signal)
        .then((body) => {
          if (!controller.signal.aborted) setHits(body.data.filter((item) => item.nif !== nif))
        })
        .catch(() => {
          if (!controller.signal.aborted) setHits([])
        })
    }, 250)
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [picker, nif])

  if (!nif) return <EmptyState title="Falta o NIF" description="Abra uma empresa a partir da pesquisa." />
  if (error) return <EmptyState title="Empresa indisponível" description={error} />
  if (!profile) return <CompanyDetailLoading />

  const company = profile.company
  return (
    <div className="mx-auto flex w-full min-w-0 max-w-6xl flex-col gap-6">
      <div>
        <BackLink fallback="/empresas/" className="text-sm text-muted-foreground underline-offset-4 hover:underline">
          Voltar às empresas
        </BackLink>
        <h1 className="font-heading mt-2 text-3xl tracking-tight break-words [overflow-wrap:anywhere]">{company.name}</h1>
        <p className="mt-1 text-sm text-muted-foreground">NIF {company.nif} · {company.roleLabel}</p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="mt-3"
          onClick={() => {
            const action = following ? unfollowEntity(nif) : followEntity(nif).then(() => undefined)
            action
              .then(() => setFollowing(!following))
              .catch((caught: unknown) => toast.error(caught instanceof Error ? caught.message : "Não foi possível atualizar o seguimento."))
          }}
        >
          {following ? "A seguir" : "Seguir"}
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="Contratos" value={String(company.contractCount)} hint={`${company.winnerContracts} como adjudicatária · ${company.buyerContracts} como adjudicante`} />
        <Kpi label="Valor total" value={formatEUR(company.totalValue)} />
        <Kpi label="Valor médio" value={formatEUR(company.averageValue)} />
        <Kpi label="Último contrato" value={company.latestDate ? formatDateShort(company.latestDate) : "—"} hint={company.firstDate ? `Desde ${formatDateShort(company.firstDate)}` : undefined} />
      </div>

      {company.topCpvs.length > 0 ? (
        <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
          <h2 className="font-medium">CPV mais frequentes</h2>
          <ul className="mt-2 flex flex-col gap-1 text-sm">
            {company.topCpvs.map((item) => (
              <li key={item.code} className="break-words [overflow-wrap:anywhere]">
                <span className="font-medium">{item.code}</span> {item.label} · {item.count}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-medium">Comparar</h2>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={ownNif === nif && /^\d{9}$/.test(ownNif)}
            onClick={() => {
              const digits = ownNipc.replace(/\D/g, "")
              if (!/^\d{9}$/.test(digits)) {
                setCompare(null)
                setCompareHint("Para comparar, indique em Definições o NIPC da sua empresa com 9 dígitos. O valor atual não é um NIF português válido.")
                return
              }
              setCompareHint("")
              setCompareNif(digits)
            }}
          >
            Comparar com a minha empresa
          </Button>
        </div>
        {compareHint ? (
          <p className="mt-2 text-sm text-muted-foreground">
            {compareHint}{" "}
            <Link href="/definicoes/" className="underline underline-offset-4">
              Abrir Definições
            </Link>
          </p>
        ) : null}
        <Input
          className="mt-3 h-9"
          value={picker}
          onChange={(event) => setPicker(event.target.value)}
          placeholder="Ou pesquise outra empresa por nome ou NIF"
          aria-label="Pesquisar empresa para comparar"
        />
        {hits.length > 0 ? (
          <ul className="mt-2 flex flex-col gap-1">
            {hits.map((hit) => (
              <li key={hit.nif}>
                <button type="button" className="text-left text-sm underline-offset-4 hover:underline" onClick={() => { setCompareNif(hit.nif); setPicker(""); setHits([]) }}>
                  {hit.name} · {hit.nif}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        {compare ? <ComparePanel compare={compare} /> : null}
      </section>

      <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <h2 className="font-medium">Com quem contratou</h2>
        <Input
          className="mt-3 h-9"
          value={partyInput}
          onChange={(event) => setPartyInput(event.target.value)}
          placeholder="Pesquisar entidade ou NIF para ver se já trabalharam juntos..."
          aria-label="Pesquisar contraparte"
        />
        {profile.counterparties.data.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">Nenhuma contraparte com esta pesquisa.</p>
        ) : (
          <ul className="mt-3 flex flex-col gap-2">
            {profile.counterparties.data.map((party) => (
              <li key={party.nif}>
                <Link href={companyPath(party.nif)} className="block min-w-0 rounded-lg px-2 py-2 hover:bg-muted">
                  <span className="block font-medium break-words [overflow-wrap:anywhere]">{party.name}</span>
                  <span className="block text-sm text-muted-foreground">
                    NIF {party.nif} · {party.contractCount} contratos · {formatEUR(party.totalValue)}
                    {party.latestDate ? ` · ${formatDateShort(party.latestDate)}` : ""}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <Pager page={partyPage} total={profile.counterparties.total} limit={profile.counterparties.limit} onPage={setPartyPage} />
      </section>

      <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <h2 className="font-medium">Contratos</h2>
        <Input
          className="mt-3 h-9"
          value={contractInput}
          onChange={(event) => setContractInput(event.target.value)}
          placeholder="Objeto, contraparte ou NIF"
          aria-label="Pesquisar contratos desta empresa"
        />
        {profile.contracts.data.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">Nenhum contrato com esta pesquisa.</p>
        ) : (
          <ul className="mt-3 flex flex-col gap-3">
            {profile.contracts.data.map((contract) => (
              <li key={contract.id} className="min-w-0">
                <Link href={contractPath(contract.id)} className="font-medium break-words [overflow-wrap:anywhere] underline-offset-4 hover:underline">
                  {contract.object || "Contrato"}
                </Link>
                <p className="text-sm text-muted-foreground break-words [overflow-wrap:anywhere]">
                  {roleLabel(contract.role)}
                  {contract.counterpartyName ? ` · ${contract.counterpartyName}` : ""}
                  {contract.date ? ` · ${formatDateShort(contract.date)}` : ""}
                  {contract.value != null ? ` · ${formatEUR(contract.value)}` : ""}
                  {contract.cpv ? ` · ${contract.cpv}` : ""}
                </p>
              </li>
            ))}
          </ul>
        )}
        <Pager page={contractPage} total={profile.contracts.total} limit={profile.contracts.limit} onPage={setContractPage} />
      </section>
    </div>
  )
}

function Kpi({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="min-w-0 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-lg font-medium break-words [overflow-wrap:anywhere]">{value}</p>
      {hint ? <p className="mt-1 text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  )
}

function ComparePanel({ compare }: { compare: Awaited<ReturnType<typeof fetchCompanyCompare>> }) {
  return (
    <div className="mt-4 grid gap-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <CompareCard company={compare.a} />
        <CompareCard company={compare.b} />
      </div>
      <p className="text-sm">
        {compare.direct.contracted
          ? `Já contrataram diretamente: ${compare.direct.contractCount} contratos, ${formatEUR(compare.direct.totalValue)}.`
          : "Não há contrato direto entre estas duas empresas."}
      </p>
      <div>
        <h3 className="text-sm font-medium">Entidades em comum</h3>
        {compare.sharedCounterparties.length === 0 ? (
          <p className="mt-1 text-sm text-muted-foreground">Não há contrapartes em comum.</p>
        ) : (
          <ul className="mt-1 flex flex-col gap-1 text-sm">
            {compare.sharedCounterparties.map((item) => (
              <li key={item.nif}>
                <Link href={companyPath(item.nif)} className="underline-offset-4 hover:underline">{item.name}</Link>
                {" · "}{item.countA} e {item.countB} contratos
              </li>
            ))}
          </ul>
        )}
      </div>
      <div>
        <h3 className="text-sm font-medium">CPV em comum</h3>
        {compare.sharedCpvs.length === 0 ? (
          <p className="mt-1 text-sm text-muted-foreground">Não há CPV em comum.</p>
        ) : (
          <p className="mt-1 text-sm break-words [overflow-wrap:anywhere]">
            {compare.sharedCpvs.map((item) => item.code).join(", ")}
          </p>
        )}
      </div>
    </div>
  )
}

function CompareCard({ company }: { company: CompanySummary }) {
  return (
    <div className="min-w-0 rounded-lg bg-muted/50 p-3">
      <p className="font-medium break-words [overflow-wrap:anywhere]">{company.name}</p>
      <p className="text-sm text-muted-foreground">NIF {company.nif}</p>
      <p className="mt-2 text-sm">{company.contractCount} contratos · {formatEUR(company.totalValue)}</p>
      <p className="text-sm">Média {formatEUR(company.averageValue)}</p>
    </div>
  )
}

function Pager({ page, total, limit, onPage }: { page: number; total: number; limit: number; onPage: (page: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / limit))
  if (pages <= 1) return null
  return (
    <div className="mt-3 flex items-center justify-between text-sm">
      <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>Anterior</Button>
      <span className="text-muted-foreground">Página {page} de {pages}</span>
      <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>Seguinte</Button>
    </div>
  )
}
