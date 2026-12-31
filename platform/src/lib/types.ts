export type Role = "admin" | "gestor" | "colaborador"

export type PlanId = "core" | "plus" | "full" | "enterprise"

export type ContractType =
  | "empreitada"
  | "servicos"
  | "concessao"
  | "acordo-quadro"

export type ProcedureType =
  | "concurso-publico"
  | "concurso-limitado"
  | "consulta-previa"
  | "ajuste-direto"
  | "negociacao"

export type TenderStatus = "aberto" | "a-encerrar" | "encerrado"

export type DocTone = "valido" | "a-expirar" | "expirado" | "em-falta" | "pedido"

export type ProposalStatus = "rascunho" | "em-revisao" | "submetida" | "ganha" | "perdida"

export type AlertKind = "correspondencia" | "prazo" | "documento"

export type SectionId =
  | "identificacao"
  | "preco"
  | "memoria"
  | "meios"
  | "seguranca"
  | "declaracoes"

export type CapabilityId =
  | "painel"
  | "concursos"
  | "resumo-ia"
  | "alertas"
  | "regras-alerta"
  | "lembretes"
  | "cofre"
  | "partilha"
  | "subempreiteiros"
  | "propostas"
  | "exportacao"
  | "lugares"

export type User = {
  id: string
  name: string
  email: string
  role: Role
  job: string
  lastSeen: string
  persona: boolean
}

export type Qualification = {
  subcategoryId: string
  classe: number
}

export type Tender = {
  id: string
  reference: string
  procedureCode: string
  announcementNumber?: string
  externalId?: string
  drNumber?: string
  title: string
  object: string
  aiSummary: string
  entity: string
  entityKind: string
  distrito: string
  concelho: string
  cpv: string
  cpvLabel: string
  subcategoryId: string
  alvaraClass: number
  estimatedValue: number
  priceLabel: string
  contractType: ContractType
  procedure: ProcedureType
  publishedAt: string
  clarificationsUntil: string
  errorsUntil: string
  deadline: string
  deadlineTime: string
  openingAt: string
  executionMonths: number
  provisionalGuarantee: string
  definitiveGuarantee: string
  penalties: string
  obligations: string[]
  lots?: string[]
  platform: string
  source?: string | null
  sourceUrl?: string | null
  pdfUrl?: string | null
  baseUrl?: string | null
  alvaraFit?: { status: "compativel" | "em-falta" | "sem-exigencia"; label: string; detail: string }
}

export type AlertRule = {
  id: string
  name: string
  subcategoryIds: string[]
  minClass: number
  maxClass: number
  distritos: string[]
  minValue: number
  active: boolean
}

export type ReminderPrefs = {
  days14: boolean
  days7: boolean
  hours72: boolean
  hours24: boolean
}

export type InboxAlert = {
  id: string
  kind: AlertKind
  title: string
  body: string
  at: string
  href: string
  tenderId?: string
}

export type VaultDocument = {
  id: string
  name: string
  issuer: string
  reference: string
  group: "Alvará" | "Seguros" | "Fiscal" | "Qualidade" | "Segurança"
  issuedAt: string | null
  expiresAt: string | null
  indefinite?: boolean
  note?: string
}

export type SubDocument = {
  id: string
  name: string
  expiresAt: string | null
  missing?: boolean
}

export type Subcontractor = {
  id: string
  name: string
  nipc: string
  specialty: string
  contact: string
  email: string
  documents: SubDocument[]
}

export type ProposalVersion = {
  id: string
  number: number
  createdAt: string
  author: string
  note: string
  sections: Record<SectionId, string>
}

export type Proposal = {
  id: string
  tenderId: string
  title: string
  status: ProposalStatus
  updatedAt: string
  versions: ProposalVersion[]
}

export type ActivityItem = {
  id: string
  at: string
  actor: string
  text: string
}
