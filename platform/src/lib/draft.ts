import { formatEUR } from "@/lib/format"
import { coverageFor, habilitacao } from "@/lib/queries"
import type { SectionId, Tender } from "@/lib/types"
import { getPublicTenderReference } from "@/lib/tender-reference"

export type DraftCompany = {
  name: string
  nipc?: string | null
  address?: string | null
  alvaraNumber?: string | null
  email?: string | null
  phone?: string | null
}

export const PROPOSAL_SECTIONS: { id: SectionId; title: string }[] = [
  { id: "identificacao", title: "Identificação do concorrente" },
  { id: "preco", title: "Preço e prazo" },
  { id: "memoria", title: "Memória descritiva" },
  { id: "meios", title: "Meios humanos e equipamento" },
  { id: "seguranca", title: "Segurança e saúde" },
  { id: "declaracoes", title: "Habilitação e declarações" },
]

export function buildDraftSections(
  tender: Tender,
  company?: DraftCompany,
): Record<SectionId, string> {
  let cover = {
    ok: false,
    reason: "O anúncio não indica a categoria de alvará exigida.",
  }
  let licenceLong = "categoria por confirmar"
  let licenceName = "subcategoria não indicada"
  if (tender.subcategoryId) {
    try {
      cover = coverageFor(tender)
      const licence = habilitacao(tender.subcategoryId, tender.alvaraClass || 1)
      licenceLong = licence.long
      licenceName = licence.subcategory.name
    } catch {
      cover = {
        ok: false,
        reason: "A categoria indicada no anúncio não está na tabela de alvarás.",
      }
    }
  }
  const consortium = !cover.ok
  const publicReference = getPublicTenderReference(tender)

  const companyLines = [
    company?.name || "Identificação da empresa: preencha em Definições.",
    company?.nipc ? `NIPC ${company.nipc}` : null,
    company?.address ? `Sede: ${company.address}` : null,
    company?.alvaraNumber ? `Alvará n.º ${company.alvaraNumber}` : null,
    company?.email || company?.phone
      ? `Contacto: ${[company.email, company.phone].filter(Boolean).join(" — ")}`
      : null,
  ].filter((line): line is string => Boolean(line))
  const identificacao = [
    ...companyLines,
    "",
    `Concorrente ao procedimento ${publicReference}, promovido por ${tender.entity}, relativo a «${tender.title}».`,
  ].join("\n")

  const preco = [
    tender.estimatedValue
      ? `${tender.priceLabel || "Preço base"} do procedimento: ${formatEUR(tender.estimatedValue)}, sem IVA.`
      : "O anúncio não indica preço base.",
    "Preço proposto: (a preencher).",
    tender.executionMonths
      ? `Prazo de execução indicado no anúncio: ${tender.executionMonths} meses.`
      : "Prazo de execução proposto: (a preencher).",
    tender.definitiveGuarantee
      ? `Caução definitiva indicada no anúncio: ${tender.definitiveGuarantee}.`
      : "Caução definitiva: ver peças do procedimento.",
    "O preço não inclui IVA à taxa legal em vigor.",
  ].join("\n")

  const memoria = [
    tender.object,
    "",
    "A proposta segue o caderno de encargos e o programa do procedimento. A organização do estaleiro, a sequência dos trabalhos e os pontos de acesso serão afinados na consignação, sem alterar o preço nem o prazo acima.",
    "",
    "Obrigações que a proposta assume desde já:",
    ...tender.obligations.map((item) => `— ${item}`),
  ].join("\n")

  const meios = [
    "Equipa e equipamento: a preencher com os meios reais da empresa.",
    consortium
      ? "Onde a habilitação registada não chega, a parcela correspondente fica identificada para consórcio ou subempreitada habilitada, antes da adjudicação."
      : "A habilitação registada na conta cobre a categoria indicada no anúncio.",
  ].join("\n")

  const seguranca = [
    "Será entregue plano de segurança e saúde nos termos do Decreto-Lei n.º 273/2003, antes do início dos trabalhos, com a compilação técnica a cargo do diretor de obra.",
    "A sinalização temporária, os acessos de emergência e o horário de trabalhos ruidosos seguem o caderno de encargos e as condicionantes do dono da obra.",
    tender.penalties
      ? `Penalidades indicadas no anúncio: ${tender.penalties}`
      : "Penalidades: ver o caderno de encargos do procedimento.",
  ].join("\n")

  const declaracoes = [
    `Declaração de aceitação do caderno de encargos e do programa do procedimento ${publicReference}.`,
    `Habilitação exigida: ${licenceLong} — ${licenceName}.`,
    cover.ok
      ? cover.reason
      : `${cover.reason} A proposta fica condicionada a consórcio ou subempreitada com entidade habilitada nessa subcategoria e classe.`,
    "Junte no cofre os documentos reais da empresa antes de partilhar o dossiê.",
    tender.provisionalGuarantee ? `Caução provisória indicada: ${tender.provisionalGuarantee}.` : null,
    tender.definitiveGuarantee ? `Caução definitiva indicada: ${tender.definitiveGuarantee}.` : null,
  ].filter((line): line is string => Boolean(line)).join("\n")

  return {
    identificacao,
    preco,
    memoria,
    meios,
    seguranca,
    declaracoes,
  }
}
