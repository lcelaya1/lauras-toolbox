import type { Address, MailAccount, ThreadMeta, ThreadSummary } from "./common";

// What the "Correos" page shows of one mailbox. Plain rules, no AI: nothing leaves the Toolbox.

export interface WaitingMail {
  id: string; account: string; from: string; subject: string; snippet: string; at: string; link: string; score: number;
}
export interface Sender { id: string; account: string; name: string; subject: string; count: number; link: string }
export interface Inbox { account: string; unread: number; waiting: WaitingMail[]; clean: Sender[]; partial: boolean }

export const FIRST_FROM = 6; // score from which a mail goes to "Contesta primero"

// Words that ask for something, in Spanish, Catalan and English. Links are left out: they carry "?" too.
const ASKS = /\?|\b(puedes|podr[ií]as|pod[eé]is|podr[ií]ais|necesit\w+|confirm(a|as|ar|arme|arnos|es|emos)|me dices|nos dices|dime|decidme|av[ií]same|env[ií]a(me|nos)|p[aá]sa(me|nos)|urgente|pots|podries|necessit\w+|can you|could you|please|let me know)\b/i;
export const asks = (text: string) => ASKS.test(text);

/** The preview without links, tracking marks or the message it answers. */
export const preview = (snippet: string) => snippet
  .replace(/(^|\s)(El|On|Le|Em)\s[^:]{3,40}:\d\d[^:]{0,120}(escribi[oó]|wrote|a écrit|va escriure|escreveu):.*$/i, "")
  .replace(/https?:\S+|%\w+%/g, " ").replace(/\s+/g, " ").trim();

// Addresses of a service rather than a person: they wait below the rest.
const SERVICE = /^(automated|auto|order|pedidos?|shipment|shipping|env[ií]os?|entregas?|tracking|confirma\w*|store|promo\w*|billing|services?|support|soporte|info|hola|hello|hi|contact\w*|reserva\w*|bookings?|recep\w+|marketing|news|team|comunicaci\w+|security|seguridad|accounts?|updates?|customers?|clientes?|atenci\w+|welcome|express|mail\w*|email|sales|ventas|admin|facturaci\w+)([._+-].*)?@/i;

/** A service or a company that signs with its own domain ("Amazon.es" or "Ahrefs Site Explorer"). */
export function isCompany({ name, email }: Address): boolean {
  const flat = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  const domain = (email.split("@")[1] ?? "").split(".").slice(-2);
  const brand = flat(domain[0] ?? "");
  return SERVICE.test(email) || (!!name && [flat(domain.join("")), brand].includes(flat(name)))
    || (brand.length >= 4 && flat(name.trim().split(/\s+/)[0]) === brand);
}

/**
 * How much a mail needs Laura's answer. All of them are from a person who wrote last.
 * 3 for asking something, 2 when addressed to the account, and 1 each when the account had already
 * written in the thread and for a programme's mailbox. A few days waiting adds a bit; over two weeks, it's old.
 * A company that the account never wrote to goes last.
 */
export function importance(a: MailAccount, t: ThreadMeta, s: ThreadSummary, now = Date.now()): number {
  const last = t.messages.filter((m) => !m.isDraft).at(-1)!;
  const days = (now - Date.parse(s.last_message_at)) / 86_400_000;
  return (asks(`${last.subject} ${preview(s.snippet)}`) ? 3 : 0)
    + (last.to.some((x) => x.email === a.email) ? 2 : 0)
    + (t.messages.some((m) => m.fromAccount && !m.isDraft) ? 1 : 0)
    + (a.program ? 1 : 0)
    + (days > 14 ? -1 : days >= 2 ? 0.5 : 0)
    - (isCompany(last.from) && !t.messages.some((m) => m.fromAccount) ? 4 : 0);
}

const INVITE = /^(re: )?(invitaci[oó]n|invitation|evento|updated invitation|cancel|acept|accepted|rechaz|declin|provisional|tentative)/i;
export const isInvite = (t: ThreadMeta) => INVITE.test(t.messages.at(-1)?.subject.trim() ?? "");

const search = (account: string, q: string) =>
  `https://mail.google.com/mail/?authuser=${encodeURIComponent(account)}#search/${encodeURIComponent(q)}`;

/** Automatic mail and promotions not opened yet, by sender, the most frequent first. */
export function bySender(account: string, automatic: ThreadMeta[], invites: ThreadMeta[]): Sender[] {
  const senders = new Map<string, Sender>();
  const seen = new Set<string>();
  const add = (t: ThreadMeta, key: string, name: string, q: string) => {
    if (seen.has(t.threadId)) return;
    seen.add(t.threadId);
    const s = senders.get(key);
    if (s) s.count++;
    else senders.set(key, { id: `${account}:${key}`, account, name, subject: t.messages.at(-1)!.subject || "(sin asunto)", count: 1, link: search(account, q) });
  };
  for (const t of invites) add(t, "calendar", "Calendario", "in:inbox is:unread filename:ics");
  for (const t of automatic) {
    const { name, email } = t.messages.at(-1)!.from;
    if (email) add(t, email, name || email, `in:inbox is:unread from:${email}`);
  }
  return [...senders.values()].sort((a, b) => b.count - a.count);
}
