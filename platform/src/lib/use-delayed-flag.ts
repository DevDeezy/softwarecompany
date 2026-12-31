"use client"

import { useEffect, useState } from "react"

export function useDelayedFlag(active: boolean, delay = 150) {
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    if (!active) return
    const timer = window.setTimeout(() => setVisible(true), delay)
    return () => {
      window.clearTimeout(timer)
      setVisible(false)
    }
  }, [active, delay])

  return active && visible
}
