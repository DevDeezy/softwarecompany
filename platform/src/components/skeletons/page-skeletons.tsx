import {
  Skeleton,
  SkeletonAvatar,
  SkeletonButton,
  SkeletonCard,
  SkeletonChart,
  SkeletonStatus,
  SkeletonTable,
  SkeletonText,
} from "@/components/ui/skeleton"

function HeaderSkeleton({ wide = false }: { wide?: boolean }) {
  return (
    <div className="flex flex-col gap-2">
      <Skeleton className="h-3 w-28" />
      <Skeleton className={wide ? "h-8 w-72 max-w-full" : "h-8 w-56 max-w-full"} />
      <Skeleton className="h-3 w-full max-w-xl" />
    </div>
  )
}

function FilterBarSkeleton({ fields = 8 }: { fields?: number }) {
  return (
    <section className="rounded-xl bg-white p-4 ring-1 ring-foreground/10">
      <Skeleton className="h-9 w-full rounded-md" />
      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: fields }, (_, index) => (
          <div key={index} className="flex flex-col gap-1.5">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-8 w-full rounded-md" />
          </div>
        ))}
      </div>
    </section>
  )
}

export function AssistantPanelSkeleton() {
  return (
    <div className="flex h-full min-h-[28rem] w-full flex-col bg-white lg:rounded-2xl lg:border lg:border-[#e2e8f0]">
      <div className="flex items-center justify-between border-b border-[#e2e8f0] px-4 py-3">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="size-8 rounded-md" />
      </div>
      <div className="flex gap-4 border-b border-[#e2e8f0] px-4 py-2">
        <Skeleton className="h-4 w-12" />
        <Skeleton className="h-4 w-20" />
      </div>
      <div className="flex flex-1 flex-col gap-3 px-4 py-3">
        <AssistantHistorySkeleton />
      </div>
      <div className="border-t border-[#e2e8f0] p-3">
        <div className="mb-2 flex flex-wrap gap-1">
          <Skeleton className="h-6 w-28 rounded-full" />
          <Skeleton className="h-6 w-36 rounded-full" />
          <Skeleton className="h-6 w-32 rounded-full" />
        </div>
        <Skeleton className="h-11 w-full rounded-xl" />
      </div>
    </div>
  )
}

export function AssistantHistorySkeleton() {
  return (
    <SkeletonStatus className="flex flex-col gap-3">
      <div className="flex gap-2">
        <SkeletonAvatar className="size-7" />
        <Skeleton className="h-16 w-[80%] rounded-2xl" />
      </div>
      <div className="flex flex-row-reverse gap-2">
        <SkeletonAvatar className="size-7" />
        <Skeleton className="h-10 w-[55%] rounded-2xl" />
      </div>
      <div className="flex gap-2">
        <SkeletonAvatar className="size-7" />
        <Skeleton className="h-20 w-[85%] rounded-2xl" />
      </div>
    </SkeletonStatus>
  )
}

export function ShellFallbackSkeleton() {
  return (
    <SkeletonStatus className="flex min-h-screen bg-[#f4f6fa]">
      <aside className="hidden h-screen w-[220px] shrink-0 flex-col bg-[#0f172a] md:flex">
        <div className="px-5 py-5">
          <Skeleton className="h-9 w-32 bg-[#1e293b]" />
        </div>
        <div className="flex flex-col gap-2 px-3">
          {Array.from({ length: 8 }, (_, index) => (
            <Skeleton key={index} className="h-9 w-full rounded-xl bg-[#1e293b]" />
          ))}
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 items-center border-b border-[#e2e8f0] bg-white px-4 md:px-6">
          <Skeleton className="mx-auto h-10 w-full max-w-lg rounded-full" />
        </header>
        <main className="flex-1 px-4 py-5 md:px-6">
          <DashboardSkeleton />
        </main>
      </div>
    </SkeletonStatus>
  )
}

export function DashboardSkeleton() {
  return (
    <SkeletonStatus className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <HeaderSkeleton wide />
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 3 }, (_, index) => (
          <SkeletonCard key={index}>
            <Skeleton className="h-3 w-28" />
            <Skeleton className="mt-3 h-8 w-16" />
            <Skeleton className="mt-3 h-3 w-full" />
          </SkeletonCard>
        ))}
      </section>
      <section className="grid gap-4 lg:grid-cols-5">
        <SkeletonCard className="lg:col-span-3">
          <Skeleton className="h-4 w-48" />
          <div className="mt-4 flex flex-col gap-2">
            {Array.from({ length: 4 }, (_, index) => (
              <Skeleton key={index} className="h-14 w-full rounded-lg" />
            ))}
          </div>
        </SkeletonCard>
        <SkeletonCard className="lg:col-span-2">
          <Skeleton className="h-4 w-32" />
          <SkeletonChart className="mt-4" />
          <div className="mt-4 flex flex-col gap-3">
            {Array.from({ length: 3 }, (_, index) => (
              <Skeleton key={index} className="h-10 w-full" />
            ))}
          </div>
        </SkeletonCard>
      </section>
      <section className="grid gap-4 lg:grid-cols-5">
        <SkeletonCard className="lg:col-span-3">
          <Skeleton className="h-4 w-40" />
          <div className="mt-4 flex flex-col gap-2">
            {Array.from({ length: 3 }, (_, index) => (
              <Skeleton key={index} className="h-12 w-full rounded-lg" />
            ))}
          </div>
        </SkeletonCard>
        <SkeletonCard className="lg:col-span-2">
          <Skeleton className="h-4 w-36" />
          <SkeletonText className="mt-4" lines={4} />
        </SkeletonCard>
      </section>
    </SkeletonStatus>
  )
}

