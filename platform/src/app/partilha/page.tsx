import type { Metadata } from "next"
import { Suspense } from "react"
import { SharePack } from "@/components/share/share-pack"
import { ShellFallback } from "@/components/shell/fallback"

export const metadata: Metadata = {
  title: "Dossiê de habilitação",
}

export default function SharePage() {
  return (
    <Suspense fallback={<ShellFallback />}>
      <SharePack />
    </Suspense>
  )
}
