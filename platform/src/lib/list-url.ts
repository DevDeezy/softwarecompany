"use client"

import { useEffect, useState } from "react"

export function parseCpvList(value: string) {
  return value.split(",").map((item) => item.trim()).filter(Boolean)
}

export function readListUrl() {
  const params = new URLSearchParams(window.location.search)
  const page = Number(params.get("page") ?? "1")
  return {
    cpv: params.get("cpv") ?? "",
    page: Number.isInteger(page) && page > 0 ? page : 1,
  }
}

export function writeListUrl(cpv: string, page: number) {
  const params = new URLSearchParams(window.location.search)
  if (cpv) params.set("cpv", cpv)
  else params.delete("cpv")
  if (page > 1) params.set("page", String(page))
  else params.delete("page")
  const search = params.toString()
  const next = `${window.location.pathname}${search ? `?${search}` : ""}${window.location.hash}`
  const current = `${window.location.pathname}${window.location.search}${window.location.hash}`
  if (next !== current) window.history.replaceState(null, "", next)
}

/** Reads `cpv` and `page` once, then keeps them in the address bar. */
export function useListUrl() {
  const [initial, setInitial] = useState<{ cpv: string; page: number } | null>(null)

  useEffect(() => {
    setInitial(readListUrl())
  }, [])

  return initial
}

export function usePublishListUrl(cpv: string, page: number, ready: boolean) {
  useEffect(() => {
    if (!ready) return
    writeListUrl(cpv, page)
  }, [cpv, page, ready])
}
