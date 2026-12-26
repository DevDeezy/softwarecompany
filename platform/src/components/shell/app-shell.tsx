"use client"

import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { FormEvent, useEffect, useRef, useState } from "react"
import {
  Bell,
  Building2,
  ChevronUp,
  FilePenLine,
  FileSignature,
  Landmark,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
} from "lucide-react"
import { Mark } from "@/components/mark"
import { ShellFallback } from "@/components/shell/fallback"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet"
import { recordVisit } from "@/lib/nav-history"
import { planAtLeast } from "@/lib/permissions"
import { fetchLiveAlerts, isRemoteEnabled } from "@/lib/remote-api"
import { readAccount, readToken } from "@/lib/session"
import { useWorkspace } from "@/lib/workspace"
import { ROLE_LABELS } from "@/mock/taxonomy"
import { cn } from "@/lib/utils"
import type { PlanId } from "@/lib/types"

const NAV = [
  { href: "/painel", label: "Painel", icon: LayoutDashboard, minPlan: "core" },
  { href: "/concursos", label: "Concursos", icon: Landmark, minPlan: "core" },
  { href: "/contratos", label: "Contratos", icon: FileSignature, minPlan: "core" },
  { href: "/empresas", label: "Empresas", icon: Building2, minPlan: "core" },
  { href: "/alertas", label: "Alertas", icon: Bell, minPlan: "core" },
  { href: "/cofre", label: "Cofre", icon: ShieldCheck, minPlan: "core" },
  { href: "/propostas", label: "Propostas", icon: FilePenLine, minPlan: "plus" },
  { href: "/definicoes", label: "Definições", icon: Settings, minPlan: "core" },
] as const

function isActive(pathname: string, href: string) {
  if (href === "/painel") return pathname === "/painel"
  return pathname === href || pathname.startsWith(`${href}/`)
}

function NavLinks({
  pathname,
  onNavigate,
  locked,
  unread,
}: {
  pathname: string
  onNavigate?: () => void
  locked: (minPlan: PlanId) => boolean
  unread: number
}) {
  return (
    <nav className="flex flex-col gap-1">
      {NAV.map((item) => {
        const Icon = item.icon
        const active = isActive(pathname, item.href)
        const isLocked = locked(item.minPlan)
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            className={cn(
              "flex items-center gap-2.5 rounded-full px-3 py-2 text-sm transition-colors",
              active ? "bg-[#2563eb] text-white" : "text-[#94a3b8] hover:bg-[#1e293b] hover:text-white",
            )}
          >
            <Icon className="size-4 shrink-0" />
            <span className="flex-1">{item.label}</span>
            {item.href === "/alertas" && unread > 0 ? (
              <span className="rounded-full bg-[#f59e0b] px-1.5 text-[11px] font-semibold text-[#0f172a]">{unread}</span>
            ) : null}
            {isLocked ? (
              <span className="inline-flex items-center gap-1 text-[11px] text-[#f59e0b]">
                <Lock className="size-3" />
                Plus
              </span>
            ) : null}
          </Link>
        )
      })}
    </nav>
  )
}

