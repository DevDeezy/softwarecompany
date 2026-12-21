export function tenderPath(id: string) {
  return `/concursos/ver/?id=${encodeURIComponent(id)}`
}

export function proposalPath(id: string) {
  return `/propostas/ver/?id=${encodeURIComponent(id)}`
}

export function contractPath(id: string) {
  return `/contratos/ver/?id=${encodeURIComponent(id)}`
}

export function companyPath(nif: string) {
  return `/empresas/ver/?nif=${encodeURIComponent(nif)}`
}

export function baseContractUrl(externalId: string) {
  return `https://www.base.gov.pt/Base4/pt/detalhe/?type=contratos&id=${encodeURIComponent(externalId)}`
}

export function baseAnnouncementUrl(id: string) {
  return `https://www.base.gov.pt/Base4/pt/detalhe/?type=anuncios&id=${encodeURIComponent(id)}`
}
