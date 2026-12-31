"use client"

import { useEffect, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { toast } from "sonner"
import { PageHeader, StatusPill, UpgradeNote } from "@/components/common"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { buildDraftSections, PROPOSAL_SECTIONS } from "@/lib/draft"
import { formatEUR } from "@/lib/format"
import { proposalPath } from "@/lib/paths"
import { tenderStatus } from "@/lib/queries"
import { ApiError, createProposalApi, fetchCompany, fetchProposals, fetchRemoteTender, fetchRemoteTenders, generateProposalAi, isRemoteEnabled } from "@/lib/remote-api"
import { useWorkspace } from "@/lib/workspace"
import type { Tender } from "@/lib/types"
import { TENDER_STATUS_LABEL, toneForTender } from "@/lib/labels"
import { useDelayedFlag } from "@/lib/use-delayed-flag"
import { ProposalCreateSkeleton } from "@/components/skeletons/page-skeletons"

export function ProposalCreate() {
  const router = useRouter()
  const initialTenderId = useSearchParams().get("concurso") ?? ""
  const { can } = useWorkspace()
  const [existingCount, setExistingCount] = useState(0)
  const [q, setQ] = useState("")
  const [debounced, setDebounced] = useState("")
  const [rows, setRows] = useState<Tender[]>([])
  const [tenderId, setTenderId] = useState(initialTenderId)
  const [picked, setPicked] = useState<Tender | null>(null)
  const [creating, setCreating] = useState(false)
  const fillWithAi = useSearchParams().get("ia") === "1"
  const [rowsLoaded, setRowsLoaded] = useState(!isRemoteEnabled())
  const showSkeleton = useDelayedFlag(!rowsLoaded)

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(q.trim()), 300)
    return () => window.clearTimeout(timer)
  }, [q])

  useEffect(() => {
    if (!isRemoteEnabled()) return
    let cancelled = false
    fetchRemoteTenders({ q: debounced || undefined, status: "open", limit: 25, sort: "deadline-asc" })
      .then((page) => {
        if (!cancelled) setRows(page.data)
      })
      .catch(() => {
        if (!cancelled) setRows([])
      })
      .finally(() => {
        if (!cancelled) setRowsLoaded(true)
      })
    return () => {
      cancelled = true
    }
  }, [debounced])

  useEffect(() => {
    if (!initialTenderId || !isRemoteEnabled()) return
    let cancelled = false
    fetchRemoteTender(initialTenderId)
      .then((tender) => {
        if (cancelled) return
        setPicked(tender)
        setTenderId(tender.id)
      })
      .catch(() => {
        if (!cancelled) setPicked(null)
      })
    return () => {
      cancelled = true
    }
  }, [initialTenderId])

  const tender = rows.find((item) => item.id === tenderId) ?? (picked?.id === tenderId ? picked : null)

  async function createDraft(withAi: boolean) {
    if (!tender) return
    const uuid = /^[0-9a-f-]{36}$/i.test(tender.id) ? tender.id : ""
    if (!uuid) {
      toast.error("Este concurso não tem identificador para gravar a proposta.")
      return
    }
    setCreating(true)
    try {
      const company = await fetchCompany()
      const body = await createProposalApi({
        tenderId: uuid,
        title: `Proposta — ${tender.title}`,
        sections: buildDraftSections(tender, company.company),
        note: "Rascunho criado a partir do anúncio.",
      })
      if (withAi) {
        toast.message("A gerar documentos da proposta com IA...")
        try {
          await generateProposalAi(body.proposal.id, { mode: "all" })
          toast.success("Proposta criada e preenchida com IA.")
        } catch (caught) {
          toast.error(caught instanceof ApiError ? caught.message : "A proposta foi criada, mas a IA não a preencheu.")
        }
      } else {
        toast.success("Rascunho criado. Pode editá-lo a seguir.")
      }
      router.push(proposalPath(body.proposal.id))
    } catch (caught) {
      toast.error(caught instanceof ApiError ? caught.message : "Não foi possível gerar o rascunho.")
    } finally {
      setCreating(false)
    }
  }

  useEffect(() => {
    if (!tenderId) return
    fetchProposals()
      .then((body) => setExistingCount(body.data.filter((item) => item.tenderId === tenderId).length))
      .catch(() => setExistingCount(0))
  }, [tenderId])

  if (isRemoteEnabled() && can("propostas") && !rowsLoaded) {
    return showSkeleton ? <ProposalCreateSkeleton /> : null
  }

  if (!isRemoteEnabled()) {
    return (
      <div className="mx-auto max-w-xl">
        <PageHeader eyebrow="Propostas" title="Nova proposta" description="A geração de rascunhos precisa da API." />
        <p className="text-sm text-muted-foreground">Defina NEXT_PUBLIC_API_URL para escolher um anúncio real.</p>
      </div>
    )
  }

  if (!can("propostas")) {
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
        <PageHeader eyebrow="Propostas" title="Nova proposta" description="O gerador monta um rascunho a partir do anúncio." />
        <UpgradeNote minPlan="plus">
          Disponível para gestor ou administrador a partir do plano Plus (70 € / mês, s/ IVA).
        </UpgradeNote>
      </div>
    )
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <PageHeader
        eyebrow="Propostas"
        title="Gerar a partir de um concurso"
        description="Pesquise um anúncio aberto na base importada de dados.gov.pt."
      />
      <Input
        value={q}
        onChange={(event) => setQ(event.target.value)}
        placeholder="Objeto, entidade ou anúncio"
        aria-label="Pesquisar concurso para a proposta"
      />
      <div className="flex flex-col gap-2">
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhum concurso em aberto com esta pesquisa.</p>
        ) : null}
        {rows.map((item) => {
          const active = item.id === tenderId
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTenderId(item.id)
                setPicked(item)
              }}
              className={`rounded-xl bg-card px-4 py-3 text-left ring-1 ${active ? "ring-copper" : "ring-foreground/10"}`}
            >
              <span className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{item.title}</span>
                <StatusPill tone={toneForTender(tenderStatus(item))}>{TENDER_STATUS_LABEL[tenderStatus(item)]}</StatusPill>
              </span>
              <span className="mt-1 block text-sm text-muted-foreground">
                {item.entity} · {item.estimatedValue ? formatEUR(item.estimatedValue) : "sem preço"} ·{" "}
                {item.deadline || "sem prazo"}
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
          {existingCount > 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">Já existe um rascunho para este concurso. Pode gerar outro.</p>
          ) : null}
          <div className="mt-4 flex flex-wrap gap-2">
            <Button
              className="h-10"
              disabled={creating}
              variant={fillWithAi ? "outline" : "default"}
              onClick={() => void createDraft(false)}
            >
              Gerar rascunho
            </Button>
            <Button
              className="h-10"
              disabled={creating}
              variant={fillWithAi ? "default" : "outline"}
              onClick={() => void createDraft(true)}
            >
              Criar e preencher com IA
            </Button>
          </div>
          {creating ? <p className="mt-2 text-sm text-muted-foreground">A gerar documentos da proposta com IA...</p> : null}
        </section>
      ) : null}
    </div>
  )
}
