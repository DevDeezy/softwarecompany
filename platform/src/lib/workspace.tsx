"use client"

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
} from "react"
import { buildDraftSections } from "@/lib/draft"
import { allows } from "@/lib/permissions"
import { isRemoteEnabled, logoutAccount } from "@/lib/remote-api"
import {
  accountPlan,
  accountToUser,
  clearSession,
  readAccount,
  readToken,
  subscribeSession,
} from "@/lib/session"
import {
  ALERT_RULES,
  INITIAL_READ_ALERTS,
  REMINDER_PREFS,
} from "@/mock/alerts"
import { getUser, USERS } from "@/mock/company"
import { getPlan } from "@/mock/taxonomy"
import type {
  AlertRule,
  CapabilityId,
  PlanId,
  Proposal,
  ProposalStatus,
  ReminderPrefs,
  SectionId,
  Tender,
  User,
} from "@/lib/types"

const STORAGE_KEY = "portico-demo-v1"

type Persisted = {
  userId: string | null
  planId: PlanId
  rules: AlertRule[]
  reminders: ReminderPrefs
  proposals: Proposal[]
  readAlertIds: string[]
  subRequests: Record<string, "pedido">
}

const defaultPersisted = (): Persisted => ({
  userId: null,
  planId: "full",
  rules: ALERT_RULES,
  reminders: REMINDER_PREFS,
  proposals: [],
  readAlertIds: INITIAL_READ_ALERTS,
  subRequests: {},
})

function isPlanId(value: unknown): value is PlanId {
  return (
    value === "core" ||
    value === "plus" ||
    value === "full" ||
    value === "enterprise"
  )
}

const serverSnapshot: Persisted = {
  userId: null,
  planId: "full",
  rules: ALERT_RULES,
  reminders: REMINDER_PREFS,
  proposals: [],
  readAlertIds: INITIAL_READ_ALERTS,
  subRequests: {},
}

let memory = serverSnapshot
let memoryRaw: string | null | undefined

function emitStore() {
  for (const listener of storeListeners) listener()
}

const storeListeners = new Set<() => void>()

function readPersisted(): Persisted {
  let raw: string | null = null
  try {
    raw = localStorage.getItem(STORAGE_KEY)
  } catch {
    raw = null
  }
  if (raw === memoryRaw) return memory
  memoryRaw = raw
  if (!raw) {
    memory = defaultPersisted()
    return memory
  }
  try {
    memory = sanitize(JSON.parse(raw))
  } catch {
    memory = defaultPersisted()
  }
  return memory
}

function writePersisted(next: Persisted) {
  memory = next
  memoryRaw = JSON.stringify(next)
  try {
    localStorage.setItem(STORAGE_KEY, memoryRaw)
  } catch {
    // The demo still works for this tab if storage is blocked.
  }
  emitStore()
}

function subscribeStore(listener: () => void) {
  storeListeners.add(listener)
  return () => {
    storeListeners.delete(listener)
  }
}

function subscribeReady() {
  return () => {}
}

function sanitize(raw: unknown): Persisted {
  const base = defaultPersisted()
  if (!raw || typeof raw !== "object") return base
  const data = raw as Partial<Persisted>
  const userId =
    typeof data.userId === "string" && getUser(data.userId) ? data.userId : null
  return {
    userId,
    planId: isPlanId(data.planId) ? data.planId : base.planId,
    rules: Array.isArray(data.rules) ? data.rules : base.rules,
    reminders: { ...base.reminders, ...(data.reminders ?? {}) },
    proposals: Array.isArray(data.proposals) ? data.proposals : base.proposals,
    readAlertIds: Array.isArray(data.readAlertIds)
      ? data.readAlertIds.filter((id) => typeof id === "string")
      : base.readAlertIds,
    subRequests:
      data.subRequests && typeof data.subRequests === "object"
        ? data.subRequests
        : {},
  }
}

