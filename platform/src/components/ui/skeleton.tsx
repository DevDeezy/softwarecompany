import type { ComponentProps, ReactNode } from "react"
import { cn } from "@/lib/utils"
import "./skeleton.css"

export function Skeleton({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("skeleton-block", className)} {...props} />
}

export function SkeletonText({
  lines = 3,
  className,
}: {
  lines?: number
  className?: string
}) {
  return (
    <div className={cn("flex flex-col gap-2", className)}>
      {Array.from({ length: lines }, (_, index) => (
        <Skeleton
          key={index}
          className={cn("h-3", index === lines - 1 ? "w-2/3" : "w-full")}
        />
      ))}
    </div>
  )
}

export function SkeletonCard({
  className,
  children,
}: {
  className?: string
  children?: ReactNode
}) {
  return (
    <div className={cn("rounded-2xl border border-[#e2e8f0] bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]", className)}>
      {children ?? (
        <>
          <Skeleton className="h-4 w-1/3" />
          <SkeletonText className="mt-3" lines={3} />
        </>
      )}
    </div>
  )
}

export function SkeletonTable({
  rows = 6,
  columns = 5,
  className,
}: {
  rows?: number
  columns?: number
  className?: string
}) {
  return (
    <div className={cn("overflow-hidden rounded-xl bg-white ring-1 ring-foreground/10", className)}>
      <div className="grid gap-3 border-b border-[#e2e8f0] px-4 py-3" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
        {Array.from({ length: columns }, (_, index) => (
          <Skeleton key={index} className="h-3 w-2/3" />
        ))}
      </div>
      {Array.from({ length: rows }, (_, row) => (
        <div
          key={row}
          className="grid gap-3 border-b border-[#f1f5f9] px-4 py-3 last:border-b-0"
          style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
        >
          {Array.from({ length: columns }, (_, column) => (
            <Skeleton key={column} className={cn("h-3", column === 0 ? "w-full" : "w-3/4")} />
          ))}
        </div>
      ))}
    </div>
  )
}

export function SkeletonAvatar({ className }: { className?: string }) {
  return <Skeleton className={cn("size-8 rounded-full", className)} />
}

export function SkeletonButton({ className }: { className?: string }) {
  return <Skeleton className={cn("h-9 w-24 rounded-full", className)} />
}

export function SkeletonChart({ className }: { className?: string }) {
  return (
    <div className={cn("flex h-36 items-end gap-2", className)}>
      {[40, 68, 52, 84, 60, 74, 48].map((height, index) => (
        <Skeleton key={index} className="flex-1 rounded-md" style={{ height: `${height}%` }} />
      ))}
    </div>
  )
}

export function SkeletonStatus({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  return (
    <div aria-busy="true" aria-live="polite" className={className}>
      <span className="sr-only">A carregar…</span>
      {children}
    </div>
  )
}