export function TenderListSkeleton() {
  return (
    <SkeletonStatus className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <HeaderSkeleton wide />
      <FilterBarSkeleton fields={8} />
      <div className="hidden md:block">
        <SkeletonTable rows={8} columns={7} />
      </div>
      <div className="flex flex-col gap-3 md:hidden">
        {Array.from({ length: 5 }, (_, index) => (
          <SkeletonCard key={index}>
            <Skeleton className="h-4 w-4/5" />
            <Skeleton className="mt-3 h-3 w-1/2" />
            <Skeleton className="mt-4 h-3 w-24 self-end" />
          </SkeletonCard>
        ))}
      </div>
    </SkeletonStatus>
  )
}

export function ContractListSkeleton() {
  return (
    <SkeletonStatus className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <HeaderSkeleton wide />
      <FilterBarSkeleton fields={6} />
      <div className="flex flex-col gap-3">
        {Array.from({ length: 6 }, (_, index) => (
          <SkeletonCard key={index} className="rounded-xl">
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="mt-2 h-3 w-1/2" />
            <Skeleton className="mt-3 h-3 w-40" />
          </SkeletonCard>
        ))}
      </div>
    </SkeletonStatus>
  )
}

export function CompanyListSkeleton() {
  return (
    <SkeletonStatus className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <HeaderSkeleton wide />
      <section className="rounded-xl bg-white p-4 ring-1 ring-foreground/10">
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_16rem]">
          <Skeleton className="h-9 w-full rounded-md" />
          <Skeleton className="h-9 w-full rounded-md" />
        </div>
      </section>
      <SkeletonCard className="rounded-xl">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="mt-3 h-3 w-2/3" />
      </SkeletonCard>
      <div className="flex flex-col gap-3">
        {Array.from({ length: 6 }, (_, index) => (
          <SkeletonCard key={index} className="rounded-xl">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="mt-2 h-3 w-32" />
            <Skeleton className="mt-3 h-3 w-48" />
          </SkeletonCard>
        ))}
      </div>
    </SkeletonStatus>
  )
}

export function RecordDetailSkeleton({ backLabel = "Voltar" }: { backLabel?: string }) {
  return (
    <SkeletonStatus className="flex min-w-0 flex-col gap-4 lg:flex-row lg:items-start">
      <div className="min-w-0 flex-1">
        <p className="sr-only">{backLabel}</p>
        <Skeleton className="h-4 w-40" />
        <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <Skeleton className="h-6 w-36 rounded-full" />
            <Skeleton className="mt-3 h-7 w-full max-w-xl" />
            <Skeleton className="mt-3 h-4 w-64 max-w-full" />
          </div>
          <div className="flex flex-wrap gap-2">
            <SkeletonButton />
            <SkeletonButton />
            <SkeletonButton className="w-32" />
          </div>
        </div>
        <div className="mt-5 flex gap-3 border-b border-[#e2e8f0] pb-2">
          <Skeleton className="h-4 w-16" />
          <Skeleton className="h-4 w-16" />
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-4 w-20" />
        </div>
        <div className="mt-4 flex flex-col gap-4">
          <SkeletonCard>
            <Skeleton className="h-4 w-44" />
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              {Array.from({ length: 6 }, (_, index) => (
                <div key={index}>
                  <Skeleton className="h-3 w-24" />
                  <Skeleton className="mt-2 h-4 w-full" />
                </div>
              ))}
            </div>
          </SkeletonCard>
          <div className="grid gap-4 lg:grid-cols-2">
            <SkeletonCard>
              <Skeleton className="h-4 w-36" />
              <SkeletonText className="mt-4" lines={4} />
            </SkeletonCard>
            <SkeletonCard>
              <Skeleton className="h-4 w-32" />
              <SkeletonText className="mt-4" lines={4} />
            </SkeletonCard>
          </div>
          <SkeletonCard>
            <Skeleton className="h-4 w-48" />
            <SkeletonChart className="mt-4" />
          </SkeletonCard>
          <SkeletonCard>
            <Skeleton className="h-4 w-40" />
            <div className="mt-3 flex flex-col gap-2">
              <Skeleton className="h-14 w-full rounded-xl" />
              <Skeleton className="h-14 w-full rounded-xl" />
            </div>
          </SkeletonCard>
        </div>
      </div>
      <div className="hidden w-[350px] shrink-0 lg:block">
        <AssistantPanelSkeleton />
      </div>
    </SkeletonStatus>
  )
}

