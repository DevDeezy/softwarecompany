"use client"

import { useEffect, useState } from "react"
import { toast } from "sonner"
import { Check, Minus } from "lucide-react"
import { PageHeader, StatusPill } from "@/components/common"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { formatDateTime, formatEUR, classCeiling } from "@/lib/format"
import { CAPABILITIES } from "@/lib/permissions"
import { habilitacao } from "@/lib/queries"
import {
  ApiError,
  addQualification,
  changePassword,
  createMember,
  fetchCompany,
  isRemoteEnabled,
  removeQualification,
  saveCompany,
  type CompanyMember,
  type CompanyProfile,
} from "@/lib/remote-api"
import { useWorkspace } from "@/lib/workspace"
import { ALVARA_CLASSES, PLANS, ROLE_LABELS, SUBCATEGORIES } from "@/mock/taxonomy"
import { cn } from "@/lib/utils"
import { useDelayedFlag } from "@/lib/use-delayed-flag"
import { SettingsSkeleton } from "@/components/skeletons/page-skeletons"

export function SettingsView() {
  const { user, plan, can } = useWorkspace()
  const remote = isRemoteEnabled()
  const [company, setCompany] = useState<CompanyProfile | null>(null)
  const [qualifications, setQualifications] = useState<{ subcategoryId: string; classe: number }[]>([])
  const [members, setMembers] = useState<CompanyMember[]>([])
  const [planInfo, setPlanInfo] = useState<{ name: string; price: string | number | null; seats: number | null; summary: string } | null>(null)
  const [companyReady, setCompanyReady] = useState(!remote)
  const showSettingsSkeleton = useDelayedFlag(remote && !companyReady)

  useEffect(() => {
    if (!remote) return
    let cancelled = false
    fetchCompany()
      .then((body) => {
        if (cancelled) return
        setCompany(body.company)
        setQualifications(body.qualifications)
        setMembers(body.members)
        setPlanInfo(body.plan)
      })
      .catch((caught: unknown) => {
        if (!cancelled) toast.error(caught instanceof ApiError ? caught.message : "Não foi possível ler a empresa.")
      })
      .finally(() => {
        if (!cancelled) setCompanyReady(true)
      })
    return () => {
      cancelled = true
    }
  }, [remote])

  if (!user) return null
  if (remote && !companyReady) return showSettingsSkeleton ? <SettingsSkeleton /> : null
  const seats = planInfo?.seats ?? plan.seats
  const overSeats = seats != null && members.length > seats

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-8">
      <PageHeader
        eyebrow="Conta"
        title="Definições"
        description="Empresa, lugares e plano gravados na conta. A faturação ainda não está ligada, por isso o plano não se muda aqui."
      />

      {isRemoteEnabled() ? <ChangePasswordCard email={user.email} /> : null}
      {isRemoteEnabled() ? (
        <CompanyCard
          canEdit={can("lugares")}
          company={company}
          qualifications={qualifications}
          onChange={(next) => {
            setCompany(next.company)
            setQualifications(next.qualifications)
            setMembers(next.members)
            setPlanInfo(next.plan)
          }}
        />
      ) : null}
      <p className="text-xs text-muted-foreground">
        Classes da Portaria n.º 212/2022:{" "}
        {ALVARA_CLASSES.map((item) =>
          item.max == null
            ? `classe ${item.classe} acima de 19 000 000 €`
            : `classe ${item.classe} ${classCeiling(item.classe)}`,
        ).join("; ")}
        .
      </p>

      <section className="flex flex-col gap-3">
        <div>
          <h2 className="font-heading text-2xl">Plano</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            O plano desta conta é {planInfo?.name ?? plan.name}. Os preços são os da tabela de planos. Não há cobrança nesta instalação.
          </p>
        </div>
        {overSeats ? (
          <p className="rounded-xl bg-warning/12 px-4 py-3 text-sm text-warning">
            A empresa tem {members.length} pessoas e o plano {planInfo?.name ?? plan.name} inclui {seats}.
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
                <p className="mt-4 text-xs text-muted-foreground">
                  {current ? "Plano em uso nesta conta." : "Mudar de plano ainda não está disponível."}
                </p>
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
              {members.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={4} className="text-sm text-muted-foreground">
                    Ainda não há outras pessoas nesta conta.
                  </TableCell>
                </TableRow>
              ) : null}
              {members.map((seat) => (
                <TableRow key={seat.id}>
                  <TableCell>
                    <span className="font-medium">{seat.name}</span>
                    <span className="block text-xs text-muted-foreground">{seat.email}</span>
                  </TableCell>
                  <TableCell>{seat.jobTitle || "—"}</TableCell>
                  <TableCell>{ROLE_LABELS[seat.role]}</TableCell>
                  <TableCell>{seat.lastLoginAt ? formatDateTime(seat.lastLoginAt) : "Ainda sem acesso"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        {can("lugares") ? <InviteMember onCreated={setMembers} /> : (
          <p className="text-xs text-muted-foreground">Só um administrador cria lugares.</p>
        )}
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

    </div>
  )
}

function CompanyCard({
  canEdit,
  company,
  qualifications,
  onChange,
}: {
  canEdit: boolean
  company: CompanyProfile | null
  qualifications: { subcategoryId: string; classe: number }[]
  onChange: (next: Awaited<ReturnType<typeof fetchCompany>>) => void
}) {
  const [form, setForm] = useState<CompanyProfile | null>(company)
  const [subcategoryId, setSubcategoryId] = useState("1.1")
  const [classe, setClasse] = useState("1")
  useEffect(() => {
    if (company) return
    let cancelled = false
    fetchCompany()
      .then((body) => {
        if (cancelled) return
        setForm(body.company)
        onChange(body)
      })
      .catch((caught: unknown) => {
        if (!cancelled) toast.error(caught instanceof ApiError ? caught.message : "Não foi possível ler a empresa.")
      })
    return () => {
      cancelled = true
    }
    // The parent setter identity changes every render; load the company once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [company])
  const shown = form ?? company
  if (!shown) {
    return (
      <div aria-busy="true" className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <span className="sr-only">A carregar…</span>
        <div className="skeleton-block h-6 w-56" />
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="skeleton-block h-9 w-full" />
          <div className="skeleton-block h-9 w-full" />
          <div className="skeleton-block h-9 w-full" />
          <div className="skeleton-block h-9 w-full" />
        </div>
      </div>
    )
  }
  return (
    <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
      <h2 className="font-heading text-2xl">{shown.name}</h2>
      <form
        className="mt-3 grid gap-3 text-sm sm:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault()
          if (!canEdit || !form) return
          saveCompany(form)
            .then(onChange)
            .then(() => toast.success("Empresa guardada."))
            .catch((caught: unknown) => toast.error(caught instanceof ApiError ? caught.message : "Não foi possível guardar."))
        }}
      >
        {(
          [
            ["name", "Nome"],
            ["shortName", "Nome curto"],
            ["nipc", "NIPC"],
            ["address", "Sede"],
            ["alvaraNumber", "Alvará IMPIC"],
            ["cae", "CAE"],
            ["email", "Email"],
            ["phone", "Telefone"],
          ] as const
        ).map(([key, label]) => (
          <div key={key}>
            <Label htmlFor={`company-${key}`}>{label}</Label>
            <Input
              id={`company-${key}`}
              value={form?.[key] ?? ""}
              disabled={!canEdit}
              onChange={(event) => setForm((current) => current ? { ...current, [key]: event.target.value } : current)}
            />
          </div>
        ))}
        {canEdit ? <Button type="submit" className="h-10 w-fit">Guardar empresa</Button> : null}
      </form>
      <h3 className="mt-5 text-sm font-medium">Habilitações no alvará</h3>
      {qualifications.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">Ainda não há habilitações registadas nesta conta.</p>
      ) : (
        <ul className="mt-2 flex flex-col gap-1 text-sm">
          {qualifications.map((item) => {
            let text = `${item.subcategoryId}, classe ${item.classe}`
            try {
              const label = habilitacao(item.subcategoryId, item.classe)
              text = `${label.long} — ${label.subcategory.name} (${classCeiling(item.classe)})`
            } catch {
              text = `${item.subcategoryId}, classe ${item.classe}`
            }
            return (
              <li key={item.subcategoryId} className="flex items-center justify-between gap-3">
                <span>{text}</span>
                {canEdit ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      removeQualification(item.subcategoryId)
                        .then(() => fetchCompany())
                        .then(onChange)
                        .catch((caught: unknown) => toast.error(caught instanceof ApiError ? caught.message : "Não foi possível retirar."))
                    }}
                  >
                    Retirar
                  </Button>
                ) : null}
              </li>
            )
          })}
        </ul>
      )}
      {canEdit ? (
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <div>
            <Label htmlFor="qual-sub">Subcategoria</Label>
            <Input id="qual-sub" value={subcategoryId} onChange={(event) => setSubcategoryId(event.target.value)} className="h-9" list="qual-subs" />
            <datalist id="qual-subs">
              {SUBCATEGORIES.map((item) => (
                <option key={item.id} value={item.id}>{item.name}</option>
              ))}
            </datalist>
          </div>
          <div>
            <Label htmlFor="qual-class">Classe</Label>
            <Input id="qual-class" value={classe} onChange={(event) => setClasse(event.target.value)} className="h-9 w-20" />
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              addQualification(subcategoryId, Number(classe))
                .then(onChange)
                .then(() => toast.success("Habilitação guardada."))
                .catch((caught: unknown) => toast.error(caught instanceof ApiError ? caught.message : "Não foi possível guardar a habilitação."))
            }}
          >
            Adicionar
          </Button>
        </div>
      ) : null}
      <p className="mt-3 text-xs text-muted-foreground">
        Classes da Portaria n.º 212/2022: os limites de cada classe continuam a ser os da portaria, não valores desta conta.
      </p>
    </section>
  )
}

