"use client"

import Link from "next/link"
import { useEffect, useState } from "react"
import { Sparkles } from "lucide-react"
import { companyPath, tenderPath } from "@/lib/paths"
import { formatDateShort, formatEUR } from "@/lib/format"
import { fetchTenderInsights, type TenderInsights } from "@/lib/remote-api"
import { useDelayedFlag } from "@/lib/use-delayed-flag"
import { InsightsSkeleton } from "@/components/skeletons/page-skeletons"

export function TenderInsightsCard({ tenderId }: { tenderId: string }) {
  const [insights, setInsights] = useState<TenderInsights | null>(null)
  const [error, setError] = useState("")
  const showSkeleton = useDelayedFlag(!insights && !error)

  useEffect(() => {
    let cancelled = false
    fetchTenderInsights(tenderId)
      .then((body) => {
        if (!cancelled) setInsights(body.insights)
      })
      .catch(() => {
        if (!cancelled) setError("Não foi possível ler o histórico de contratos.")
      })
    return () => {
      cancelled = true
    }
  }, [tenderId])

  const winTotal = insights?.winners.reduce((sum, winner) => sum + winner.wins, 0) ?? 0
  const similar = insights?.similarTenders ?? []

  return (
    <section className="rounded-2xl border border-[#e2e8f0] bg-white p-4 pb-24 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <h2 className="flex items-center gap-2 text-sm font-semibold text-[#0f172a]">
        <Sparkles className="size-4 text-[#2563eb]" />
        Inteligência do concurso
      </h2>
      {error ? <p className="mt-2 text-sm text-[#64748b]">{error}</p> : null}
      {!insights && !error ? (showSkeleton ? <InsightsSkeleton /> : null) : null}
      {insights && insights.matchedContracts === 0 ? (
        <p className="mt-2 text-sm text-[#64748b]">
          Ainda não há contratos históricos desta entidade adjudicante na base. Não são apresentados valores estimados.
        </p>
      ) : null}
      {insights && insights.matchedContracts > 0 ? (
        <div className="mt-4 flex flex-col gap-4">
          <p className="text-xs text-[#64748b]">{insights.scopeLabel}</p>
          <dl className="grid gap-3 sm:grid-cols-3">
            <Kpi
              label="Contratos semelhantes"
              value={String(insights.matchedContracts)}
              hint={insights.averageDiscount == null ? "Sem desconto calculável" : `Desconto médio ${(insights.averageDiscount * 100).toLocaleString("pt-PT", { maximumFractionDigits: 1 })}%`}
            />
            <Kpi label="Valor médio adjudicado" value={insights.averageAwardedValue == null ? "—" : formatEUR(insights.averageAwardedValue)} hint={insights.averageAwardedValue == null ? "Sem preço contratual" : "Média dos contratos analisados"} />
            <Kpi
              label="Prazo médio de execução"
              value={insights.averageExecutionDays == null ? "—" : `${Math.round(insights.averageExecutionDays)} dias`}
              hint={insights.averageExecutionDays == null ? "Sem prazo registado" : `${insights.durationSample} contratos`}
            />
          </dl>
          <div className="grid gap-4 lg:grid-cols-2">
            <div>
              <h3 className="text-sm font-medium text-[#0f172a]">Empresas mais adjudicadas</h3>
              {insights.winners.length === 0 ? (
                <p className="mt-2 text-sm text-[#64748b]">Os contratos encontrados não identificam adjudicatários.</p>
              ) : (
                <ol className="mt-2 flex flex-col gap-2">
                  {insights.winners.map((winner, index) => (
                    <li key={`${winner.nif ?? winner.name}`} className="flex items-baseline justify-between gap-2 text-sm">
                      <span className="min-w-0 truncate">
                        <span className="mr-2 text-[#64748b]">{index + 1}.</span>
                        {winner.nif ? (
                          <Link href={companyPath(winner.nif)} className="text-[#2563eb] hover:underline">{winner.name}</Link>
                        ) : winner.name}
                      </span>
                      <span className="shrink-0 text-[#64748b]">{winner.wins}</span>
                    </li>
                  ))}
                </ol>
              )}
            </div>
            <div className="flex flex-col gap-2">
              {insights.winners.map((winner) => {
                const share = winTotal > 0 ? (winner.wins / winTotal) * 100 : 0
                return (
                  <div key={`bar-${winner.nif ?? winner.name}`}>
                    <div className="mb-1 flex justify-between text-xs text-[#64748b]">
                      <span className="truncate">{winner.name}</span>
                      <span>{share.toLocaleString("pt-PT", { maximumFractionDigits: 0 })}%</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-[#eff6ff]">
                      <div className="h-full rounded-full bg-[#2563eb]" style={{ width: `${Math.max(share, 4)}%` }} />
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      ) : null}
      {insights ? (
        <div className="mt-5">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-sm font-medium text-[#0f172a]">Concursos semelhantes</h3>
            {insights.similarTenderCount > similar.length ? (
              <span className="text-xs text-[#64748b]">{insights.similarTenderCount} na base</span>
            ) : null}
          </div>
          {similar.length === 0 ? (
            <p className="mt-2 text-sm text-[#64748b]">Não há concursos semelhantes na base para esta entidade ou CPV.</p>
          ) : (
            <ul className="mt-2 flex flex-col gap-2">
              {similar.map((item) => (
                <li key={item.id}>
                  <Link
                    href={tenderPath(item.id)}
                    className="block rounded-xl border border-[#e2e8f0] px-3 py-2 hover:border-[#bfdbfe] hover:bg-[#f8fafc]"
                  >
                    <p className="text-sm font-medium text-[#0f172a]">{item.title}</p>
                    <p className="mt-1 text-xs text-[#64748b]">
                      {[item.publicReference || item.reference, item.entityName, item.basePrice == null ? null : formatEUR(item.basePrice), item.deadlineAt ? `Prazo ${formatDateShort(item.deadlineAt)}` : item.publishedAt ? formatDateShort(item.publishedAt) : null, item.status]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </section>
  )
}

function Kpi({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="rounded-xl bg-[#f8fafc] px-3 py-2">
      <dt className="text-xs text-[#64748b]">{label}</dt>
      <dd className="mt-1 text-lg font-semibold tabular-nums text-[#0f172a]">{value}</dd>
      <p className="text-xs text-[#64748b]">{hint}</p>
    </div>
  )
}
