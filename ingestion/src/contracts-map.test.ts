import assert from "node:assert/strict";
import test from "node:test";
import { mapContract } from "./contracts-map.js";

test("maps a real contratos2026 record", () => {
  const mapped = mapContract({
    idcontrato: "12014814",
    nAnuncio: "513/2026",
    tipoContrato: ["Aquisição de serviços"],
    tipoprocedimento: "Ajuste Direto Regime Geral",
    objectoContrato: "Aquisição de serviços de software",
    adjudicante: [{ nifEntContrato: "600052737", descEntContrato: "Instituto" }],
    adjudicatarios: [{ nifEntContrato: "515615021", descEntContrato: "XpertGo" }],
    dataPublicacao: "2025-12-04",
    dataCelebracaoContrato: "2026-02-23",
    precoContratual: 9000,
    precoBaseProcedimento: 9000,
    CPV: [{ cpvID: "72210000-0", cpvdescricao: "Serviços de programação" }],
    prazoExecucao: 81,
    localExecucao: ["Portugal, Coimbra"],
  });
  assert.ok(mapped);
  assert.equal(mapped.externalId, "12014814");
  assert.equal(mapped.contractTypes[0], "servicos");
  assert.equal(mapped.authorityNif, "600052737");
  assert.equal(mapped.winnerNifs[0], "515615021");
  assert.equal(mapped.price, 9000);
  assert.equal(mapped.announcementNumber, "513/2026");
  assert.equal(mapped.executionDays, 81);
  assert.equal(
    mapped.sourceUrl,
    "https://www.base.gov.pt/Base4/pt/detalhe/?type=contratos&id=12014814",
  );
});
