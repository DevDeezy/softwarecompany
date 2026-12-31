"use client"

import { useEffect, useState } from "react"
import { toast } from "sonner"
import { StatusPill } from "@/components/common"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { ApiError, apiBaseUrl, isRemoteEnabled } from "@/lib/remote-api"
import { readAccount, readToken } from "@/lib/session"

type Delivery = {
  id: string
  subject: string
  recipientEmail: string
  status: string
  errorMessage: string | null
  sentAt: string
}

type EmailSettings = {
  configured: boolean
  provider: string | null
  enabled: boolean
  recipientEmail: string
  lastDeliveries: Delivery[]
}

async function emailRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers)
  const method = (init.method ?? "GET").toUpperCase()
  let body = init.body
  if ((method === "POST" || method === "PUT" || method === "PATCH") && (body == null || body === "")) {
    body = "{}"
  }
  if (body) headers.set("content-type", "application/json")
  const token = readToken()
  if (token) headers.set("authorization", `Bearer ${token}`)
  const response = await fetch(`${apiBaseUrl()}${path}`, { ...init, body, headers })
  const payload = await response.json().catch(() => ({})) as { message?: string } & T
  if (!response.ok) throw new ApiError(response.status, payload.message || `API ${response.status}`)
  return payload
}

export function EmailAlerts() {
  const remote = isRemoteEnabled()
  const [settings, setSettings] = useState<EmailSettings | null>(null)
  const [enabled, setEnabled] = useState(false)
  const [recipient, setRecipient] = useState("")
  const [pending, setPending] = useState(false)

  async function reload() {
    const next = await emailRequest<EmailSettings>("/api/v1/alerts/email-settings")
    setSettings(next)
    setEnabled(next.enabled)
    setRecipient(next.recipientEmail || readAccount()?.email || "")
  }

  useEffect(() => {
    if (!remote) return
    reload().catch((caught: unknown) => toast.error(caught instanceof Error ? caught.message : "Não foi possível ler os alertas por email."))
  }, [remote])

  if (!remote) return null
  if (!settings) {
    return (
      <section aria-busy="true" className="rounded-2xl border border-[#e2e8f0] bg-white p-4">
        <span className="sr-only">A carregar…</span>
        <div className="skeleton-block h-5 w-48" />
        <div className="skeleton-block mt-3 h-3 w-full" />
        <div className="skeleton-block mt-2 h-3 w-2/3" />
      </section>
    )
  }

  async function save() {
    setPending(true)
    try {
      const saved = await emailRequest<EmailSettings>("/api/v1/alerts/email-settings", {
        method: "PUT",
        body: JSON.stringify({ enabled, recipientEmail: recipient.trim() }),
      })
      setSettings(saved)
      setEnabled(saved.enabled)
      setRecipient(saved.recipientEmail)
      toast.success("Preferências de email guardadas.")
    } catch (caught) {
      toast.error(caught instanceof ApiError ? caught.message : "Não foi possível guardar.")
    } finally {
      setPending(false)
    }
  }

  async function sendTest() {
    setPending(true)
    try {
      await emailRequest("/api/v1/alerts/email-test", {
        method: "POST",
        body: JSON.stringify({ recipientEmail: recipient.trim() }),
      })
      toast.success("Email de teste enviado.")
      await reload()
    } catch (caught) {
      toast.error(caught instanceof ApiError ? caught.message : "Não foi possível enviar o email de teste.")
    } finally {
      setPending(false)
    }
  }

  async function dispatch() {
    setPending(true)
    try {
      const result = await emailRequest<{ sentCount: number; skippedCount: number }>("/api/v1/alerts/email-dispatch", { method: "POST" })
      toast.success(`Enviados ${result.sentCount}. Já enviados antes: ${result.skippedCount}.`)
      await reload()
    } catch (caught) {
      toast.error(caught instanceof ApiError ? caught.message : "Não foi possível enviar os alertas pendentes.")
    } finally {
      setPending(false)
    }
  }

  return (
    <section className="rounded-2xl border border-[#e2e8f0] bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-semibold text-[#0f172a]">Notificações por Email</h2>
        <StatusPill tone={settings?.configured ? "success" : "warning"}>
          {settings?.configured ? "Servidor configurado" : "Servidor por configurar"}
        </StatusPill>
      </div>
      <p className="mt-1 max-w-2xl text-sm leading-6 text-[#64748b]">
        Receba por email os concursos que correspondem às regras e os documentos do Cofre a expirar.
      </p>
      {settings && !settings.configured ? (
        <p className="mt-2 text-sm text-amber-800">
          Defina RESEND_API_KEY, ou SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS e SMTP_FROM no .env. Para Gmail use smtp.gmail.com na porta 587 com uma palavra-passe de aplicação.
        </p>
      ) : null}
      <div className="mt-4 grid gap-3 md:grid-cols-[auto_minmax(0,18rem)_auto]">
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={enabled} onCheckedChange={setEnabled} disabled={!settings || pending} />
          Ativar alertas por email
        </label>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="alert-email" className="text-xs font-medium text-muted-foreground">Email de destino</Label>
          <Input id="alert-email" type="email" value={recipient} onChange={(event) => setRecipient(event.target.value)} className="h-9" />
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <Button type="button" disabled={pending || !settings} onClick={() => void save()}>Guardar</Button>
          <Button type="button" variant="outline" disabled={pending || !settings} onClick={() => void sendTest()}>Enviar email de teste</Button>
          <Button type="button" variant="outline" disabled={pending || !settings} onClick={() => void dispatch()}>Enviar alertas pendentes agora</Button>
        </div>
      </div>
      {(settings?.lastDeliveries.length ?? 0) > 0 ? (
        <ul className="mt-4 flex flex-col gap-1 text-xs text-[#64748b]">
          {settings?.lastDeliveries.map((delivery) => (
            <li key={delivery.id}>
              {delivery.status === "sent" ? "Enviado" : "Falhou"} · {delivery.subject} · {delivery.recipientEmail}
              {delivery.errorMessage ? ` · ${delivery.errorMessage}` : ""}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  )
}
