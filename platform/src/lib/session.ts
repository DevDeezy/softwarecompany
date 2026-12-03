import type { PlanId, Role, User } from "@/lib/types"

const TOKEN_KEY = "portico.apiToken"
const ACCOUNT_KEY = "portico.account"

export type Account = {
  id: string
  email: string
  name: string
  role: Role
  jobTitle: string | null
  companyId: string
  companyName: string
  plan: string
}

const listeners = new Set<() => void>()
let tokenMemory: string | null | undefined
let accountMemory: Account | null | undefined
let tokenRaw: string | null | undefined
let accountRaw: string | null | undefined

function emit() {
  for (const listener of listeners) listener()
}

export function subscribeSession(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function readToken() {
  if (typeof window === "undefined") return null
  let raw: string | null = null
  try {
    raw = window.localStorage.getItem(TOKEN_KEY)
  } catch {
    raw = null
  }
  if (raw === tokenRaw) return tokenMemory ?? null
  tokenRaw = raw
  tokenMemory = raw
  return tokenMemory
}

export function readAccount(): Account | null {
  if (typeof window === "undefined") return null
  let raw: string | null = null
  try {
    raw = window.localStorage.getItem(ACCOUNT_KEY)
  } catch {
    raw = null
  }
  if (raw === accountRaw) return accountMemory ?? null
  accountRaw = raw
  if (!raw) {
    accountMemory = null
    return null
  }
  try {
    const parsed = JSON.parse(raw) as Account
    if (!parsed || typeof parsed.id !== "string" || typeof parsed.email !== "string") {
      accountMemory = null
      return null
    }
    accountMemory = parsed
    return accountMemory
  } catch {
    accountMemory = null
    return null
  }
}

export function storeSession(token: string, account: Account) {
  tokenMemory = token
  tokenRaw = token
  accountMemory = account
  accountRaw = JSON.stringify(account)
  try {
    window.localStorage.setItem(TOKEN_KEY, token)
    window.localStorage.setItem(ACCOUNT_KEY, accountRaw)
  } catch {
    // The tab can still hold the session in memory.
  }
  emit()
}

export function clearSession() {
  tokenMemory = null
  tokenRaw = null
  accountMemory = null
  accountRaw = null
  try {
    window.localStorage.removeItem(TOKEN_KEY)
    window.localStorage.removeItem(ACCOUNT_KEY)
  } catch {
    // Ignore blocked storage.
  }
  emit()
}

export function accountToUser(account: Account): User {
  return {
    id: account.id,
    name: account.name,
    email: account.email,
    role: account.role,
    job: account.jobTitle || "Conta",
    lastSeen: "",
    persona: false,
  }
}

export function accountPlan(account: Account | null): PlanId {
  const plan = account?.plan
  if (plan === "core" || plan === "plus" || plan === "full" || plan === "enterprise") {
    return plan
  }
  return "full"
}
