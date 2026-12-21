export type DetailField = { label: string; value: string; href?: string };
export type DetailSection = { id: string; title: string; fields: DetailField[]; wide?: boolean };

const SECTIONS = [
  ["identificacao", "Identificação e referências"],
  ["entidades", "Entidades e NIFs"],
  ["valores", "Valores e prazos"],
  ["objeto", "Objeto e descrição"],
  ["cpv", "Classificação CPV e tipo de contrato"],
  ["execucao", "Execução e localização"],
  ["regime", "Fundamentação, regime e critérios"],
  ["documentos", "Documentos e ligações externas"],
  ["outros", "Outros campos"],
] as const;

type SectionId = (typeof SECTIONS)[number][0];

const LABEL_INPUT: Record<string, string> = {
  announcement_number: "N.º de anúncio",
  nAnuncio: "N.º de anúncio",
  external_id: "Identificador externo",
  idcontrato: "Identificador do contrato",
  idprocedimento: "Identificador do procedimento",
  IdIncm: "ID INCM",
  idINCM: "ID INCM",
  source: "Fonte",
  act_type: "Tipo de ato",
  tipoActo: "Tipo de ato",
  procedure_code: "Código do procedimento",
  procedure_label: "Procedimento",
  modeloAnuncio: "Modelo de anúncio",
  modelType: "Modelo de anúncio",
  procedure_type: "Tipo de procedimento",
  tipoprocedimento: "Tipo de procedimento",
  contractingProcedureType: "Tipo de procedimento",
  Ano: "Ano",
  numDR: "N.º do Diário da República",
  serie: "Série",
  diary: "Publicação no Diário da República",
  Publicacao: "Publicação no Diário da República",
  alteration: "Anúncio de alteração",
  anuncioAnterior: "Anúncio anterior",
  contracting_authority_name: "Entidade adjudicante",
  authorityName: "Entidade adjudicante",
  designacaoEntidade: "Entidade adjudicante",
  contracting_authority_nif: "NIF da entidade adjudicante",
  authorityNif: "NIF da entidade adjudicante",
  nifEntidade: "NIF da entidade adjudicante",
  authority_kind: "Natureza da entidade",
  winnerNames: "Adjudicatários",
  winner_nifs: "NIF dos adjudicatários",
  winners: "Adjudicatários",
  adjudicante: "Adjudicantes",
  adjudicatarios: "Adjudicatários",
  concorrentes: "Concorrentes",
  contracting: "Adjudicantes",
  contracted: "Adjudicatários",
  estimated_value: "Preço base",
  PrecoBase: "Preço base",
  precoBaseProcedimento: "Preço base do procedimento",
  basePrice: "Preço base",
  estimatedBasePrice: "Preço base",
  price: "Preço contratual",
  precoContratual: "Preço contratual",
  initialContractualPrice: "Preço contratual",
  base_price: "Preço base",
  PrecoTotalEfetivo: "Preço total efetivo",
  totalEffectivePrice: "Preço total efetivo",
  price_label: "Designação do preço",
  publication_date: "Data de publicação",
  dataPublicacao: "Data de publicação",
  drPublicationDate: "Data de publicação",
  signing_date: "Data de celebração",
  dataCelebracaoContrato: "Data de celebração",
  signingDate: "Data de celebração",
  dataDecisaoAdjudicacao: "Data da decisão de adjudicação",
  dataFechoContrato: "Data de fecho do contrato",
  closeDate: "Data de fecho do contrato",
  deadline: "Prazo para apresentação das propostas",
  DataLimitePropostas: "Prazo para apresentação das propostas",
  proposalDeadline: "Prazo para apresentação das propostas",
  deadline_time: "Hora limite",
  clarifications_until: "Esclarecimentos até",
  errors_until: "Erros e omissões até",
  opening_date: "Abertura das propostas",
  execution_months: "Prazo de execução (meses)",
  execution_days: "Prazo de execução (dias)",
  prazoExecucao: "Prazo de execução",
  executionDeadline: "Prazo de execução",
  prazoPropostasDias: "Prazo para propostas (dias)",
  PrazoPropostas: "Prazo para propostas (dias)",
  provisional_guarantee: "Caução provisória",
  definitive_guarantee: "Caução definitiva",
  penalties: "Penalidades",
  title: "Designação",
  object: "Objeto",
  objectoContrato: "Objeto do contrato",
  objectBriefDescription: "Descrição breve do objeto",
  descContrato: "Descrição do contrato",
  descricaoAnuncio: "Descrição",
  description: "Descrição",
  ai_summary: "Resumo",
  lots: "Lotes",
  Lotes: "Lotes",
  cpv_codes: "Códigos CPV",
  cpv_labels: "Descrição CPV",
  cpvsDesignation: "Designação CPV",
  contract_types: "Tipo de contrato",
  tipoContrato: "Tipo de contrato",
  contractType: "Tipo de contrato",
  contractTypes: "Tipo de contrato",
  construction_relevant: "Relevante para construção",
  district: "Distrito",
  municipality: "Concelho",
  execution_place: "Local de execução",
  localExecucao: "Local de execução",
  executionPlace: "Local de execução",
  NUTs: "NUTS",
  fundamentacao: "Fundamentação",
  fundamentAjusteDireto: "Fundamentação do ajuste direto",
  directAwardFundamentationType: "Fundamentação do ajuste direto",
  regime: "Regime",
  CritMateriais: "Critérios materiais",
  materialCriteria: "Critérios materiais",
  CriterAmbient: "Critério ambiental",
  criterioAmbiental: "Critério ambiental",
  ambientCriteria: "Critério ambiental",
  ContratEcologico: "Contrato ecológico",
  TipoCriterioAdjudicacao: "Critério de adjudicação",
  AcordoQuadro: "Acordo-quadro",
  acordoQuadro: "Acordo-quadro",
  DescrAcordoQuadro: "Descrição do acordo-quadro",
  numAcordoQuadro: "N.º do acordo-quadro",
  sistemaAquisicaoDinamico: "Sistema de aquisição dinâmico",
  ProcedimentoCentralizado: "Procedimento centralizado",
  justifNReducEscrContrato: "Justificação para não redução a escrito",
  Observacoes: "Observações",
  observations: "Observações",
  tipoFimContrato: "Tipo de fim do contrato",
  endOfContractType: "Tipo de fim do contrato",
  adjudicatarioPMEs: "Adjudicatário PME",
  pieces_url: "Peças do procedimento",
  PecasProcedimento: "Peças do procedimento",
  linkPecasProc: "Peças do procedimento",
  contractingProcedureUrl: "Peças do procedimento",
  required_documents: "Documentos exigidos",
  obligations: "Obrigações",
  pdfUrl: "PDF do anúncio",
  dreUrl: "Diário da República",
  source_url: "Ligação da fonte",
  url: "Ligação",
  reference: "Referência",
  causesOfContract: "Causas de fim do contrato",
  updated_at: "Atualizado em",
  baseId: "Identificador BASE",
};

