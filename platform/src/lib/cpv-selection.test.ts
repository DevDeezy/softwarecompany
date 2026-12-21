import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import { buildCpvTree, compactSelection, cpvCheckState, nodePrefix, toggleCpv } from "./cpv-selection"

const rows: [string, string, number][] = [
  ["03000000-1", "Agricultura", 2],
  ["03100000-2", "Agrícolas", 3],
  ["03200000-3", "Pescado", 3],
  ["03110000-5", "Cereais", 4],
  ["03120000-6", "Hortícolas", 4],
  ["03111000-2", "Sementes", 5],
  ["03112000-3", "Palha", 5],
  ["03111100-3", "Soja", 6],
  ["03111200-4", "Amendoins", 6],
]

test("checking a parent keeps one code and marks every descendant", () => {
  const catalog = buildCpvTree(rows)
  const selected = toggleCpv(catalog, [], "03000000-1", true)
  assert.deepEqual(selected, ["03000000-1"])
  const set = new Set(selected)
  for (const node of catalog.flat) {
    assert.equal(cpvCheckState(node, set, true), "on", node.code)
  }
})

test("unchecking one child leaves the parent indeterminate and the siblings selected", () => {
  const catalog = buildCpvTree(rows)
  const selected = toggleCpv(catalog, ["03000000-1"], "03111100-3", true)
  assert.equal(selected.includes("03000000-1"), false)
  assert.equal(selected.includes("03111100-3"), false)
  assert.equal(selected.includes("03111200-4"), true)
  assert.equal(selected.includes("03200000-3"), true)
  const set = new Set(selected)
  assert.equal(cpvCheckState(catalog.byCode.get("03000000-1")!, set, true), "mixed")
  assert.equal(cpvCheckState(catalog.byCode.get("03111100-3")!, set, true), "off")
  assert.equal(cpvCheckState(catalog.byCode.get("03111200-4")!, set, true), "on")
  assert.equal(cpvCheckState(catalog.byCode.get("03200000-3")!, set, true), "on")
  assert.ok(selected.length < rows.length)
})

test("checking the excluded child collapses back to the parent", () => {
  const catalog = buildCpvTree(rows)
  const partial = toggleCpv(catalog, ["03000000-1"], "03111100-3", true)
  const restored = toggleCpv(catalog, partial, "03111100-3", true)
  assert.deepEqual(restored, ["03000000-1"])
})

test("with subcodes off, a click changes only that code", () => {
  const catalog = buildCpvTree(rows)
  const selected = toggleCpv(catalog, [], "03000000-1", false)
  assert.deepEqual(selected, ["03000000-1"])
  const set = new Set(selected)
  assert.equal(cpvCheckState(catalog.byCode.get("03100000-2")!, set, false), "off")
  assert.equal(cpvCheckState(catalog.byCode.get("03000000-1")!, set, false), "on")
  assert.deepEqual(toggleCpv(catalog, selected, "03111100-3", false), ["03000000-1", "03111100-3"])
})

test("the official vocabulary selects a division as one code", () => {
  const rows = JSON.parse(
    readFileSync(new URL("../../public/cpv-2008-pt.json", import.meta.url), "utf8"),
  ) as [string, string, number][]
  assert.equal(rows.length, 9454)
  const catalog = buildCpvTree(rows)
  const root = catalog.roots[0]
  const started = performance.now()
  const selected = toggleCpv(catalog, [], root.code, true)
  const elapsed = performance.now() - started
  assert.deepEqual(selected, [root.code])
  assert.ok(elapsed < 50, `toggle took ${elapsed}ms`)
  const descendant = catalog.flat.find((node) => node.level === 8 && node.stem.startsWith(nodePrefix(root)))
  assert.ok(descendant)
  assert.equal(cpvCheckState(descendant, new Set(selected), true), "on")
  const excluded = toggleCpv(catalog, selected, descendant.code, true)
  assert.equal(excluded.includes(root.code), false)
  assert.equal(excluded.includes(descendant.code), false)
  assert.ok(excluded.length < 80)
  assert.equal(cpvCheckState(root, new Set(excluded), true), "mixed")
  assert.equal(cpvCheckState(descendant, new Set(excluded), true), "off")
})

test("turning subcodes on folds a complete set of children into the parent", () => {
  const catalog = buildCpvTree(rows)
  const leaves = ["03111100-3", "03111200-4", "03112000-3", "03120000-6", "03200000-3"]
  assert.deepEqual(compactSelection(catalog, leaves), ["03000000-1"])
})
