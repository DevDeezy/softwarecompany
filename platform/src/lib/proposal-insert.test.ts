import assert from "node:assert/strict"
import test from "node:test"
import { applyInsert, planFromMessage, stripChatFiller } from "./proposal-insert"

test("filler stripping drops chat offers and keeps the document text", () => {
  const cleaned = stripChatFiller([
    "A equipa assegura a manutenção preventiva dos equipamentos.",
    "Consulte sempre o caderno de encargos para assegurar conformidade total.",
    "Se pretender, posso ajudar a adaptar o texto para incluir informações específicas adicionais ou reduzir extensão.",
  ].join("\n"))
  assert.match(cleaned, /manutenção preventiva/)
  assert.doesNotMatch(cleaned, /Se pretender/)
  assert.doesNotMatch(cleaned, /Consulte sempre/)
})

test("section replacement keeps the heading and swaps the body", () => {
  const html = "<h2>Metodologia</h2><p>Texto antigo da metodologia.</p><h2>Prazo</h2><p>30 dias.</p>"
  const result = applyInsert(html, {
    chatMessage: "",
    insertableContent: "Texto novo da metodologia.",
    operation: "replace_section",
    target: "Metodologia",
  }, "replace")
  assert.equal(result.applied, "replace")
  assert.match(result.html, /<h2>Metodologia<\/h2>/)
  assert.match(result.html, /Texto novo da metodologia/)
  assert.doesNotMatch(result.html, /Texto antigo/)
  assert.match(result.html, /30 dias/)
})

test("placeholder and anchor replacement find the target text", () => {
  const placeholder = applyInsert("<p>Preço: [A PREENCHER: preço proposto]</p>", {
    chatMessage: "",
    insertableContent: "4000 €",
    operation: "replace_placeholder",
    target: "[A PREENCHER: preço proposto]",
  }, "replace")
  assert.match(placeholder.html, /4000 €/)
  const anchor = applyInsert("<p>A equipa faz a manutenção semanal dos equipamentos.</p>", {
    chatMessage: "",
    insertableContent: "A equipa faz a manutenção preventiva dos equipamentos.",
    operation: "replace_selection",
    target: "manutencao semanal",
  }, "replace")
  assert.match(anchor.html, /preventiva/)
})

test("missing targets fall back instead of appending silently", () => {
  const result = applyInsert("<p>Texto atual.</p>", {
    chatMessage: "resposta",
    insertableContent: "Texto novo.",
    operation: "replace_section",
    target: "Secção inexistente",
  }, "replace")
  assert.equal(result.applied, "missing")
  assert.equal(result.html, "<p>Texto atual.</p>")
  const older = planFromMessage("Texto melhorado.\nSe pretender, posso ajudar.")
  assert.equal(older.insertableContent, "Texto melhorado.")
})