function InviteMember({ onCreated }: { onCreated: (members: CompanyMember[]) => void }) {
  const [name, setName] = useState("")
  const [email, setEmail] = useState("")
  const [role, setRole] = useState("gestor")
  const [password, setPassword] = useState("")
  return (
    <form
      className="grid max-w-xl gap-2 sm:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault()
        createMember({ name, email, role, password })
          .then((body) => {
            onCreated(body.members)
            setName("")
            setEmail("")
            setPassword("")
            toast.success("Lugar criado. A pessoa entra com o email e a palavra-passe definidos aqui.")
          })
          .catch((caught: unknown) => toast.error(caught instanceof ApiError ? caught.message : "Não foi possível criar o lugar."))
      }}
    >
      <Input value={name} onChange={(event) => setName(event.target.value)} placeholder="Nome" required />
      <Input value={email} onChange={(event) => setEmail(event.target.value)} placeholder="Email" type="email" required />
      <Input value={role} onChange={(event) => setRole(event.target.value)} placeholder="admin, gestor ou colaborador" required />
      <Input value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Palavra-passe inicial" type="password" required />
      <Button type="submit" className="h-10 w-fit">Criar lugar</Button>
    </form>
  )
}

function ChangePasswordCard({ email }: { email: string }) {
  const [currentPassword, setCurrentPassword] = useState("")
  const [newPassword, setNewPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [error, setError] = useState("")
  const [pending, setPending] = useState(false)

  async function submit() {
    setError("")
    if (!currentPassword) {
      setError("Indique a palavra-passe atual.")
      return
    }
    if (newPassword.length < 10) {
      setError("A nova palavra-passe tem de ter pelo menos 10 caracteres.")
      return
    }
    if (newPassword !== confirmPassword) {
      setError("A confirmação da palavra-passe não coincide.")
      return
    }
    setPending(true)
    try {
      const result = await changePassword(currentPassword, newPassword)
      setCurrentPassword("")
      setNewPassword("")
      setConfirmPassword("")
      toast.success(result.message || "Palavra-passe atualizada.")
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Não foi possível alterar a palavra-passe.")
    } finally {
      setPending(false)
    }
  }

  return (
    <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
      <h2 className="font-heading text-2xl">Alterar palavra-passe</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Conta {email}. A nova palavra-passe tem de ter pelo menos 10 caracteres.
      </p>
      <form
        className="mt-4 grid max-w-md gap-3"
        onSubmit={(event) => {
          event.preventDefault()
          void submit()
        }}
      >
        <PasswordField
          label="Palavra-passe atual"
          value={currentPassword}
          onChange={setCurrentPassword}
          autoComplete="current-password"
        />
        <PasswordField
          label="Nova palavra-passe"
          value={newPassword}
          onChange={setNewPassword}
          autoComplete="new-password"
        />
        <PasswordField
          label="Confirmar palavra-passe"
          value={confirmPassword}
          onChange={setConfirmPassword}
          autoComplete="new-password"
        />
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        <Button className="h-10 w-fit" type="submit" disabled={pending}>
          {pending ? "A aguardar…" : "Guardar palavra-passe"}
        </Button>
      </form>
    </section>
  )
}

function PasswordField({
  label,
  value,
  onChange,
  autoComplete,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  autoComplete?: string
}) {
  const id = label.toLowerCase().replace(/\s+/g, "-")
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id} className="text-xs font-medium text-muted-foreground">
        {label}
      </Label>
      <Input
        id={id}
        type="password"
        value={value}
        autoComplete={autoComplete}
        onChange={(event) => onChange(event.target.value)}
        className="h-9"
        required
      />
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
