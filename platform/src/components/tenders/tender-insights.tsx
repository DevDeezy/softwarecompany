"use client"

import Link from "next/link"
import { useEffect, useState } from "react"
import { companyPath } from "@/lib/paths"
import { formatEUR } from "@/lib/format"
import { fetchTenderInsights, type TenderInsights } from "@/lib/remote-api"

export function TenderInsightsCard({ tenderId }: { tenderId: string }) {
  const [insights, setInsights] = useState<TenderInsights | null>(null)
  const [error, setError] = useState("")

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

  return (
    <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
      <h2 className="font-medium">Inteligência do concurso</h2>
      {error ? <p className="mt-2 text-sm text-muted-foreground">{error}</p> : null}
      {!insights && !error ? <p className="mt-2 text-sm text-muted-foreground">A analisar contratos adjudicados…</p> : null}
      {insights && insights.matchedContracts === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">
          Ainda não há contratos históricos desta entidade adjudicante na base. Não são apresentados valores estimados.
        </p>
      ) : null}
      {insights && insights.matchedContracts > 0 ? (
        <div className="mt-3 flex flex-col gap-3 text-sm">
          <p className="text-muted-foreground">
            {insights.matchedContracts} contrato{insights.matchedContracts === 1 ? "" : "s"} analisado{insights.matchedContracts === 1 ? "" : "s"} · {insights.scopeLabel}
          </p>
          <dl className="grid gap-2 sm:grid-cols-3">
            <div>
              <dt className="text-xs text-muted-foreground">Desconto médio face ao preço base</dt>
              <dd className="font-medium">
                {insights.averageDiscount == null
                  ? "Sem preço base e preço contratual em simultâneo"
                  : `${(insights.averageDiscount * 100).toLocaleString("pt-PT", { maximumFractionDigits: 1 })}% · ${insights.discountSample} contratos`}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Valor médio adjudicado</dt>
              <dd className="font-medium">{insights.averageAwardedValue == null ? "Sem preço contratual" : formatEUR(insights.averageAwardedValue)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Prazo médio de execução</dt>
              <dd className="font-medium">
                {insights.averageExecutionDays == null
                  ? "Sem prazo de execução registado"
                  : `${Math.round(insights.averageExecutionDays)} dias · ${insights.durationSample} contratos`}
              </dd>
            </div>
          </dl>
          <div>
            <h3 className="text-sm font-medium">Empresas mais adjudicadas</h3>
            {insights.winners.length === 0 ? (
              <p className="mt-1 text-muted-foreground">Os contratos encontrados não identificam adjudicatários.</p>
            ) : (
              <ul className="mt-2 flex flex-col gap-1">
                {insights.winners.map((winner) => (
                  <li key={`${winner.nif ?? winner.name}`} className="flex flex-wrap items-baseline justify-between gap-2">
                    {winner.nif ? (
                      <Link href={companyPath(winner.nif)} className="underline-offset-4 hover:underline">
                        {winner.name}
                      </Link>
                    ) : (
                      <span>{winner.name}</span>
                    )}
                    <span className="text-muted-foreground">
                      {winner.wins} adjudicaç{winner.wins === 1 ? "ão" : "ões"} · {formatEUR(winner.totalValue)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      ) : null}
    </section>
  )
}
