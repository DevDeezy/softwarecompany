import Link from "next/link"
import { LockIcon } from "lucide-react"
import { buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import type { PlanId } from "@/lib/types"
import { planNameForMinimum } from "@/lib/permissions"

const TONES = {
  success: "bg-success/12 text-success",
  warning: "bg-warning/15 text-warning",
  danger: "bg-destructive/10 text-destructive",
  neutral: "bg-muted text-muted-foreground",
  copper: "bg-copper/12 text-copper",
  info: "bg-primary/10 text-primary",
} as const

export function StatusPill({
  tone,
  children,
}: {
  tone: keyof typeof TONES
  children: React.ReactNode
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap",
        TONES[tone],
      )}
    >
      <span className="size-1.5 rounded-full bg-current" />
      {children}
    </span>
  )
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string
  title: string
  description?: string
  actions?: React.ReactNode
}) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {eyebrow ? (
          <p className="text-xs font-medium tracking-[0.16em] text-copper uppercase">
            {eyebrow}
          </p>
        ) : null}
        <h1 className="font-heading mt-1 text-3xl tracking-tight text-foreground sm:text-4xl">
          {title}
        </h1>
        {description ? (
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
            {description}
          </p>
        ) : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  )
}

export function EmptyState({
  title,
  description,
}: {
  title: string
  description: string
}) {
  return (
    <div className="rounded-xl border border-dashed bg-card px-6 py-10 text-center">
      <p className="font-heading text-lg">{title}</p>
      <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
        {description}
      </p>
    </div>
  )
}

export function UpgradeNote({
  minPlan,
  children,
}: {
  minPlan: PlanId
  children: React.ReactNode
}) {
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-copper/30 bg-copper/8 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex gap-3">
        <LockIcon className="mt-0.5 size-4 shrink-0 text-copper" />
        <div className="text-sm leading-6">
          <p className="font-medium text-foreground">
            Incluído a partir do plano {planNameForMinimum(minPlan)}
          </p>
          <p className="text-muted-foreground">{children}</p>
        </div>
      </div>
      <Link
        href="/definicoes"
        className={cn(buttonVariants({ variant: "outline", size: "sm" }), "shrink-0")}
      >
        Ver planos
      </Link>
    </div>
  )
}
