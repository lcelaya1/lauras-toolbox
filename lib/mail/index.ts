import {
  allAccounts, LIMITS, PENDING_EXTRA, sanitizeSearchQuery, summarizeMatch, summarizePending, summarizeReplied,
  windowQuery, withTimeout,
  type AccountError, type AccountStatus, type AccountTruncation, type FetchResult, type MailAccount,
  type ThreadMessage, type ThreadMeta, type ThreadSummary, type TruncationReason,
} from "./common";
import { accessTokenFor, gmailThreadMessages, gmailThreads, ReconnectNeeded } from "./google";
import { ImapAuthError, imapCheck, imapThreadMessages, imapThreads } from "./imap";
import { listStoredAccounts } from "./store";

// Read-only mail access across all accounts. Accounts run in parallel with a per-account
// timeout; one failing account never hides results from the others.

export interface AccountInfo {
  email: string;
  label: string;
  kind: MailAccount["kind"];
  status: AccountStatus;
  detail: string | null;
  connected_at: string | null;
}

function describe(e: unknown): { status: AccountStatus; message: string } {
  if (e instanceof ReconnectNeeded || e instanceof ImapAuthError) return { status: "needs_reconnect", message: e.message };
  const message = e instanceof Error ? e.message : "Unknown error";
  // IMAP auth failures (bad / revoked app password) need user action too.
  if (/AUTHENTICATIONFAILED|Invalid credentials|authenticat/i.test(message)) {
    return { status: "needs_reconnect", message: "Gmail rejected the app password. Reconnect it on the Toolbox mail page with a new app password." };
  }
  return { status: "error", message: message.slice(0, 300) };
}

// Live status: refreshes each OAuth token and logs in to IMAP (in parallel, ~1–2s total).
export async function listAccounts(): Promise<AccountInfo[]> {
  const stored = await listStoredAccounts();
  return Promise.all(allAccounts().map(async (a): Promise<AccountInfo> => {
    const row = stored.get(a.email);
    const base = { email: a.email, label: a.label, kind: a.kind, connected_at: row?.connectedAt ?? null };
    if (a.kind === "oauth" && !row?.hasToken) return { ...base, status: "not_connected", detail: null };
    try {
      await withTimeout<unknown>(a.kind === "oauth" ? accessTokenFor(a.email) : imapCheck(), 10_000, a.email);
      return { ...base, status: "connected", detail: null };
    } catch (e) {
      const { status, message } = describe(e);
      return { ...base, status, detail: message };
    }
  }));
}

function selectAccounts(requested?: string[]): { accounts: MailAccount[]; unknown: string[] } {
  const all = allAccounts();
  if (!requested?.length) return { accounts: all, unknown: [] };
  const wanted = requested.map((e) => e.trim().toLowerCase());
  return {
    accounts: all.filter((a) => wanted.includes(a.email)),
    unknown: wanted.filter((e) => !all.some((a) => a.email === e)),
  };
}

type AccountRun = (a: MailAccount, deadline: number) => Promise<{ threads: ThreadSummary[]; truncated?: TruncationReason }>;

async function acrossAccounts(
  requested: string[] | undefined,
  run: AccountRun,
): Promise<{ threads: ThreadSummary[]; truncated: AccountTruncation[]; errors: AccountError[] }> {
  const { accounts, unknown } = selectAccounts(requested);
  const stored = await listStoredAccounts();
  const errors: AccountError[] = unknown.map((account) => ({ account, status: "error", message: "Unknown account" }));
  const truncated: AccountTruncation[] = [];

  const results = await Promise.all(accounts.map(async (a) => {
    if (a.kind === "oauth" && !stored.get(a.email)?.hasToken) {
      errors.push({ account: a.email, status: "not_connected", message: "Not connected yet — connect it on the Toolbox mail page" });
      return [];
    }
    try {
      const r = await withTimeout(run(a, Date.now() + LIMITS.accountBudgetMs), LIMITS.accountTimeoutMs, a.email);
      if (r.truncated) truncated.push({ account: a.email, returned: r.threads.length, reason: r.truncated });
      return r.threads;
    } catch (e) {
      const { status, message } = describe(e);
      errors.push({ account: a.email, status, message });
      return [];
    }
  }));

  const threads = results.flat().sort((x, y) => y.last_message_at.localeCompare(x.last_message_at));
  return { threads, truncated, errors };
}

