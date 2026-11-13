import nodemailer from "nodemailer";

type OutgoingMail = { to: string; subject: string; text: string };

const testOutbox: OutgoingMail[] = [];

export function takeLastMail() {
  return testOutbox.pop() ?? null;
}

function mailConfig() {
  const host = process.env.SMTP_HOST?.trim();
  const port = Number(process.env.SMTP_PORT?.trim() || 587);
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.trim();
  const from = process.env.SMTP_FROM?.trim();

  if (!host || !user || !pass || !from) {
    throw new Error("EMAIL_NOT_CONFIGURED");
  }

  return { host, port, user, pass, from: sender(from) };
}

function sender(from: string) {
  const named = from.match(/^\s*"?([^"<]*)"?\s*<([^>]+)>\s*$/);
  if (!named) return `"QR Menu" <${from.trim()}>`;
  const name = named[1].trim().replaceAll('"', "") || "QR Menu";
  return `"${name}" <${named[2].trim()}>`;
}

export function assertMailConfigured() {
  mailConfig();
}

function appUrl() {
  return process.env.PUBLIC_APP_URL?.trim() || "http://localhost:3000";
}

async function deliver(message: { to: string; subject: string; text: string; html: string }) {
  const config = mailConfig();
  if (config.host === "test") {
    testOutbox.push({ to: message.to, subject: message.subject, text: message.text });
    return;
  }

  const transporter = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.port === 465,
    auth: {
      user: config.user,
      pass: config.pass,
    },
  });

  try {
    await transporter.sendMail({ from: config.from, ...message });
  } catch (error: unknown) {
    const failure = new Error("EMAIL_DELIVERY_FAILED");
    failure.cause = error instanceof Error ? error.message : error;
    throw failure;
  }
}

export async function sendPasswordResetEmail(input: { to: string; name: string; code: string }) {
  const code = escapeHtml(input.code);
  await deliver({
    to: input.to,
    subject: "Código para repor a password — QR Menu",
    text: [
      `Olá ${input.name},`,
      "",
      "Recebemos um pedido para repor a password da sua conta.",
      `O código é ${input.code}.`,
      "Expira em 10 minutos e só pode ser usado uma vez.",
      "",
      `Introduza o código em ${appUrl()}/login/repor.`,
      "",
      "Se não fez este pedido, ignore este email.",
    ].join("\n"),
    html: `<p>Olá ${escapeHtml(input.name)},</p><p>Recebemos um pedido para repor a password da sua conta. O código expira em 10 minutos e só pode ser usado uma vez.</p><p style="font-size:28px;font-weight:700;letter-spacing:6px">${code}</p><p>Introduza o código em ${escapeHtml(appUrl())}/login/repor.</p><p>Se não fez este pedido, ignore este email.</p>`,
  });
}

export async function sendInviteEmail(input: { to: string; name: string; restaurant: string; role: string; code: string }) {
  const code = escapeHtml(input.code);
  await deliver({
    to: input.to,
    subject: `Convite para ${input.restaurant} — QR Menu`,
    text: [
      `Olá ${input.name},`,
      "",
      `Foi criada uma conta de ${input.role} em ${input.restaurant}.`,
      "Ainda não há palavra-passe. Este código serve para a criares.",
      `O código é ${input.code}.`,
      "Expira em 24 horas e só pode ser usado uma vez.",
      "",
      `Introduz o código em ${appUrl()}/login/repor?email=${encodeURIComponent(input.to)}.`,
    ].join("\n"),
    html: `<p>Olá ${escapeHtml(input.name)},</p><p>Foi criada uma conta de ${escapeHtml(input.role)} em ${escapeHtml(input.restaurant)}. Ainda não há palavra-passe. Usa o código para a criares. Expira em 24 horas e só pode ser usado uma vez.</p><p style="font-size:28px;font-weight:700;letter-spacing:6px">${code}</p><p><a href="${escapeHtml(`${appUrl()}/login/repor?email=${encodeURIComponent(input.to)}`)}">Criar a palavra-passe</a></p>`,
  });
}

export async function sendRestaurantLinkedEmail(input: { to: string; name: string; restaurant: string }) {
  await deliver({
    to: input.to,
    subject: `Restaurante associado — ${input.restaurant}`,
    text: [
      `Olá ${input.name},`,
      "",
      `A conta ficou associada ao restaurante ${input.restaurant}.`,
      "Entre com a password que já usa.",
      "",
      appUrl(),
    ].join("\n"),
    html: `<p>Olá ${escapeHtml(input.name)},</p><p>A conta ficou associada ao restaurante ${escapeHtml(input.restaurant)}. Entre com a password que já usa.</p>`,
  });
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}