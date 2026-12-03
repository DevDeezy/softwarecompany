import assert from "node:assert/strict";
import test from "node:test";
import { mapContract } from "./contracts-map.js";
import { mapAnuncio } from "./mapper.js";
import { portalAnuncioToRaw, portalContractToRaw } from "./portal-map.js";

test("maps the INATEL announcement from a BASE detail payload", () => {
  const mapped = mapAnuncio(
    portalAnuncioToRaw(
      {
        id: 461654,
        announcementNumber: "28555/2026",
        contractDesignation: "Aquisição de artigos termais para balneários",
        contractingEntities: [{ nif: "500122237", description: "Fundação INATEL" }],
        drPublicationDate: "03-12-2026",
        basePrice: "9.388,43 €",
        cpvs: "33698000-9, Produtos para fins clínicos",
        contractType: "Aquisição de bens móveis",
        modelType: "Concurso público",
        type: "Anúncio de procedimento",
        reference: "https://files.diariodarepublica.pt/cp_hora/2026/12/234/419979036.pdf",
        proposalDeadline: "5 dias.",
      },
      { proposalDeadline: "08-12-2026" },
    ),
  );
  assert.ok(mapped);
  assert.equal(mapped.externalId, "461654");
  assert.equal(mapped.announcementNumber, "28555/2026");
  assert.equal(mapped.authorityNif, "500122237");
  assert.equal(mapped.estimatedValue, 9388.43);
  assert.equal(mapped.publicationDate, "2026-12-03");
  assert.equal(mapped.deadline, "2026-12-08");
  assert.equal(mapped.cpvCodes[0], "33698000-9");
  assert.equal(mapped.procedureType, "concurso-publico");
});

test("maps the ICBAS fuel contract from a BASE detail payload", () => {
  const mapped = mapContract(
    portalContractToRaw({
      id: 16053819,
      announcementId: -1,
      objectBriefDescription: "Fornecimento de Combustível para a Frota de Viaturas do ICBAS",
      contracting: [{ nif: "501413197", description: "Universidade do Porto - Faculdade de Farmácia (FFUP)" }],
      contracted: [{ nif: "980622212", description: "B2 MOBILITY, GMBH" }],
      publicationDate: "03-12-2026",
      signingDate: "03-12-2026",
      initialContractualPrice: "42.660,00 €",
      estimatedBasePrice: "42.660,00 €",
      contractingProcedureType: "Ajuste Direto Regime Geral",
      contractTypes: "Aquisição de bens móveis",
      cpvs: "09134000-7",
      cpvsDesignation: "Gasóleos",
      executionDeadline: "364 dias",
      executionPlace: "Portugal",
    }),
  );
  assert.ok(mapped);
  assert.equal(mapped.externalId, "16053819");
  assert.equal(mapped.authorityNif, "501413197");
  assert.equal(mapped.winnerNifs[0], "980622212");
  assert.equal(mapped.price, 42660);
  assert.equal(mapped.publicationDate, "2026-12-03");
  assert.equal(mapped.executionDays, 364);
  assert.equal(mapped.contractTypes[0], "servicos");
  assert.equal(mapped.cpvCodes[0], "09134000-7");
});
