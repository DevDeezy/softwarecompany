"use client"

import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useEffect, useRef, useState } from "react"
import {
  Bell,
  FilePenLine,
  Building2,
  FileSignature,
  Landmark,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  Settings,
  ShieldCheck,
} from "lucide-react"
import { Mark } from "@/components/mark"
import { BackButton } from "@/components/shell/back-link"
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

function titleFor(pathname: string) {
  if (pathname.startsWith("/propostas/nova")) return "Nova proposta"
  if (pathname.startsWith("/propostas/")) return "Proposta"
  if (pathname.startsWith("/propostas")) return "Propostas"
  if (pathname.startsWith("/contratos/")) return "Contrato"
  if (pathname.startsWith("/contratos")) return "Contratos"
  if (pathname.startsWith("/empresas/")) return "Empresa"
  if (pathname.startsWith("/empresas")) return "Empresas"
  if (pathname.startsWith("/concursos/")) return "Concurso"
  if (pathname.startsWith("/concursos")) return "Concursos"
  if (pathname.startsWith("/alertas")) return "Alertas"
  if (pathname.startsWith("/cofre")) return "Cofre"
  if (pathname.startsWith("/definicoes")) return "Definições"
  return "Painel"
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
              "flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition-colors",
              active
                ? "bg-sidebar-accent text-sidebar-accent-foreground"
                : "text-sidebar-foreground/75 hover:bg-sidebar-accent/70 hover:text-sidebar-accent-foreground",
            )}
          >
            <Icon className="size-4 shrink-0" />
            <span className="flex-1">{item.label}</span>
            {item.href === "/alertas" && unread > 0 ? (
              <span className="rounded-full bg-sidebar-primary px-1.5 text-[11px] font-semibold text-sidebar-primary-foreground">
                {unread}
              </span>
            ) : null}
            {isLocked ? (
              <span className="inline-flex items-center gap-1 text-[11px] text-sidebar-primary">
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

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const router = useRouter()
  const popQueued = useRef(false)
  const {
    ready,
    user,
    plan,
    logout,
  } = useWorkspace()
  const [open, setOpen] = useState(false)
  const [unread, setUnread] = useState(0)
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

  const brand = (
    <Link href="/painel" className="flex items-center gap-2.5 px-2">
      <span className="flex size-9 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
        <Mark className="size-5" />
      </span>
      <span>
        <span className="font-heading block text-lg leading-none text-white">
          Pórtico
        </span>
        <span className="text-[11px] tracking-wide text-sidebar-foreground/60">
          {companyName}
        </span>
      </span>
    </Link>
  )

  return (
    <div className="flex min-h-screen bg-background">
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col bg-sidebar text-sidebar-foreground md:flex">
        <div className="px-4 py-5">{brand}</div>
        <div className="flex-1 px-3">
          <NavLinks
            pathname={pathname}
            locked={locked}
            unread={unread}
          />
        </div>
        <div className="border-t border-sidebar-border px-3 py-3">
          <button
            type="button"
            onClick={endSession}
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-sidebar-foreground/75 transition-colors hover:bg-sidebar-accent/70 hover:text-sidebar-accent-foreground"
          >
            <LogOut className="size-4 shrink-0" />
            <span className="flex-1 text-left">Terminar sessão</span>
          </button>
          <p className="px-3 pt-3 text-[11px] leading-5 text-sidebar-foreground/55">
            Anúncios importados de dados.gov.pt, BASE e Diário da República
          </p>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b bg-card/90 px-4 backdrop-blur md:px-6">
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger
              render={
                <Button variant="outline" size="icon" className="md:hidden" />
              }
              aria-label="Abrir navegação"
            >
              <Menu />
            </SheetTrigger>
            <SheetContent
              side="left"
              className="w-72 border-sidebar-border bg-sidebar p-0 text-sidebar-foreground"
            >
              <div className="px-4 py-5">{brand}</div>
              <div className="flex h-full flex-col">
                <div className="px-3">
                  <NavLinks
                    pathname={pathname}
                    onNavigate={() => setOpen(false)}
                    locked={locked}
                    unread={unread}
                  />
                </div>
                <div className="mt-auto border-t border-sidebar-border px-3 py-3">
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false)
                      endSession()
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-sidebar-foreground/75 transition-colors hover:bg-sidebar-accent/70 hover:text-sidebar-accent-foreground"
                  >
                    <LogOut className="size-4 shrink-0" />
                    <span className="flex-1 text-left">Terminar sessão</span>
                  </button>
                </div>
              </div>
            </SheetContent>
          </Sheet>

          <BackButton pathname={pathname} />

          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{titleFor(pathname)}</p>
            <p className="truncate text-xs text-muted-foreground md:hidden">
              {ROLE_LABELS[user.role]} · {plan.name}
            </p>
          </div>

          <span className="hidden rounded-full bg-copper/12 px-2.5 py-1 text-xs font-medium text-copper sm:inline">
            Plano {plan.name}
          </span>

          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="outline" size="sm" />}>
              <span className="max-w-28 truncate sm:max-w-none">{user.name}</span>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-72">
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
        </header>
        <main className="flex-1 px-4 py-6 md:px-8 md:py-8">{children}</main>
      </div>
    </div>
  )
}