const CONTRACT_CODES: Record<string, string> = {
  empreitada: "Empreitada de obras públicas",
  servicos: "Aquisição de serviços",
  concessao: "Concessão",
  "acordo-quadro": "Acordo-quadro",
};

const PROCEDURE_CODES: Record<string, string> = {
  "concurso-publico": "Concurso público",
  "concurso-limitado": "Concurso limitado por prévia qualificação",
  "consulta-previa": "Consulta prévia",
  "ajuste-direto": "Ajuste direto",
  negociacao: "Procedimento de negociação",
};

const SOURCE_LABELS: Record<string, string> = {
  dre: "Diário da República",
  "dados-gov": "dados.gov.pt",
  base: "Portal BASE",
};

const WORDS: Record<string, string> = {
  announcement: "anúncio",
  number: "número",
  contract: "contrato",
  contracting: "adjudicante",
  contracted: "adjudicatário",
  price: "preço",
  base: "base",
  date: "data",
  publication: "publicação",
  signing: "celebração",
  execution: "execução",
  deadline: "prazo",
  place: "local",
  description: "descrição",
  object: "objeto",
  brief: "breve",
  type: "tipo",
  procedure: "procedimento",
  framework: "acordo-quadro",
  agreement: "acordo",
  direct: "direto",
  award: "adjudicação",
  fundamentation: "fundamentação",
  justification: "justificação",
  observations: "observações",
  total: "total",
  effective: "efetivo",
  initial: "inicial",
  estimated: "estimado",
  close: "fecho",
  end: "fim",
  causes: "causas",
  material: "material",
  criteria: "critérios",
  ambient: "ambiental",
  documents: "documentos",
  url: "URL",
  designation: "designação",
  value: "valor",
  days: "dias",
  non: "não",
  written: "escrito",
};

