import { parsePrice } from "./mapper.js";
import type { RawAnuncio } from "./mapper.js";
import type { RawContract } from "./contracts-map.js";

export type PortalParty = { nif?: string; description?: string; id?: number };

function isoDate(value: unknown) {
  const text = String(value ?? "").trim();
  const match = text.match(/^(\d{2})-(\d{2})-(\d{4})$/);
  if (match) return `${match[3]}-${match[2]}-${match[1]}`;
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return text.slice(0, 10);
  return null;
}

function money(value: unknown) {
  if (typeof value === "number") return value;
  const text = String(value ?? "").replace(/[€\s]/g, "").trim();
  return parsePrice(text);
}

function days(value: unknown) {
  const match = String(value ?? "").match(/(\d+)/);
  return match ? Number(match[1]) : null;
}

function cpvPieces(value: unknown) {
  const text = String(value ?? "").trim();
  if (!text) return [] as { code: string; label: string }[];
  const parts = text.split(/;\s*/);
  return parts.flatMap((part) => {
    const match = part.match(/^(\d{8}(?:-\d)?)\s*(?:,|-)?\s*(.*)$/);
    if (!match) return [];
    return [{ code: match[1], label: (match[2] ?? "").trim() }];
  });
}

export function portalAnuncioToRaw(
  detail: Record<string, unknown> | null,
  list?: Record<string, unknown>,
): RawAnuncio {
  const source = detail ?? {};
  const entity = Array.isArray(source.contractingEntities)
    ? (source.contractingEntities[0] as PortalParty | undefined)
    : list?.contractingEntity
      ? { description: String(list.contractingEntity) }
      : undefined;
  const cpvs = cpvPieces(source.cpvs);
  const designation = cpvs[0]?.label || String(source.cpvsDesignation ?? "");
  const published = isoDate(source.drPublicationDate ?? list?.drPublicationDate);
  const deadline = isoDate(list?.proposalDeadline) ?? isoDate(source.proposalDeadline);
  const prazo = days(source.proposalDeadline);
  return {
    IDAnuncio: (source.id ?? list?.id) as string | number,
    nAnuncio: String(source.announcementNumber ?? "").trim() || undefined,
    descricaoAnuncio: String(source.contractDesignation ?? list?.contractDesignation ?? ""),
    designacaoEntidade: entity?.description,
    nifEntidade: entity?.nif,
    dataPublicacao: published ?? undefined,
    DataLimitePropostas: deadline ?? undefined,
    PrazoPropostas: deadline ? null : prazo,
    PrecoBase: money(source.basePrice ?? list?.basePrice),
    tiposContrato: source.contractType ? [String(source.contractType)] : [],
    CPVs: cpvs.map((item) => (designation && !item.label ? `${item.code} - ${designation}` : item.label ? `${item.code} - ${item.label}` : item.code)),
    modeloAnuncio: String(source.modelType ?? list?.contractingProcedureType ?? ""),
    tipoActo: String(source.type ?? list?.type ?? ""),
    url: String(source.reference ?? ""),
    PecasProcedimento: String(source.contractingProcedureUrl ?? ""),
    numDR: source.dreNumber != null ? String(source.dreNumber) : undefined,
    serie: source.dreSeries != null ? String(source.dreSeries) : undefined,
    Ano: published ? Number(published.slice(0, 4)) : undefined,
    CriterAmbient: source.ambientCriteria ? "Sim" : undefined,
  };
}

function asParties(value: unknown): PortalParty[] {
  if (Array.isArray(value)) return value as PortalParty[];
  if (typeof value === "string" && value.trim()) return [{ description: value.trim() }];
  return [];
}

export function portalContractToRaw(
  detail: Record<string, unknown> | null,
  list?: Record<string, unknown>,
): RawContract {
  const source = detail ?? {};
  const authorities = asParties(source.contracting ?? list?.contracting);
  const winners = asParties(source.contracted ?? list?.contracted);
  const cpvCodes = cpvPieces(source.cpvs);
  const label = String(source.cpvsDesignation ?? cpvCodes[0]?.label ?? "");
  const types = String(source.contractTypes ?? "")
    .split(/[;,]/)
    .map((item) => item.trim())
    .filter(Boolean);
  const announcement = Number(source.announcementId);
  return {
    idcontrato: (source.id ?? list?.id) as string | number,
    nAnuncio: Number.isFinite(announcement) && announcement > 0 ? String(announcement) : "",
    tipoContrato: types,
    tipoprocedimento: String(source.contractingProcedureType ?? list?.contractingProcedureType ?? ""),
    objectoContrato: String(source.objectBriefDescription ?? source.description ?? list?.objectBriefDescription ?? ""),
    adjudicante: authorities.map((item) => ({
      nifEntContrato: item.nif,
      descEntContrato: item.description,
    })),
    adjudicatarios: winners.map((item) => ({
      nifEntContrato: item.nif,
      descEntContrato: item.description,
    })),
    dataPublicacao: isoDate(source.publicationDate ?? list?.publicationDate) ?? undefined,
    dataCelebracaoContrato: isoDate(source.signingDate ?? list?.signingDate) ?? undefined,
    precoContratual: money(source.initialContractualPrice ?? list?.initialContractualPrice),
    precoBaseProcedimento: money(source.estimatedBasePrice),
    CPV: cpvCodes.map((item) => ({ cpvID: item.code, cpvdescricao: label || item.label })),
    prazoExecucao: days(source.executionDeadline),
    localExecucao: source.executionPlace ? [String(source.executionPlace)] : [],
  };
}
