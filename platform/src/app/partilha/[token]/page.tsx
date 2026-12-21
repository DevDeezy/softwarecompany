import type { Metadata } from "next"
import Link from "next/link"

export const metadata: Metadata = {
  title: "Dossiê de habilitação",
}

export function generateStaticParams() {
  return [{ token: "ligacao" }]
}

export default function LegacySharePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col gap-3 px-6 py-16">
      <h1 className="font-heading text-3xl">Ligação antiga</h1>
      <p className="text-sm text-muted-foreground">
        Os dossiês passam a abrir com o identificador na query. Peça uma ligação nova em Cofre.
      </p>
      <Link href="/partilha" className="text-sm underline">Abrir a página de partilha</Link>
    </main>
  )
}
