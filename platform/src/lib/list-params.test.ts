import assert from "node:assert/strict"
import test from "node:test"
import {
  contractQueryValues,
  normalizeAppHref,
  readContractQuery,
  readTenderQuery,
  tenderQueryValues,
} from "./list-params"
import { emptyNav, fallbackFor, previousOf, reduceNav } from "./nav-history"

test("tender filters round-trip without default noise", () => {
  const filters = readTenderQuery("").filters
  filters.q = "escola"
  filters.categoryId = "cat-1"
  filters.subcategoryId = "sub-2"
  filters.contractType = "empreitada"
  filters.procedure = "concurso-publico"
  filters.status = "encerrados"
  filters.minValue = "1000"
  filters.maxValue = "9000"
  filters.deadlineUntil = "2026-12-31"
  filters.sort = "valor-desc"
  const values = tenderQueryValues(filters, "45000000-7,45233140-2", 3)
  const search = new URLSearchParams(Object.entries(values).filter(([, value]) => value)).toString()
  const again = readTenderQuery(search)
  assert.equal(again.filters.q, "escola")
  assert.equal(again.filters.categoryId, "cat-1")
  assert.equal(again.filters.subcategoryId, "sub-2")
  assert.equal(again.filters.contractType, "empreitada")
  assert.equal(again.filters.procedure, "concurso-publico")
  assert.equal(again.filters.status, "encerrados")
  assert.equal(again.filters.minValue, "1000")
  assert.equal(again.filters.maxValue, "9000")
  assert.equal(again.filters.deadlineUntil, "2026-12-31")
  assert.equal(again.filters.sort, "valor-desc")
  assert.equal(again.cpv, "45000000-7,45233140-2")
  assert.equal(again.page, 3)
  assert.equal(readTenderQuery("?local=Matosinhos").location, "Matosinhos")
  assert.equal(tenderQueryValues(readTenderQuery("").filters, "", 1, true, "Porto").local, "Porto")
  const defaults = tenderQueryValues(readTenderQuery("").filters, "", 1)
  assert.equal(defaults.q, "")
  assert.equal(defaults.estado, "")
  assert.equal(defaults.page, "")
})

test("contract dates, price and sort survive the query string", () => {
  const query = readContractQuery(
    "?q=ponte&cpv=45000000-7&tipo=aquisicao&procedimento=Ajuste+Direto&min=10&max=20&desde=2026-01-01&ate=2026-06-01&ordem=price-asc&page=2",
  )
  assert.deepEqual(query, {
    q: "ponte",
    cpv: "45000000-7",
    contractType: "aquisicao",
    procedure: "Ajuste Direto",
    minPrice: "10",
    maxPrice: "20",
    dateFrom: "2026-01-01",
    dateTo: "2026-06-01",
    sort: "price-asc",
    page: 2,
    includeSubcodes: true,
    location: "",
  })
  assert.equal(readContractQuery("?local=Coimbra").location, "Coimbra")
  assert.equal(readContractQuery("?cpv=45000000-7&cpvSub=0").includeSubcodes, false)
  const values = contractQueryValues(query)
  assert.equal(readContractQuery(new URLSearchParams(values).toString()).sort, "price-asc")
  assert.equal(contractQueryValues(readContractQuery("")).ordem, "")
})

test("hrefs drop the pages base path and keep a trailing slash", () => {
  assert.equal(
    normalizeAppHref("/softwarecompany/platform/concursos?page=2&q=obra"),
    "/concursos/?page=2&q=obra",
  )
  assert.equal(normalizeAppHref("/painel/"), "/painel/")
})

test("navigation stack replaces filter edits and pops back to them", () => {
  let state = emptyNav()
  state = reduceNav(state, { type: "boot", href: "/painel/" })
  state = reduceNav(state, { type: "push", href: "/concursos/" })
  state = reduceNav(state, { type: "push", href: "/concursos/?q=escola&prazo=2026-12-31&page=2" })
  assert.equal(state.index, 1)
  assert.equal(previousOf(state), "/painel/")
  state = reduceNav(state, { type: "push", href: "/concursos/ver/?id=abc" })
  assert.equal(previousOf(state), "/concursos/?page=2&prazo=2026-12-31&q=escola")
  state = reduceNav(state, { type: "pop", href: "/concursos/?q=escola&page=2&prazo=2026-12-31" })
  assert.equal(state.entries[state.index], "/concursos/?page=2&prazo=2026-12-31&q=escola")
  assert.equal(fallbackFor("/painel/"), null)
  assert.equal(fallbackFor("/concursos/ver/"), "/concursos/")
  assert.equal(fallbackFor("/concursos/"), "/painel/")
  assert.equal(fallbackFor("/alertas/"), "/painel/")
})
