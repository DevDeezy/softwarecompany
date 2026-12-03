"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Mark } from "@/components/mark"
import { ShellFallback } from "@/components/shell/fallback"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { ApiError, isRemoteEnabled, loginAccount, registerAccount } from "@/lib/remote-api"
import { storeSession } from "@/lib/session"
import { useWorkspace } from "@/lib/workspace"
import { useEffect } from "react"

export function LoginScreen() {
  const { ready, user } = useWorkspace()
  const router = useRouter()
  const remote = isRemoteEnabled()
  const [mode, setMode] = useState<"login" | "register">("login")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [name, setName] = useState("")
  const [companyName, setCompanyName] = useState("")
  const [error, setError] = useState("")
  const [pending, setPending] = useState(false)

  useEffect(() => {
    if (ready && user) router.replace("/painel")
  }, [ready, user, router])

  if (!ready || user) return <ShellFallback />

  async function submit() {
    setError("")
    if (!remote) return
    if (password.length < 10) {
      setError("A palavra-passe tem de ter pelo menos 10 caracteres.")
      return
    }
    setPending(true)
    try {
      const session =
        mode === "login"
          ? await loginAccount(email.trim(), password)
          : await registerAccount({
              email: email.trim(),
              password,
              name: name.trim(),
              companyName: companyName.trim(),
            })
      storeSession(session.token, session.user)
      router.push("/painel")
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Não foi possível entrar.")
    } finally {
      setPending(false)
    }
  }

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
            Anúncios públicos importados de dados.gov.pt, com conta própria para a empresa.
          </p>
        </div>
        <dl className="relative grid grid-cols-3 gap-6 text-sm">
          <div>
            <dt className="text-sidebar-foreground/55">Fonte</dt>
            <dd className="mt-1 font-heading text-lg text-white">dados.gov.pt</dd>
          </div>
          <div>
            <dt className="text-sidebar-foreground/55">Conta</dt>
            <dd className="mt-1 font-heading text-lg text-white">Email e palavra-passe</dd>
          </div>
          <div>
            <dt className="text-sidebar-foreground/55">Primeiro utilizador</dt>
            <dd className="mt-1 font-heading text-lg text-white">Administrador</dd>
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
              <p className="text-xs text-muted-foreground">Conta</p>
            </div>
          </div>
          {!remote ? (
            <>
              <h2 className="font-heading text-3xl tracking-tight">É necessária a API</h2>
              <p className="mt-3 text-sm leading-6 text-muted-foreground">
                O Pórtico já não entra com perfis de demonstração. Defina NEXT_PUBLIC_API_URL
                no build e volte a publicar o site para criar uma conta e ver os anúncios.
              </p>
            </>
          ) : (
            <>
              <p className="text-xs font-medium tracking-[0.16em] text-copper uppercase">
                {mode === "login" ? "Entrar" : "Criar conta"}
              </p>
              <h2 className="font-heading mt-2 text-3xl tracking-tight">
                {mode === "login" ? "A sua conta" : "Registar a empresa"}
              </h2>
              <form
                className="mt-6 flex flex-col gap-3"
                onSubmit={(event) => {
                  event.preventDefault()
                  void submit()
                }}
              >
                {mode === "register" ? (
                  <>
                    <Field label="Nome" value={name} onChange={setName} autoComplete="name" />
                    <Field
                      label="Empresa"
                      value={companyName}
                      onChange={setCompanyName}
                      autoComplete="organization"
                    />
                  </>
                ) : null}
                <Field
                  label="Email"
                  type="email"
                  value={email}
                  onChange={setEmail}
                  autoComplete="email"
                />
                <Field
                  label="Palavra-passe"
                  type="password"
                  value={password}
                  onChange={setPassword}
                  autoComplete={mode === "login" ? "current-password" : "new-password"}
                />
                {error ? <p className="text-sm text-destructive">{error}</p> : null}
                <Button className="mt-2 h-10 w-full" type="submit" disabled={pending}>
                  {pending ? "A aguardar…" : mode === "login" ? "Entrar" : "Criar conta"}
                </Button>
              </form>
              <button
                type="button"
                className="mt-4 text-sm text-muted-foreground underline-offset-4 hover:underline"
                onClick={() => {
                  setMode(mode === "login" ? "register" : "login")
                  setError("")
                }}
              >
                {mode === "login" ? "Ainda não tenho conta" : "Já tenho conta"}
              </button>
            </>
          )}
        </div>
      </section>
    </div>
  )
}

function Field({
  label,
  value,
  onChange,
  type = "text",
  autoComplete,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  type?: string
  autoComplete?: string
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label className="text-xs font-medium text-muted-foreground">{label}</Label>
      <Input
        type={type}
        value={value}
        autoComplete={autoComplete}
        onChange={(event) => onChange(event.target.value)}
        className="h-9"
        required
      />
    </div>
  )
}
