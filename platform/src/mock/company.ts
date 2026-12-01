import type { ActivityItem, Qualification, User } from "@/lib/types"

export const COMPANY = {
  name: "Tejo & Norte Construções, S.A.",
  shortName: "Tejo & Norte",
  nipc: "514 882 331",
  address: "Rua da Prata, 118, 1100-415 Lisboa",
  alvara: "84721",
  cae: "41200 — Construção de edifícios",
  email: "geral@tejonorte.pt",
  phone: "+351 213 420 180",
}

export const QUALIFICATIONS: Qualification[] = [
  { subcategoryId: "1.1", classe: 6 },
  { subcategoryId: "1.4", classe: 5 },
  { subcategoryId: "2.1", classe: 5 },
  { subcategoryId: "4.12", classe: 3 },
  { subcategoryId: "5.11", classe: 4 },
]

export const USERS: User[] = [
  {
    id: "ines",
    name: "Inês Carvalho",
    email: "ines.carvalho@tejonorte.pt",
    role: "admin",
    job: "Administradora",
    lastSeen: "hoje, 09:40",
    persona: true,
  },
  {
    id: "miguel",
    name: "Miguel Sousa",
    email: "miguel.sousa@tejonorte.pt",
    role: "gestor",
    job: "Diretor de produção",
    lastSeen: "hoje, 08:15",
    persona: true,
  },
  {
    id: "helena",
    name: "Helena Duarte",
    email: "helena.duarte@tejonorte.pt",
    role: "gestor",
    job: "Diretora jurídica",
    lastSeen: "ontem, 17:05",
    persona: false,
  },
  {
    id: "rita",
    name: "Rita Almeida",
    email: "rita.almeida@tejonorte.pt",
    role: "colaborador",
    job: "Técnica de orçamentação",
    lastSeen: "hoje, 11:20",
    persona: true,
  },
  {
    id: "joao",
    name: "João Pires",
    email: "joao.pires@tejonorte.pt",
    role: "colaborador",
    job: "Orçamentista",
    lastSeen: "28 de novembro",
    persona: false,
  },
  {
    id: "tiago",
    name: "Tiago Ramos",
    email: "tiago.ramos@tejonorte.pt",
    role: "colaborador",
    job: "Encarregado geral",
    lastSeen: "25 de novembro",
    persona: false,
  },
]

export const ACTIVITY: ActivityItem[] = [
  {
    id: "act-1",
    at: "2026-12-01T09:40:00+00:00",
    actor: "Rita Almeida",
    text: "guardou a versão 3 da proposta da Escola Básica de Celas.",
  },
  {
    id: "act-2",
    at: "2026-12-01T08:15:00+00:00",
    actor: "Miguel Sousa",
    text: "pediu o seguro em falta à ElectroDouro, Lda.",
  },
  {
    id: "act-3",
    at: "2026-11-30T17:05:00+00:00",
    actor: "Helena Duarte",
    text: "reviu as penalidades do concurso da EN 109.",
  },
  {
    id: "act-4",
    at: "2026-11-28T11:20:00+00:00",
    actor: "Inês Carvalho",
    text: "abriu uma ligação de partilha do dossiê de habilitação.",
  },
]

export function getUser(id: string) {
  return USERS.find((user) => user.id === id) ?? null
}
