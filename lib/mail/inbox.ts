import type { MailAccount, ThreadMeta, ThreadSummary } from "./common";

// What the "Correos" page shows of one mailbox. Plain rules, no AI: nothing leaves the Toolbox.

export interface WaitingMail {
  id: string; account: string; from: string; subject: string; snippet: string; at: string; link: string; score: number;
}
export interface Sender { id: string; account: string; name: string; subject: string; count: number; link: string }
export interface Inbox { account: string; total: number; waiting: WaitingMail[]; clean: Sender[]; partial: boolean }

export const FIRST_FROM = 5; // score from which a mail goes to "Contesta primero"

/**
 * How much a mail needs Laura's answer. All of them are from a person who wrote last.
 * 2 addressed to the account; 2 the account had already written in the thread; and 1 each for asking
 * something, waiting two days or more, a programme's mailbox and a sender from Teamlabs.
 */
export function importance(a: MailAccount, t: ThreadMeta, s: ThreadSummary, now = Date.now()): number {
  const last = t.messages.filter((m) => !m.isDraft).at(-1)!;
  return (last.to.some((x) => x.email === a.email) ? 2 : 0)
    + (t.messages.some((m) => m.fromAccount && !m.isDraft) ? 2 : 0)
    + (/\?/.test(`${s.subject} ${s.snippet}`) ? 1 : 0)
    + (now - Date.parse(s.last_message_at) >= 2 * 86_400_000 ? 1 : 0)
    + (a.program ? 1 : 0)
    + (/@teamlabs\.es$/.test(last.from.email) ? 1 : 0);
}

const INVITE = /^(re: )?(invitaci[oó]n|invitation|evento|updated invitation|cancel|acept|accepted|rechaz|declin|provisional|tentative)/i;
export const isInvite = (t: ThreadMeta) => INVITE.test(t.messages.at(-1)?.subject.trim() ?? "");

const search = (account: string, q: string) =>
  `https://mail.google.com/mail/?authuser=${encodeURIComponent(account)}#search/${encodeURIComponent(q)}`;

/** Automatic mail and promotions still in the inbox, by sender, the most frequent first. */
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
  for (const t of invites) add(t, "calendar", "Calendario", "in:inbox filename:ics");
  for (const t of automatic) {
    const { name, email } = t.messages.at(-1)!.from;
    if (email) add(t, email, name || email, `in:inbox from:${email}`);
  }
  return [...senders.values()].sort((a, b) => b.count - a.count);
}
