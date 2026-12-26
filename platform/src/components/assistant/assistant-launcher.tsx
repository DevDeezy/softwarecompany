"use client"

import { useEffect, useState } from "react"
import { AssistantLauncherButton } from "@/components/assistant/assistant-launcher-button"
import { ContextChatDrawer } from "@/components/assistant/context-chat-drawer"

const DESKTOP_QUERY = "(min-width: 1024px)"

export function useDetailAssistantOpen() {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const media = window.matchMedia(DESKTOP_QUERY)
    if (media.matches) setOpen(true)
    const onChange = () => {
      if (!media.matches) setOpen(false)
    }
    media.addEventListener("change", onChange)
    return () => media.removeEventListener("change", onChange)
  }, [])

  return [open, setOpen] as const
}

export function DetailAssistant({
  scope,
  id,
  open,
  onOpenChange,
}: {
  scope: "tender" | "contract"
  id: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <>
      {open ? (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/30 lg:static lg:z-auto lg:block lg:w-[350px] lg:shrink-0 lg:bg-transparent"
          onClick={() => onOpenChange(false)}
        >
          <div
            className="h-full w-full max-w-md overflow-hidden bg-white lg:sticky lg:top-20 lg:h-[calc(100vh-6.5rem)] lg:max-w-none lg:rounded-2xl lg:border lg:border-[#e2e8f0] lg:shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
            onClick={(event) => event.stopPropagation()}
          >
            <ContextChatDrawer scope={scope} id={id} layout="docked" onCollapse={() => onOpenChange(false)} />
          </div>
        </div>
      ) : (
        <AssistantLauncherButton onClick={() => onOpenChange(true)} />
      )}
    </>
  )
}
