import {
  inferAlvara,
  isConstructionRelevant,
  mapContractTypes,
  mapProcedure,
  omitEmpty,
  parsePrice,
  type MappedTender,
} from "./mapper.js";

export const DR_HTML_RSS = "https://files.diariodarepublica.pt/rss/serie2&parte=l-html.xml";
export const DR_PDF_RSS = "https://files.diariodarepublica.pt/rss/serie2&parte=l.xml";
export const DR_ORIGIN = "https://diariodarepublica.pt";

export type DrRssItem = {
  announcementNumber: string;
  publicationDate: string | null;
  diaryNumber: string | null;
  title: string;
  summary: string;
  pageUrl: string | null;
  pdfUrl: string | null;
};

export type DrListItem = {
  title: string;
  issuer: string;
  summary: string;
  contractPublicId: string;
  announcementNumber: string;
  linkSitemap: string;
  alteration: boolean;
};

export type DrDetail = {
  Id?: string;
  Titulo?: string;
  Numero?: string;
  Sumario?: string;
  Texto?: string;
  DataPublicacao?: string;
  Emissor?: string;
  Serie?: string;
  URL_PDF?: string;
  TipoConteudo?: string;
  LinkSitemap?: string;
  Publicacao?: string;
};

function decodeXml(value: string) {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

function tag(block: string, name: string) {
  const match = block.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, "i"));
  return match ? decodeXml(match[1]) : "";
}

export function parseDrRss(xml: string): DrRssItem[] {
  const items: DrRssItem[] = [];
  for (const block of xml.match(/<item>[\s\S]*?<\/item>/gi) ?? []) {
    const title = tag(block, "title");
    const link = tag(block, "link");
    const number = title.match(/n\.º\s*(\d+\/\d{4})/i)?.[1];
    if (!number) continue;
    const publicationDate = title.match(/de\s+(\d{4}-\d{2}-\d{2})/)?.[1] ?? null;
    const diaryNumber = title.match(/Diário da República n\.º\s*(\d+\/\d{4})/i)?.[1] ?? null;
    const pageUrl = link.includes("diariodarepublica.pt") ? link : null;
    const pdfUrl = link.includes(".pdf") ? link : null;
    items.push({
      announcementNumber: number,
      publicationDate,
      diaryNumber,
      title,
      summary: tag(block, "description"),
      pageUrl,
      pdfUrl,
    });
  }
  return items;
}

export function mergeRssFeeds(htmlItems: DrRssItem[], pdfItems: DrRssItem[]) {
  const pdfByNumber = new Map(pdfItems.map((item) => [item.announcementNumber, item.pdfUrl]));
  return htmlItems.map((item) => ({
    ...item,
    pdfUrl: item.pdfUrl ?? pdfByNumber.get(item.announcementNumber) ?? null,
  }));
}

export function parseDrListItem(raw: Record<string, unknown>): DrListItem | null {
  const announcementNumber = String(raw.Numero ?? "").trim();
  const contractPublicId = String(raw.ContratoPublicoId ?? "").trim();
  const linkSitemap = String(raw.LinkSitemap ?? "").trim();
  if (!announcementNumber || !contractPublicId || contractPublicId === "0") return null;
  return {
    title: String(raw.Titulo ?? "").trim(),
    issuer: String(raw.Emissor ?? "").trim(),
    summary: String(raw.Sumario ?? "").trim(),
    contractPublicId,
    announcementNumber,
    linkSitemap,
    alteration: Boolean(raw.ContratoPublicoIsAnuncioAlteracao),
  };
}

export type DrField = { label: string; value: string };
export type DrSection = { title: string; fields: DrField[] };

function sentenceCase(value: string) {
  const lower = value.trim().replace(/\s+/g, " ").toLocaleLowerCase("pt-PT");
  return lower ? lower.charAt(0).toLocaleUpperCase("pt-PT") + lower.slice(1) : "";
}

