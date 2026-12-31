"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { EmptyState, PageHeader, StatusPill, UpgradeNote } from "@/components/common"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Switch } from "@/components/ui/switch"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { formatDateTime, formatEUR } from "@/lib/format"
import { ALERT_KIND_LABEL } from "@/lib/labels"
import { habilitacao } from "@/lib/queries"
import {
  ApiError,
  deleteCompanyRule,
  fetchLiveAlerts,
  markAlertsRead,
  saveCompanyRule,
  saveReminders,
  type LiveAlert,
} from "@/lib/remote-api"
import { useWorkspace } from "@/lib/workspace"
import { CATEGORIES, DISTRITOS, SUBCATEGORIES } from "@/mock/taxonomy"
import type { AlertKind, AlertRule } from "@/lib/types"
import { cn } from "@/lib/utils"
import { WhatsAppAlerts } from "@/components/alerts/whatsapp-alerts"
import { EmailAlerts } from "@/components/alerts/email-alerts"
import { useDelayedFlag } from "@/lib/use-delayed-flag"
import { AlertsSkeleton } from "@/components/skeletons/page-skeletons"

const EMPTY_RULE: AlertRule = {
  id: "",
  name: "",
  subcategoryIds: [],
  minClass: 1,
  maxClass: 9,
  distritos: [],
  minValue: 0,
  active: true,
}