export function CompanyDetailSkeleton() {
  return (
    <SkeletonStatus className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <div>
        <Skeleton className="h-4 w-36" />
        <Skeleton className="mt-3 h-8 w-72 max-w-full" />
        <Skeleton className="mt-2 h-4 w-48" />
        <SkeletonButton className="mt-3 w-20" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <SkeletonCard key={index} className="rounded-xl">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="mt-3 h-7 w-24" />
          </SkeletonCard>
        ))}
      </div>
      <SkeletonCard className="rounded-xl">
        <Skeleton className="h-4 w-40" />
        <SkeletonText className="mt-3" lines={4} />
      </SkeletonCard>
      <SkeletonCard className="rounded-xl">
        <Skeleton className="h-4 w-28" />
        <SkeletonTable className="mt-3" rows={4} columns={3} />
      </SkeletonCard>
    </SkeletonStatus>
  )
}

export function ProposalListSkeleton() {
  return (
    <SkeletonStatus className="flex w-full flex-col gap-6">
      <div className="flex gap-3 overflow-hidden">
        {Array.from({ length: 4 }, (_, index) => (
          <section key={index} className="flex min-h-40 w-64 shrink-0 flex-col gap-3 rounded-xl bg-muted/40 p-3">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-20 w-full rounded-xl" />
            <Skeleton className="h-20 w-full rounded-xl" />
          </section>
        ))}
      </div>
    </SkeletonStatus>
  )
}

export function ProposalEditorSkeleton() {
  return (
    <SkeletonStatus className="mx-auto flex h-full min-h-0 w-full max-w-[110rem] flex-col gap-2 overflow-hidden">
      <div className="flex shrink-0 flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <Skeleton className="h-4 w-36" />
          <Skeleton className="mt-2 h-6 w-80 max-w-full" />
          <Skeleton className="mt-2 h-3 w-64 max-w-full" />
        </div>
        <div className="flex flex-wrap gap-2">
          <SkeletonButton className="w-28" />
          <SkeletonButton className="w-44" />
          <SkeletonButton className="w-28" />
        </div>
      </div>
      <div className="grid min-h-0 flex-1 gap-3 overflow-auto lg:grid-cols-[220px_minmax(0,1fr)_340px] lg:overflow-hidden">
        <div className="flex min-h-0 flex-col gap-2 rounded-xl border bg-white p-3">
          <Skeleton className="h-4 w-24" />
          {Array.from({ length: 5 }, (_, index) => (
            <Skeleton key={index} className="h-9 w-full rounded-full" />
          ))}
        </div>
        <div className="flex min-h-0 flex-col overflow-hidden rounded-xl border bg-white">
          <div className="flex gap-2 border-b px-3 py-2">
            <Skeleton className="h-8 w-28 rounded-md" />
            <Skeleton className="h-8 w-16 rounded-md" />
            <Skeleton className="h-8 w-16 rounded-md" />
          </div>
          <div className="flex flex-1 justify-center overflow-auto bg-[#f1f5f9] p-4">
            <div className="w-full max-w-[794px] rounded-sm bg-white p-8 shadow-sm" style={{ minHeight: 520 }}>
              <Skeleton className="h-5 w-2/3" />
              <SkeletonText className="mt-6" lines={8} />
              <SkeletonText className="mt-6" lines={6} />
            </div>
          </div>
        </div>
        <div className="hidden min-h-0 lg:block">
          <AssistantPanelSkeleton />
        </div>
      </div>
    </SkeletonStatus>
  )
}

