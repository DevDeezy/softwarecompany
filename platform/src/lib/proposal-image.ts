const MAX_WIDTH = 1400

export function isProposalImage(file: File) {
  return ["image/png", "image/jpeg", "image/webp", "image/gif"].includes(file.type)
}

export async function fileToProposalImage(file: File) {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, MAX_WIDTH / bitmap.width)
  const width = Math.max(1, Math.round(bitmap.width * scale))
  const height = Math.max(1, Math.round(bitmap.height * scale))
  const canvas = document.createElement("canvas")
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext("2d")
  if (!context) throw new Error("Não foi possível preparar a imagem.")
  context.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()
  const keepAlpha = file.type === "image/png" || file.type === "image/gif" || file.type === "image/webp"
  const type = keepAlpha ? "image/png" : "image/jpeg"
  const dataUrl = canvas.toDataURL(type, 0.85)
  return { dataUrl, alt: file.name.replace(/\.[^.]+$/, "") || "Imagem" }
}

export function imageHtml(dataUrl: string, alt: string) {
  return `<p><img src="${dataUrl}" alt="${alt.replace(/"/g, "")}" width="100%" style="width:100%;max-width:100%;display:block"></p>`
}
