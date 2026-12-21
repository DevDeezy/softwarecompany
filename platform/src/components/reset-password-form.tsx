"use client"

import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { useState } from "react"
import { Mark } from "@/components/mark"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { ApiError, isRemoteEnabled, resetPassword } from "@/lib/remote-api"
import { clearSession } from "@/lib/session"

export function ResetPasswordForm() {
  const token = useSearchParams().get("token")?.trim() ?? ""
  const remote = isRemoteEnabled()
  const [password, setPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [error, setError] = useState("")
  const [done, setDone] = useState(false)
  const [pending, setPending] = useState(false)

  async function submit() {
    setError("")
    if (!remote) {
      setError("A API não está configurada neste site.")
      return
    }
    if (!token) {
      setError("Este pedido de redefinição é inválido ou já expirou.")
      return
    }
    if (password.length < 10) {
      setError("A palavra-passe tem de ter pelo menos 10 caracteres.")
      return
    }
    if (password !== confirmPassword) {
      setError("A confirmação da palavra-passe não coincide.")
      return
    }
    setPending(true)
    try {
      await resetPassword(token, password)
      clearSession()
      setDone(true)
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : "Não foi possível redefinir a palavra-passe.",
      )
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="flex min-h-screen flex-col justify-center bg-background px-6 py-12">
      <div className="mx-auto w-full max-w-md">
        <div className="mb-8 flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-xl bg-primary text-primary-foreground">
            <Mark className="size-5" />
          </span>
          <div>
            <p className="font-heading text-2xl leading-none">Pórtico</p>
            <p className="text-xs text-muted-foreground">Conta</p>
          </div>
        </div>
        <p className="text-xs font-medium tracking-[0.16em] text-copper uppercase">Palavra-passe</p>
        <h1 className="font-heading mt-2 text-3xl tracking-tight">Redefinir palavra-passe</h1>
        {done ? (
          <div className="mt-6 flex flex-col gap-4">
            <p className="text-sm leading-6 text-muted-foreground">
              A palavra-passe foi atualizada. Já pode entrar com a nova palavra-passe.
            </p>
            <Link href="/" className="text-sm font-medium underline-offset-4 hover:underline">
              Ir para o início de sessão
            </Link>
          </div>
        ) : (
          <>
            <p className="mt-3 text-sm leading-6 text-muted-foreground">
              Escolha uma nova palavra-passe com pelo menos 10 caracteres.
            </p>
            {!token ? (
              <p className="mt-4 text-sm text-destructive">
                Este pedido de redefinição é inválido ou já expirou.
              </p>
            ) : (
              <form
                className="mt-6 flex flex-col gap-3"
                onSubmit={(event) => {
                  event.preventDefault()
                  void submit()
                }}
              >
                <Field
                  label="Nova palavra-passe"
                  value={password}
                  onChange={setPassword}
                  autoComplete="new-password"
                />
                <Field
                  label="Confirmar palavra-passe"
                  value={confirmPassword}
                  onChange={setConfirmPassword}
                  autoComplete="new-password"
                />
                {error ? <p className="text-sm text-destructive">{error}</p> : null}
                <Button className="mt-2 h-10 w-full" type="submit" disabled={pending}>
                  {pending ? "A aguardar…" : "Guardar palavra-passe"}
                </Button>
              </form>
            )}
            <Link
              href="/"
              className="mt-4 inline-block text-sm text-muted-foreground underline-offset-4 hover:underline"
            >
              Voltar ao início de sessão
            </Link>
          </>
        )}
      </div>
    </div>
  )
}

function Field({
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
