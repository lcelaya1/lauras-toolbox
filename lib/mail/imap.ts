import { ImapFlow, type FetchMessageObject, type FetchQueryObject, type MessageAddressObject } from "imapflow";
import { simpleParser } from "mailparser";
import {
  cleanText, isAutomated, LIMITS, stripQuoted,
  type Address, type FetchOptions, type FetchResult, type MessageMeta, type ThreadMessage, type ThreadMeta, type TruncationReason,
} from "./common";
import { getAppPassword } from "./store";

// Personal Gmail over IMAP (imap.gmail.com:993, TLS) with an app password.
// Mailboxes are only ever opened read-only (EXAMINE), so flags like \Seen never change.
// Gmail extensions keep results in the Gmail API shape: X-GM-RAW for search,
// X-GM-THRID for threads (converted to the hex id Gmail's web UI uses), X-GM-LABELS for Inbox/Sent.

export class ImapAuthError extends Error {}

export const normalizeAppPassword = (p: string) => p.replace(/\s+/g, "");

// The app password saved from the mail page wins over the one in the environment.
async function config(passOverride?: string) {
  const user = process.env.GMAIL_PERSONAL_ADDRESS?.trim().toLowerCase();
  if (!user) throw new Error("GMAIL_PERSONAL_ADDRESS not set");
  const pass = passOverride
    ?? (await getAppPassword(user).catch(() => null))
    ?? process.env.GMAIL_PERSONAL_APP_PASSWORD;
  if (!pass) throw new ImapAuthError("No app password configured");
  return { user, pass: normalizeAppPassword(pass) };
}

// Gmail sometimes refuses a connection that works a moment later, so the saved password gets a second try.
async function connectClient(passOverride?: string): Promise<ImapFlow> {
  if (passOverride) return connectOnce(passOverride);
  return connectOnce().catch(async () => {
    await new Promise((r) => setTimeout(r, 1_000));
    return connectOnce();
  });
}

