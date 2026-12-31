import type { Metadata } from "next"
import { Suspense } from "react"
import { SharePack } from "@/components/share/share-pack"
import { SharePackSkeleton } from "@/components/skeletons/page-skeletons"

export const metadata: Metadata = {
  title: "Dossiê de habilitação",
}

export default function SharePage() {
  return (
    <Suspense fallback={<SharePackSkeleton />}>
      <SharePack />
    </Suspense>
  )
}
