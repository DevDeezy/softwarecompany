import { mapContractTypes } from "./mapper.js";

export type RawContract = {
  idcontrato?: string | number;
  nAnuncio?: string;
  tipoContrato?: unknown;
  tipoprocedimento?: string;
  objectoContrato?: string;
  adjudicante?: { nifEntContrato?: string; descEntContrato?: string }[];
  adjudicatarios?: { nifEntContrato?: string; descEntContrato?: string }[];
  dataPublicacao?: string;
  dataCelebracaoContrato?: string;
  precoContratual?: number | string | null;
  precoBaseProcedimento?: number | string | null;
  CPV?: { cpvID?: string; cpvdescricao?: string }[];
  prazoExecucao?: number | string | null;
  localExecucao?: unknown;
  Ano?: number | string;
  /** Full portal detail kept beside the dados.gov.pt record. */
  portal?: unknown;
};

export type MappedContract = {
  externalId: string;
  object: string | null;
  procedureType: string | null;
  contractTypes: string[];
  cpvCodes: string[];
  cpvLabels: string[];
  authorityName: string | null;
  authorityNif: string | null;
  winnerNames: string | null;
  winnerNifs: string[];
  winners: { name: string | null; nif: string | null }[];
  price: number | null;
  basePrice: number | null;
  signingDate: string | null;
  publicationDate: string | null;
  executionDays: number | null;
  executionPlace: string | null;
  announcementNumber: string | null;
  sourceUrl: string;
};

function asDate(value: string | undefined) {
  if (!value || !/^\d{4}-\d{2}-\d{2}/.test(value)) return null;
  return value.slice(0, 10);
}

function asNumber(value: number | string | null | undefined) {
  if (value === null || value === undefined || value === "") return null;
  const number = typeof value === "number" ? value : Number(String(value).replace(",", "."));
  return Number.isFinite(number) ? number : null;
}

function party(list: RawContract["adjudicante"]) {
  const first = list?.[0];
  return {
    name: first?.descEntContrato?.trim() || null,
    nif: first?.nifEntContrato?.trim() || null,
  };
}

export function mapContract(raw: RawContract): MappedContract | null {
  const externalId = String(raw.idcontrato ?? "").trim();
  if (!externalId) return null;
  const authority = party(raw.adjudicante);
  const winners = (raw.adjudicatarios ?? [])
    .map((item) => ({
      name: item.descEntContrato?.trim() || null,
      nif: item.nifEntContrato?.trim() || null,
    }))
    .filter((item) => item.name || item.nif);
  const cpvCodes: string[] = [];
  const cpvLabels: string[] = [];
  for (const item of raw.CPV ?? []) {
    const code = item.cpvID?.trim();
    if (code && !cpvCodes.includes(code)) cpvCodes.push(code);
    const label = item.cpvdescricao?.trim();
    if (label) cpvLabels.push(label);
  }
  const places = Array.isArray(raw.localExecucao)
    ? raw.localExecucao.map((item) => String(item)).filter(Boolean)
    : [];
  const announcement = raw.nAnuncio?.trim() || null;
  const days = asNumber(raw.prazoExecucao);
  return {
    externalId,
    object: raw.objectoContrato?.trim() || null,
    procedureType: raw.tipoprocedimento?.trim() || null,
    contractTypes: mapContractTypes(raw.tipoContrato),
    cpvCodes,
    cpvLabels,
    authorityName: authority.name,
    authorityNif: authority.nif,
    winnerNames: winners.map((item) => item.name).filter(Boolean).join("; ") || null,
    winnerNifs: winners.map((item) => item.nif).filter((nif): nif is string => Boolean(nif)),
    winners,
    price: asNumber(raw.precoContratual),
    basePrice: asNumber(raw.precoBaseProcedimento),
    signingDate: asDate(raw.dataCelebracaoContrato),
    publicationDate: asDate(raw.dataPublicacao),
    executionDays: days === null ? null : Math.round(days),
    executionPlace: places.join("; ") || null,
    announcementNumber: announcement,
    sourceUrl: `https://www.base.gov.pt/Base4/pt/detalhe/?type=contratos&id=${encodeURIComponent(externalId)}`,
  };
}
