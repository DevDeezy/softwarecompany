import type { ContractType, PlanId, ProcedureType } from "@/lib/types"

export const REFERENCE_DATE = "2026-12-01"

export const CATEGORIES = [
  {
    id: "1",
    ordinal: "1.ª",
    name: "Edifícios e património construído",
  },
  {
    id: "2",
    ordinal: "2.ª",
    name: "Vias de comunicação, obras de urbanização e outras infraestruturas",
  },
  {
    id: "3",
    ordinal: "3.ª",
    name: "Obras hidráulicas",
  },
  {
    id: "4",
    ordinal: "4.ª",
    name: "Instalações elétricas e mecânicas",
  },
  {
    id: "5",
    ordinal: "5.ª",
    name: "Outros trabalhos",
  },
] as const

export const SUBCATEGORIES = [
  {
    id: "1.1",
    categoryId: "1",
    ordinal: "1.ª",
    name: "Estruturas e elementos de betão",
  },
  {
    id: "1.2",
    categoryId: "1",
    ordinal: "2.ª",
    name: "Estruturas metálicas",
  },
  {
    id: "1.4",
    categoryId: "1",
    ordinal: "4.ª",
    name: "Alvenarias, rebocos e assentamento de cantarias",
  },
  {
    id: "1.5",
    categoryId: "1",
    ordinal: "5.ª",
    name: "Estuques, pinturas e outros revestimentos",
  },
  {
    id: "1.6",
    categoryId: "1",
    ordinal: "6.ª",
    name: "Carpintarias",
  },
  {
    id: "1.10",
    categoryId: "1",
    ordinal: "10.ª",
    name: "Restauro de bens imóveis histórico-artísticos",
  },
  {
    id: "2.1",
    categoryId: "2",
    ordinal: "1.ª",
    name: "Vias de circulação rodoviária e aeródromos",
  },
  {
    id: "2.3",
    categoryId: "2",
    ordinal: "3.ª",
    name: "Pontes e viadutos de betão",
  },
  {
    id: "2.6",
    categoryId: "2",
    ordinal: "6.ª",
    name: "Saneamento básico",
  },
  {
    id: "2.8",
    categoryId: "2",
    ordinal: "8.ª",
    name: "Calcetamentos",
  },
  {
    id: "2.9",
    categoryId: "2",
    ordinal: "9.ª",
    name: "Ajardinamentos",
  },
  {
    id: "2.10",
    categoryId: "2",
    ordinal: "10.ª",
    name: "Infraestruturas de desporto e lazer",
  },
  {
    id: "3.1",
    categoryId: "3",
    ordinal: "1.ª",
    name: "Obras fluviais e aproveitamentos hidráulicos",
  },
  {
    id: "3.5",
    categoryId: "3",
    ordinal: "5.ª",
    name: "Dragagens",
  },
  {
    id: "4.1",
    categoryId: "4",
    ordinal: "1.ª",
    name: "Instalações elétricas de utilização de baixa tensão",
  },
  {
    id: "4.12",
    categoryId: "4",
    ordinal: "12.ª",
    name: "Aquecimento, ventilação, ar condicionado e refrigeração",
  },
  {
    id: "5.1",
    categoryId: "5",
    ordinal: "1.ª",
    name: "Demolições",
  },
  {
    id: "5.2",
    categoryId: "5",
    ordinal: "2.ª",
    name: "Movimentação de terras",
  },
  {
    id: "5.11",
    categoryId: "5",
    ordinal: "11.ª",
    name: "Impermeabilizações e isolamentos",
  },
] as const

export type Subcategory = (typeof SUBCATEGORIES)[number]

/** Limites da Portaria n.º 212/2022, de 23 de agosto. */
export const ALVARA_CLASSES: { classe: number; max: number | null }[] = [
  { classe: 1, max: 200_000 },
  { classe: 2, max: 400_000 },
  { classe: 3, max: 800_000 },
  { classe: 4, max: 1_600_000 },
  { classe: 5, max: 3_200_000 },
  { classe: 6, max: 6_400_000 },
  { classe: 7, max: 12_500_000 },
  { classe: 8, max: 19_000_000 },
  { classe: 9, max: null },
]

export const DISTRITOS = [
  "Aveiro",
  "Beja",
  "Braga",
  "Bragança",
  "Castelo Branco",
  "Coimbra",
  "Évora",
  "Faro",
  "Guarda",
  "Leiria",
  "Lisboa",
  "Portalegre",
  "Porto",
  "Santarém",
  "Setúbal",
  "Viana do Castelo",
  "Vila Real",
  "Viseu",
  "Região Autónoma dos Açores",
  "Região Autónoma da Madeira",
] as const

export const CONTRACT_LABELS: Record<ContractType, string> = {
  empreitada: "Empreitada de obras públicas",
  servicos: "Aquisição de serviços",
  concessao: "Concessão de obras públicas",
  "acordo-quadro": "Acordo-quadro",
}

export const PROCEDURE_LABELS: Record<ProcedureType, string> = {
  "concurso-publico": "Concurso público",
  "concurso-limitado": "Concurso limitado por prévia qualificação",
  "consulta-previa": "Consulta prévia",
  "ajuste-direto": "Ajuste direto",
  negociacao: "Procedimento de negociação",
}

export const PLANS: {
  id: PlanId
  name: string
  price: number
  seats: number | null
  summary: string
  points: string[]
}[] = [
  {
    id: "core",
    name: "Core",
    price: 40,
    seats: 3,
    summary: "Base de concursos, prazos e cofre para consulta.",
    points: [
      "Pesquisa de concursos com filtros de alvará, distrito e valor",
      "Lembretes de prazo",
      "Cofre de documentos em consulta",
      "3 lugares",
    ],
  },
  {
    id: "plus",
    name: "Plus",
    price: 70,
    seats: 8,
    summary: "Resumos, regras de alerta e gerador de propostas.",
    points: [
      "Tudo do Core",
      "Resumo do concurso em linguagem corrente",
      "Regras por subcategoria de alvará e distrito",
      "Dossiê de habilitação com ligação de partilha",
      "Gerador de propostas e exportação simulada",
      "8 lugares",
    ],
  },
  {
    id: "full",
    name: "Full",
    price: 120,
    seats: 20,
    summary: "Cofre completo, com recolha junto de subempreiteiros.",
    points: [
      "Tudo do Plus",
      "Pedidos de documentos a subempreiteiros",
      "Avisos de validade da cadeia de habilitação",
      "20 lugares",
    ],
  },
  {
    id: "enterprise",
    name: "Enterprise",
    price: 200,
    seats: null,
    summary: "Vários estabelecimentos e acompanhamento dedicado.",
    points: [
      "Tudo do Full",
      "Lugares sem limite indicado",
      "Vários estabelecimentos e papéis à medida (apresentação)",
      "Gestor de conta",
    ],
  },
]

export const ROLE_LABELS = {
  admin: "Administrador",
  gestor: "Gestor",
  colaborador: "Colaborador",
} as const

export function getCategory(id: string) {
  const category = CATEGORIES.find((item) => item.id === id)
  if (!category) {
    throw new Error(`Categoria desconhecida: ${id}`)
  }
  return category
}

export function getSubcategory(id: string) {
  const subcategory = SUBCATEGORIES.find((item) => item.id === id)
  if (!subcategory) {
    throw new Error(`Subcategoria desconhecida: ${id}`)
  }
  return subcategory
}

export function getPlan(id: PlanId) {
  return PLANS.find((plan) => plan.id === id) ?? PLANS[2]
}
