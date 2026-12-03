import type { AlertRule, InboxAlert, ReminderPrefs } from "@/lib/types"

export const ALERT_RULES: AlertRule[] = [
  {
    id: "reg-centro",
    name: "Estruturas de betão no Centro",
    subcategoryIds: ["1.1"],
    minClass: 4,
    maxClass: 7,
    distritos: [
      "Coimbra",
      "Aveiro",
      "Leiria",
      "Viseu",
      "Guarda",
      "Castelo Branco",
    ],
    minValue: 200_000,
    active: true,
  },
  {
    id: "reg-vias",
    name: "Vias rodoviárias de classe 5 ou superior",
    subcategoryIds: ["2.1"],
    minClass: 5,
    maxClass: 9,
    distritos: [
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
    ],
    minValue: 1_000_000,
    active: true,
  },
  {
    id: "reg-instalacoes",
    name: "AVAC e impermeabilizações em Lisboa e Coimbra",
    subcategoryIds: ["4.12", "5.11"],
    minClass: 3,
    maxClass: 6,
    distritos: ["Lisboa", "Coimbra"],
    minValue: 150_000,
    active: true,
  },
]

export const REMINDER_PREFS: ReminderPrefs = {
  days14: true,
  days7: true,
  hours72: true,
  hours24: true,
}

export const INITIAL_READ_ALERTS = ["al-faro", "al-iso"]

export const INBOX: InboxAlert[] = [
  {
    id: "al-at",
    kind: "documento",
    title: "Certidão da AT expira a 4 de dezembro",
    body: "A certidão de não dívida fica inválida dentro de três dias. Sem ela, as propostas de dezembro podem ser excluídas.",
    at: "2026-12-01T07:00:00+00:00",
    href: "/cofre",
  },
  {
    id: "al-ss",
    kind: "documento",
    title: "Declaração da Segurança Social entra no prazo de 30 dias",
    body: "A declaração de situação contributiva vale até 28 de dezembro de 2026. Convém renová-la juntamente com a certidão da AT.",
    at: "2026-11-30T18:00:00+00:00",
    href: "/cofre",
  },
]
