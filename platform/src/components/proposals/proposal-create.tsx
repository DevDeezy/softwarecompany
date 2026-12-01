"use client"

import { useMemo, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { toast } from "sonner"
import { PageHeader, StatusPill, UpgradeNote } from "@/components/common"
import { Button } from "@/components/ui/button"
import { PROPOSAL_SECTIONS } from "@/lib/draft"
import { formatEUR } from "@/lib/format"
import { coverageFor, tenderStatus } from "@/lib/queries"
import { useWorkspace } from "@/lib/workspace"
import { tenders } from "@/mock/tenders"
import { TENDER_STATUS_LABEL, toneForTender } from "@/lib/labels"

export function ProposalCreate() {
  const router = useRouter()
  const initialTenderId = useSearchParams().get("concurso") ?? undefined
  const { can, createProposal, proposals } = useWorkspace()
  const openTenders = useMemo(
    () => tenders.filter((tender) => tenderStatus(tender) !== "encerrado"),
    [],
  )
  const initial = openTenders.some((tender) => tender.id === initialTenderId)
    ? initialTenderId
    : openTenders[0]?.id
  const [tenderId, setTenderId] = useState(initial ?? "")
  const tender = openTenders.find((item) => item.id === tenderId)
  const existing = proposals.filter((item) => item.tenderId === tenderId)

  if (!can("propostas")) {
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
        <PageHeader
          eyebrow="Propostas"
          title="Nova proposta"
          description="O gerador monta um rascunho a partir do anúncio."
        />
        <UpgradeNote minPlan="plus">
          Disponível para gestor ou administrador a partir do plano Plus (70 € /
          mês, s/ IVA).
        </UpgradeNote>
      </div>
    )
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <PageHeader
        eyebrow="Propostas"
        title="Gerar a partir de um concurso"
        description="Escolha o anúncio. O Pórtico preenche identificação, preço, memória, meios, segurança e declarações com texto de demonstração."
      />
      <div className="flex flex-col gap-2">
        {openTenders.map((item) => {
          const cover = coverageFor(item)
          const active = item.id === tenderId
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTenderId(item.id)}
              className={`rounded-xl bg-card px-4 py-3 text-left ring-1 ${
                active ? "ring-copper" : "ring-foreground/10"
              }`}
            >
              <span className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{item.title}</span>
                <StatusPill tone={toneForTender(tenderStatus(item))}>
                  {TENDER_STATUS_LABEL[tenderStatus(item)]}
                </StatusPill>
                <StatusPill tone={cover.ok ? "success" : "warning"}>
                  {cover.ok ? "Coberto" : "Fora do alvará"}
                </StatusPill>
              </span>
              <span className="mt-1 block text-sm text-muted-foreground">
                {item.entity} · {formatEUR(item.estimatedValue)} · prazo{" "}
                {item.deadline}
              </span>
            </button>
          )
        })}
      </div>
      {tender ? (
        <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
          <h2 className="font-medium">Secções que vão ser criadas</h2>
          <ul className="mt-2 list-disc pl-5 text-sm text-muted-foreground">
            {PROPOSAL_SECTIONS.map((section) => (
              <li key={section.id}>{section.title}</li>
            ))}
          </ul>
          {!coverageFor(tender).ok ? (
            <p className="mt-3 text-sm leading-6">
              {coverageFor(tender).reason} O rascunho deixa isso escrito nas
              declarações, para o consórcio ou a subempreitada.
            </p>
          ) : null}
          {existing.length > 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">
              Já existe {existing.length === 1 ? "um rascunho" : "rascunhos"}{" "}
              para este concurso. Pode gerar outro.
            </p>
          ) : null}
          <Button
            className="mt-4 h-10"
            onClick={() => {
              const id = createProposal(tender.id)
              if (!id) {
                toast.error("Não foi possível gerar o rascunho.")
                return
              }
              toast.success("Rascunho criado. Pode editá-lo a seguir.")
              router.push(`/propostas/${id}`)
            }}
          >
            Gerar rascunho
          </Button>
        </section>
      ) : null}
    </div>
  )
}