async function connectOnce(passOverride?: string): Promise<ImapFlow> {
  const { user, pass } = await config(passOverride);
  const client = new ImapFlow({
    host: "imap.gmail.com",
    port: 993,
    secure: true,
    auth: { user, pass },
    logger: false,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
  try {
    await client.connect();
  } catch (e) {
    if ((e as { authenticationFailed?: boolean }).authenticationFailed) {
      throw new ImapAuthError("Gmail rejected the app password (it was revoked or is wrong). Reconnect it on the Toolbox mail page with a new app password.");
    }
    throw e;
  }
  return client;
}

async function withImap<T>(fn: (client: ImapFlow, boxes: { all: string; sent: string }) => Promise<T>): Promise<T> {
  const client = await connectClient();
  try {
    // Find folders by special-use flag, not by (localized) name: "[Gmail]/Enviados" etc.
    const list = await client.list();
    const all = list.find((b) => b.specialUse === "\\All")?.path;
    const sent = list.find((b) => b.specialUse === "\\Sent")?.path;
    if (!all || !sent) throw new Error("Could not find the All Mail / Sent folders (special-use flags missing)");
    return await fn(client, { all, sent });
  } finally {
    await client.logout().catch(() => client.close());
  }
}

// Login check only (no folder listing): the account status, and testing a new app password before saving it.
export async function imapCheck(passOverride?: string): Promise<void> {
  const client = await connectClient(passOverride);
  await client.logout().catch(() => client.close());
}

const toHex = (thrid: string) => BigInt(thrid).toString(16);
const fromHex = (hex: string) => BigInt(`0x${hex}`).toString();

function addr(list?: MessageAddressObject[]): Address[] {
  return (list ?? []).filter((a) => a.address).map((a) => ({ name: a.name ?? "", email: a.address!.toLowerCase() }));
}

function headerGetter(buf?: Buffer) {
  const map = new Map<string, string>();
  // Unfold continuation lines, then read "Name: value".
  for (const line of (buf?.toString("utf8") ?? "").replace(/\r?\n[ \t]+/g, " ").split(/\r?\n/)) {
    const i = line.indexOf(":");
    if (i > 0) map.set(line.slice(0, i).trim().toLowerCase(), line.slice(i + 1).trim());
  }
  return (name: string) => map.get(name.toLowerCase());
}

function toMeta(account: string, m: FetchMessageObject): MessageMeta {
  const from = addr(m.envelope?.from)[0] ?? { name: "", email: "" };
  const labels = m.labels ?? new Set<string>();
  return {
    id: String(m.uid),
    from,
    to: addr(m.envelope?.to),
    cc: addr(m.envelope?.cc),
    date: new Date(m.internalDate ?? m.envelope?.date ?? 0),
    subject: m.envelope?.subject ?? "",
    snippet: "",
    fromAccount: labels.has("\\Sent") || from.email === account,
    isDraft: labels.has("\\Draft"),
    inInbox: labels.has("\\Inbox"),
    unread: !m.flags?.has("\\Seen"),
    automated: isAutomated(from.email, headerGetter(m.headers)),
  };
}

// Short previews from the start of the plain-text body (IMAP has no Gmail snippet), one batched fetch.
async function snippetsFor(client: ImapFlow, uids: number[]): Promise<Map<number, string>> {
  const out = new Map<number, string>();
  if (!uids.length) return out;
  const msgs = await client.fetchAll(uids, { uid: true, source: { maxLength: 16_384 } }, { uid: true });
  for (const m of msgs) {
    if (!m.source) continue;
    const parsed = await simpleParser(m.source).catch(() => null);
    out.set(m.uid, cleanText(stripQuoted(parsed?.text ?? "").replace(/\s+/g, " "), LIMITS.snippetChars));
  }
  return out;
}

const FETCH_FIELDS: FetchQueryObject = {
  uid: true, envelope: true, internalDate: true, threadId: true, labels: true, flags: true,
  headers: ["list-unsubscribe", "auto-submitted", "precedence", "content-type"],
};

// Messages matching the search in All Mail, grouped into threads (oldest → newest per thread), newest
// threads first. Scans newest-first in chunks and stops once want + 1 threads pass `select`.
// With viaSent, only threads containing a message the account sent (found through \Sent) count.
async function searchThreads(
  client: ImapFlow, boxes: { all: string; sent: string }, account: string, gmraw: string, viaSent: boolean,
  opts: FetchOptions,
): Promise<FetchResult> {
  let threadIds: string[] | null = null;
  let sentCut = false;
  if (viaSent) {
    const lock = await client.getMailboxLock(boxes.sent, { readOnly: true });
    try {
      const uids = (await client.search({ gmraw }, { uid: true })) || [];
      const recent = uids.slice(-LIMITS.candidatesPerAccount);
      sentCut = recent.length < uids.length;
      const sent = recent.length ? await client.fetchAll(recent, { threadId: true }, { uid: true }) : [];
      threadIds = [...new Set(sent.map((m) => m.threadId).filter((t): t is string => !!t))];
    } finally {
      lock.release();
    }
    if (!threadIds.length) return { threads: [] };
  }

  const lock = await client.getMailboxLock(boxes.all, { readOnly: true });
  try {
    // viaSent: look the sent threads up directly by X-GM-THRID (whole thread, so the latest message
    // is right) instead of scanning every message in the window.
    let uids: number[];
    if (threadIds) {
      const found = new Set<number>();
      for (let i = 0; i < threadIds.length; i += 50) {
        const batch = threadIds.slice(i, i + 50);
        const query = batch.length === 1 ? { threadId: batch[0] } : { or: batch.map((threadId) => ({ threadId })) };
        for (const u of (await client.search(query, { uid: true })) || []) found.add(u);
      }
      uids = [...found].sort((a, b) => a - b);
    } else {
      uids = (await client.search({ gmraw }, { uid: true })) || [];
    }
    const byThread = new Map<string, FetchMessageObject[]>();
    let scanned = 0;
    let stop: TruncationReason | undefined;
    let selected: { threadId: string; raw: FetchMessageObject[]; messages: MessageMeta[] }[] = [];

    while (scanned < uids.length) {
      if (scanned >= LIMITS.imapMessagesScanned) { stop = "scan_limit"; break; }
      if (scanned && Date.now() > opts.deadline) { stop = "time_budget"; break; }
      const end = uids.length - scanned;
      const chunk = uids.slice(Math.max(0, end - LIMITS.imapChunk), end);
      scanned += chunk.length;
      for (const m of await client.fetchAll(chunk, FETCH_FIELDS, { uid: true })) {
        if (!m.threadId) continue;
        byThread.set(m.threadId, [...(byThread.get(m.threadId) ?? []), m]);
      }
      selected = [...byThread.entries()].map(([thrid, msgs]) => {
        const sorted = [...msgs].sort((a, b) => new Date(a.internalDate ?? 0).getTime() - new Date(b.internalDate ?? 0).getTime());
        return { threadId: toHex(thrid), raw: sorted, messages: sorted.map((m) => toMeta(account, m)) };
      })
        .sort((a, b) => b.messages.at(-1)!.date.getTime() - a.messages.at(-1)!.date.getTime())
        .filter(opts.select);
      if (selected.length > opts.want) { stop = "result_limit"; break; }
    }
    if (!stop && sentCut) stop = "scan_limit";

    const threads = selected.slice(0, opts.want);
    // Snippets only for the threads that will be returned, skipped if the budget is already spent.
    if (Date.now() < opts.deadline) {
      const snippets = await snippetsFor(client, threads.filter(opts.snippet ?? (() => true)).map((t) => t.raw.at(-1)!.uid)).catch(() => new Map<number, string>());
      for (const t of threads) t.messages.at(-1)!.snippet = snippets.get(t.raw.at(-1)!.uid) ?? "";
    }
    return { threads: threads.map(({ threadId, messages }) => ({ threadId, messages })), truncated: stop };
  } finally {
    lock.release();
  }
}

export async function imapThreads(
  account: string, gmraw: string, opts: FetchOptions & { viaSent: boolean },
): Promise<FetchResult> {
  return withImap((client, boxes) => searchThreads(client, boxes, account, gmraw, opts.viaSent, opts));
}

/** Unread messages in the inbox. */
export async function imapInboxUnread(): Promise<number> {
  return withImap(async (client) => ((await client.status("INBOX", { unseen: true })) || {}).unseen ?? 0);
}

export async function imapThreadMessages(threadId: string): Promise<{ subject: string; messages: ThreadMessage[] } | null> {
  if (!/^[0-9a-f]{6,24}$/i.test(threadId)) return null;
  return withImap(async (client, boxes) => {
    const lock = await client.getMailboxLock(boxes.all, { readOnly: true });
    try {
      const uids = (await client.search({ threadId: fromHex(threadId) }, { uid: true })) || [];
      if (!uids.length) return null;
      const fetched = await client.fetchAll(uids.slice(-30), { uid: true, source: true, labels: true, internalDate: true }, { uid: true });
      const messages: ThreadMessage[] = [];
      for (const m of fetched.sort((a, b) => new Date(a.internalDate ?? 0).getTime() - new Date(b.internalDate ?? 0).getTime())) {
        if (m.labels?.has("\\Draft") || !m.source) continue;
        const p = await simpleParser(m.source);
        const list = (v: typeof p.to) => (v ? [v].flat().flatMap((x) => x.value) : []);
        const toAddr = (a: { name?: string; address?: string }) => ({ name: a.name ?? "", email: (a.address ?? "").toLowerCase() });
        messages.push({
          from: toAddr(p.from?.value[0] ?? {}),
          to: list(p.to).map(toAddr),
          cc: list(p.cc).map(toAddr),
          date: (p.date ?? new Date(m.internalDate ?? 0)).toISOString(),
          subject: cleanText(p.subject ?? "", 300),
          text: cleanText(stripQuoted(p.text ?? ""), LIMITS.messageChars),
        });
      }
      return messages.length ? { subject: messages[0].subject, messages } : null;
    } finally {
      lock.release();
    }
  });
}