function AiCard({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <div className="mx-3 mb-3 rounded-2xl border border-white/10 bg-[#172554]/70 p-3 text-white">
      <p className="flex items-center gap-1.5 text-sm font-medium">
        <Sparkles className="size-4 text-[#93c5fd]" />
        Powered by AI
      </p>
      <p className="mt-1 text-xs leading-5 text-slate-300">Encontre, resuma e analise contratos públicos com IA.</p>
      <Link href="/concursos" onClick={onNavigate} className="mt-2 inline-block text-xs font-medium text-[#93c5fd] hover:underline">
        Abrir concursos
      </Link>
    </div>
  )
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const router = useRouter()
  const popQueued = useRef(false)
  const { ready, user, plan, logout } = useWorkspace()
  const [open, setOpen] = useState(false)
  const [unread, setUnread] = useState(0)
  const [query, setQuery] = useState("")
  const companyName = readAccount()?.companyName || "Conta"

  useEffect(() => {
    if (ready && !user) router.replace("/")
  }, [ready, user, router])

  useEffect(() => {
    const onPop = () => {
      popQueued.current = true
    }
    window.addEventListener("popstate", onPop)
    return () => window.removeEventListener("popstate", onPop)
  }, [])

  useEffect(() => {
    const popped = popQueued.current
    popQueued.current = false
    recordVisit(`${pathname}${window.location.search}`, popped)
  }, [pathname, searchParams])

  useEffect(() => {
    const onShow = (event: PageTransitionEvent) => {
      if (event.persisted && !readToken()) router.replace("/")
    }
    window.addEventListener("pageshow", onShow)
    return () => window.removeEventListener("pageshow", onShow)
  }, [router])

  function endSession() {
    void logout().then(() => router.replace("/"))
  }

  function search(event: FormEvent) {
    event.preventDefault()
    const q = query.trim()
    router.push(q ? `/concursos/?q=${encodeURIComponent(q)}` : "/concursos/")
  }

  useEffect(() => {
    if (!isRemoteEnabled()) return
    let cancelled = false
    fetchLiveAlerts()
      .then((body) => {
        if (!cancelled) setUnread(body.unread)
      })
      .catch(() => {
        if (!cancelled) setUnread(0)
      })
    return () => {
      cancelled = true
    }
  }, [pathname])

  if (!user) return <ShellFallback />

  const locked = (minPlan: PlanId) => !planAtLeast(plan.id, minPlan)
  const initial = (user.name || companyName || "P").trim().slice(0, 1).toUpperCase()

  const brand = (
    <Link href="/painel" className="flex items-center gap-2.5 px-2">
      <span className="flex size-9 items-center justify-center rounded-xl bg-[#f59e0b] text-[#0f172a]">
        <Mark className="size-5" />
      </span>
      <span>
        <span className="flex items-center gap-1.5 text-lg font-semibold leading-none text-white">
          Pórtico
          <span className="rounded-full bg-white/10 px-1.5 py-0.5 text-[10px] font-medium tracking-wide text-[#93c5fd]">AI</span>
        </span>
        <span className="text-[11px] tracking-wide text-slate-400">{companyName}</span>
      </span>
    </Link>
  )

  const userMenu = (
    <DropdownMenu>
      <DropdownMenuTrigger className="flex w-full items-center gap-2 rounded-xl px-2 py-2 text-left hover:bg-[#1e293b]">
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-[#2563eb] text-sm font-semibold text-white">{initial}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm text-white">{user.name}</span>
          <span className="block truncate text-[11px] text-slate-400">{companyName}</span>
        </span>
        <ChevronUp className="size-4 text-slate-400" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuLabel>
          {user.job}
          <span className="mt-0.5 block font-normal text-muted-foreground">
            {ROLE_LABELS[user.role]} · {user.email}
          </span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={endSession}>
          <LogOut />
          Terminar sessão
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )

  return (
    <div className="flex h-screen overflow-hidden bg-[#f4f6fa]">
      <aside className="sticky top-0 hidden h-screen w-[220px] shrink-0 flex-col bg-[#0f172a] text-slate-200 md:flex">
        <div className="px-3 py-5">{brand}</div>
        <div className="flex-1 overflow-auto px-3">
          <NavLinks pathname={pathname} locked={locked} unread={unread} />
        </div>
        <AiCard />
        <div className="border-t border-white/10 px-2 py-3">{userMenu}</div>
      </aside>

      <div className="flex h-screen min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 grid h-16 w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 border-b border-[#e2e8f0] bg-white px-4 md:grid-cols-[1fr_minmax(0,32rem)_1fr] md:px-6">
          <div className="justify-self-start">
            <Sheet open={open} onOpenChange={setOpen}>
              <SheetTrigger render={<Button variant="outline" size="icon" className="md:hidden" />} aria-label="Abrir navegação">
                <Menu />
              </SheetTrigger>
              <SheetContent side="left" className="w-72 border-sidebar-border bg-[#0f172a] p-0 text-slate-200">
                <div className="px-3 py-5">{brand}</div>
                <div className="flex h-full flex-col">
                  <div className="px-3">
                    <NavLinks pathname={pathname} onNavigate={() => setOpen(false)} locked={locked} unread={unread} />
                  </div>
                  <div className="mt-auto pb-4">
                    <AiCard onNavigate={() => setOpen(false)} />
                    <div className="px-2">{userMenu}</div>
                  </div>
                </div>
              </SheetContent>
            </Sheet>
          </div>

          <form onSubmit={search} className="relative w-full min-w-0 justify-self-center">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#64748b]" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Pesquisar concursos, empresas..."
              aria-label="Pesquisar concursos"
              className="h-10 w-full rounded-full border border-[#e2e8f0] bg-[#f8fafc] pr-4 pl-9 text-sm outline-none focus:border-[#2563eb]"
            />
          </form>

          <div className="flex items-center gap-2 justify-self-end">
            <Link href="/alertas" className="relative grid size-10 place-items-center rounded-full border border-[#e2e8f0] text-[#0f172a]" aria-label="Alertas">
              <Bell className="size-4" />
              {unread > 0 ? <span className="absolute top-2 right-2 size-2 rounded-full bg-red-500" /> : null}
            </Link>
            <span className="grid size-9 place-items-center rounded-full bg-[#0f172a] text-sm font-semibold text-white" title={user.name}>
              {initial}
            </span>
          </div>
        </header>
        <main className={pathname.startsWith("/propostas/ver") ? "min-h-0 min-w-0 flex-1 overflow-hidden px-3 py-3 md:px-4" : "min-h-0 min-w-0 flex-1 overflow-auto px-4 py-5 md:px-6 md:py-6"}>{children}</main>
      </div>
    </div>
  )
}
