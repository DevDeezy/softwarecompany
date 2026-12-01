"use client"

import { toast } from "sonner"
import { Check, Minus } from "lucide-react"
import { PageHeader, StatusPill } from "@/components/common"
import { Button } from "@/components/ui/button"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { formatEUR, classCeiling } from "@/lib/format"
import { CAPABILITIES } from "@/lib/permissions"
import { habilitacao } from "@/lib/queries"
import { useWorkspace } from "@/lib/workspace"
import { COMPANY, QUALIFICATIONS, USERS } from "@/mock/company"
import { ALVARA_CLASSES, PLANS, ROLE_LABELS } from "@/mock/taxonomy"
import { cn } from "@/lib/utils"

export function SettingsView() {
  const { user, plan, setPlan, can, resetDemo, seats } = useWorkspace()
  if (!user) return null
  const overSeats = plan.seats != null && seats.length > plan.seats

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-8">
      <PageHeader
        eyebrow="Conta"
        title="Definições"
        description="Lugares, papéis e o plano de demonstração. Não há faturação nem diretório de identidades nesta fase."
      />

      <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <h2 className="font-heading text-2xl">{COMPANY.name}</h2>
        <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
          <Item label="NIPC" value={COMPANY.nipc} />
          <Item label="Sede" value={COMPANY.address} />
          <Item label="Alvará IMPIC" value={`n.º ${COMPANY.alvara}`} />
          <Item label="CAE" value={COMPANY.cae} />
          <Item label="Email" value={COMPANY.email} />
          <Item label="Telefone" value={COMPANY.phone} />
        </dl>
        <h3 className="mt-5 text-sm font-medium">Habilitações no alvará</h3>
        <ul className="mt-2 flex flex-col gap-1 text-sm">
          {QUALIFICATIONS.map((item) => {
            const label = habilitacao(item.subcategoryId, item.classe)
            return (
              <li key={item.subcategoryId}>
                {label.long} — {label.subcategory.name} ({classCeiling(item.classe)})
              </li>
            )
          })}
        </ul>
        <p className="mt-3 text-xs text-muted-foreground">
          Classes da Portaria n.º 212/2022:{" "}
          {ALVARA_CLASSES.map((item) =>
            item.max == null
              ? `classe ${item.classe} acima de 19 000 000 €`
              : `classe ${item.classe} ${classCeiling(item.classe)}`,
          ).join("; ")}
          .
        </p>
      </section>

      <section className="flex flex-col gap-3">
        <div>
          <h2 className="font-heading text-2xl">Plano</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Preços mensais, por empresa, sem IVA. O plano ativo nesta
            demonstração é {plan.name}.
            {can("lugares")
              ? " Como administrador, pode mudá-lo para ver o que cada patamar abre."
              : " Só o administrador muda o plano."}
          </p>
        </div>
        {overSeats ? (
          <p className="rounded-xl bg-warning/12 px-4 py-3 text-sm text-warning">
            A empresa tem {USERS.length} lugares ocupados e o plano {plan.name}{" "}
            inclui {plan.seats}. É um aviso de demonstração: ninguém é
            bloqueado.
          </p>
        ) : null}
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {PLANS.map((item) => {
            const current = item.id === plan.id
            return (
              <article
                key={item.id}
                className={cn(
                  "flex flex-col rounded-xl bg-card p-4 ring-1",
                  current ? "ring-copper" : "ring-foreground/10",
                )}
              >
                <div className="flex items-center justify-between">
                  <h3 className="font-heading text-xl">{item.name}</h3>
                  {current ? <StatusPill tone="copper">Atual</StatusPill> : null}
                </div>
                <p className="font-heading mt-2 text-3xl tabular-nums">
                  {formatEUR(item.price)}
                </p>
                <p className="text-xs text-muted-foreground">por mês, s/ IVA</p>
                <p className="mt-2 text-sm">{item.summary}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {item.seats == null ? "Lugares sem limite indicado" : `${item.seats} lugares`}
                </p>
                <ul className="mt-3 flex flex-1 flex-col gap-1.5 text-sm">
                  {item.points.map((point) => (
                    <li key={point} className="flex gap-2">
                      <Check className="mt-0.5 size-3.5 shrink-0 text-success" />
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>
                <Button
                  className="mt-4"
                  variant={current ? "outline" : "default"}
                  disabled={!can("lugares") || current}
                  onClick={() => {
                    setPlan(item.id)
                    toast.success(`Plano de demonstração: ${item.name}.`)
                  }}
                >
                  {current ? "Plano em uso" : `Usar ${item.name}`}
                </Button>
              </article>
            )
          })}
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="font-heading text-2xl">Lugares</h2>
        <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Nome</TableHead>
                <TableHead>Função</TableHead>
                <TableHead>Papel</TableHead>
                <TableHead>Último acesso</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {seats.map((seat) => (
                <TableRow key={seat.id}>
                  <TableCell>
                    <span className="font-medium">{seat.name}</span>
                    <span className="block text-xs text-muted-foreground">
                      {seat.email}
                    </span>
                  </TableCell>
                  <TableCell>{seat.job}</TableCell>
                  <TableCell>{ROLE_LABELS[seat.role]}</TableCell>
                  <TableCell>{seat.lastSeen}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        <p className="text-xs text-muted-foreground">
          Não é possível convidar pessoas nesta fase. Os seis lugares são fixos
          na demonstração.
        </p>
      </section>

      <section className="flex flex-col gap-3">
        <div>
          <h2 className="font-heading text-2xl">Matriz de papéis</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            O papel decide quem age. O plano decide se a capacidade existe na
            conta. As duas condições têm de se verificar.
          </p>
        </div>
        <div className="overflow-x-auto rounded-xl bg-card ring-1 ring-foreground/10">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Capacidade</TableHead>
                <TableHead>Plano mínimo</TableHead>
                <TableHead>Administrador</TableHead>
                <TableHead>Gestor</TableHead>
                <TableHead>Colaborador</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {CAPABILITIES.map((capability) => (
                <TableRow key={capability.id}>
                  <TableCell>{capability.label}</TableCell>
                  <TableCell className="capitalize">{capability.minPlan}</TableCell>
                  {(["admin", "gestor", "colaborador"] as const).map((role) => (
                    <TableCell key={role}>
                      {capability.roles.includes(role) ? (
                        <Check className="size-4 text-success" aria-label="Sim" />
                      ) : (
                        <Minus className="size-4 text-muted-foreground" aria-label="Não" />
                      )}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </section>

      {can("lugares") ? (
        <section className="rounded-xl border border-dashed p-4">
          <h2 className="font-medium">Repor a demonstração</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Volta ao plano Full, às regras iniciais e aos dois rascunhos de
            proposta. Mantém o perfil com que entrou.
          </p>
          <Button
            className="mt-3"
            variant="outline"
            onClick={() => {
              resetDemo()
              toast.success("Demonstração reposta.")
            }}
          >
            Repor dados
          </Button>
        </section>
      ) : null}
    </div>
  )
}

function Item({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd>{value}</dd>
    </div>
  )
}
