"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { Mark } from "@/components/mark"
import { ShellFallback } from "@/components/shell/fallback"
import { Button } from "@/components/ui/button"
import { useWorkspace } from "@/lib/workspace"
import { COMPANY, USERS } from "@/mock/company"
import { fetchRemoteUsers, isRemoteEnabled, selectProfile, storeToken } from "@/lib/remote-api"
import { ROLE_LABELS } from "@/mock/taxonomy"
import { cn } from "@/lib/utils"

export function LoginScreen() {
  const { ready, user, personas, login } = useWorkspace()
  const router = useRouter()
  const [selected, setSelected] = useState(personas[0]?.id ?? "ines")
  const [remoteIds, setRemoteIds] = useState<Record<string, string>>({})

  useEffect(() => {
    if (!isRemoteEnabled()) return
    fetchRemoteUsers()
      .then((rows) => {
        const map: Record<string, string> = {}
        for (const row of rows) {
          const mock = USERS.find((user) => user.email === row.email)
          if (mock) map[mock.id] = row.id
        }
        setRemoteIds(map)
      })
      .catch(() => setRemoteIds({}))
  }, [])

  useEffect(() => {
    if (ready && user) router.replace("/painel")
  }, [ready, user, router])

  if (!ready || user) return <ShellFallback />

  const persona = personas.find((item) => item.id === selected) ?? personas[0]

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.15fr_0.85fr]">
      <section className="relative hidden flex-col justify-between overflow-hidden bg-sidebar px-12 py-12 text-sidebar-foreground lg:flex">
        <div
          className="pointer-events-none absolute inset-0 opacity-70"
          style={{
            backgroundImage:
              "linear-gradient(to right, oklch(1 0 0 / 0.06) 1px, transparent 1px), linear-gradient(to bottom, oklch(1 0 0 / 0.06) 1px, transparent 1px)",
            backgroundSize: "48px 48px",
          }}
        />
        <div className="relative flex items-center gap-3">
          <span className="flex size-11 items-center justify-center rounded-xl bg-sidebar-primary text-sidebar-primary-foreground">
            <Mark className="size-6" />
          </span>
          <div>
            <p className="font-heading text-2xl leading-none text-white">Pórtico</p>
            <p className="mt-1 text-xs tracking-[0.18em] text-sidebar-foreground/60 uppercase">
              Concursos para a construção
            </p>
          </div>
        </div>
        <div className="relative max-w-xl">
          <p className="text-xs font-medium tracking-[0.2em] text-sidebar-primary uppercase">
            Empresas de construção em Portugal
          </p>
          <h1 className="font-heading mt-4 text-5xl leading-[1.05] text-white">
            Do anúncio à proposta, no mesmo sítio.
          </h1>
          <p className="mt-5 max-w-md text-base leading-7 text-sidebar-foreground/75">
            Base de concursos públicos, alertas por alvará e distrito, cofre de
            documentos e rascunhos de proposta. Feito para quem concorre com o
            IMPIC à frente.
          </p>
        </div>
        <dl className="relative grid grid-cols-3 gap-6 text-sm">
          <div>
            <dt className="text-sidebar-foreground/55">Alvará</dt>
            <dd className="mt-1 font-heading text-lg text-white">Categorias IMPIC</dd>
          </div>
          <div>
            <dt className="text-sidebar-foreground/55">Território</dt>
            <dd className="mt-1 font-heading text-lg text-white">Distritos</dd>
          </div>
          <div>
            <dt className="text-sidebar-foreground/55">Nesta fase</dt>
            <dd className="mt-1 font-heading text-lg text-white">Dados simulados</dd>
          </div>
        </dl>
      </section>

      <section className="flex flex-col justify-center bg-background px-6 py-12">
        <div className="mx-auto w-full max-w-md">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <span className="flex size-10 items-center justify-center rounded-xl bg-primary text-primary-foreground">
              <Mark className="size-5" />
            </span>
            <div>
              <p className="font-heading text-2xl leading-none">Pórtico</p>
              <p className="text-xs text-muted-foreground">Demonstração</p>
            </div>
          </div>
          <p className="text-xs font-medium tracking-[0.16em] text-copper uppercase">
            Entrar
          </p>
          <h2 className="font-heading mt-2 text-3xl tracking-tight">
            Escolha um perfil da {COMPANY.shortName}
          </h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            A autenticação é simulada. Não há palavra-passe nem servidor de
            contas. A sessão fica apenas neste browser.
          </p>

          <div className="mt-6 flex flex-col gap-2">
            {personas.map((item) => {
              const active = item.id === persona?.id
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelected(item.id)}
                  aria-pressed={active}
                  className={cn(
                    "rounded-xl border bg-card px-4 py-3 text-left transition-colors",
                    active
                      ? "border-copper ring-2 ring-copper/30"
                      : "hover:border-foreground/20",
                  )}
                >
                  <span className="flex items-center justify-between gap-3">
                    <span>
                      <span className="block text-sm font-medium">{item.name}</span>
                      <span className="mt-0.5 block text-xs text-muted-foreground">
                        {item.job}
                      </span>
                    </span>
                    <span className="rounded-full bg-muted px-2 py-0.5 text-xs">
                      {ROLE_LABELS[item.role]}
                    </span>
                  </span>
                </button>
              )
            })}
          </div>

          <Button
            className="mt-6 h-10 w-full"
            disabled={!persona}
            onClick={() => {
              if (!persona) return
              const remoteId = remoteIds[persona.id]
              const enter = async () => {
                if (remoteId) {
                  const session = await selectProfile(remoteId)
                  storeToken(session.token)
                }
                login(persona.id)
                router.push("/painel")
              }
              void enter()
            }}
          >
            Entrar como {persona?.name ?? "utilizador"}
          </Button>
          <p className="mt-4 text-xs leading-5 text-muted-foreground">
            O plano de demonstração da empresa começa em Full. Um administrador
            pode mudá-lo depois, para ver o que cada patamar abre ou fecha.
          </p>
        </div>
      </section>
    </div>
  )
}