/** Every labelled line of a Diário da República announcement, grouped by heading. */
export function parseDrSections(text: string): DrSection[] {
  const sections: DrSection[] = [];
  let current: DrSection = { title: "Anúncio", fields: [] };
  let last: DrField | null = null;
  const push = () => {
    if (current.fields.length) sections.push(current);
  };
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || /^\d+$/.test(line)) continue;
    const heading = line.match(/^\d+\s*-\s+(.+)$/);
    if (heading) {
      push();
      current = { title: sentenceCase(heading[1] ?? ""), fields: [] };
      last = null;
      continue;
    }
    const pair = line.match(/^([^:]{2,140}):\s*(.*)$/);
    if (pair && !/^https?:/i.test(pair[1] ?? "")) {
      const value = (pair[2] ?? "").trim();
      if (!value) {
        last = null;
        continue;
      }
      last = { label: (pair[1] ?? "").trim(), value };
      current.fields.push(last);
      continue;
    }
    if (last) last.value = `${last.value} ${line}`.replace(/\s+/g, " ").trim();
  }
  push();
  return sections;
}

function field(text: string, label: string) {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = text.match(new RegExp(`${escaped}:\\s*(.+)`, "i"));
  return match?.[1]?.trim() || null;
}

function isoFromPt(value: string | null) {
  if (!value) return null;
  const iso = value.match(/(\d{4}-\d{2}-\d{2})/);
  if (iso) return iso[1];
  const pt = value.match(/(\d{2})-(\d{2})-(\d{4})/);
  if (pt) return `${pt[3]}-${pt[2]}-${pt[1]}`;
  return null;
}

export function parseDrText(text: string) {
  const cpvs: { code: string; label: string }[] = [];
  const seen = new Set<string>();
  for (const match of text.matchAll(/Vocabulário Principal:\s*(\d{8}(?:-\d)?)\s*(?:-\s*([^\n]+))?/gi)) {
    const code = match[1];
    if (seen.has(code)) continue;
    seen.add(code);
    cpvs.push({ code, label: (match[2] ?? "").trim() });
  }
  const deadlineRaw = field(text, "Prazo para apresentação das propostas");
  const executionRaw = field(text, "Prazo de execução do contrato");
  const original = text.match(/An[uú]ncio de procedimento n\.º\s*(\d+\/\d{4})/i)?.[1] ?? null;
  const criterion = field(text, "Nome") && /crit[eé]rio de adjudica/i.test(text)
    ? field(text, "Nome")
    : null;
  return {
    authorityName: field(text, "Designação da entidade adjudicante"),
    authorityNif: field(text, "NIPC"),
    district: field(text, "Distrito"),
    municipality: field(text, "Concelho"),
    nuts: field(text, "NUT III"),
    title: field(text, "Designação do contrato"),
    object: field(text, "Descrição"),
    procedureLabel: field(text, "Tipo de Procedimento") ?? field(text, "Modelo de Anúncio"),
    contractType: field(text, "Tipo de Contrato Principal") ?? field(text, "Tipo de Contrato"),
    basePrice: parsePrice((field(text, "Valor do preço base do procedimento") ?? field(text, "Preço base s/IVA") ?? "").replace(/\s*EUR$/i, "")),
    deadline: isoFromPt(deadlineRaw),
    deadlineTime: deadlineRaw?.match(/(\d{2}:\d{2})/)?.[1] ?? null,
    executionMonths: executionMonths(executionRaw),
    awardCriterion: criterion,
    platform: field(text, "Plataforma eletrónica utilizada pela entidade adjudicante"),
    piecesUrl: field(text, "Link para acesso às peças do concurso (URL)"),
    originalAnnouncement: original && /altera[cç][aã]o|retifica/i.test(text) ? original : null,
    cpvs,
  };
}

function executionMonths(value: string | null) {
  if (!value) return null;
  const months = value.match(/(\d+)\s*MESES/i);
  if (months) return Number(months[1]);
  const days = value.match(/(\d+)\s*DIAS/i);
  if (days) return Math.max(1, Math.round(Number(days[1]) / 30));
  return null;
}