const SKIP = new Set([
  "id",
  "slug",
  "contenthash",
  "extra",
  "raw",
  "portal",
  "drsections",
  "snapshot",
  "sections",
  "links",
  "baseurl",
  "alvara",
  "createdat",
  "cpvcodes",
  "cpvlabels",
  "cpv",
  "cpvs",
]);

const OMIT_IF_FALSE = new Set(["constructionrelevant", "alteration", "inferred"]);

const LABELS = new Map(Object.entries(LABEL_INPUT).map(([key, label]) => [normKey(key), label]));

const ALIAS_GROUPS = [
  ["contracting_authority_name", "authorityName", "designacaoEntidade"],
  ["contracting_authority_nif", "authorityNif", "nifEntidade"],
  ["announcement_number", "announcementNumber", "nAnuncio"],
  ["external_id", "externalId"],
  ["estimated_value", "estimatedValue", "PrecoBase", "basePrice", "base_price"],
  ["publication_date", "publicationDate", "dataPublicacao"],
  ["signing_date", "signingDate", "dataCelebracaoContrato"],
  ["deadline_time", "deadlineTime"],
  ["execution_place", "executionPlace", "localExecucao"],
  ["pieces_url", "piecesUrl", "PecasProcedimento", "linkPecasProc"],
  ["source_url", "sourceUrl"],
  ["act_type", "actType", "tipoActo"],
  ["price_label", "priceLabel"],
  ["ai_summary", "aiSummary"],
  ["winnerNames", "winner_names"],
];

function normKey(value: string) {
  return value.toLowerCase().replace(/_/g, "");
}

function normText(value: string) {
  return value.trim().toLocaleLowerCase("pt-PT").replace(/\s+/g, " ");
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function bagsOf(record: Record<string, unknown>, snapshot?: unknown) {
  const bags: Record<string, unknown>[] = [];
  const seen = new Set<unknown>();
  const add = (value: unknown) => {
    const recordValue = asRecord(value);
    if (!recordValue || seen.has(recordValue)) return;
    seen.add(recordValue);
    bags.push(recordValue);
  };
  add(record);
  add(record.extra);
  add(record.raw);
  add(asRecord(record.extra)?.portal);
  add(asRecord(record.raw)?.portal);
  add(snapshot);
  const snap = asRecord(snapshot);
  add(snap?.extra);
  add(snap?.portal);
  add(snap?.raw);
  return bags;
}

function text(value: unknown): string | null {
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed || trimmed === "NULL" || /^inexistente$/i.test(trimmed)) return null;
    return trimmed;
  }
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value === "boolean") return value ? "Sim" : "Não";
  return null;
}

function parseMoney(value: string): number | null {
  const cleaned = value.replace(/€/g, "").replace(/\bEUR\b/gi, "").trim();
  if (!cleaned || /[a-z]/i.test(cleaned)) return null;
  const normalized = cleaned.includes(",") ? cleaned.replace(/\./g, "").replace(",", ".") : cleaned;
  const number = Number(normalized.replace(/\s/g, ""));
  return Number.isFinite(number) ? number : null;
}

function formatEUR(value: number) {
  return new Intl.NumberFormat("pt-PT", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(value);
}

function parseDate(value: string): { iso: string; time?: string } | null {
  const iso = value.trim().match(/^(\d{4}-\d{2}-\d{2})(?:[T\s](\d{2}:\d{2}))?/);
  if (iso && value.trim().length <= 25) return { iso: iso[1] ?? "", time: iso[2] };
  const pt = value.trim().match(/^(\d{2})[/-](\d{2})[/-](\d{4})(?:[T\s](\d{2}:\d{2}))?$/);
  if (pt) return { iso: `${pt[3]}-${pt[2]}-${pt[1]}`, time: pt[4] };
  return null;
}

function formatDate(iso: string, time?: string) {
  const [year, month, day] = iso.split("-").map(Number);
  if (!year || !month || !day) return iso;
  const formatted = new Intl.DateTimeFormat("pt-PT", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, day)));
  return time ? `${formatted}, ${time}` : formatted;
}

