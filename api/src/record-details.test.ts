import assert from "node:assert/strict";
import test from "node:test";
import { buildDetail, externalLinkLabel } from "./record-details.js";

test("contract detail keeps every raw field and drops empty ones", () => {
  const { sections } = buildDetail(
    {
      id: "53d7a0fc-054f-4b1f-ad01-0f7b15b3b82d",
      externalId: "12014814",
      source: "dados-gov",
      object: "Aquisição de serviços de software",
      procedureType: "ajuste-direto",
      contractTypes: ["servicos"],
      cpvCodes: ["72210000-0"],
      cpvLabels: ["Serviços de programação"],
      authorityName: "Instituto",
      authorityNif: "600052737",
      winners: [{ name: "XpertGo", nif: "515615021" }],
      price: "9000.00",
      basePrice: "9500.50",
      publicationDate: "2025-12-04",
      signingDate: "2026-02-23",
      executionDays: 81,
      executionPlace: "Portugal, Coimbra",
      announcementNumber: "513/2026",
      contentHash: "abc",
      raw: {
        tipoprocedimento: "Ajuste Direto Regime Geral",
        tipoContrato: ["Aquisição de serviços"],
        fundamentacao: "Artigo 19.º, alínea b) do Código dos Contratos Públicos",
        regime: "Código dos Contratos Públicos",
        descContrato: "Descrição longa do fornecimento de software para a entidade adjudicante.",
        Observacoes: "",
        fundamentAjusteDireto: "Artigo 19.º, alínea b)",
        dataDecisaoAdjudicacao: "01/02/2026",
        PrecoTotalEfetivo: 0,
        concorrentes: [{ nifEntContrato: "515615021", descEntContrato: "XpertGo" }],
      },
    },
    "contract",
  );
  const fields = sections.flatMap((section) => section.fields.map((field) => `${section.title} | ${field.label} | ${field.value}`));
  assert.ok(fields.some((line) => line.includes("Fundamentação") && line.includes("Artigo 19")));
  assert.ok(fields.some((line) => line.includes("Regime") && line.includes("Código dos Contratos Públicos")));
  assert.ok(fields.some((line) => line.includes("Descrição do contrato")));
  assert.ok(fields.some((line) => line.includes("Data da decisão de adjudicação") && line.includes("2026")));
  assert.ok(fields.some((line) => line.includes("Preço total efetivo")));
  assert.ok(fields.some((line) => line.includes("Tipo de contrato") && line.includes("Aquisição de serviços")));
  assert.ok(fields.some((line) => line.includes("CPV") && line.includes("72210000-0") && line.includes("Serviços de programação")));
  assert.ok(fields.some((line) => line.includes("Adjudicatários") && line.includes("NIF 515615021")));
  assert.ok(fields.some((line) => line.includes("Preço contratual") && line.includes("9")));
  assert.ok(fields.some((line) => line.includes("Prazo de execução") && line.includes("81")));
  assert.ok(fields.some((line) => line.startsWith("Documentos e ligações externas | Ver no BASE | https://www.base.gov.pt/")));
  assert.equal(fields.some((line) => line.includes("Observacoes") || line.includes("abc")), false);
  assert.equal(fields.filter((line) => line.includes("Ver no BASE")).length, 1);
});

