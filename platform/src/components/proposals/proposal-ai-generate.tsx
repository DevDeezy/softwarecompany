"use client"

import { useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ApiError, generateProposalAi } from "@/lib/remote-api"

export function ProposalAiGenerate({
  proposalId,
  sectionKey,
  disabled,
  onGenerated,
}: {
  proposalId: string
  sectionKey: string
  disabled?: boolean
  onGenerated: () => Promise<void> | void
}) {
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState<"all" | "section" | "new_document">("all")
  const [title, setTitle] = useState("")
  const [instructions, setInstructions] = useState("")
  const [pending, setPending] = useState(false)

  async function run() {
    setPending(true)
    try {
      await generateProposalAi(proposalId, {
        mode,
        sectionKey: mode === "section" ? sectionKey : undefined,
        title: mode === "new_document" ? title : undefined,
        instructions: instructions.trim() || undefined,
      })
      await onGenerated()
      setOpen(false)
      toast.success("Documentos atualizados. A versão anterior ficou no Histórico.")
    } catch (caught) {
      toast.error(caught instanceof ApiError ? caught.message : "Não foi possível gerar com IA.")
    } finally {
      setPending(false)
    }
  }

  return (
    <>
      <Button type="button" variant="outline" disabled={disabled} onClick={() => setOpen(true)}>
        Gerar com IA
      </Button>
      {open ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/30 p-4" onClick={() => !pending && setOpen(false)}>
          <div className="w-full max-w-md rounded-xl bg-card p-4 shadow-xl" onClick={(event) => event.stopPropagation()}>
            <h2 className="font-medium">Gerar com IA</h2>
            <p className="mt-1 text-sm text-muted-foreground">A versão atual é guardada no Histórico antes de substituir o texto.</p>
            <div className="mt-3 flex flex-col gap-2 text-sm">
              <label className="flex items-center gap-2">
                <input type="radio" checked={mode === "all"} onChange={() => setMode("all")} />
                Preencher todos os documentos
              </label>
              <label className="flex items-center gap-2">
                <input type="radio" checked={mode === "section"} onChange={() => setMode("section")} />
                Preencher documento atual
              </label>
              <label className="flex items-center gap-2">
                <input type="radio" checked={mode === "new_document"} onChange={() => setMode("new_document")} />
                Criar novo documento com IA
              </label>
              {mode === "new_document" ? (
                <Input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Plano de Segurança e Saúde" className="h-9" />
              ) : null}
              <textarea
                value={instructions}
                onChange={(event) => setInstructions(event.target.value)}
                placeholder="Orientação opcional, por exemplo: focar em prazo de 60 dias e equipa própria"
                className="min-h-20 rounded-md border bg-background px-2 py-1 text-sm"
              />
            </div>
            {pending ? <p className="mt-3 text-sm text-muted-foreground">A gerar documentos da proposta com IA...</p> : null}
            <div className="mt-4 flex justify-end gap-2">
              <Button type="button" variant="ghost" disabled={pending} onClick={() => setOpen(false)}>Cancelar</Button>
              <Button type="button" disabled={pending} onClick={() => void run()}>Gerar</Button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  )
}
