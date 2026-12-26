import nodemailer from "nodemailer";

export function isEmailConfigured(env: NodeJS.ProcessEnv = process.env) {
  return Boolean(env.RESEND_API_KEY?.trim() || env.SMTP_HOST?.trim());
}

function fromAddress(env: NodeJS.ProcessEnv) {
  return env.SMTP_FROM?.trim() || env.SMTP_USER?.trim() || "noreply@localhost";
}

export async function sendMail(
  message: { to: string; subject: string; text: string; html: string },
  env: NodeJS.ProcessEnv = process.env,
) {
  if (!isEmailConfigured(env)) throw new Error("Email não configurado.");
  if (env.RESEND_API_KEY?.trim()) {
    const response = await fetch("https://api.resend.com/emails", {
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
    if (!response.ok) throw new Error(`Resend HTTP ${response.status}`);
    return;
  }
  const port = Number(env.SMTP_PORT || 587);
  const secureRaw = env.SMTP_SECURE?.trim().toLowerCase();
  const transporter = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port,
    secure: secureRaw ? secureRaw === "true" || secureRaw === "1" : port === 465,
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

export function frontendUrl() {
  return (process.env.FRONTEND_URL?.trim() || process.env.PUBLIC_APP_URL?.trim() || "https://www.diogomendes.me/softwarecompany/platform").replace(/\/$/, "");
}