function labelFor(key: string) {
  return LABELS.get(normKey(key)) ?? humanize(key);
}

function humanize(key: string) {
  const spaced = key
    .replace(/_/g, " ")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2");
  const phrase = spaced
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => WORDS[word.toLowerCase()] ?? word.toLocaleLowerCase("pt-PT"))
    .join(" ");
  return phrase ? phrase.charAt(0).toLocaleUpperCase("pt-PT") + phrase.slice(1) : key;
}

const KEY_SECTION: Record<string, SectionId> = {
  title: "objeto",
  object: "objeto",
  objectocontrato: "objeto",
  objectbriefdescription: "objeto",
  desccontrato: "objeto",
  descricaoanuncio: "objeto",
  description: "objeto",
  aisummary: "objeto",
  lots: "objeto",
  lotes: "objeto",
  diary: "identificacao",
  numdr: "identificacao",
  serie: "identificacao",
  publicacao: "identificacao",
  constructionrelevant: "cpv",
};

function sectionFor(key: string, label: string): SectionId {
  const forced = KEY_SECTION[normKey(key)];
  if (forced) return forced;
  const blob = `${key} ${label}`.toLocaleLowerCase("pt-PT");
  if (/cpv|vocabul|tipo de contrato|classifica/.test(blob)) return "cpv";
  if (/peça|peca|documento|pdf|plataforma|habilita|ligaç|ligac|url/.test(blob)) return "documentos";
  if (/fundament|regime|critér|criter|acordo|aquisição din|aquisicao din|ambiental|ecol[oó]g|estratég|estrateg|flexibiliza|leilão|leilao/.test(blob)) return "regime";
  if (/preço|preco|valor|prazo|data|cauç|cauc|publica|celebra|fecho|hora|proposta|penalid/.test(blob)) return "valores";
  if (/execu|local|distrito|concelho|freguesia|nut|país|pais|localidade/.test(blob)) return "execucao";
  if (/entidade|adjudic|nif|nipc|telefone|fax|correio|email|endere|autor|emissor|contacto|e-?delivery|concorrente/.test(blob)) return "entidades";
  if (/objeto|objecto|descri|designação do contrato|designacao do contrato|lote|^title$|resumo/.test(blob)) return "objeto";
  if (/anúncio|anuncio|referên|referen|identificador|incm|diário|diario|série|serie|procedimento|ato|acto|modelo|fonte|altera|atualizado/.test(blob)) return "identificacao";
  return "outros";
}

function partyLine(value: unknown): string | null {
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return null;
    const match = trimmed.match(/^(\d{9})\s*[-–]\s*(.+)$/);
    return match ? `${match[2]?.trim()} · NIF ${match[1]}` : trimmed;
  }
  const record = asRecord(value);
  if (!record) return null;
  const name = text(record.descEntContrato ?? record.description ?? record.name);
  const nif = text(record.nifEntContrato ?? record.nif ?? record.nipc);
  if (!name && !nif) return null;
  return [name, nif ? `NIF ${nif}` : null].filter(Boolean).join(" · ");
}

function formatParties(value: unknown): string | null {
  const list = Array.isArray(value) ? value : [value];
  const lines = list.map(partyLine).filter((line): line is string => Boolean(line));
  return lines.length ? lines.join("\n") : null;
}

function looksLikeParties(value: unknown) {
  if (Array.isArray(value)) return value.some((item) => partyLine(item));
  return Boolean(partyLine(value));
}

function formatList(value: unknown[], key: string): string | null {
  if (looksLikeParties(value)) return formatParties(value);
  const lines = value
    .map((item) => {
      const record = asRecord(item);
      if (record) {
        const bits = Object.entries(record)
          .map(([innerKey, inner]) => {
            const rendered = render(inner, innerKey, labelFor(innerKey));
            return rendered ? `${labelFor(innerKey)}: ${rendered}` : null;
          })
          .filter((line): line is string => Boolean(line));
        return bits.length ? bits.join(" · ") : null;
      }
      return render(item, key, labelFor(key));
    })
    .filter((line): line is string => Boolean(line));
  if (!lines.length) return null;
  return lines.some((line) => line.length > 40) ? lines.join("\n") : lines.join(", ");
}