export function drePageUrl(linkSitemap: string | null | undefined) {
  if (!linkSitemap) return null;
  if (linkSitemap.startsWith("http")) return linkSitemap;
  return `${DR_ORIGIN}${linkSitemap.startsWith("/") ? "" : "/"}${linkSitemap}`;
}

export function mapDrAnnouncement(input: {
  detail: DrDetail;
  list?: DrListItem | null;
  rss?: DrRssItem | null;
}): MappedTender | null {
  const detail = input.detail;
  const text = detail.Texto ?? "";
  const parsed = parseDrText(text);
  const announcementNumber = (detail.Numero || input.list?.announcementNumber || input.rss?.announcementNumber || "").trim();
  const externalId = String(detail.Id || input.list?.contractPublicId || "").trim();
  if (!announcementNumber || !externalId) return null;
  const cpvCodes = parsed.cpvs.map((item) => item.code);
  const publication = isoFromPt(detail.DataPublicacao ?? null) ?? input.rss?.publicationDate ?? null;
  const pageUrl = drePageUrl(detail.LinkSitemap) ?? input.rss?.pageUrl ?? null;
  const pdfUrl = detail.URL_PDF?.trim() || input.rss?.pdfUrl || null;
  const title = (parsed.title || detail.Sumario || input.list?.summary || input.rss?.summary || announcementNumber).trim();
  const heading = `${detail.Titulo ?? ""} ${input.list?.title ?? ""}`;
  const alteration = Boolean(input.list?.alteration) || /altera[cç][aã]o|retifica/i.test(`${heading} ${text.slice(0, 240)}`);
  return {
    externalId,
    title,
    object: parsed.object || detail.Sumario?.trim() || input.list?.summary || null,
    authorityName: parsed.authorityName || detail.Emissor?.trim() || input.list?.issuer || null,
    authorityNif: parsed.authorityNif,
    procedureType: mapProcedure(parsed.procedureLabel ?? undefined),
    procedureLabel: parsed.procedureLabel,
    actType: alteration ? "Alteração ao anúncio" : "Anúncio de procedimento",
    contractTypes: mapContractTypes(parsed.contractType ? [parsed.contractType] : []),
    cpvCodes,
    cpvLabels: parsed.cpvs.map((item) => item.label).filter(Boolean),
    estimatedValue: parsed.basePrice,
    publicationDate: publication,
    deadline: parsed.deadline,
    sourceUrl: pageUrl,
    piecesUrl: parsed.piecesUrl,
    announcementNumber,
    constructionRelevant: isConstructionRelevant(cpvCodes),
    lots: [],
    requiredDocuments: parsed.piecesUrl ? [parsed.piecesUrl] : [],
    alvara: inferAlvara(cpvCodes),
    extra: omitEmpty({
      dreUrl: pageUrl,
      pdfUrl,
      diary: detail.Publicacao ?? null,
      dreNumber: detail.Publicacao?.match(/n\.º\s*(\d+\/\d{4})/i)?.[1] ?? null,
      dreSeries: detail.Serie ?? "II",
      deadlineTime: parsed.deadlineTime,
      district: parsed.district,
      municipality: parsed.municipality,
      nuts: parsed.nuts,
      executionMonths: parsed.executionMonths,
      awardCriterion: parsed.awardCriterion,
      platform: parsed.platform,
      originalAnnouncement: parsed.originalAnnouncement,
      alteration: alteration ? true : null,
      drSections: parseDrSections(text),
    }),
  };
}

export function baseAnnouncementUrl(id: string) {
  return `https://www.base.gov.pt/Base4/pt/detalhe/?type=anuncios&id=${encodeURIComponent(id)}`;
}

export function numericBaseId(value: string | null | undefined) {
  const text = String(value ?? "").trim();
  return /^\d+$/.test(text) ? text : null;
}
