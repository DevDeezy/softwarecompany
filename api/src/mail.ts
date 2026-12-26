import nodemailer from "nodemailer";

export type MailMessage = {
  to: string;
  subject: string;
  text: string;
  html: string;
};

export type MailConfig = {
  configured: boolean;
  provider: "resend" | "smtp" | null;
};

export function frontendUrl(env: NodeJS.ProcessEnv = process.env) {
  const raw = env.FRONTEND_URL?.trim() || env.PUBLIC_APP_URL?.trim() || "https://www.diogomendes.me/softwarecompany/platform";
  return raw.replace(/\/$/, "");
}

export function mailConfig(env: NodeJS.ProcessEnv = process.env): MailConfig {
  if (env.RESEND_API_KEY?.trim()) return { configured: true, provider: "resend" };
  if (env.SMTP_HOST?.trim()) return { configured: true, provider: "smtp" };
  return { configured: false, provider: null };
}

export function isEmailConfigured(env: NodeJS.ProcessEnv = process.env) {
  return mailConfig(env).configured;
}

export function unconfiguredMailMessage() {
  return "O envio de email ainda não está configurado. Defina RESEND_API_KEY, ou SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS e SMTP_FROM no ficheiro .env, e reinicie a API. Exemplo Gmail: SMTP_HOST=smtp.gmail.com, SMTP_PORT=587, SMTP_SECURE=false, com uma palavra-passe de aplicação.";
}

function fromAddress(env: NodeJS.ProcessEnv) {
  return env.SMTP_FROM?.trim() || env.SMTP_USER?.trim() || "noreply@localhost";
}

function smtpSecure(env: NodeJS.ProcessEnv, port: number) {
  const raw = env.SMTP_SECURE?.trim().toLowerCase();
  if (!raw) return port === 465;
  return raw === "true" || raw === "1" || raw === "yes";
}

export async function sendMail(message: MailMessage, env: NodeJS.ProcessEnv = process.env, fetchImpl: typeof fetch = fetch) {
  const config = mailConfig(env);
  if (!config.configured) throw new Error(unconfiguredMailMessage());
  if (config.provider === "resend") {
    const response = await fetchImpl("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        authorization: `Bearer ${env.RESEND_API_KEY}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        from: fromAddress(env),
        to: [message.to],
        subject: message.subject,
        html: message.html,
        text: message.text,
      }),
    });
    if (!response.ok) {
      throw new Error(`Resend HTTP ${response.status}: ${(await response.text()).slice(0, 300)}`);
    }
    return;
  }
  const port = Number(env.SMTP_PORT || 587);
  const transporter = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port,
    secure: smtpSecure(env, port),
    auth: env.SMTP_USER || env.SMTP_PASS ? { user: env.SMTP_USER ?? "", pass: env.SMTP_PASS ?? "" } : undefined,
  });
  await transporter.sendMail({
    from: fromAddress(env),
    to: message.to,
    subject: message.subject,
    text: message.text,
    html: message.html,
  });
}