function render(value: unknown, key: string, label: string): string | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    if (normKey(key) === "updatedat" || normKey(key) === "createdat") {
      return new Intl.DateTimeFormat("pt-PT", {
        dateStyle: "long",
        timeStyle: "short",
        timeZone: "Europe/Lisbon",
      }).format(value);
    }
    const month = String(value.getMonth() + 1).padStart(2, "0");
    const day = String(value.getDate()).padStart(2, "0");
    return formatDate(`${value.getFullYear()}-${month}-${day}`);
  }
  if (typeof value === "boolean") {
    if (!value && OMIT_IF_FALSE.has(normKey(key))) return null;
    return value ? "Sim" : "Não";
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return null;
    if (moneyKey(key, label)) return formatEUR(value);
    if (normKey(key) === "executiondays" || normKey(key) === "prazoexecucao") return `${value} dias`;
    if (normKey(key) === "executionmonths") return `${value} meses`;
    return String(value);
  }
  const plain = text(value);
  if (plain) {
    if (normKey(key) === "source" && SOURCE_LABELS[plain]) return SOURCE_LABELS[plain];
    const dated = parseDate(plain);
    if (dated && plain.trim().length <= 25) return formatDate(dated.iso, dated.time);
    if (normKey(key) === "updatedat") {
      const dated = parseDate(plain);
      return dated ? formatDate(dated.iso, dated.time) : plain;
    }
    if (moneyKey(key, label)) {
      const money = parseMoney(plain);
      if (money != null) return formatEUR(money);
    }
    if (dateKey(key, label)) {
      const dated = parseDate(plain);
      if (dated) return formatDate(dated.iso, dated.time);
    }
    if (/^https?:\/\//i.test(plain)) return plain;
    return plain;
  }
  if (Array.isArray(value)) return formatList(value, key);
  return formatParties(value);
}

function moneyKey(key: string, label: string) {
  const blob = `${key} ${label}`.toLocaleLowerCase("pt-PT");
  return /preço|preco|price|valor/.test(blob) && !/prazo|data|critér|criter/.test(blob);
}

function dateKey(key: string, label: string) {
  const blob = `${key} ${label}`.toLocaleLowerCase("pt-PT");
  return /data|date|publica|celebra|fecho|deadline|clarific|omiss|abertura|opening|until|atualizado/.test(blob)
    && !/prazo de execução|prazo para propostas \(dias\)|prazopropostasdias|prazoexecucao|executiondays/.test(blob);
}

function findValue(bags: Record<string, unknown>[], keys: string[]) {
  for (const key of keys) {
    const wanted = normKey(key);
    for (const bag of bags) {
      for (const [present, value] of Object.entries(bag)) {
        if (normKey(present) === wanted && value != null && value !== "" && !(Array.isArray(value) && value.length === 0)) {
          return value;
        }
      }
    }
  }
  return undefined;
}

function combineCpv(bags: Record<string, unknown>[]) {
  const codes = toStrings(findValue(bags, ["cpv_codes", "cpvCodes"]));
  const labels = toStrings(findValue(bags, ["cpv_labels", "cpvLabels"]));
  const raw = findValue(bags, ["CPV", "CPVs", "cpvs"]);
  const lines: string[] = [];
  const push = (line: string) => {
    if (line && !lines.includes(line)) lines.push(line);
  };
  if (Array.isArray(raw)) {
    for (const item of raw) {
      const record = asRecord(item);
      if (record) {
        const code = text(record.cpvID ?? record.code);
        const label = text(record.cpvdescricao ?? record.cpvsDesignation ?? record.label);
        push([code, label].filter(Boolean).join(" — "));
      } else if (typeof item === "string" && item.trim()) push(item.trim());
    }
  } else if (typeof raw === "string" && raw.trim()) push(raw.trim());
  const designation = text(findValue(bags, ["cpvsDesignation"]));
  if (!lines.length) {
    const count = Math.max(codes.length, labels.length);
    for (let index = 0; index < count; index += 1) {
      push([codes[index], labels[index]].filter(Boolean).join(" — "));
    }
  }
  if (designation && lines.length && !lines.some((line) => line.includes(designation))) {
    lines[0] = [lines[0], designation].filter(Boolean).join(" — ");
  }
  return lines.length ? lines.join("\n") : null;
}

