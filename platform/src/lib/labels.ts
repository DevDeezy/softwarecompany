import type { AlertKind, DocTone, ProposalStatus, TenderStatus } from "@/lib/types"

export const TENDER_STATUS_LABEL: Record<TenderStatus, string> = {
  aberto: "Aberto",
  "a-encerrar": "A encerrar",
  encerrado: "Encerrado",
}

export const DOC_TONE_LABEL: Record<DocTone, string> = {
  valido: "Válido",
  "a-expirar": "A expirar em breve",
  expirado: "Expirado",
  "em-falta": "Em falta",
  pedido: "Pedido enviado",
}

export const PROPOSAL_STATUS_LABEL: Record<ProposalStatus, string> = {
  rascunho: "Rascunho",
  "em-revisao": "Em revisão",
  submetida: "Submetida",
  ganha: "Ganha",
  perdida: "Perdida",
}

export const ALERT_KIND_LABEL: Record<AlertKind, string> = {
  correspondencia: "Correspondência",
  prazo: "Prazo",
  documento: "Documento",
}

export function toneForTender(status: TenderStatus) {
  if (status === "a-encerrar") return "warning" as const
  if (status === "encerrado") return "neutral" as const
  return "success" as const
}

export function toneForDoc(tone: DocTone) {
  if (tone === "valido") return "success" as const
  if (tone === "a-expirar" || tone === "pedido") return "warning" as const
  if (tone === "expirado" || tone === "em-falta") return "danger" as const
  return "neutral" as const
}

export function toneForProposal(status: ProposalStatus) {
  if (status === "ganha" || status === "submetida") return "success" as const
  if (status === "perdida") return "danger" as const
  if (status === "em-revisao") return "copper" as const
  return "neutral" as const
}
