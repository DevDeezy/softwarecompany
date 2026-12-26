const UUID_PREFIX = /^[0-9a-f]{8}-[0-9a-f]{4}-/i;

export type TenderReferenceSource = {
  announcementNumber?: string | null;
  announcement_number?: string | null;
  reference?: string | null;
  drNumber?: string | null;
  procedureCode?: string | null;
  procedure_code?: string | null;
  externalId?: string | null;
  external_id?: string | null;
  title?: string | null;
};

export function isInternalTenderId(value: string | null | undefined) {
  return Boolean(value && UUID_PREFIX.test(value.trim()));
}

function clean(value: string | null | undefined) {
  const text = value?.trim() ?? "";
  return text && !isInternalTenderId(text) ? text : "";
}

export function getPublicTenderReference(tender: TenderReferenceSource) {
  const announcement = clean(tender.announcementNumber ?? tender.announcement_number ?? tender.reference);
  if (announcement) return `anúncio n.º ${announcement}`;
  const dr = clean(tender.drNumber);
  if (dr) return `DR ${dr}`;
  const procedure = clean(tender.procedureCode ?? tender.procedure_code);
  if (procedure) return procedure;
  const external = clean(tender.externalId ?? tender.external_id);
  if (external) return external;
  const title = tender.title?.trim();
  return title ? `«${title}»` : "procedimento sem referência pública";
}

const UUID_ANY = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;

export function replaceInternalTenderId(text: string, tenderId: string | null | undefined, publicReference: string) {
  if (!text || !publicReference) return text;
  let next = text;
  if (tenderId && isInternalTenderId(tenderId)) next = next.split(tenderId).join(publicReference);
  return next.replace(new RegExp(`(procedimento\\s+)${UUID_ANY.source}`, "gi"), `$1${publicReference}`);
}

export function drNumberFromExtra(extra: unknown) {
  if (!extra || typeof extra !== "object") return "";
  const record = extra as Record<string, unknown>;
  for (const key of ["numDR", "drNumber", "nDR", "diario"]) {
    const value = record[key];
    if (typeof value === "string" && value.trim() && !isInternalTenderId(value)) return value.trim();
    if (typeof value === "number") return String(value);
  }
  return "";
}
