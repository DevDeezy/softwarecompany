"use client"

import { useEffect, useState } from "react"
import { toast } from "sonner"
import { StatusPill } from "@/components/common"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import {
  ApiError,
  deleteAlertRule,
  fetchAlertPreferences,
  fetchAlertRules,
  saveAlertPreferences,
  saveAlertRule,
  sendWhatsAppTest,
  toggleAlertRule,
  type WhatsAppRule,
  isRemoteEnabled,
} from "@/lib/remote-api"

const EMPTY = {
  name: "",
  keywords: "",
  cpvPrefixes: "",
  minValue: "",
  maxValue: "",
  notifyWhatsapp: true,
}

export function WhatsAppAlerts() {
  const remote = isRemoteEnabled()
  const [enabled, setEnabled] = useState(false)
  const [phone, setPhone] = useState("")
  const [configured, setConfigured] = useState(false)
  const [rules, setRules] = useState<WhatsAppRule[]>([])
  const [draft, setDraft] = useState(EMPTY)
  const [pending, setPending] = useState(false)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    if (!remote) return
    let cancelled = false
    Promise.all([fetchAlertPreferences(), fetchAlertRules()])
      .then(([preferences, list]) => {
        if (cancelled) return
        setEnabled(preferences.whatsappEnabled)
        setPhone(preferences.whatsappPhone ?? "")
        setConfigured(preferences.configured)
        setRules(list)
        setLoaded(true)
      })
      .catch((caught: unknown) => {
        if (!cancelled) toast.error(caught instanceof Error ? caught.message : "Não foi possível ler as notificações.")
      })
    return () => {
      cancelled = true
    }
  }, [remote])

  if (!remote) return null
  if (!loaded) {
    return (
      <section aria-busy="true" className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <span className="sr-only">A carregar…</span>
        <div className="skeleton-block h-6 w-56" />
        <div className="skeleton-block mt-3 h-3 w-full" />
        <div className="skeleton-block mt-2 h-9 w-48" />
      </section>
    )
  }

  async function savePreferences() {
    setPending(true)
    try {
      const saved = await saveAlertPreferences({
        whatsappEnabled: enabled,
        whatsappPhone: phone.trim(),
      })
      setEnabled(saved.whatsappEnabled)
      setPhone(saved.whatsappPhone ?? "")
      setConfigured(saved.configured)
      toast.success("Preferências de WhatsApp guardadas.")
    } catch (caught) {
      toast.error(caught instanceof ApiError ? caught.message : "Não foi possível guardar.")
    } finally {
      setPending(false)
    }
  }

  async function testMessage() {
    setPending(true)
    try {
      const result = await sendWhatsAppTest()
      toast.success(result.message)
    } catch (caught) {
      toast.error(caught instanceof ApiError ? caught.message : "Não foi possível enviar a mensagem de teste.")
    } finally {
      setPending(false)
    }
  }

  async function createRule() {
    if (draft.name.trim().length < 2) {
      toast.error("Dê um nome à regra.")
      return
    }
    const prefixes = draft.cpvPrefixes
      .split(/[,\s]+/)
      .map((item) => item.replace(/\D/g, ""))
      .filter((item) => item.length >= 2)
    const minValue = draft.minValue ? Number(draft.minValue) : null
    const maxValue = draft.maxValue ? Number(draft.maxValue) : null
    if (minValue != null && maxValue != null && maxValue < minValue) {
      toast.error("O valor máximo não pode ser inferior ao mínimo.")
      return
    }
    setPending(true)
    try {
      const rule = await saveAlertRule({
        name: draft.name.trim(),
        keywords: draft.keywords.trim(),
        cpvPrefixes: prefixes,
        minValue,
        maxValue,
        notifyWhatsapp: draft.notifyWhatsapp,
        active: true,
      })
      setRules((current) => [rule, ...current])
      setDraft(EMPTY)
      toast.success("Regra de alerta criada.")
    } catch (caught) {
      toast.error(caught instanceof ApiError ? caught.message : "Não foi possível criar a regra.")
    } finally {
      setPending(false)
    }
  }

  async function toggle(rule: WhatsAppRule) {
    try {
      const updated = await toggleAlertRule(rule.id, !rule.active)
      setRules((current) => current.map((item) => (item.id === updated.id ? updated : item)))
    } catch (caught) {
      toast.error(caught instanceof ApiError ? caught.message : "Não foi possível atualizar a regra.")
    }
  }

  async function remove(rule: WhatsAppRule) {
    try {
      await deleteAlertRule(rule.id)
      setRules((current) => current.filter((item) => item.id !== rule.id))
      toast.success("Regra removida.")
    } catch (caught) {
      toast.error(caught instanceof ApiError ? caught.message : "Não foi possível remover a regra.")
    }
  }

  return (
    <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-heading text-2xl">Notificações por WhatsApp</h2>
        <StatusPill tone={configured ? "success" : "warning"}>
          {configured ? "Servidor configurado" : "Servidor por configurar"}
        </StatusPill>
      </div>
      <p className="mt-1 max-w-2xl text-sm leading-6 text-muted-foreground">
        Receba concursos novos que correspondam às regras. O número fica no formato internacional, por exemplo +351912345678.
      </p>
      <div className="mt-4 grid gap-3 md:grid-cols-[auto_minmax(0,16rem)_auto]">
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={enabled} onCheckedChange={setEnabled} disabled={!loaded || pending} />
          Ativar WhatsApp
        </label>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="whatsapp-phone" className="text-xs font-medium text-muted-foreground">
            Telemóvel
          </Label>
          <Input
            id="whatsapp-phone"
            value={phone}
            placeholder="+351..."
            autoComplete="tel"
            onChange={(event) => setPhone(event.target.value)}
            className="h-9"
          />
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <Button type="button" disabled={pending || !loaded} onClick={() => void savePreferences()}>
            Guardar
          </Button>
          <Button type="button" variant="outline" disabled={pending || !loaded} onClick={() => void testMessage()}>
            Enviar mensagem de teste
          </Button>
        </div>
      </div>

      <div className="mt-6 border-t pt-4">
        <h3 className="font-medium">Regras de alerta</h3>
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          <Field label="Nome" value={draft.name} onChange={(name) => setDraft((current) => ({ ...current, name }))} />
          <Field
            label="Palavras-chave"
            value={draft.keywords}
            placeholder="escola, cobertura"
            onChange={(keywords) => setDraft((current) => ({ ...current, keywords }))}
          />
          <Field
            label="Prefixos CPV"
            value={draft.cpvPrefixes}
            placeholder="45, 4521"
            onChange={(cpvPrefixes) => setDraft((current) => ({ ...current, cpvPrefixes }))}
          />
          <div className="grid grid-cols-2 gap-3">
            <Field
              label="Valor mínimo (€)"
              value={draft.minValue}
              onChange={(minValue) => setDraft((current) => ({ ...current, minValue: minValue.replace(/[^\d]/g, "") }))}
            />
            <Field
              label="Valor máximo (€)"
              value={draft.maxValue}
              onChange={(maxValue) => setDraft((current) => ({ ...current, maxValue: maxValue.replace(/[^\d]/g, "") }))}
            />
          </div>
        </div>
        <label className="mt-3 flex items-center gap-2 text-sm">
          <Switch
            checked={draft.notifyWhatsapp}
            onCheckedChange={(notifyWhatsapp) => setDraft((current) => ({ ...current, notifyWhatsapp }))}
          />
          Notificar por WhatsApp
        </label>
        <Button className="mt-3" type="button" disabled={pending} onClick={() => void createRule()}>
          Criar regra
        </Button>
        <ul className="mt-4 flex flex-col gap-2">
          {rules.length === 0 ? (
            <li className="text-sm text-muted-foreground">Ainda não há regras guardadas na conta.</li>
          ) : (
            rules.map((rule) => (
              <li key={rule.id} className="flex flex-wrap items-center gap-3 rounded-lg bg-background px-3 py-2 ring-1 ring-foreground/10">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{rule.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {rule.keywords || "sem palavras"} · CPV {rule.cpvPrefixes.join(", ") || "todos"}
                    {rule.location ? ` · ${rule.location}` : ""}
                    {rule.contractType ? ` · ${rule.contractType}` : ""}
                    {rule.procedure ? ` · ${rule.procedure}` : ""}
                    {rule.deadlineTo ? ` · prazo até ${rule.deadlineTo}` : ""}
                    {" · "}
                    {rule.notifyWhatsapp ? "WhatsApp" : "sem WhatsApp"}
                  </p>
                </div>
                <Switch checked={rule.active} onCheckedChange={() => void toggle(rule)} aria-label={`Ativar ${rule.name}`} />
                <Button type="button" variant="ghost" size="sm" onClick={() => void remove(rule)}>
                  Apagar
                </Button>
              </li>
            ))
          )}
        </ul>
      </div>
    </section>
  )
}

function Field({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  placeholder?: string
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label className="text-xs font-medium text-muted-foreground">{label}</Label>
      <Input value={value} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} className="h-9" />
    </div>
  )
}
