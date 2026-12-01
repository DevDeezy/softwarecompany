import Link from "next/link"
import { Mark } from "@/components/mark"
import { StatusPill } from "@/components/common"
import { formatDate } from "@/lib/format"
import { DOC_TONE_LABEL, toneForDoc } from "@/lib/labels"
import { documentTone, packDocuments } from "@/lib/queries"
import { COMPANY } from "@/mock/company"

export function SharePack() {
  const documents = packDocuments()

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b bg-sidebar text-sidebar-foreground">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-4 px-6 py-5">
          <div className="flex items-center gap-2">
            <Mark className="size-6 text-sidebar-primary" />
            <span className="font-heading text-xl text-white">Pórtico</span>
          </div>
          <Link href="/" className="text-sm underline-offset-4 hover:underline">
            Entrar
          </Link>
        </div>
      </header>
      <main className="mx-auto flex max-w-3xl flex-col gap-6 px-6 py-10">
        <p className="text-xs font-medium tracking-[0.16em] text-copper uppercase">
          Dossiê de habilitação
        </p>
        <h1 className="font-heading text-4xl tracking-tight">{COMPANY.name}</h1>
        <p className="text-sm leading-6 text-muted-foreground">
          Ligação de demonstração partilhada pela empresa. Não pede sessão e
          não regista acessos. NIPC {COMPANY.nipc} · alvará n.º {COMPANY.alvara}{" "}
          · {COMPANY.address}.
        </p>
        <p className="rounded-xl bg-copper/10 px-4 py-3 text-sm">
          Pacote preparado para juntar a uma proposta. O comprovativo do IMPIC
          já expirado não entra. As datas usam 1 de dezembro de 2026 como
          referência.
        </p>
        <div className="flex flex-col gap-2">
          {documents.map((document) => {
            const tone = documentTone(document)
            return (
              <article
                key={document.id}
                className="flex flex-col gap-1 rounded-xl bg-card px-4 py-3 ring-1 ring-foreground/10 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <p className="text-sm font-medium">{document.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {document.issuer} · {document.reference}
                    {document.expiresAt
                      ? ` · ${formatDate(document.expiresAt)}`
                      : " · validade indeterminada"}
                  </p>
                </div>
                <StatusPill tone={toneForDoc(tone)}>{DOC_TONE_LABEL[tone]}</StatusPill>
              </article>
            )
          })}
        </div>
      </main>
    </div>
  )
}
