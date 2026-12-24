"use client"

import { useEffect, useState } from "react"
import { withBasePath } from "@/lib/base-path"
import {
  applyManagedQuery,
  normalizeAppHref,
  readContractQuery,
  readTenderQuery,
  type ContractListQuery,
} from "@/lib/list-params"
import type { TenderFilters } from "@/lib/queries"
import { replaceVisit } from "@/lib/nav-history"

export type TenderListUrl = { filters: TenderFilters; cpv: string; page: number; includeSubcodes: boolean; location: string }

export function readTenderListUrl(): TenderListUrl {
  return readTenderQuery(window.location.search)
}

export function readContractListUrl(): ContractListQuery {
  return readContractQuery(window.location.search)
}

export function writeManagedQuery(keys: readonly string[], values: Record<string, string>) {
  const nextParams = applyManagedQuery(new URLSearchParams(window.location.search), keys, values)
  const path = normalizeAppHref(window.location.pathname)
  const query = nextParams.toString()
  const next = normalizeAppHref(query ? `${path}?${query}` : path)
  const current = normalizeAppHref(`${window.location.pathname}${window.location.search}`)
  if (next !== current) {
    const bare = next === "/" ? "/" : next
    window.history.replaceState(window.history.state, "", withBasePath(bare))
  }
  replaceVisit(next)
}

export function useTenderListUrl() {
  const [initial, setInitial] = useState<TenderListUrl | null>(null)
  useEffect(() => {
    setInitial(readTenderListUrl())
  }, [])
  return initial
}

export function useContractListUrl() {
  const [initial, setInitial] = useState<ContractListQuery | null>(null)
  useEffect(() => {
    setInitial(readContractListUrl())
  }, [])
  return initial
}
