export type AlertRuleMatch = {
  keywords: string;
  cpvPrefixes: string[];
  minValue: number | null;
  maxValue: number | null;
  location?: string | null;
  contractType?: string | null;
  procedure?: string | null;
  tenderStatus?: string | null;
  deadlineTo?: string | null;
  alvaraCategory?: string | null;
};

export type TenderMatch = {
  title: string;
  object: string | null;
  cpvCodes: string[];
  estimatedValue: number | null;
  authorityName?: string | null;
  district?: string | null;
  municipality?: string | null;
  contractTypes?: string[];
  procedure?: string | null;
  deadline?: string | null;
  alvaraIds?: string[];
};

function fold(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-PT");
}

export function tenderMatchesRule(tender: TenderMatch, rule: AlertRuleMatch) {
  const keywords = rule.keywords
    .split(/[,;\n]/)
    .map((item) => item.trim().toLocaleLowerCase("pt-PT"))
    .filter(Boolean);
  if (keywords.length > 0) {
    const haystack = `${tender.title} ${tender.object ?? ""}`.toLocaleLowerCase("pt-PT");
    if (!keywords.some((keyword) => haystack.includes(keyword))) return false;
  }
  const prefixes = rule.cpvPrefixes.map((item) => item.replace(/\D/g, "")).filter((item) => item.length >= 2);
  if (prefixes.length > 0) {
    const codes = tender.cpvCodes.map((code) => code.replace(/\D/g, ""));
    if (!codes.some((code) => prefixes.some((prefix) => code.startsWith(prefix)))) return false;
  }
  if (rule.minValue != null && rule.minValue > 0) {
    if (tender.estimatedValue == null || tender.estimatedValue < rule.minValue) return false;
  }
  if (rule.maxValue != null) {
    if (tender.estimatedValue == null || tender.estimatedValue > rule.maxValue) return false;
  }
  const location = rule.location?.trim();
  if (location) {
    const haystack = fold([tender.authorityName, tender.district, tender.municipality, tender.title, tender.object].filter(Boolean).join(" "));
    if (!haystack.includes(fold(location))) return false;
  }
  if (rule.contractType && !(tender.contractTypes ?? []).includes(rule.contractType)) return false;
  if (rule.procedure && tender.procedure !== rule.procedure) return false;
  if (rule.deadlineTo && (!tender.deadline || tender.deadline > rule.deadlineTo)) return false;
  if (rule.tenderStatus === "open" && tender.deadline && tender.deadline < new Date().toISOString().slice(0, 10)) return false;
  if (rule.tenderStatus === "closed" && (!tender.deadline || tender.deadline >= new Date().toISOString().slice(0, 10))) return false;
  if (rule.alvaraCategory) {
    const ids = tender.alvaraIds ?? [];
    if (!ids.some((id) => id === rule.alvaraCategory || id.startsWith(`${rule.alvaraCategory}.`) || rule.alvaraCategory!.startsWith(`${id}.`))) {
      return false;
    }
  }
  return true;
}

export function formatAlertMessage(input: {
  title: string;
  entity: string | null;
  price: number | null;
  deadline: string | null;
  link: string;
}) {
  const price = input.price == null
    ? "não indicado"
    : new Intl.NumberFormat("pt-PT", { style: "currency", currency: "EUR" }).format(input.price);
  return [
    "Pórtico — novo concurso",
    input.title,
    `Entidade: ${input.entity || "não indicada"}`,
    `Preço base: ${price}`,
    `Prazo: ${input.deadline || "não indicado"}`,
    input.link,
  ].join("\n");
}
