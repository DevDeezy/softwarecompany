import { buildDraftSections } from "@/lib/draft"
import { getTender } from "@/mock/tenders"
import type { Proposal } from "@/lib/types"

function requiredTender(id: string) {
  const tender = getTender(id)
  if (!tender) throw new Error(id)
  return tender
}

const celas = requiredTender("celas-coimbra")
const en109 = requiredTender("en109-aveiro")

const celasV1 = buildDraftSections(celas, { price: 1_248_000, months: 14 })
const celasV2 = buildDraftSections(celas, { price: 1_236_000, months: 16 })
const celasV3 = buildDraftSections(celas, { price: 1_214_000, months: 16 })
celasV2.meios = `${celasV2.meios}\nReforço: segundo encarregado na fase da cobertura, entre o mês 4 e o mês 8.`
celasV3.memoria = `${celasV3.memoria}\n\nA medição revista em novembro baixou a caixilharia de alumínio e manteve a cantaria do recreio. O preço desce sem cortar o prazo de segurança.`

const enV1 = buildDraftSections(en109, {
  price: 4_620_000,
  months: 18,
  consortium: true,
})
const enV2 = buildDraftSections(en109, {
  price: 4_540_000,
  months: 18,
  consortium: true,
})
enV2.memoria = `${enV2.memoria}\n\nConsórcio previsto com a ViaLitoral, S.A., titular de alvará na 2.ª categoria, 1.ª subcategoria, classe 7, que assume a pavimentação betuminosa acima da nossa classe.`
enV2.declaracoes = `${enV2.declaracoes}\n\nMinuta de consórcio junta como anexo. A ViaLitoral não lidera o consórcio.`

export const PROPOSALS: Proposal[] = [
  {
    id: "prop-celas",
    tenderId: celas.id,
    title: "Proposta — Escola Básica de Celas",
    status: "em-revisao",
    updatedAt: "2026-11-27T18:10:00+00:00",
    versions: [
      {
        id: "prop-celas-v1",
        number: 1,
        createdAt: "2026-11-18T15:20:00+00:00",
        author: "Rita Almeida",
        note: "Primeiro rascunho a partir do anúncio.",
        sections: celasV1,
      },
      {
        id: "prop-celas-v2",
        number: 2,
        createdAt: "2026-11-24T11:05:00+00:00",
        author: "Miguel Sousa",
        note: "Prazo alargado para 16 meses e reforço da equipa de cobertura.",
        sections: celasV2,
      },
      {
        id: "prop-celas-v3",
        number: 3,
        createdAt: "2026-11-27T18:10:00+00:00",
        author: "Rita Almeida",
        note: "Preço revisto para 1 214 000 € depois da medição.",
        sections: celasV3,
      },
    ],
  },
  {
    id: "prop-en109",
    tenderId: en109.id,
    title: "Proposta — EN 109, Aveiro–Estarreja",
    status: "rascunho",
    updatedAt: "2026-12-01T09:05:00+00:00",
    versions: [
      {
        id: "prop-en109-v1",
        number: 1,
        createdAt: "2026-11-29T19:40:00+00:00",
        author: "Rita Almeida",
        note: "Rascunho com nota de habilitação em falta.",
        sections: enV1,
      },
      {
        id: "prop-en109-v2",
        number: 2,
        createdAt: "2026-12-01T09:05:00+00:00",
        author: "Inês Carvalho",
        note: "Consórcio com a ViaLitoral para a classe 6.",
        sections: enV2,
      },
    ],
  },
]
