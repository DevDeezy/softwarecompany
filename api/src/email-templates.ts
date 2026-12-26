import { frontendUrl } from "./mail.js";

export type TenderAlertMail = {
  title: string;
  authority: string | null;
  price: number | null;
  deadline: string | null;
  ruleName: string;
  tenderId: string;
};

export type VaultAlertMail = {
  name: string;
  docType: string;
  expiresAt: string;
  expired: boolean;
};

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function money(value: number | null) {
  if (value == null) return "Preço base por indicar";
  return new Intl.NumberFormat("pt-PT", { style: "currency", currency: "EUR" }).format(value);
}

function layout(title: string, bodyHtml: string, bodyText: string) {
  return {
    subject: title,
    html: `<!doctype html><html lang="pt"><body style="font-family:Arial,sans-serif;color:#0f172a;line-height:1.5"><h1 style="font-size:18px">${escapeHtml(title)}</h1>${bodyHtml}<p style="color:#64748b;font-size:12px">Pórtico · alertas de contratação pública</p></body></html>`,
    text: `${title}\n\n${bodyText}\n\nPórtico`,
  };
}

export function tenderAlertEmail(alert: TenderAlertMail, appUrl = frontendUrl()) {
  const link = `${appUrl}/concursos/ver/?id=${encodeURIComponent(alert.tenderId)}`;
  const subject = "Pórtico — Novos concursos que correspondem às suas regras";
  const lines = [
    alert.title,
    `Entidade: ${alert.authority || "por indicar"}`,
    `Preço base: ${money(alert.price)}`,
    `Prazo: ${alert.deadline || "por indicar"}`,
    `Regra: ${alert.ruleName}`,
    link,
  ];
  return layout(
    subject,
    `<p><strong>${escapeHtml(alert.title)}</strong></p><p>Entidade: ${escapeHtml(alert.authority || "por indicar")}<br>Preço base: ${escapeHtml(money(alert.price))}<br>Prazo: ${escapeHtml(alert.deadline || "por indicar")}<br>Regra: ${escapeHtml(alert.ruleName)}</p><p><a href="${escapeHtml(link)}">Abrir o concurso</a></p>`,
    lines.join("\n"),
  );
}

export function vaultAlertEmail(alert: VaultAlertMail, appUrl = frontendUrl()) {
  const link = `${appUrl}/cofre/`;
  const subject = alert.expired
    ? "Pórtico — Documentos do Cofre expirados"
    : "Pórtico — Documentos do Cofre a expirar";
  const state = alert.expired ? "expirado" : "a expirar";
  return layout(
    subject,
    `<p>O documento <strong>${escapeHtml(alert.name)}</strong> (${escapeHtml(alert.docType)}) está ${state}.</p><p>Validade: ${escapeHtml(alert.expiresAt)}</p><p><a href="${escapeHtml(link)}">Abrir o Cofre</a></p>`,
    [`${alert.name} (${alert.docType}) está ${state}.`, `Validade: ${alert.expiresAt}`, link].join("\n"),
  );
}

export function testAlertEmail() {
  return layout(
    "Pórtico — Email de teste de alertas",
    "<p>Este é um email de teste dos alertas do Pórtico. Se o recebeu, o envio está a funcionar.</p>",
    "Este é um email de teste dos alertas do Pórtico. Se o recebeu, o envio está a funcionar.",
  );
}