function toStrings(value: unknown) {
  if (Array.isArray(value)) return value.map((item) => text(item)).filter((item): item is string => Boolean(item));
  const single = text(value);
  return single ? [single] : [];
}

function formatContractTypes(value: unknown): string | null {
  const parts = Array.isArray(value) ? value : [value];
  const lines = parts
    .map((item) => text(item))
    .filter((item): item is string => Boolean(item))
    .map((item) => CONTRACT_CODES[item] ?? item);
  return lines.length ? lines.join("\n") : null;
}

function isOfficialContractType(value: string) {
  return value.split("\n").some((line) => !CONTRACT_CODES[line]);
}

function hrefFor(value: string) {
  return /^https?:\/\//i.test(value) ? value : undefined;
}

const NAMED_EXTERNAL_LINKS = new Set(["Ver no BASE", "Diário da República", "PDF do anúncio"]);

/** Short label for a stored URL. The full address stays on `href` and `title`. */
export function externalLinkLabel(label: string, value: string, href: string) {
  if (NAMED_EXTERNAL_LINKS.has(label)) return "Abrir";
  const raw = value.trim();
  const target = href.trim();
  if (raw === target || /^https?:\/\//i.test(raw)) {
    try {
      const host = new URL(target).hostname.replace(/^www\./i, "");
      return host ? `Abrir em ${host}` : "Abrir";
    } catch {
      return "Abrir";
    }
  }
  return value;
}

function similar(left: string, right: string) {
  const a = normText(left);
  const b = normText(right);
  return a === b || a.includes(b) || b.includes(a);
}

