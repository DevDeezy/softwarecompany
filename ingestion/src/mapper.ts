export type RawAnuncio = {
  nAnuncio?: string;
  IDAnuncio?: string | number;
  dataPublicacao?: string;
  nifEntidade?: string;
  designacaoEntidade?: string;
  descricaoAnuncio?: string;
  url?: string;
  tipoActo?: string;
  tiposContrato?: unknown;
  PrecoBase?: string | number | null;
  CPVs?: unknown;
  modeloAnuncio?: string;
  Ano?: number | string;
  PrazoPropostas?: number | string | null;
  PecasProcedimento?: string | null;
  DataLimitePropostas?: string | null;
  Lotes?: unknown;
  AcordoQuadro?: string;
  sistemaAquisicaoDinamico?: string;
  anuncioAnterior?: unknown;
  CriterAmbient?: string;
  numDR?: string;
  serie?: string;
  IdIncm?: string;
  /** Full portal detail kept so later imports do not drop scraped fields. */
  portal?: unknown;
};

export type MappedTender = {
  externalId: string;
  title: string;
  object: string | null;
  authorityName: string | null;
  authorityNif: string | null;
  procedureType: string | null;
  procedureLabel: string | null;
  actType: string | null;
  contractTypes: string[];
  cpvCodes: string[];
  cpvLabels: string[];
  estimatedValue: number | null;
  publicationDate: string | null;
  deadline: string | null;
  sourceUrl: string | null;
  piecesUrl: string | null;
  announcementNumber: string | null;
  constructionRelevant: boolean;
  lots: unknown[];
  requiredDocuments: string[];
  alvara: { subcategoryId: string; inferred: true }[];
  extra: Record<string, unknown>;
};

const PROCEDURES: [RegExp, string][] = [
  [/concurso\s+p[úu]blico/i, "concurso-publico"],
  [/concurso\s+limitado/i, "concurso-limitado"],
  [/consulta\s+pr[ée]via/i, "consulta-previa"],
  [/ajuste\s+direto/i, "ajuste-direto"],
  [/negocia/i, "negociacao"],
];

/**
 * Best-effort CPV prefix → IMPIC subcategory. BASE does not publish alvará
 * classes. Every suggestion is stored with inferred = true.
 */
const ALVARA_BY_CPV_PREFIX: { prefix: string; subcategoryId: string }[] = [
  { prefix: "4521", subcategoryId: "1.1" },
  { prefix: "4522", subcategoryId: "2.3" },
  { prefix: "4523", subcategoryId: "2.1" },
  { prefix: "4524", subcategoryId: "3.1" },
  { prefix: "4525", subcategoryId: "3.1" },
  { prefix: "4531", subcategoryId: "4.1" },
  { prefix: "4533", subcategoryId: "4.12" },
  { prefix: "4542", subcategoryId: "5.11" },
  { prefix: "4544", subcategoryId: "1.5" },
  { prefix: "4545", subcategoryId: "1.10" },
  { prefix: "4511", subcategoryId: "5.2" },
];

export function externalId(raw: RawAnuncio): string | null {
  if (raw.IDAnuncio != null && String(raw.IDAnuncio).trim()) return String(raw.IDAnuncio).trim();
  if (raw.nAnuncio?.trim()) return raw.nAnuncio.trim();
  return null;
}

export function parsePrice(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || /inexistente/i.test(trimmed)) return null;
  const normalized = trimmed.includes(",")
    ? trimmed.replace(/\./g, "").replace(",", ".")
    : trimmed;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

export function parseCpvs(value: unknown): { code: string; label: string }[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const result: { code: string; label: string }[] = [];
  for (const item of value) {
    const text = String(item ?? "").trim();
    if (!text) continue;
    const match = text.match(/^(\d{8}(?:-\d)?)\s*(?:-\s*(.*))?$/);
    const code = match?.[1] ?? text;
    const label = (match?.[2] ?? "").trim();
    if (seen.has(code)) continue;
    seen.add(code);
    result.push({ code, label });
  }
  return result;
}