export function AlertsSkeleton() {
  return (
    <SkeletonStatus className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <HeaderSkeleton wide />
      <SkeletonCard className="rounded-xl">
        <Skeleton className="h-4 w-40" />
        <SkeletonText className="mt-3" lines={2} />
      </SkeletonCard>
      <div className="flex gap-2">
        <SkeletonButton className="w-20" />
        <SkeletonButton className="w-20" />
        <SkeletonButton className="w-36" />
      </div>
      <div className="flex flex-col gap-2">
        {Array.from({ length: 5 }, (_, index) => (
          <Skeleton key={index} className="h-16 w-full rounded-xl" />
        ))}
      </div>
    </SkeletonStatus>
  )
}

export function VaultSkeleton() {
  return (
    <SkeletonStatus className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <HeaderSkeleton wide />
      <section className="grid gap-3 sm:grid-cols-3">
        {Array.from({ length: 3 }, (_, index) => (
          <SkeletonCard key={index} className="rounded-xl">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="mt-3 h-7 w-12" />
          </SkeletonCard>
        ))}
      </section>
      <div className="flex flex-wrap gap-2">
        <Skeleton className="h-9 w-48 rounded-md" />
        <Skeleton className="h-9 w-32 rounded-md" />
        <SkeletonButton className="w-40" />
      </div>
      <div className="flex flex-col gap-2">
        {Array.from({ length: 5 }, (_, index) => (
          <Skeleton key={index} className="h-16 w-full rounded-xl" />
        ))}
      </div>
    </SkeletonStatus>
  )
}

export function SettingsSkeleton() {
  return (
    <SkeletonStatus className="mx-auto flex w-full max-w-6xl flex-col gap-8">
      <HeaderSkeleton wide />
      <SkeletonCard className="rounded-xl">
        <Skeleton className="h-6 w-56" />
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {Array.from({ length: 6 }, (_, index) => (
            <Skeleton key={index} className="h-9 w-full rounded-md" />
          ))}
        </div>
      </SkeletonCard>
      <SkeletonCard className="rounded-xl">
        <Skeleton className="h-6 w-24" />
        <SkeletonText className="mt-3" lines={3} />
      </SkeletonCard>
    </SkeletonStatus>
  )
}

export function ProposalCreateSkeleton() {
  return (
    <SkeletonStatus className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <HeaderSkeleton wide />
      <Skeleton className="h-9 w-full rounded-md" />
      <div className="flex flex-col gap-2">
        {Array.from({ length: 5 }, (_, index) => (
          <Skeleton key={index} className="h-16 w-full rounded-xl" />
        ))}
      </div>
    </SkeletonStatus>
  )
}

export function SharePackSkeleton() {
  return (
    <SkeletonStatus className="mx-auto flex min-h-screen max-w-3xl flex-col gap-6 px-6 py-16">
      <div>
        <Skeleton className="h-3 w-40" />
        <Skeleton className="mt-3 h-10 w-72 max-w-full" />
        <Skeleton className="mt-3 h-4 w-full max-w-lg" />
      </div>
      <div className="flex flex-col gap-2">
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton key={index} className="h-16 w-full rounded-xl" />
        ))}
      </div>
    </SkeletonStatus>
  )
}

export function InsightsSkeleton() {
  return (
    <SkeletonStatus className="mt-4 flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-3">
        {Array.from({ length: 3 }, (_, index) => (
          <div key={index}>
            <Skeleton className="h-3 w-28" />
            <Skeleton className="mt-2 h-6 w-16" />
          </div>
        ))}
      </div>
      <SkeletonChart />
    </SkeletonStatus>
  )
}

export function SourceDocumentsSkeleton() {
  return (
    <SkeletonStatus className="mt-3 flex flex-col gap-2">
      <Skeleton className="h-14 w-full rounded-xl" />
      <Skeleton className="h-14 w-full rounded-xl" />
    </SkeletonStatus>
  )
}

export function ListRowsSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <SkeletonStatus className="flex flex-col gap-3">
      {Array.from({ length: rows }, (_, index) => (
        <Skeleton key={index} className="h-20 w-full rounded-xl" />
      ))}
    </SkeletonStatus>
  )
}

export function TableRowsSkeleton() {
  return (
    <SkeletonStatus>
      <div className="hidden md:block">
        <SkeletonTable rows={6} columns={7} />
      </div>
      <div className="md:hidden">
        <ListRowsSkeleton rows={5} />
      </div>
    </SkeletonStatus>
  )
}
