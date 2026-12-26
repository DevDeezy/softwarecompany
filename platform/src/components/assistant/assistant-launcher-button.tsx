"use client"

import { MessageCircle } from "lucide-react"

export function AssistantLauncherButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label="Abrir assistente IA"
      onClick={onClick}
      className="fixed right-5 bottom-5 z-40 grid size-14 place-items-center rounded-full bg-[#2563eb] text-white shadow-[0_10px_24px_rgba(37,99,235,0.38)] hover:bg-[#3b82f6]"
    >
      <MessageCircle className="size-6" />
    </button>
  )
}
