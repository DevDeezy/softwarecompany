/** Live GitHub Pages path: https://www.diogomendes.me/softwarecompany/platform/ */
export const BASE_PATH = "/softwarecompany/platform"

export function withBasePath(path: string) {
  const suffix = path.startsWith("/") ? path : `/${path}`
  return `${BASE_PATH}${suffix}`
}
