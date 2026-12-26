export const VAULT_TYPES = [
  "financas",
  "seguranca-social",
  "registo-criminal",
  "alvara-impic",
  "seguro",
  "outro",
] as const;

export type VaultType = (typeof VAULT_TYPES)[number];

export const VAULT_TYPE_LABEL: Record<VaultType, string> = {
  financas: "Certidão Finanças",
  "seguranca-social": "Segurança Social",
  "registo-criminal": "Registo Criminal",
  "alvara-impic": "Alvará IMPIC",
  seguro: "Seguro",
  outro: "Outro",
};

export const VAULT_TYPE_GROUP: Record<VaultType, "alvara" | "seguros" | "fiscal" | "qualidade" | "seguranca" | "outro"> = {
  financas: "fiscal",
  "seguranca-social": "fiscal",
  "registo-criminal": "seguranca",
  "alvara-impic": "alvara",
  seguro: "seguros",
  outro: "outro",
};

export type VaultValidity = "valido" | "a-expirar" | "expirado";

export const VAULT_VALIDITY_LABEL: Record<VaultValidity, string> = {
  valido: "Válido",
  "a-expirar": "A expirar em breve",
  expirado: "Expirado",
};

export function dayCount(value: unknown, today = new Date().toISOString().slice(0, 10)) {
  if (!value) return null;
  const text = String(value).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const end = Date.parse(`${text}T00:00:00Z`);
  const start = Date.parse(`${today}T00:00:00Z`);
  return Math.round((end - start) / 86_400_000);
}

export function vaultValidity(
  document: { expiresAt: string | null; indefinite?: boolean },
  today?: string,
): VaultValidity {
  if (document.indefinite || !document.expiresAt) return "valido";
  const days = dayCount(document.expiresAt, today);
  if (days == null) return "valido";
  if (days < 0) return "expirado";
  if (days <= 30) return "a-expirar";
  return "valido";
}

export function isVaultType(value: string): value is VaultType {
  return (VAULT_TYPES as readonly string[]).includes(value);
}