export function mapProcedure(label: string | undefined): string | null {
  if (!label) return null;
  for (const [pattern, code] of PROCEDURES) {
    if (pattern.test(label)) return code;
  }
  return null;
}

export function mapContractTypes(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const mapped = new Set<string>();
  for (const item of value) {
    const text = String(item ?? "");
    if (/acordo\s*quadro/i.test(text)) mapped.add("acordo-quadro");
    else if (/concess[aã]o/i.test(text)) mapped.add("concessao");
    else if (/empreitada/i.test(text)) mapped.add("empreitada");
    else if (/servi[cç]o|aquisi[cç][aã]o/i.test(text)) mapped.add("servicos");
  }
  return [...mapped];
}

function isDate(value: string | null | undefined): value is string {
  return Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value));
}

function addDays(iso: string, days: number): string | null {
  const date = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return null;
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function isConstructionRelevant(codes: string[]) {
  return codes.some((code) => code.startsWith("45") || code.startsWith("71"));
}

export function omitEmpty(input: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    if (value == null || value === "") continue;
    if (Array.isArray(value) && value.length === 0) continue;
    out[key] = value;
  }
  return out;
}

export function inferAlvara(codes: string[]) {
  const found = new Set<string>();
  const result: { subcategoryId: string; inferred: true }[] = [];
  for (const code of codes) {
    const digits = code.replace(/\D/g, "");
    const match = ALVARA_BY_CPV_PREFIX.find((row) => digits.startsWith(row.prefix));
    if (!match || found.has(match.subcategoryId)) continue;
    found.add(match.subcategoryId);
    result.push({ subcategoryId: match.subcategoryId, inferred: true });
  }
  return result;
}

export function mapAnuncio(raw: RawAnuncio): MappedTender | null {
  const id = externalId(raw);
  if (!id) return null;
  const cpvs = parseCpvs(raw.CPVs);
  const publication = isDate(raw.dataPublicacao) ? raw.dataPublicacao : null;
  const prazo = Number(raw.PrazoPropostas);
  const explicitDeadline = isDate(raw.DataLimitePropostas) ? raw.DataLimitePropostas : null;
  const deadline =
    explicitDeadline ??
    (publication && Number.isFinite(prazo) ? addDays(publication, prazo) : null);
  const pieces = raw.PecasProcedimento?.trim() || null;
  const title = (raw.descricaoAnuncio || raw.nAnuncio || id).trim();
  return {
    externalId: id,
    title,
    object: raw.descricaoAnuncio?.trim() || null,
    authorityName: raw.designacaoEntidade?.trim() || null,
    authorityNif: raw.nifEntidade?.trim() || null,
    procedureType: mapProcedure(raw.modeloAnuncio),
    procedureLabel: raw.modeloAnuncio?.trim() || null,
    actType: raw.tipoActo?.trim() || null,
    contractTypes: mapContractTypes(raw.tiposContrato),
    cpvCodes: cpvs.map((item) => item.code),
    cpvLabels: cpvs.map((item) => item.label).filter(Boolean),
    estimatedValue: parsePrice(raw.PrecoBase),
    publicationDate: publication,
    deadline,
    sourceUrl: raw.url?.trim() || null,
    piecesUrl: pieces,
    announcementNumber: raw.nAnuncio?.trim() || null,
    constructionRelevant: isConstructionRelevant(cpvs.map((item) => item.code)),
    lots: Array.isArray(raw.Lotes) ? raw.Lotes : [],
    requiredDocuments: pieces ? [pieces] : [],
    alvara: inferAlvara(cpvs.map((item) => item.code)),
    extra: omitEmpty({
      ano: raw.Ano ?? null,
      idIncm: raw.IdIncm ?? null,
      numDR: raw.numDR ?? null,
      serie: raw.serie ?? null,
      criterioAmbiental: raw.CriterAmbient ?? null,
      acordoQuadro: raw.AcordoQuadro ?? null,
      sistemaAquisicaoDinamico: raw.sistemaAquisicaoDinamico ?? null,
      anuncioAnterior: raw.anuncioAnterior ?? [],
      prazoPropostasDias: Number.isFinite(prazo) ? prazo : null,
      portal: raw.portal ?? null,
    }),
  };
}
