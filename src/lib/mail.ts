import nodemailer from "nodemailer";
import { publicAppUrl } from "./public-url.js";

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
  return publicAppUrl();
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
  const page = `${appUrl()}/login/repor`;
  await deliver({
    to: input.to,
    subject: "Código para a tua palavra-passe",
    text: [
      `Olá ${input.name},`,
      "",
      "Usa este código para escolheres uma palavra-passe nova.",
      "",
      input.code,
      "",
      "Vale 10 minutos e só pode ser usado uma vez.",
      "",
      page,
      "",
      "Se não pediste este código, ignora o email.",
    ].join("\n"),
    html: [
      paragraph(`Olá ${escapeHtml(input.name)},`),
      paragraph("Usa este código para escolheres uma palavra-passe nova."),
      codeBlock(input.code),
      paragraph("Vale 10 minutos e só pode ser usado uma vez."),
      paragraph(`<a href="${escapeHtml(page)}">Escolher a palavra-passe</a>`),
      paragraph("Se não pediste este código, ignora o email."),
    ].join(""),
  });
}

export async function sendInviteEmail(input: { to: string; name: string; restaurant: string; role: string; code: string }) {
  const page = `${appUrl()}/login/repor?email=${encodeURIComponent(input.to)}`;
  const place = input.role === "cozinha" ? "para a cozinha" : "para tratar do estabelecimento";
  await deliver({
    to: input.to,
    subject: oneLine(`Convite de ${input.restaurant}`),
    text: [
      `Olá ${input.name},`,
      "",
      `${input.restaurant} convidou-te ${place}.`,
      "",
      "Cria a palavra-passe com este código. Vale 24 horas e só pode ser usado uma vez.",
      "",
      input.code,
      "",
      page,
    ].join("\n"),
    html: [
      paragraph(`Olá ${escapeHtml(input.name)},`),
      paragraph(`${escapeHtml(input.restaurant)} convidou-te ${place}.`),
      paragraph("Cria a palavra-passe com este código. Vale 24 horas e só pode ser usado uma vez."),
      codeBlock(input.code),
      paragraph(`<a href="${escapeHtml(page)}">Criar a palavra-passe</a>`),
    ].join(""),
  });
}

export async function sendRestaurantLinkedEmail(input: { to: string; name: string; restaurant: string }) {
  const page = `${appUrl()}/login`;
  await deliver({
    to: input.to,
    subject: oneLine(`Já podes entrar em ${input.restaurant}`),
    text: [
      `Olá ${input.name},`,
      "",
      `Já podes tratar de ${input.restaurant}. Entra com a palavra-passe que já usas.`,
      "",
      page,
    ].join("\n"),
    html: [
      paragraph(`Olá ${escapeHtml(input.name)},`),
      paragraph(`Já podes tratar de ${escapeHtml(input.restaurant)}. Entra com a palavra-passe que já usas.`),
      paragraph(`<a href="${escapeHtml(page)}">Entrar</a>`),
    ].join(""),
  });
}

function oneLine(value: string) {
  return value.replace(/[\r\n]+/g, " ").trim();
}

function paragraph(html: string) {
  return `<p style="margin:0 0 16px;font-family:Georgia,serif;font-size:16px;line-height:1.5;color:#1c1917">${html}</p>`;
}

function codeBlock(code: string) {
  return `<p style="margin:0 0 16px;font-family:ui-monospace,monospace;font-size:28px;font-weight:700;letter-spacing:0.3em;color:#1c1917">${escapeHtml(code)}</p>`;
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}