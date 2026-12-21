export type CpvNode = {
  code: string
  stem: string
  label: string
  level: number
  children: CpvNode[]
  parent: CpvNode | null
}

export type CpvCatalog = {
  roots: CpvNode[]
  flat: CpvNode[]
  byCode: Map<string, CpvNode>
}

export type CpvCheck = "on" | "off" | "mixed"

function parentStem(stem: string, level: number, nodes: Map<string, CpvNode>) {
  for (let length = level - 1; length >= 2; length -= 1) {
    const candidate = stem.slice(0, length) + "0".repeat(8 - length)
    const found = nodes.get(candidate)
    if (found) return found
  }
  return null
}

export function nodePrefix(node: CpvNode) {
  return node.stem.slice(0, node.level)
}

export function isUnder(ancestor: CpvNode, node: CpvNode) {
  return node.level > ancestor.level && node.stem.startsWith(nodePrefix(ancestor))
}

export function buildCpvTree(rows: [string, string, number][]): CpvCatalog {
  const nodes = new Map<string, CpvNode>()
  for (const [code, label, level] of rows) {
    const stem = code.split("-")[0] ?? code
    nodes.set(stem, { code, stem, label, level, children: [], parent: null })
  }
  const roots: CpvNode[] = []
  for (const node of nodes.values()) {
    const parent = parentStem(node.stem, node.level, nodes)
    node.parent = parent
    if (parent) parent.children.push(node)
    else roots.push(node)
  }
  const byCode = new Map<string, CpvNode>()
  const flat: CpvNode[] = []
  const visit = (node: CpvNode) => {
    byCode.set(node.code, node)
    flat.push(node)
    node.children.forEach(visit)
  }
  roots.forEach(visit)
  return { roots, flat, byCode }
}

function coveredByAncestor(node: CpvNode, selected: Set<string>) {
  let cursor = node.parent
  while (cursor) {
    if (selected.has(cursor.code)) return true
    cursor = cursor.parent
  }
  return false
}

function bubble(node: CpvNode, selected: Set<string>) {
  let current = node
  while (current.parent) {
    const parent = current.parent
    if (!parent.children.every((child) => selected.has(child.code))) break
    for (const child of parent.children) selected.delete(child.code)
    selected.add(parent.code)
    current = parent
  }
}

function checkNode(node: CpvNode, selected: Set<string>, byCode: Map<string, CpvNode>) {
  if (selected.has(node.code) || coveredByAncestor(node, selected)) return
  for (const code of [...selected]) {
    const other = byCode.get(code)
    if (other && isUnder(node, other)) selected.delete(code)
  }
  selected.add(node.code)
  bubble(node, selected)
}

function uncheckNode(node: CpvNode, selected: Set<string>) {
  if (selected.has(node.code)) {
    selected.delete(node.code)
    return
  }
  let ancestor = node.parent
  while (ancestor && !selected.has(ancestor.code)) ancestor = ancestor.parent
  if (!ancestor) return
  selected.delete(ancestor.code)
  let cursor = ancestor
  while (cursor !== node) {
    const next = cursor.children.find((child) => child === node || isUnder(child, node))
    if (!next) break
    for (const child of cursor.children) {
      if (child !== next) selected.add(child.code)
    }
    cursor = next
  }
}

export function cpvCheckState(node: CpvNode, selected: Set<string>, includeSubcodes: boolean): CpvCheck {
  if (!includeSubcodes) return selected.has(node.code) ? "on" : "off"
  if (selected.has(node.code) || coveredByAncestor(node, selected)) return "on"
  for (const code of selected) {
    if (selectedCodeIsUnder(node, code)) return "mixed"
  }
  return "off"
}

function selectedCodeIsUnder(ancestor: CpvNode, code: string) {
  const stem = code.split("-")[0] ?? code
  return stem.length >= ancestor.level && stem.startsWith(nodePrefix(ancestor)) && stem !== ancestor.stem
}

export function compactSelection(catalog: CpvCatalog, selected: string[]) {
  const set = new Set(selected.filter((code) => catalog.byCode.has(code)))
  for (const code of [...set]) {
    const node = catalog.byCode.get(code)
    if (node && coveredByAncestor(node, set)) set.delete(code)
  }
  const bottomUp = [...set]
    .map((code) => catalog.byCode.get(code))
    .filter((node): node is CpvNode => Boolean(node))
    .sort((left, right) => right.level - left.level)
  for (const node of bottomUp) {
    if (set.has(node.code)) bubble(node, set)
  }
  return [...set].sort()
}

export function toggleCpv(catalog: CpvCatalog, selected: string[], code: string, includeSubcodes: boolean) {
  const node = catalog.byCode.get(code)
  if (!node) {
    const set = new Set(selected)
    if (set.has(code)) set.delete(code)
    else set.add(code)
    return [...set].sort()
  }
  if (!includeSubcodes) {
    const set = new Set(selected)
    if (set.has(code)) set.delete(code)
    else set.add(code)
    return [...set].sort()
  }
  const set = new Set(selected.filter((item) => catalog.byCode.has(item)))
  if (cpvCheckState(node, set, true) === "on") uncheckNode(node, set)
  else checkNode(node, set, catalog.byCode)
  return [...set].sort()
}
