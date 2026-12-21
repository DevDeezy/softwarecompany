export type AlertRuleMatch = {
  keywords: string;
  cpvPrefixes: string[];
  minValue: number | null;
  maxValue: number | null;
};

export type TenderMatch = {
  title: string;
  object: string | null;
  cpvCodes: string[];
  estimatedValue: number | null;
};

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