test("tender detail shows stored columns, diary lines and external links", () => {
  const { sections } = buildDetail(
    {
      id: "53d7a0fc-054f-4b1f-ad01-0f7b15b3b82d",
      source: "dre",
      external_id: "1206586871",
      title: "Aquisição de diverso artigo hoteleiro",
      object: "Aquisição de diverso artigo hoteleiro para o ano de 2027, com especificações técnicas completas do procedimento.",
      contracting_authority_name: "Unidade Local de Saúde de Matosinhos, EPE",
      contracting_authority_nif: "506361390",
      authorityNif: "506361390",
      procedure_label: "Concurso público",
      procedure_type: "concurso-publico",
      act_type: "Anúncio de procedimento",
      contract_types: ["servicos"],
      cpv_codes: ["33700000", "33100000"],
      cpv_labels: ["Produtos para cuidados pessoais", "Equipamento médico"],
      district: "Porto",
      municipality: "Matosinhos",
      estimated_value: "189035.58",
      publication_date: "2026-12-21",
      deadline: "2026-12-19",
      deadline_time: "23:59",
      pieces_url: "https://community.vortal.biz/Public/pecas",
      source_url: "https://diariodarepublica.pt/dr/detalhe/anuncio-procedimento/29634-2026-1206586871",
      announcement_number: "29634/2026",
      construction_relevant: false,
      content_hash: "secret",
      provisional_guarantee: null,
      execution_months: null,
      extra: {
        diary: "Diário da República n.º 245/2026, Série II de 2026-12-21",
        pdfUrl: "https://files.diariodarepublica.pt/cp_hora/2026/12/245/419980287.pdf",
        alteration: true,
        drSections: [
          {
            title: "Prestação de caução",
            fields: [{ label: "Prestação de caução", value: "Não" }],
          },
          {
            title: "Critério de adjudicação",
            fields: [{ label: "Nome", value: "Preço" }],
          },
        ],
      },
      alvara: [{ subcategoryId: "1.1", classe: null, inferred: true }],
    },
    "tender",
    { IdIncm: "419980287", numDR: "245/2026" },
  );
  const fields = sections.flatMap((section) => section.fields.map((field) => `${field.label}: ${field.value}`));
  assert.ok(fields.some((line) => line.includes("506361390")));
  assert.ok(fields.some((line) => line.startsWith("CPV:") && line.includes("33700000") && line.includes("33100000")));
  assert.ok(fields.some((line) => line.includes("23:59")));
  assert.ok(fields.some((line) => line.includes("Diário da República n.º 245/2026")));
  assert.ok(fields.some((line) => line.startsWith("Prestação de caução: Não")));
  assert.ok(fields.some((line) => line.includes("ID INCM: 419980287")));
  assert.ok(fields.some((line) => line.includes("Habilitação inferida") && line.includes("1.1")));
  assert.ok(fields.some((line) => line.startsWith("Diário da República: https://diariodarepublica.pt/")));
  assert.ok(fields.some((line) => line.startsWith("PDF do anúncio: https://files.diariodarepublica.pt/")));
  assert.ok(fields.some((line) => line.includes("Peças do procedimento")));
  assert.equal(fields.some((line) => /secret|12 meses|Ver peças/.test(line)), false);
  assert.equal(fields.some((line) => line.startsWith("Relevante para construção")), false);
  assert.equal(fields.filter((line) => line.includes("506361390")).length, 1);
  assert.ok(sections.some((section) => section.title === "Identificação e referências"));
  assert.ok(sections.some((section) => section.title === "Documentos e ligações externas"));
  const pieces = sections.flatMap((section) => section.fields).find((field) => field.label === "Peças do procedimento");
  assert.equal(pieces?.href, "https://community.vortal.biz/Public/pecas");
  assert.equal(
    externalLinkLabel("Peças do procedimento", pieces?.value ?? "", pieces?.href ?? ""),
    "Abrir em community.vortal.biz",
  );
});

test("document links stay short and named portals stay Abrir", () => {
  const url = "https://www.acingov.pt/acingov/procedure/donwloadProcedurePieces/1234567890";
  assert.equal(externalLinkLabel("Peças do procedimento", url, url), "Abrir em acingov.pt");
  assert.equal(externalLinkLabel("Ver no BASE", "https://www.base.gov.pt/Base4/pt/detalhe/?type=anuncios&id=1", "https://www.base.gov.pt/Base4/pt/detalhe/?type=anuncios&id=1"), "Abrir");
  assert.equal(externalLinkLabel("PDF do anúncio", "https://files.diariodarepublica.pt/a.pdf", "https://files.diariodarepublica.pt/a.pdf"), "Abrir");
  assert.equal(externalLinkLabel("Nota", "Texto com contexto", "https://example.com/a"), "Texto com contexto");
});
