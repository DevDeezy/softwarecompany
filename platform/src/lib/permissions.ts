import type { CapabilityId, PlanId, Role } from "@/lib/types"

const PLAN_RANK: Record<PlanId, number> = {
  core: 0,
  plus: 1,
  full: 2,
  enterprise: 3,
}

export const CAPABILITIES: {
  id: CapabilityId
  label: string
  minPlan: PlanId
  roles: Role[]
}[] = [
  {
    id: "painel",
    label: "Ver o painel",
    minPlan: "core",
    roles: ["admin", "gestor", "colaborador"],
  },
  {
    id: "concursos",
    label: "Pesquisar concursos",
    minPlan: "core",
    roles: ["admin", "gestor", "colaborador"],
  },
  {
    id: "resumo-ia",
    label: "Ler o resumo em linguagem corrente",
    minPlan: "plus",
    roles: ["admin", "gestor", "colaborador"],
  },
  {
    id: "alertas",
    label: "Consultar a caixa de alertas",
    minPlan: "core",
    roles: ["admin", "gestor", "colaborador"],
  },
  {
    id: "lembretes",
    label: "Ajustar lembretes de prazo",
    minPlan: "core",
    roles: ["admin", "gestor"],
  },
  {
    id: "regras-alerta",
    label: "Criar regras por alvará e distrito",
    minPlan: "plus",
    roles: ["admin", "gestor"],
  },
  {
    id: "cofre",
    label: "Consultar o cofre de conformidade",
    minPlan: "core",
    roles: ["admin", "gestor", "colaborador"],
  },
  {
    id: "partilha",
    label: "Partilhar o dossiê de habilitação",
    minPlan: "plus",
    roles: ["admin", "gestor"],
  },
  {
    id: "subempreiteiros",
    label: "Pedir documentos a subempreiteiros",
    minPlan: "full",
    roles: ["admin", "gestor"],
  },
  {
    id: "propostas",
    label: "Gerar e editar propostas",
    minPlan: "plus",
    roles: ["admin", "gestor"],
  },
  {
    id: "exportacao",
    label: "Exportar proposta para PDF ou Word",
    minPlan: "plus",
    roles: ["admin", "gestor"],
  },
  {
    id: "lugares",
    label: "Gerir lugares e plano",
    minPlan: "core",
    roles: ["admin"],
  },
]

export function planAtLeast(plan: PlanId, minimum: PlanId) {
  return PLAN_RANK[plan] >= PLAN_RANK[minimum]
}

export function capabilityById(id: CapabilityId) {
  const capability = CAPABILITIES.find((item) => item.id === id)
  if (!capability) {
    throw new Error(`Capacidade desconhecida: ${id}`)
  }
  return capability
}

export function allows(role: Role, plan: PlanId, id: CapabilityId) {
  const capability = capabilityById(id)
  return planAtLeast(plan, capability.minPlan) && capability.roles.includes(role)
}

export function planNameForMinimum(minimum: PlanId) {
  if (minimum === "core") return "Core"
  if (minimum === "plus") return "Plus"
  if (minimum === "full") return "Full"
  return "Enterprise"
}
