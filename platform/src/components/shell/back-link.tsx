"use client"

import { useRouter } from "next/navigation"
import { useSyncExternalStore } from "react"
import { ArrowLeft } from "lucide-react"
import { Button } from "@/components/ui/button"
import { fallbackFor, navServerSnapshot, navSnapshot, performBack, subscribeNav } from "@/lib/nav-history"
import { cn } from "@/lib/utils"

export function BackButton({ pathname }: { pathname: string }) {
  const router = useRouter()
  const snap = useSyncExternalStore(subscribeNav, navSnapshot, navServerSnapshot)
  const fallback = fallbackFor(pathname)
  const destination = snap.previous ?? fallback
  if (!snap.ready || !destination) return null
  return (
    <Button
      variant="ghost"
      size="sm"
      className="shrink-0"
      onClick={() => performBack((href) => router.push(href), fallback)}
    >
      <ArrowLeft />
      Voltar
    </Button>
  )
}

export function BackLink({
  fallback,
  className,
  children,
}: {
  fallback: string
  className?: string
  children: React.ReactNode
}) {
  const router = useRouter()
  return (
    <button
      type="button"
      className={cn("text-left", className)}
      onClick={() => performBack((href) => router.push(href), fallback)}
    >
      {children}
    </button>
  )
}
