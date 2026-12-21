import { normalizeAppHref, pathOfHref } from "@/lib/list-params"

export type NavState = { entries: string[]; index: number }

const STORAGE_KEY = "portico-nav"
const MAX_ENTRIES = 40

export function emptyNav(): NavState {
  return { entries: [], index: 0 }
}

function cap(state: NavState): NavState {
  if (state.entries.length <= MAX_ENTRIES) return state
  const extra = state.entries.length - MAX_ENTRIES
  return {
    entries: state.entries.slice(extra),
    index: Math.max(0, state.index - extra),
  }
}

export function reduceNav(
  state: NavState,
  action: { type: "boot" | "push" | "replace" | "pop"; href: string },
): NavState {
  const href = normalizeAppHref(action.href)
  if (!href.startsWith("/")) return state

  if (action.type === "replace") {
    if (state.entries.length === 0) return { entries: [href], index: 0 }
    if (state.entries[state.index] === href) return state
    const entries = state.entries.slice()
    entries[state.index] = href
    return { entries, index: state.index }
  }

  if (action.type === "pop") {
    for (let i = state.index - 1; i >= 0; i -= 1) {
      if (state.entries[i] === href) return { entries: state.entries, index: i }
    }
    for (let i = state.index + 1; i < state.entries.length; i += 1) {
      if (state.entries[i] === href) return { entries: state.entries, index: i }
    }
    const entries = state.entries.slice(0, Math.max(0, state.index) + (state.entries.length ? 1 : 0))
    if (entries[entries.length - 1] !== href) entries.push(href)
    return cap({ entries, index: entries.length - 1 })
  }

  if (action.type === "push" && state.entries.length > 0) {
    const current = state.entries[state.index] ?? ""
    if (current === href) return state
    if (pathOfHref(current) === pathOfHref(href)) {
      return reduceNav(state, { type: "replace", href })
    }
  }

  if (action.type === "boot" && state.entries[state.index] === href) return state

  const entries = state.entries.slice(0, state.entries.length ? state.index + 1 : 0)
  if (entries[entries.length - 1] !== href) entries.push(href)
  return cap({ entries, index: entries.length - 1 })
}

export function previousOf(state: NavState) {
  return state.index > 0 ? (state.entries[state.index - 1] ?? null) : null
}

export function fallbackFor(pathname: string) {
  const path = pathOfHref(pathname)
  if (path === "/painel/") return null
  if (path.startsWith("/concursos/") && path !== "/concursos/") return "/concursos/"
  if (path.startsWith("/contratos/") && path !== "/contratos/") return "/contratos/"
  if (path.startsWith("/empresas/") && path !== "/empresas/") return "/empresas/"
  if (path.startsWith("/propostas/") && path !== "/propostas/") return "/propostas/"
  return "/painel/"
}

type Snapshot = { previous: string | null; ready: boolean }

const SERVER_SNAPSHOT: Snapshot = { previous: null, ready: false }
let snapshot: Snapshot = SERVER_SNAPSHOT
let state: NavState = emptyNav()
let booted = false
let liveDepth = 0
let suppress: string | null = null
const listeners = new Set<() => void>()

function remember(next: NavState) {
  const changed = next !== state
  state = next
  if (changed) {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(state))
    } catch {
      // Private mode can reject sessionStorage; the in-memory stack still works.
    }
  }
  const previous = previousOf(state)
  if (snapshot.ready && snapshot.previous === previous) return
  snapshot = { previous, ready: true }
  for (const listener of listeners) listener()
}

function readStored(): NavState {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY)
    if (!raw) return emptyNav()
    const parsed = JSON.parse(raw) as NavState
    if (!parsed || !Array.isArray(parsed.entries) || typeof parsed.index !== "number") return emptyNav()
    const entries = parsed.entries.filter((entry) => typeof entry === "string").map((entry) => normalizeAppHref(entry))
    const index = Math.min(Math.max(0, parsed.index), Math.max(0, entries.length - 1))
    return entries.length ? { entries, index } : emptyNav()
  } catch {
    return emptyNav()
  }
}

export function subscribeNav(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function navSnapshot() {
  return snapshot
}

export function navServerSnapshot() {
  return SERVER_SNAPSHOT
}

export function recordVisit(href: string, popped: boolean) {
  if (!booted) {
    booted = true
    liveDepth = 0
    remember(reduceNav(readStored(), { type: "boot", href }))
    return
  }
  const normalized = normalizeAppHref(href)
  if (suppress && suppress === normalized && !popped) {
    suppress = null
    remember(state)
    return
  }
  if (popped) {
    const next = reduceNav(state, { type: "pop", href })
    const wentBack = next.index < state.index
    liveDepth = wentBack ? Math.max(0, liveDepth - 1) : liveDepth + (next.index > state.index ? 1 : 0)
    remember(next)
    return
  }
  const next = reduceNav(state, { type: "push", href })
  if (next.index > state.index) liveDepth += 1
  remember(next)
}

export function replaceVisit(href: string) {
  if (!booted) {
    booted = true
    liveDepth = 0
    remember(reduceNav(readStored(), { type: "boot", href }))
    return
  }
  remember(reduceNav(state, { type: "replace", href }))
}

export function performBack(navigate: (href: string) => void, fallback: string | null) {
  const previous = previousOf(state)
  if (previous && liveDepth > 0 && typeof window !== "undefined") {
    window.history.back()
    return
  }
  if (previous) {
    state = reduceNav(state, { type: "pop", href: previous })
    liveDepth = 0
    suppress = previous
    remember(state)
    navigate(previous)
    return
  }
  if (fallback) navigate(normalizeAppHref(fallback))
}
