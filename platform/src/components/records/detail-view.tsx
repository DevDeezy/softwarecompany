import type { ReactNode } from "react"
import Link from "next/link"
import { BackLink } from "@/components/shell/back-link"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { externalLinkLabel, type DetailField, type DetailSection } from "@/lib/record-details"
import { LocationMap, type MapLocation } from "@/components/records/location-map"
import { companyPath } from "@/lib/paths"

const wrap = "min-w-0 break-words [overflow-wrap:anywhere]"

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
    <div className="mx-auto flex w-full min-w-0 max-w-6xl flex-col gap-6">
      <div className={wrap}>
        <BackLink fallback={backHref} className="text-sm text-muted-foreground underline-offset-4 hover:underline">
          {backLabel}
        </BackLink>
        {kicker ? (
          <p className={`mt-3 text-xs font-medium tracking-[0.16em] text-copper uppercase ${wrap}`}>{kicker}</p>
        ) : null}
        <h1 className={`font-heading mt-1 text-3xl tracking-tight sm:text-4xl ${wrap}`}>{title}</h1>
        {subtitle ? <p className={`mt-2 max-w-3xl text-sm leading-6 text-muted-foreground ${wrap}`}>{subtitle}</p> : null}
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
      <div className="grid min-w-0 gap-4 lg:grid-cols-2">
        {sections.map((section) => (
          <Card key={section.id} className={section.wide ? "min-w-0 lg:col-span-2" : "min-w-0"}>
            <CardHeader>
              <CardTitle className={wrap}>{section.title}</CardTitle>
            </CardHeader>
            <CardContent className="min-w-0">
              <dl className="grid min-w-0 gap-4 sm:grid-cols-2">
                {section.fields.map((field) => {
                  const wide = field.value.length > 140 || field.value.includes("\n")
                  return (
                    <div key={`${field.label}-${field.value}`} className={wide ? `sm:col-span-2 ${wrap}` : wrap}>
                      <dt className={`text-xs text-muted-foreground ${wrap}`}>{field.label}</dt>
                      <dd className={`mt-0.5 text-sm leading-6 whitespace-pre-line ${wrap}`}>
                        <FieldValue field={field} linkNifs={section.id === "entidades"} />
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

function FieldValue({ field, linkNifs }: { field: DetailField; linkNifs: boolean }) {
  if (linkNifs && !field.href) return <NifText value={field.value} />
  if (!field.href) return field.value
  return (
    <a
      href={field.href}
      target="_blank"
      rel="noopener noreferrer"
      title={field.href}
      className={`underline-offset-4 hover:underline ${wrap}`}
    >
      {externalLinkLabel(field.label, field.value, field.href)}
    </a>
  )
}

function NifText({ value }: { value: string }) {
  const parts = value.split(/(\b\d{9}\b)/g)
  return (
    <>
      {parts.map((part, index) =>
        /^\d{9}$/.test(part) ? (
          <Link key={`${part}-${index}`} href={companyPath(part)} className="underline-offset-4 hover:underline">
            {part}
          </Link>
        ) : (
          <span key={`${part}-${index}`}>{part}</span>
        ),
      )}
    </>
  )
}