export function buildDetail(
  record: Record<string, unknown>,
  kind: "tender" | "contract",
  snapshot?: unknown,
): { sections: DetailSection[] } {
  const bags = bagsOf(record, snapshot);
  const collected: DetailField[] = [];
  const bySection = new Map<SectionId, DetailField[]>();
  const emitted = new Set<string>();
  const emit = (...keys: string[]) => {
    for (const key of keys) {
      const wanted = normKey(key);
      emitted.add(wanted);
      for (const group of ALIAS_GROUPS) {
        if (group.some((item) => normKey(item) === wanted)) {
          for (const item of group) emitted.add(normKey(item));
        }
      }
    }
  };

  const add = (section: SectionId, label: string, value: string | null, href?: string) => {
    if (!value) return;
    const clean = value.trim();
    if (!clean) return;
    const link = href ?? hrefFor(clean);
    const namedLink = label === "Ver no BASE" || label === "Diário da República" || label === "PDF do anúncio";
    if (link && !namedLink && collected.some((field) => field.href === link)) return;
    if (collected.some((field) => normText(field.label) === normText(label) && normText(field.value) === normText(clean))) return;
    if (!link && collected.some((field) => normText(field.value) === normText(clean) && (similar(field.label, label) || clean.length > 80))) return;
    if (link && collected.some((field) => field.href === link && normText(field.label) === normText(label))) return;
    const field = link ? { label, value: clean, href: link } : { label, value: clean };
    collected.push(field);
    const list = bySection.get(section) ?? [];
    list.push(field);
    bySection.set(section, list);
  };

  const cpv = combineCpv(bags);
  if (cpv) add("cpv", "CPV", cpv);
  emit("cpv_codes", "cpvCodes", "cpv_labels", "cpvLabels", "CPV", "CPVs", "cpvs", "cpvsDesignation");

  const officialTypes = formatContractTypes(findValue(bags, ["tipoContrato", "contractType", "contractTypes"]));
  const codedTypes = formatContractTypes(findValue(bags, ["contract_types"]));
  const contractType = officialTypes && isOfficialContractType(officialTypes) ? officialTypes : codedTypes ?? officialTypes;
  if (contractType) add("cpv", "Tipo de contrato", contractType);
  emit("tipoContrato", "contractType", "contractTypes", "contract_types");

  const procedure = text(findValue(bags, ["procedure_label", "modeloAnuncio", "modelType", "tipoprocedimento", "contractingProcedureType", "procedure_type"]));
  if (procedure) add("identificacao", "Procedimento", PROCEDURE_CODES[procedure] ?? procedure);
  emit("procedure_label", "modeloAnuncio", "modelType", "tipoprocedimento", "contractingProcedureType", "procedure_type", "procedureType");

  const buyers = formatParties(findValue(bags, ["adjudicante", "contracting"]));
  if (buyers) {
    add("entidades", "Adjudicantes", buyers);
    emit("adjudicante", "contracting", "contracting_authority_name", "authorityName", "designacaoEntidade");
    if (buyers.includes("NIF")) emit("contracting_authority_nif", "authorityNif", "nifEntidade");
  }
  const winners = formatParties(findValue(bags, ["winners", "adjudicatarios", "contracted"]));
  if (winners) {
    add("entidades", "Adjudicatários", winners);
    emit("winners", "adjudicatarios", "contracted", "winnerNames", "winner_names", "winnerNifs", "winner_nifs");
  }
  const competitors = formatParties(findValue(bags, ["concorrentes"]));
  if (competitors) add("entidades", "Concorrentes", competitors);
  emit("concorrentes");

  const alvara = formatAlvara(record.alvara);
  if (alvara) add("cpv", "Habilitação inferida", alvara);

  const preferred = [
    "announcement_number", "announcementNumber", "nAnuncio", "external_id", "externalId", "idcontrato", "idprocedimento",
    "IdIncm", "idINCM", "source", "act_type", "actType", "tipoActo", "procedure_code", "Ano", "numDR", "serie", "diary",
    "alteration", "anuncioAnterior", "contracting_authority_name", "authorityName", "designacaoEntidade",
    "contracting_authority_nif", "authorityNif", "nifEntidade", "authority_kind", "winnerNames", "winner_nifs",
    "estimated_value", "estimatedValue", "PrecoBase", "precoBaseProcedimento", "basePrice", "price", "precoContratual",
    "PrecoTotalEfetivo", "price_label", "publication_date", "publicationDate", "dataPublicacao", "signing_date",
    "signingDate", "dataCelebracaoContrato", "dataDecisaoAdjudicacao", "dataFechoContrato", "deadline",
    "DataLimitePropostas", "deadline_time", "deadlineTime", "clarifications_until", "errors_until", "opening_date",
    "execution_months", "execution_days", "executionDays", "prazoExecucao", "prazoPropostasDias", "PrazoPropostas",
    "provisional_guarantee", "definitive_guarantee", "penalties", "title", "object", "objectoContrato", "descContrato",
    "descricaoAnuncio", "ai_summary", "lots", "Lotes", "district", "municipality", "execution_place", "executionPlace",
    "localExecucao", "NUTs", "fundamentacao", "fundamentAjusteDireto", "regime", "CritMateriais", "CriterAmbient",
    "criterioAmbiental", "ContratEcologico", "TipoCriterioAdjudicacao", "AcordoQuadro", "acordoQuadro", "DescrAcordoQuadro",
    "numAcordoQuadro", "sistemaAquisicaoDinamico", "ProcedimentoCentralizado", "justifNReducEscrContrato", "Observacoes",
    "tipoFimContrato", "adjudicatarioPMEs", "pieces_url", "piecesUrl", "PecasProcedimento", "linkPecasProc",
    "required_documents", "obligations", "construction_relevant", "updated_at", "updatedAt",
  ];
  for (const key of preferred) {
    if (emitted.has(normKey(key))) continue;
    const value = findValue(bags, [key]);
    if (value === undefined) continue;
    const label = labelFor(key);
    const rendered = render(value, key, label);
    if (rendered && hrefFor(rendered) && /diariodarepublica\.pt|base\.gov\.pt|\.pdf(\?|$)/i.test(rendered)) {
      emit(key);
      continue;
    }
    add(sectionFor(key, label), label, rendered);
    emit(key);
  }

  for (const bag of bags) {
    for (const [key, value] of Object.entries(bag)) {
      if (emitted.has(normKey(key)) || SKIP.has(normKey(key))) continue;
      const label = labelFor(key);
      const rendered = render(value, key, label);
      if (rendered && hrefFor(rendered) && /diariodarepublica\.pt|base\.gov\.pt|\.pdf(\?|$)/i.test(rendered)) {
        emit(key);
        continue;
      }
      add(sectionFor(key, label), label, rendered);
      emit(key);
    }
  }

  for (const section of drSections(bags)) {
    for (const field of section.fields) {
      const generic = /^(nome|nota|descrição|descricao)$/i.test(field.label);
      const label = generic && section.title ? `${section.title} — ${field.label}` : field.label;
      const rendered = render(field.value, field.label, label);
      add(sectionFor(field.label, label), label, rendered);
    }
  }

  addLinks(record, kind, bags, add);

  return {
    sections: SECTIONS.flatMap(([id, title]) => {
      const fields = bySection.get(id) ?? [];
      if (!fields.length) return [];
      const wide = id === "objeto" || id === "documentos" || fields.some((field) => field.value.length > 160 || field.value.includes("\n"));
      return [{ id, title, fields, wide }];
    }),
  };
}

