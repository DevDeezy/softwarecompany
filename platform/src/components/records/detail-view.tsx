import type { ReactNode } from "react"
import { BackLink } from "@/components/shell/back-link"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import type { DetailSection } from "@/lib/record-details"
import { LocationMap, type MapLocation } from "@/components/records/location-map"

const NAMED_LINKS = new Set(["Ver no BASE", "Diário da República", "PDF do anúncio"])

export function DetailView({
  backHref,
  backLabel,
  kicker,
  title,
  subtitle,
  badges,
  sections,
  location,
  children,
}: {
  backHref: string
  backLabel: string
  kicker?: string
  title: string
  subtitle?: string
  badges?: string[]
  sections: DetailSection[]
  location?: MapLocation | null
  children?: ReactNode
}) {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <div>
        <BackLink fallback={backHref} className="text-sm text-muted-foreground underline-offset-4 hover:underline">
          {backLabel}
        </BackLink>
        {kicker ? (
          <p className="mt-3 text-xs font-medium tracking-[0.16em] text-copper uppercase">{kicker}</p>
        ) : null}
        <h1 className="font-heading mt-1 text-3xl tracking-tight sm:text-4xl">{title}</h1>
        {subtitle ? <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">{subtitle}</p> : null}
        {badges && badges.length > 0 ? (
          <div className="mt-3 flex flex-wrap gap-2">
            {badges.map((badge) => (
              <span key={badge} className="rounded-full bg-muted px-2.5 py-1 text-xs text-muted-foreground">
                {badge}
              </span>
            ))}
          </div>
        ) : null}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        {sections.map((section) => (
          <Card key={section.id} className={section.wide ? "lg:col-span-2" : undefined}>
            <CardHeader>
              <CardTitle>{section.title}</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="grid gap-4 sm:grid-cols-2">
                {section.fields.map((field) => {
                  const wide = field.value.length > 140 || field.value.includes("\n")
                  return (
                    <div key={`${field.label}-${field.value}`} className={wide ? "sm:col-span-2" : undefined}>
                      <dt className="text-xs text-muted-foreground">{field.label}</dt>
                      <dd className="mt-0.5 text-sm leading-6 whitespace-pre-line">
                        {field.href ? (
                          <a href={field.href} target="_blank" rel="noopener noreferrer" className="underline-offset-4 hover:underline">
                            {NAMED_LINKS.has(field.label) ? "Abrir" : field.value}
                          </a>
                        ) : (
                          field.value
                        )}
                      </dd>
                    </div>
                  )
                })}
              </dl>
              {section.id === "entidades" && location ? <LocationMap location={location} /> : null}
            </CardContent>
          </Card>
        ))}
      </div>
      {children}
    </div>
  )
}
