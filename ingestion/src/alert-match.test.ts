import assert from "node:assert/strict";
import test from "node:test";
import { formatAlertMessage, tenderMatchesRule } from "./alert-match.js";

const tender = {
  title: "Reabilitação da escola",
  object: "Empreitada de cobertura",
  cpvCodes: ["45214200-2"],
  estimatedValue: 120000,
};

test("a rule matches keywords, CPV prefix and value range", () => {
  assert.equal(tenderMatchesRule(tender, {
    keywords: "escola, ponte",
    cpvPrefixes: ["45"],
    minValue: 10000,
    maxValue: 200000,
  }), true);
  assert.equal(tenderMatchesRule(tender, {
    keywords: "software",
    cpvPrefixes: [],
    minValue: null,
    maxValue: null,
  }), false);
  assert.equal(tenderMatchesRule(tender, {
    keywords: "",
    cpvPrefixes: ["72"],
    minValue: null,
    maxValue: null,
  }), false);
  assert.equal(tenderMatchesRule(tender, {
    keywords: "",
    cpvPrefixes: [],
    minValue: 500000,
    maxValue: null,
  }), false);
});

test("the WhatsApp text names the tender, price, deadline and link", () => {
  const text = formatAlertMessage({
    title: "Escola",
    entity: "Município",
    price: 1200.5,
    deadline: "2026-12-30",
    link: "https://www.diogomendes.me/softwarecompany/platform/concursos/ver/?id=1",
  });
  assert.match(text, /Escola/);
  assert.match(text, /Município/);
  assert.match(text, /1[\s\u00a0]?200,50/);
  assert.match(text, /2026-12-30/);
  assert.match(text, /concursos\/ver\/\?id=1/);
});
