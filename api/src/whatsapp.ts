export const WHATSAPP_API_VERSION_DEFAULT = "v21.0";

export type WhatsAppConfig = {
  configured: boolean;
  missing: string[];
  token: string;
  phoneNumberId: string;
  version: string;
  templateName: string | null;
};

export function whatsAppConfig(env: NodeJS.ProcessEnv = process.env): WhatsAppConfig {
  const token = env.WHATSAPP_ACCESS_TOKEN?.trim() ?? "";
  const phoneNumberId = env.WHATSAPP_PHONE_NUMBER_ID?.trim() ?? "";
  const version = env.WHATSAPP_API_VERSION?.trim() || WHATSAPP_API_VERSION_DEFAULT;
  const templateName = env.WHATSAPP_TEMPLATE_NAME?.trim() || null;
  const missing: string[] = [];
  if (!token) missing.push("WHATSAPP_ACCESS_TOKEN");
  if (!phoneNumberId) missing.push("WHATSAPP_PHONE_NUMBER_ID");
  return {
    configured: missing.length === 0,
    missing,
    token,
    phoneNumberId,
    version,
    templateName,
  };
}

export function whatsAppNotConfiguredMessage(missing: string[]) {
  const names = missing.length > 0 ? missing.join(" e ") : "WHATSAPP_ACCESS_TOKEN e WHATSAPP_PHONE_NUMBER_ID";
  return `O WhatsApp ainda não está configurado. Defina ${names} no ficheiro .env e volte a arrancar a API.`;
}

export const E164 = /^\+[1-9]\d{7,14}$/;

export function normalizeE164(value: string) {
  const compact = value.trim().replace(/[\s()-]/g, "");
  return compact.startsWith("00") ? `+${compact.slice(2)}` : compact;
}

export function whatsAppRecipient(e164: string) {
  return e164.replace(/^\+/, "");
}

export function whatsAppPayload(to: string, body: string, templateName: string | null) {
  if (!templateName) {
    return {
      messaging_product: "whatsapp",
      to,
      type: "text",
      text: { body },
    };
  }
  return {
    messaging_product: "whatsapp",
    to,
    type: "template",
    template: {
      name: templateName,
      language: { code: "pt_PT" },
      components: [
        {
          type: "body",
          parameters: [{ type: "text", text: body.slice(0, 900) }],
        },
      ],
    },
  };
}

export async function sendWhatsAppMessage(
  phoneE164: string,
  body: string,
  env: NodeJS.ProcessEnv = process.env,
  fetchImpl: typeof fetch = fetch,
) {
  const config = whatsAppConfig(env);
  if (!config.configured) {
    return { ok: false as const, configured: false as const, message: whatsAppNotConfiguredMessage(config.missing) };
  }
  const to = whatsAppRecipient(phoneE164);
  const response = await fetchImpl(
    `https://graph.facebook.com/${config.version}/${config.phoneNumberId}/messages`,
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${config.token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(whatsAppPayload(to, body, config.templateName)),
    },
  );
  if (!response.ok) {
    const detail = await response.text();
    return {
      ok: false as const,
      configured: true as const,
      message: `A Meta recusou a mensagem (${response.status}).`,
      detail: detail.slice(0, 500),
    };
  }
  return { ok: true as const, configured: true as const, message: "Mensagem enviada." };
}