function formatAlvara(value: unknown) {
  if (!Array.isArray(value) || !value.length) return null;
  const lines = value
    .map((item) => {
      const record = asRecord(item);
      if (!record) return null;
      const id = text(record.subcategoryId ?? record.subcategory_id);
      if (!id) return null;
      const classe = text(record.classe);
      const inferred = record.inferred === true ? " (inferida a partir do CPV)" : "";
      return `Subcategoria ${id}${classe ? `, classe ${classe}` : ""}${inferred}`;
    })
    .filter((line): line is string => Boolean(line));
  return lines.length ? lines.join("\n") : null;
}

function drSections(bags: Record<string, unknown>[]) {
  for (const bag of bags) {
    const value = bag.drSections;
    if (!Array.isArray(value)) continue;
    return value.flatMap((item) => {
      const record = asRecord(item);
      if (!record || !Array.isArray(record.fields)) return [];
      const fields = record.fields.flatMap((field) => {
        const row = asRecord(field);
        const label = text(row?.label);
        const fieldValue = text(row?.value);
        return label && fieldValue ? [{ label, value: fieldValue }] : [];
      });
      return fields.length ? [{ title: text(record.title) ?? "Anúncio", fields }] : [];
    });
  }
  return [];
}

function addLinks(
  record: Record<string, unknown>,
  kind: "tender" | "contract",
  bags: Record<string, unknown>[],
  add: (section: SectionId, label: string, value: string | null, href?: string) => void,
) {
  const urls = new Set<string>();
  const take = (value: unknown) => {
    const link = text(value);
    if (link && /^https?:\/\//i.test(link)) urls.add(link);
  };
  for (const bag of bags) {
    for (const value of Object.values(bag)) {
      take(value);
      if (Array.isArray(value)) value.forEach(take);
    }
  }
  const external = text(record.externalId ?? record.external_id ?? findValue(bags, ["idcontrato", "baseId"]));
  const source = text(record.source);
  if (kind === "contract" && external) {
    add("documentos", "Ver no BASE", `https://www.base.gov.pt/Base4/pt/detalhe/?type=contratos&id=${encodeURIComponent(external)}`);
  }
  const baseId = text(findValue(bags, ["baseId"])) ?? (source === "dados-gov" && external && /^\d+$/.test(external) ? external : null);
  if (kind === "tender" && baseId) {
    add("documentos", "Ver no BASE", `https://www.base.gov.pt/Base4/pt/detalhe/?type=anuncios&id=${encodeURIComponent(baseId)}`);
  }
  for (const url of urls) {
    if (/diariodarepublica\.pt\/dr\/detalhe/i.test(url)) add("documentos", "Diário da República", url);
    else if (/\.pdf(\?|$)/i.test(url)) add("documentos", "PDF do anúncio", url);
    else if (/base\.gov\.pt/i.test(url) && kind === "tender") add("documentos", "Ver no BASE", url);
  }
}
