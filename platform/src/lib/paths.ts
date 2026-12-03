export function tenderPath(id: string) {
  return `/concursos/ver/?id=${encodeURIComponent(id)}`
}

export function proposalPath(id: string) {
  return `/propostas/ver/?id=${encodeURIComponent(id)}`
}
