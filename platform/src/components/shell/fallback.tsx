import { Mark } from "@/components/mark"

export function ShellFallback() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background">
      <div className="flex items-center gap-3 text-sm text-muted-foreground">
        <Mark className="size-7 text-primary" />
        <span>A carregar o Pórtico…</span>
      </div>
    </div>
  )
}
