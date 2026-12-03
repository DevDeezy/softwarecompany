import { COMPANY } from "@/mock/company"
import { formatEUR } from "@/lib/format"
import { coverageFor, habilitacao } from "@/lib/queries"
import type { SectionId, Tender } from "@/lib/types"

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
  options?: { price?: number; months?: number; consortium?: boolean },
): Record<SectionId, string> {
  const price = options?.price ?? Math.round(tender.estimatedValue * 0.94)
  const months = options?.months ?? tender.executionMonths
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
  const consortium = options?.consortium ?? !cover.ok

  const identificacao = [
    COMPANY.name,
    `NIPC ${COMPANY.nipc}`,
    `Sede: ${COMPANY.address}`,
    `Alvará de empreiteiro de obras públicas n.º ${COMPANY.alvara}`,
    `Contacto da proposta: Inês Carvalho — ${COMPANY.email} — ${COMPANY.phone}`,
    "",
    `Concorrente ao procedimento ${tender.procedureCode} (${tender.reference}), promovido por ${tender.entity}, relativo a «${tender.title}».`,
  ].join("\n")

  const preco = [
    `${tender.priceLabel} do procedimento: ${formatEUR(tender.estimatedValue)}, sem IVA.`,
    `Preço proposto: ${formatEUR(price)}, sem IVA.`,
    `Prazo de execução: ${months} meses a contar da consignação.`,
    `O preço inclui estaleiro, plano de segurança e saúde, gestão de resíduos de construção e demolição e encargos com a caução definitiva (${tender.definitiveGuarantee}).`,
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
    "Equipa mínima afeta à empreitada:",
    "— Diretor de obra, engenheiro civil, a tempo parcial na fase de preparação e a tempo inteiro na execução.",
    "— Encarregado geral residente, Tiago Ramos.",
    "— Técnico de segurança, em regime de permanência nos dias de trabalho de maior risco.",
    "— Medidor orçamentista para a faturação mensal.",
    "",
    "Equipamento principal: grua ou plataforma elevatória conforme o estaleiro, camião basculante, equipamento ligeiro de demolição controlada e contentores de resíduos separados.",
    consortium
      ? "\nOnde a habilitação própria não chega, a parcela correspondente fica identificada para consórcio ou subempreitada habilitada, antes da adjudicação."
      : "",
  ].join("\n")

  const seguranca = [
    "Será entregue plano de segurança e saúde nos termos do Decreto-Lei n.º 273/2003, antes do início dos trabalhos, com a compilação técnica a cargo do diretor de obra.",
    "A sinalização temporária, os acessos de emergência e o horário de trabalhos ruidosos seguem o caderno de encargos e as condicionantes do dono da obra.",
    `Penalidades previstas no procedimento, que a proposta aceita: ${tender.penalties}`,
  ].join("\n")

  const declaracoes = [
    `Declaração de aceitação do caderno de encargos e do programa do procedimento ${tender.procedureCode}.`,
    `Habilitação exigida: ${licenceLong} — ${licenceName}.`,
    cover.ok
      ? cover.reason
      : `${cover.reason} A proposta fica condicionada a consórcio ou subempreitada com entidade habilitada nessa subcategoria e classe.`,
    "Juntam-se, no dossiê de habilitação: alvará, certidão de não dívida à Autoridade Tributária, declaração da Segurança Social e apólice de acidentes de trabalho.",
    `Caução provisória: ${tender.provisionalGuarantee}.`,
    `Caução definitiva: ${tender.definitiveGuarantee}.`,
  ].join("\n")

  return {
    identificacao,
    preco,
    memoria,
    meios,
    seguranca,
    declaracoes,
  }
}
