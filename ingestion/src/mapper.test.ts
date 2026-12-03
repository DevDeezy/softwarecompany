import assert from "node:assert/strict";
import test from "node:test";
import { contentHash } from "./canonical.js";
import { mapAnuncio, parsePrice } from "./mapper.js";

test("price treats Inexistente as null and keeps decimals", () => {
  assert.equal(parsePrice("Inexistente"), null);
  assert.equal(parsePrice("8500000.00"), 8500000);
  assert.equal(parsePrice("1.280.000,50"), 1280000.5);
});

test("maps a real BASE anúncio shape", () => {
  const mapped = mapAnuncio({
    nAnuncio: "513/2026",
    IDAnuncio: "420980",
    dataPublicacao: "2026-01-10",
    nifEntidade: "501234567",
    designacaoEntidade: "Município de Coimbra",
    descricaoAnuncio: "Requalificação de escola",
    url: "https://example.test/a.pdf",
    tipoActo: "Anúncio de procedimento",
    tiposContrato: ["Empreitada de obras públicas"],
    PrecoBase: "1280000.00",
    CPVs: ["45214200-2 - Trabalhos de construção de edifícios escolares"],
    modeloAnuncio: "Concurso público",
    Ano: 2026,
    PrazoPropostas: 20,
    DataLimitePropostas: "2026-02-01",
    PecasProcedimento: "https://example.test/pecas",
    Lotes: [],
  });
  assert.ok(mapped);
  assert.equal(mapped.externalId, "420980");
  assert.equal(mapped.procedureType, "concurso-publico");
  assert.deepEqual(mapped.contractTypes, ["empreitada"]);
  assert.deepEqual(mapped.cpvCodes, ["45214200-2"]);
  assert.equal(mapped.estimatedValue, 1280000);
  assert.equal(mapped.constructionRelevant, true);
  assert.equal(mapped.alvara[0]?.subcategoryId, "1.1");
  assert.equal(mapped.alvara[0]?.inferred, true);
  assert.equal(mapped.deadline, "2026-02-01");
});

test("content hash is stable regardless of key order", () => {
  assert.equal(contentHash({ b: 1, a: { d: 2, c: 3 } }), contentHash({ a: { c: 3, d: 2 }, b: 1 }));
});