type WorkspaceValue = {
  ready: boolean
  user: User | null
  plan: ReturnType<typeof getPlan>
  rules: AlertRule[]
  reminders: ReminderPrefs
  proposals: Proposal[]
  readAlertIds: string[]
  subRequests: Record<string, "pedido">
  personas: User[]
  seats: User[]
  login: (userId: string) => void
  logout: () => Promise<void>
  setPlan: (planId: PlanId) => void
  saveRule: (rule: AlertRule) => void
  deleteRule: (id: string) => void
  setReminders: (prefs: ReminderPrefs) => void
  createProposal: (tender: Tender) => string | null
  saveProposalVersion: (
    id: string,
    sections: Record<SectionId, string>,
    note: string,
  ) => void
  restoreProposalVersion: (id: string, versionId: string) => void
  setProposalStatus: (id: string, status: ProposalStatus) => void
  markAlertRead: (id: string) => void
  markAllAlertsRead: (ids: string[]) => void
  requestSubDocument: (docId: string) => void
  resetDemo: () => void
  can: (capability: CapabilityId) => boolean
}

const WorkspaceContext = createContext<WorkspaceValue | null>(null)

function updatePersisted(recipe: (current: Persisted) => Persisted) {
  const current = readPersisted()
  const next = recipe(current)
  if (next !== current) writePersisted(next)
}

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const state = useSyncExternalStore(
    subscribeStore,
    readPersisted,
    () => serverSnapshot,
  )
  const ready = useSyncExternalStore(subscribeReady, () => true, () => false)

  const account = useSyncExternalStore(subscribeSession, readAccount, () => null)
  const token = useSyncExternalStore(subscribeSession, readToken, () => null)
  const remote = isRemoteEnabled()
  const user = remote && account && token ? accountToUser(account) : null
  const plan = getPlan(remote ? accountPlan(account) : state.planId)

  useEffect(() => {
    const onUnauthorized = () => {
      clearSession()
      updatePersisted(() => defaultPersisted())
    }
    window.addEventListener("portico-unauthorized", onUnauthorized)
    return () => window.removeEventListener("portico-unauthorized", onUnauthorized)
  }, [])

  const login = useCallback((userId: string) => {
    if (!getUser(userId)) return
    updatePersisted((current) => ({ ...current, userId }))
  }, [])

  const logout = useCallback(async () => {
    try {
      if (isRemoteEnabled()) await logoutAccount()
    } catch {
      // Local session is cleared even if the API is unreachable.
    }
    clearSession()
    updatePersisted(() => defaultPersisted())
  }, [])

  const setPlan = useCallback((planId: PlanId) => {
    updatePersisted((current) => ({ ...current, planId }))
  }, [])

  const saveRule = useCallback((rule: AlertRule) => {
    updatePersisted((current) => {
      const exists = current.rules.some((item) => item.id === rule.id)
      return {
        ...current,
        rules: exists
          ? current.rules.map((item) => (item.id === rule.id ? rule : item))
          : [...current.rules, rule],
      }
    })
  }, [])

  const deleteRule = useCallback((id: string) => {
    updatePersisted((current) => ({
      ...current,
      rules: current.rules.filter((rule) => rule.id !== id),
    }))
  }, [])

  const setReminders = useCallback((prefs: ReminderPrefs) => {
    updatePersisted((current) => ({ ...current, reminders: prefs }))
  }, [])

  const createProposal = useCallback(
    (tender: Tender) => {
      if (!user) return null
      const id = `prop-${tender.id}-${Date.now()}`
      const now = new Date().toISOString()
      const proposal: Proposal = {
        id,
        tenderId: tender.id,
        title: `Proposta — ${tender.title}`,
        status: "rascunho",
        updatedAt: now,
        versions: [
          {
            id: `${id}-v1`,
            number: 1,
            createdAt: now,
            author: user.name,
            note: "Rascunho gerado a partir do anúncio. Texto de demonstração.",
            sections: buildDraftSections(tender),
          },
        ],
      }
      updatePersisted((current) => ({
        ...current,
        proposals: [proposal, ...current.proposals],
      }))
      return id
    },
    [user],
  )

  const saveProposalVersion = useCallback(
    (id: string, sections: Record<SectionId, string>, note: string) => {
      updatePersisted((current) => ({
        ...current,
        proposals: current.proposals.map((proposal) => {
          if (proposal.id !== id) return proposal
          const latest = proposal.versions[proposal.versions.length - 1]
          const now = new Date().toISOString()
          const author = current.userId
            ? (getUser(current.userId)?.name ?? "Equipa")
            : "Equipa"
          return {
            ...proposal,
            updatedAt: now,
            versions: [
              ...proposal.versions,
              {
                id: `${id}-v${latest.number + 1}`,
                number: latest.number + 1,
                createdAt: now,
                author,
                note: note.trim() || "Versão guardada.",
                sections,
              },
            ],
          }
        }),
      }))
    },
    [],
  )

  const restoreProposalVersion = useCallback((id: string, versionId: string) => {
    updatePersisted((current) => ({
      ...current,
      proposals: current.proposals.map((proposal) => {
        if (proposal.id !== id) return proposal
        const source = proposal.versions.find((version) => version.id === versionId)
        if (!source) return proposal
        const latest = proposal.versions[proposal.versions.length - 1]
        const now = new Date().toISOString()
        const author = current.userId
          ? (getUser(current.userId)?.name ?? "Equipa")
          : "Equipa"
        return {
          ...proposal,
          updatedAt: now,
          status: proposal.status === "submetida" ? proposal.status : "em-revisao",
          versions: [
            ...proposal.versions,
            {
              id: `${id}-v${latest.number + 1}`,
              number: latest.number + 1,
              createdAt: now,
              author,
              note: `Restaurada a partir da versão ${source.number}.`,
              sections: source.sections,
            },
          ],
        }
      }),
    }))
  }, [])

  const setProposalStatus = useCallback((id: string, status: ProposalStatus) => {
    updatePersisted((current) => ({
      ...current,
      proposals: current.proposals.map((proposal) =>
        proposal.id === id
          ? { ...proposal, status, updatedAt: new Date().toISOString() }
          : proposal,
      ),
    }))
  }, [])

  const markAlertRead = useCallback((id: string) => {
    updatePersisted((current) =>
      current.readAlertIds.includes(id)
        ? current
        : { ...current, readAlertIds: [...current.readAlertIds, id] },
    )
  }, [])

  const markAllAlertsRead = useCallback((ids: string[]) => {
    updatePersisted((current) => ({
      ...current,
      readAlertIds: Array.from(new Set([...current.readAlertIds, ...ids])),
    }))
  }, [])

  const requestSubDocument = useCallback((docId: string) => {
    updatePersisted((current) => ({
      ...current,
      subRequests: { ...current.subRequests, [docId]: "pedido" },
    }))
  }, [])

  const resetDemo = useCallback(() => {
    updatePersisted((current) => ({ ...defaultPersisted(), userId: current.userId }))
  }, [])

  const can = useCallback(
    (capability: CapabilityId) => {
      if (!user) return false
      return allows(user.role, plan.id, capability)
    },
    [plan.id, user],
  )

  const value = useMemo<WorkspaceValue>(
    () => ({
      ready,
      user,
      plan,
      rules: state.rules,
      reminders: state.reminders,
      proposals: state.proposals,
      readAlertIds: state.readAlertIds,
      subRequests: state.subRequests,
      personas: USERS.filter((item) => item.persona),
      seats: USERS,
      login,
      logout,
      setPlan,
      saveRule,
      deleteRule,
      setReminders,
      createProposal,
      saveProposalVersion,
      restoreProposalVersion,
      setProposalStatus,
      markAlertRead,
      markAllAlertsRead,
      requestSubDocument,
      resetDemo,
      can,
    }),
    [
      ready,
      user,
      plan,
      state,
      login,
      logout,
      setPlan,
      saveRule,
      deleteRule,
      setReminders,
      createProposal,
      saveProposalVersion,
      restoreProposalVersion,
      setProposalStatus,
      markAlertRead,
      markAllAlertsRead,
      requestSubDocument,
      resetDemo,
      can,
    ],
  )

  return (
    <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>
  )
}

export function useWorkspace() {
  const value = useContext(WorkspaceContext)
  if (!value) {
    throw new Error("useWorkspace tem de estar dentro de WorkspaceProvider.")
  }
  return value
}