function clampHours(h: number | undefined): number {
  return Math.min(Math.max(Math.round(h ?? 48), 1), LIMITS.maxSinceHours);
}

const summarize = (r: FetchResult, fn: (t: ThreadMeta) => ThreadSummary | null) => ({
  threads: r.threads.map(fn).filter((t): t is ThreadSummary => !!t),
  truncated: r.truncated,
});

export async function getPendingThreads(sinceHours?: number, accounts?: string[]) {
  const hours = clampHours(sinceHours);
  const query = windowQuery(hours, `in:inbox ${PENDING_EXTRA}`);
  const result = await acrossAccounts(accounts, async (a, deadline) => {
    const fn = (t: ThreadMeta) => summarizePending(a.email, t);
    const opts = { select: (t: ThreadMeta) => fn(t) !== null, want: LIMITS.threadsPerAccount, deadline };
    const r = a.kind === "oauth"
      ? await gmailThreads(a.email, query, opts)
      : await imapThreads(a.email, windowQuery(hours, PENDING_EXTRA), { ...opts, viaSent: false });
    return summarize(r, fn);
  });
  return { since_hours: hours, ...result };
}

export async function getRecentlyReplied(sinceHours?: number, accounts?: string[]) {
  const hours = clampHours(sinceHours);
  const query = windowQuery(hours, "in:sent");
  const result = await acrossAccounts(accounts, async (a, deadline) => {
    const fn = (t: ThreadMeta) => summarizeReplied(a.email, t);
    const opts = { select: (t: ThreadMeta) => fn(t) !== null, want: LIMITS.threadsPerAccount, deadline };
    const r = a.kind === "oauth"
      ? await gmailThreads(a.email, query, opts)
      : await imapThreads(a.email, windowQuery(hours, ""), { ...opts, viaSent: true });
    return summarize(r, fn);
  });
  return { since_hours: hours, ...result };
}

// Gmail-syntax search across accounts: the Gmail API q= for Workspace, IMAP X-GM-RAW (Gmail's own
// search syntax over IMAP) for the personal account. Newest first, max_results in total.
export async function searchMail(query: string, accounts?: string[], maxResults?: number) {
  const q = sanitizeSearchQuery(query);
  const max = Math.min(Math.max(Math.round(maxResults ?? LIMITS.searchDefault), 1), LIMITS.searchMax);
  if (!q) return { query: q, max_results: max, threads: [], truncated: [], total_truncated: false, errors: [{ account: "*", status: "error" as const, message: "Empty query" }] };
  const gmraw = `${q} -in:chats`;
  const result = await acrossAccounts(accounts, async (a, deadline) => {
    const fn = (t: ThreadMeta) => summarizeMatch(a.email, t);
    const opts = { select: (t: ThreadMeta) => fn(t) !== null, want: max, deadline };
    const r = a.kind === "oauth"
      ? await gmailThreads(a.email, gmraw, opts)
      : await imapThreads(a.email, gmraw, { ...opts, viaSent: false });
    return summarize(r, fn);
  });
  const total_truncated = result.threads.length > max || result.truncated.length > 0;
  return { query: q, max_results: max, ...result, threads: result.threads.slice(0, max), total_truncated };
}

export async function getThread(account: string, threadId: string): Promise<
  { account: string; thread_id: string; subject: string; messages: ThreadMessage[]; truncated: boolean } | { error: AccountError }
> {
  const a = allAccounts().find((x) => x.email === account.trim().toLowerCase());
  if (!a) return { error: { account, status: "error", message: "Unknown account" } };
  try {
    const t = await withTimeout(
      a.kind === "oauth" ? gmailThreadMessages(a.email, threadId) : imapThreadMessages(threadId),
      LIMITS.accountTimeoutMs, a.email,
    );
    if (!t) return { error: { account: a.email, status: "error", message: "Thread not found" } };
    // Keep the newest messages within the overall size budget.
    let budget = LIMITS.threadChars;
    const kept: ThreadMessage[] = [];
    for (const m of [...t.messages].reverse()) {
      if (budget - m.text.length < 0 && kept.length) break;
      budget -= m.text.length;
      kept.unshift(m);
    }
    return { account: a.email, thread_id: threadId.toLowerCase(), subject: t.subject, messages: kept, truncated: kept.length < t.messages.length };
  } catch (e) {
    const { status, message } = describe(e);
    return { error: { account: a.email, status, message } };
  }
}
