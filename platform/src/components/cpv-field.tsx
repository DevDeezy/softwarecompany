"use client"

import { useEffect, useId, useState } from "react"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { fetchCpvSuggestions, type CpvSuggestion } from "@/lib/remote-api"

export function CpvField({
  value,
  onChange,
}: {
  value: string
  onChange: (value: string) => void
}) {
  const listId = useId()
  const [open, setOpen] = useState(false)
  const [suggestions, setSuggestions] = useState<CpvSuggestion[]>([])

  useEffect(() => {
    const query = value.trim()
    if (query.length < 2) {
      setSuggestions([])
      return
    }
    let cancelled = false
    const timer = window.setTimeout(() => {
      fetchCpvSuggestions(query)
        .then((rows) => {
          if (!cancelled) setSuggestions(rows)
        })
        .catch(() => {
          if (!cancelled) setSuggestions([])
        })
    }, 300)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [value])

  return (
    <div className="relative flex flex-col gap-1.5">
      <Label htmlFor={listId} className="text-xs font-medium text-muted-foreground">
        CPV
      </Label>
      <Input
        id={listId}
        value={value}
        onChange={(event) => {
          onChange(event.target.value)
          setOpen(true)
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        placeholder="Código ou prefixo, ex. 45"
        aria-label="CPV"
        aria-autocomplete="list"
        aria-controls={`${listId}-sugestoes`}
        autoComplete="off"
        className="h-8"
      />
      {open && suggestions.length > 0 ? (
        <ul
          id={`${listId}-sugestoes`}
          role="listbox"
          className="absolute top-full z-20 mt-1 max-h-60 w-full overflow-auto rounded-lg bg-popover p-1 text-sm shadow-md ring-1 ring-foreground/10"
        >
          {suggestions.map((item) => (
            <li key={item.code} role="option" aria-selected={false}>
              <button
                type="button"
                className="flex w-full flex-col items-start rounded-md px-2 py-1.5 text-left hover:bg-muted"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  onChange(item.code)
                  setOpen(false)
                }}
              >
                <span className="font-medium">{item.code}</span>
                {item.description ? (
                  <span className="text-xs text-muted-foreground">{item.description}</span>
                ) : null}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
