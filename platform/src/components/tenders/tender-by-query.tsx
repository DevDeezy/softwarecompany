"use client"

import { useSearchParams } from "next/navigation"
import { RemoteTender } from "@/components/tenders/remote-tender"
import { isRemoteEnabled } from "@/lib/remote-api"

export function TenderByQuery() {
  const id = useSearchParams().get("id") ?? ""
  if (!isRemoteEnabled()) {
    return (
      <div className="mx-auto max-w-xl">
        <h1 className="font-heading text-3xl">API em falta</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Os concursos vêm da base Postgres. Defina NEXT_PUBLIC_API_URL para os consultar.
        </p>
      </div>
    )
  }
  if (!id) {
    return (
      <div className="mx-auto max-w-xl">
        <h1 className="font-heading text-3xl">Concurso em falta</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Abra um anúncio a partir da lista.
        </p>
      </div>
    )
  }
  return <RemoteTender id={id} />
}