export function AlertsView() {
  const router = useRouter()
  const { reminders, setReminders, can } = useWorkspace()
  const [rules, setRules] = useState<AlertRule[]>([])
  const [alerts, setAlerts] = useState<LiveAlert[]>([])
  const [kind, setKind] = useState<AlertKind | "todos" | "por-ler">("todos")
  const [draft, setDraft] = useState<AlertRule>(EMPTY_RULE)
  const canEditRules = can("regras-alerta")
  const canEditReminders = can("lembretes")
  const [loaded, setLoaded] = useState(false)
  const showSkeleton = useDelayedFlag(!loaded)

  function reloadAlerts() {
    return fetchLiveAlerts().then((body) => {
      setAlerts(body.data)
      setRules(body.rules.map((rule) => ({
        id: rule.id,
        name: rule.name,
        subcategoryIds: rule.subcategoryIds ?? [],
        minClass: rule.minClass,
        maxClass: rule.maxClass,
        distritos: rule.districts ?? [],
        minValue: Number(rule.minValue ?? 0),
        active: rule.active,
      })))
    })
  }

  useEffect(() => {
    reloadAlerts().catch(() => {
      setAlerts([])
      setRules([])
    }).finally(() => setLoaded(true))
  }, [])

  if (!loaded) return showSkeleton ? <AlertsSkeleton /> : null

  const visible = alerts.filter((alert) => {
    if (kind === "por-ler") return !alert.read
    if (kind === "todos") return true
    return alert.kind === kind
  })
  const remindersList = alerts.filter((alert) => alert.kind === "prazo")

  function toggleId(list: string[], id: string, checked: boolean) {
    return checked ? Array.from(new Set([...list, id])) : list.filter((item) => item !== id)
  }

  function submitRule() {
    if (!canEditRules) {
      toast.error("As regras por alvará estão no plano Plus, para gestor ou administrador.")
      return
    }
    if (!draft.name.trim()) {
      toast.error("Dê um nome à regra.")
      return
    }
    if (draft.subcategoryIds.length === 0 || draft.distritos.length === 0) {
      toast.error("Escolha pelo menos uma subcategoria e um distrito.")
      return
    }
    if (draft.minClass > draft.maxClass) {
      toast.error("A classe mínima não pode ser superior à máxima.")
      return
    }
    saveCompanyRule({
      id: /^[0-9a-f-]{36}$/i.test(draft.id) ? draft.id : undefined,
      name: draft.name.trim(),
      subcategoryIds: draft.subcategoryIds,
      districts: draft.distritos,
      minClass: draft.minClass,
      maxClass: draft.maxClass,
      minValue: Number.isFinite(draft.minValue) ? draft.minValue : 0,
      active: draft.active,
    })
      .then(() => {
        setDraft(EMPTY_RULE)
        return reloadAlerts()
      })
      .then(() => toast.success("Regra guardada."))
      .catch((caught: unknown) => toast.error(caught instanceof ApiError ? caught.message : "Não foi possível guardar a regra."))
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <PageHeader
        eyebrow="Vigilância"
        title="Alertas"
        description="Correspondências com o alvará, lembretes de prazo e notificações por WhatsApp para concursos novos."
      />

      <EmailAlerts />
      <WhatsAppAlerts />

      <Tabs defaultValue="caixa">
        <TabsList>
          <TabsTrigger value="caixa">Caixa</TabsTrigger>
          <TabsTrigger value="regras">Regras</TabsTrigger>
          <TabsTrigger value="lembretes">Lembretes de prazo</TabsTrigger>
        </TabsList>

        <TabsContent value="caixa" className="mt-4 flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                ["todos", "Todos"],
                ["por-ler", "Por ler"],
                ["correspondencia", "Correspondências"],
                ["prazo", "Prazos"],
                ["documento", "Documentos"],
              ] as const
            ).map(([value, label]) => (
              <Button
                key={value}
                size="sm"
                variant={kind === value ? "default" : "outline"}
                onClick={() => setKind(value)}
              >
                {label}
              </Button>
            ))}
            <Button
              size="sm"
              variant="ghost"
              className="ml-auto"
              onClick={() => {
                markAlertsRead(visible.map((alert) => alert.id))
                  .then(reloadAlerts)
                  .catch((caught: unknown) => toast.error(caught instanceof ApiError ? caught.message : "Não foi possível marcar como lido."))
              }}
            >
              Marcar tudo como lido
            </Button>
          </div>
          {visible.length === 0 ? (
            <EmptyState
              title="Caixa vazia neste filtro"
              description="Não há alertas neste filtro. As correspondências, prazos e documentos saem dos dados desta conta."
            />
          ) : (
            <div className="flex flex-col gap-2">
              {visible.map((alert) => {
                const unread = !alert.read
                return (
                  <button
                    key={alert.id}
                    type="button"
                    onClick={() => {
                      markAlertsRead([alert.id]).then(reloadAlerts).catch(() => undefined)
                      router.push(alert.href)
                    }}
                    className={cn(
                      "rounded-xl bg-card px-4 py-3 text-left ring-1 ring-foreground/10",
                      unread && "ring-copper/40",
                    )}
                  >
                    <span className="flex flex-wrap items-center gap-2">
                      <StatusPill tone={unread ? "copper" : "neutral"}>
                        {ALERT_KIND_LABEL[alert.kind]}
                      </StatusPill>
                      {unread ? (
                        <span className="text-xs font-medium text-copper">Por ler</span>
                      ) : null}
                      <span className="ml-auto text-xs text-muted-foreground">
                        {formatDateTime(alert.at)}
                      </span>
                    </span>
                    <span className="mt-2 block text-sm font-medium">{alert.title}</span>
                    <span className="mt-1 block text-sm leading-6 text-muted-foreground">
                      {alert.body}
                    </span>
                  </button>
                )
              })}
            </div>
          )}
        </TabsContent>

        <TabsContent value="regras" className="mt-4 flex flex-col gap-4">
          {!canEditRules ? (
            <UpgradeNote minPlan="plus">
              A correspondência por subcategoria de alvará, classe e distrito
              fica com o gestor ou o administrador, a partir do plano Plus.
            </UpgradeNote>
          ) : null}
          <div className="grid gap-4 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
            <div className="flex flex-col gap-3">
              {rules.map((rule) => {
                return (
                  <article
                    key={rule.id}
                    className="rounded-xl bg-card p-4 ring-1 ring-foreground/10"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h2 className="font-medium">{rule.name}</h2>
                        <p className="mt-1 text-xs leading-5 text-muted-foreground">
                          Classes {rule.minClass}–{rule.maxClass} · desde{" "}
                          {formatEUR(rule.minValue)} · {rule.distritos.length}{" "}
                          distritos
                        </p>
                      </div>
                      <StatusPill tone={rule.active ? "success" : "neutral"}>
                        {rule.active ? "Ativa" : "Pausa"}
                      </StatusPill>
                    </div>
                    <ul className="mt-3 flex flex-col gap-1 text-sm">
                      {rule.subcategoryIds.map((id) => {
                        const label = habilitacao(id, rule.minClass)
                        return (
                          <li key={id}>
                            {label.category.ordinal} cat., {label.subcategory.ordinal}{" "}
                            — {label.subcategory.name}
                          </li>
                        )
                      })}
                    </ul>
                    <p className="mt-3 text-sm text-muted-foreground">
                      As correspondências desta regra aparecem na caixa.
                    </p>
                    <div className="mt-3 flex gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={!canEditRules}
                        onClick={() => setDraft(rule)}
                      >
                        Editar
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={!canEditRules}
                        onClick={() => {
                          deleteCompanyRule(rule.id)
                            .then(() => {
                              if (draft.id === rule.id) setDraft(EMPTY_RULE)
                              return reloadAlerts()
                            })
                            .then(() => toast.success("Regra apagada."))
                            .catch((caught: unknown) => toast.error(caught instanceof ApiError ? caught.message : "Não foi possível apagar."))
                        }}
                      >
                        Apagar
                      </Button>
                    </div>
                  </article>
                )
              })}
              {rules.length === 0 ? (
                <EmptyState
                  title="Sem regras"
                  description="Crie uma regra à direita para voltar a comparar concursos com o alvará."
                />
              ) : null}
            </div>

            <form
              className="rounded-xl bg-card p-4 ring-1 ring-foreground/10"
              onSubmit={(event) => {
                event.preventDefault()
                submitRule()
              }}
            >
              <h2 className="font-heading text-xl">
                {draft.id ? "Editar regra" : "Nova regra"}
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                A regra compara subcategoria, intervalo de classes, distritos e
                valor mínimo com os concursos em aberto.
              </p>
              <div className="mt-4 flex flex-col gap-3">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="rule-name">Nome</Label>
                  <Input
                    id="rule-name"
                    value={draft.name}
                    disabled={!canEditRules}
                    onChange={(event) =>
                      setDraft((current) => ({ ...current, name: event.target.value }))
                    }
                    placeholder="Ex.: Estruturas no litoral"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="min-class">Classe mínima</Label>
                    <Input
                      id="min-class"
                      inputMode="numeric"
                      disabled={!canEditRules}
                      value={String(draft.minClass)}
                      onChange={(event) =>
                        setDraft((current) => ({
                          ...current,
                          minClass: clampClass(event.target.value),
                        }))
                      }
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="max-class">Classe máxima</Label>
                    <Input
                      id="max-class"
                      inputMode="numeric"
                      disabled={!canEditRules}
                      value={String(draft.maxClass)}
                      onChange={(event) =>
                        setDraft((current) => ({
                          ...current,
                          maxClass: clampClass(event.target.value),
                        }))
                      }
                    />
                  </div>
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="min-value">Valor mínimo (€)</Label>
                  <Input
                    id="min-value"
                    inputMode="numeric"
                    disabled={!canEditRules}
                    value={draft.minValue ? String(draft.minValue) : ""}
                    placeholder="0"
                    onChange={(event) =>
                      setDraft((current) => ({
                        ...current,
                        minValue: Number(event.target.value.replace(/[^\d]/g, "") || 0),
                      }))
                    }
                  />
                </div>
                <label className="flex items-center gap-2 text-sm">
                  <Switch
                    checked={draft.active}
                    disabled={!canEditRules}
                    onCheckedChange={(active) =>
                      setDraft((current) => ({ ...current, active }))
                    }
                  />
                  Regra ativa
                </label>
                <fieldset className="min-w-0" disabled={!canEditRules}>
                  <legend className="text-sm font-medium">Subcategorias</legend>
                  <ScrollArea className="mt-2 h-44 rounded-lg border">
                    <div className="flex flex-col gap-2 p-3">
                      {CATEGORIES.map((category) => (
                        <div key={category.id}>
                          <p className="text-xs font-medium text-muted-foreground">
                            {category.ordinal} {category.name}
                          </p>
                          {SUBCATEGORIES.filter(
                            (item) => item.categoryId === category.id,
                          ).map((item) => (
                            <label
                              key={item.id}
                              className="mt-1.5 flex items-start gap-2 text-sm"
                            >
                              <Checkbox
                                className="mt-0.5"
                                checked={draft.subcategoryIds.includes(item.id)}
                                onCheckedChange={(checked) =>
                                  setDraft((current) => ({
                                    ...current,
                                    subcategoryIds: toggleId(
                                      current.subcategoryIds,
                                      item.id,
                                      checked,
                                    ),
                                  }))
                                }
                              />
                              <span>
                                {item.ordinal} {item.name}
                              </span>
                            </label>
                          ))}
                        </div>
                      ))}
                    </div>
                  </ScrollArea>
                </fieldset>
                <fieldset disabled={!canEditRules}>
                  <legend className="text-sm font-medium">Distritos</legend>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    {DISTRITOS.map((distrito) => (
                      <label key={distrito} className="flex items-start gap-2 text-sm">
                        <Checkbox
                          className="mt-0.5"
                          checked={draft.distritos.includes(distrito)}
                          onCheckedChange={(checked) =>
                            setDraft((current) => ({
                              ...current,
                              distritos: toggleId(current.distritos, distrito, checked),
                            }))
                          }
                        />
                        <span>{distrito}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
                <div className="flex gap-2">
                  <Button type="submit" disabled={!canEditRules}>
                    Guardar regra
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setDraft(EMPTY_RULE)}
                  >
                    Limpar
                  </Button>
                </div>
              </div>
            </form>
          </div>
        </TabsContent>

        <TabsContent value="lembretes" className="mt-4 flex flex-col gap-4">
          {!canEditReminders ? (
            <p className="rounded-xl bg-muted px-4 py-3 text-sm text-muted-foreground">
              Os lembretes podem ser vistos por todos. Só o gestor e o
              administrador os alteram.
            </p>
          ) : null}
          <div className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
            <h2 className="font-medium">Quando avisar</h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {(
                [
                  ["days14", "14 dias antes"],
                  ["days7", "7 dias antes"],
                  ["hours72", "72 horas antes"],
                  ["hours24", "24 horas antes"],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="flex items-center gap-2 text-sm">
                  <Switch
                    checked={reminders[key]}
                    disabled={!canEditReminders}
                    onCheckedChange={(checked) => {
                      const next = { ...reminders, [key]: checked }
                      setReminders(next)
                      saveReminders(next)
                        .then(() => reloadAlerts())
                        .catch((caught: unknown) => toast.error(caught instanceof ApiError ? caught.message : "Não foi possível guardar o lembrete."))
                    }}
                  />
                  {label}
                </label>
              ))}
            </div>
          </div>
          <div className="flex flex-col gap-2">
            {remindersList.length === 0 ? (
              <EmptyState
                title="Nenhum prazo nestas janelas"
                description="Quando um concurso aberto entrar numa das janelas acima, aparece aqui."
              />
            ) : (
              remindersList.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => router.push(item.href)}
                  className="flex items-center justify-between gap-3 rounded-xl bg-card px-4 py-3 text-left ring-1 ring-foreground/10"
                >
                  <span>
                    <span className="block text-sm font-medium">{item.title}</span>
                    <span className="text-xs text-muted-foreground">{item.body}</span>
                  </span>
                </button>
              ))
            )}
          </div>
        </TabsContent>
      </Tabs>
    </div>
  )
}

function clampClass(value: string) {
  const parsed = Number(value.replace(/[^\d]/g, ""))
  if (!parsed) return 1
  return Math.min(9, Math.max(1, parsed))
}
