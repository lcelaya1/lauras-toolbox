import { convert } from "html-to-text";
import {
  cleanText, isAutomated, LIMITS, mapLimit, parseAddressList, stripQuoted,
  type Address, type FetchOptions, type FetchResult, type MessageMeta, type ThreadMessage, type ThreadMeta, type TruncationReason,
} from "./common";
import { isWorkspaceAccount } from "./accounts";
import { getRefreshToken, setAccountStatus } from "./store";

// Gmail API (read-only scope) for the Workspace accounts. Uses the Internal project's OAuth client.

export const GMAIL_SCOPE = "https://www.googleapis.com/auth/gmail.readonly";
// Laura's own calendar, for the "Hoy" page. Asked for together with Gmail on this one account.
export const CALENDAR_ACCOUNT = "laura.celaya@teamlabs.es";
export const CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar.events.readonly";
const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const API = "https://gmail.googleapis.com/gmail/v1/users/me";

// The Teamlabs client is Internal, so it only admits @teamlabs.es; other Gmail accounts have their own.
function credentials(account: string) {
  const own = isWorkspaceAccount(account);
  const id = own ? process.env.GOOGLE_CLIENT_ID : process.env.GMAIL_PERSONAL_CLIENT_ID;
  const secret = own ? process.env.GOOGLE_CLIENT_SECRET : process.env.GMAIL_PERSONAL_CLIENT_SECRET;
  if (!id || !secret) throw new Error(`OAuth client for ${own ? "Teamlabs" : "personal"} accounts not set`);
  return { id, secret };
}

export const personalClientReady = () => !!(process.env.GMAIL_PERSONAL_CLIENT_ID && process.env.GMAIL_PERSONAL_CLIENT_SECRET);

export class ReconnectNeeded extends Error {}

// ── OAuth ────────────────────────────────────────────────────────────────

export function gmailAuthUrl(p: { redirectUri: string; state: string; codeChallenge: string; loginHint: string }): string {
  const url = new URL(AUTH_URL);
  url.search = new URLSearchParams({
    client_id: credentials(p.loginHint).id,
    redirect_uri: p.redirectUri,
    response_type: "code",
    scope: p.loginHint === CALENDAR_ACCOUNT ? `${GMAIL_SCOPE} ${CALENDAR_SCOPE}` : GMAIL_SCOPE,
    access_type: "offline",
    prompt: "consent",
    state: p.state,
    code_challenge: p.codeChallenge,
    code_challenge_method: "S256",
    login_hint: p.loginHint,
  }).toString();
  return url.toString();
}

export async function exchangeGmailCode(p: { account: string; code: string; redirectUri: string; codeVerifier: string }): Promise<{
  accessToken: string; refreshToken: string | null; scope: string;
}> {
  const { id, secret } = credentials(p.account);
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code: p.code, client_id: id, client_secret: secret, redirect_uri: p.redirectUri,
      grant_type: "authorization_code", code_verifier: p.codeVerifier,
    }),
  });
  if (!res.ok) throw new Error(`Google token exchange failed (${res.status})`);
  const j = await res.json() as { access_token: string; refresh_token?: string; scope?: string };
  return { accessToken: j.access_token, refreshToken: j.refresh_token ?? null, scope: j.scope ?? "" };
}

export async function gmailProfileEmail(accessToken: string): Promise<string> {
  const res = await fetch(`${API}/profile`, { headers: { Authorization: `Bearer ${accessToken}` } });
  if (!res.ok) throw new Error(`Gmail profile request failed (${res.status})`);
  const j = await res.json() as { emailAddress?: string };
  if (!j.emailAddress) throw new Error("Gmail profile has no email address");
  return j.emailAddress.toLowerCase();
}

// Access tokens are cached per serverless instance; refresh tokens stay encrypted in Turso.
const accessTokens = new Map<string, { token: string; expiresAt: number }>();

// After a 401/403: the next call gets a fresh token, with the permissions of the latest connection.
export const forgetAccessToken = (account: string) => accessTokens.delete(account);

export async function accessTokenFor(account: string): Promise<string> {
  const cached = accessTokens.get(account);
  if (cached && cached.expiresAt > Date.now() + 60_000) return cached.token;

  const refreshToken = await getRefreshToken(account);
  if (!refreshToken) throw new ReconnectNeeded("Not connected");
  const { id, secret } = credentials(account);
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: id, client_secret: secret, refresh_token: refreshToken, grant_type: "refresh_token" }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({})) as { error?: string };
    if (err.error === "invalid_grant") {
      await setAccountStatus(account, "needs_reconnect", "Google revoked or expired the authorization");
      throw new ReconnectNeeded("Authorization expired or revoked — reconnect this account");
    }
    throw new Error(`Token refresh failed (${res.status}${err.error ? `: ${err.error}` : ""})`);
  }
  const j = await res.json() as { access_token: string; expires_in: number };
  accessTokens.set(account, { token: j.access_token, expiresAt: Date.now() + j.expires_in * 1000 });
  return j.access_token;
}

// ── Reading (GET requests only) ──────────────────────────────────────────

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Gmail allows ~250 quota units per user per second (threads.get and threads.list cost 10 each).
// A per-account token bucket keeps each serverless instance under it so long windows don't get 403s.
const QUOTA = { unitsPerSec: 150, burst: 200 };
const buckets = new Map<string, { tokens: number; at: number }>();

async function takeQuota(account: string, units: number): Promise<void> {
  for (;;) {
    const now = Date.now();
    const b = buckets.get(account) ?? { tokens: QUOTA.burst, at: now };
    b.tokens = Math.min(QUOTA.burst, b.tokens + ((now - b.at) / 1000) * QUOTA.unitsPerSec);
    b.at = now;
    buckets.set(account, b);
    if (b.tokens >= units) { b.tokens -= units; return; }
    await sleep(Math.ceil(((units - b.tokens) / QUOTA.unitsPerSec) * 1000));
  }
}

// GET with retries on Gmail throttling (429, 403 rate-limit reasons) and 5xx, exponential backoff.
// With a deadline, gives up instead of retrying past it, so callers can return partial results.
async function gmailGet<T>(account: string, path: string, params: Record<string, string | string[]> = {}, deadline = Infinity): Promise<T> {
  const url = new URL(`${API}${path}`);
  for (const [k, v] of Object.entries(params)) for (const x of [v].flat()) url.searchParams.append(k, x);
  for (let attempt = 0; ; attempt++) {
    await takeQuota(account, 10);
    const res = await fetch(url, { headers: { Authorization: `Bearer ${await accessTokenFor(account)}` } });
    if (res.status === 401) {
      accessTokens.delete(account);
      throw new ReconnectNeeded("Gmail rejected the access token — reconnect this account");
    }
    if (res.ok) return res.json() as Promise<T>;
    let reason = "";
    if (res.status === 403) {
      const j = await res.json().catch(() => ({})) as { error?: { errors?: { reason?: string }[] } };
      reason = j.error?.errors?.[0]?.reason ?? "";
    }
    const retryable = res.status === 429 || res.status >= 500 || /rateLimitExceeded|userRateLimitExceeded|concurrent/i.test(reason);
    const wait = 1000 * 2 ** attempt + Math.random() * 500;
    if (!retryable || attempt >= 3 || Date.now() + wait > deadline) {
      throw new Error(`Gmail API ${res.status}${reason ? ` (${reason})` : ""} on ${path.replace(/\/threads\/.+/, "/threads/…")}`);
    }
    await sleep(wait);
  }
}

interface GmailHeader { name: string; value: string }
interface GmailPart { mimeType?: string; filename?: string; headers?: GmailHeader[]; body?: { data?: string }; parts?: GmailPart[] }
interface GmailMessage { id: string; threadId: string; labelIds?: string[]; snippet?: string; internalDate?: string; payload?: GmailPart }

const META_HEADERS = ["From", "To", "Cc", "Subject", "Date", "List-Unsubscribe", "Auto-Submitted", "Precedence", "Content-Type"];

function headerGetter(part?: GmailPart) {
  const map = new Map((part?.headers ?? []).map((h) => [h.name.toLowerCase(), h.value]));
  return (name: string) => map.get(name.toLowerCase());
}

function toMeta(account: string, m: GmailMessage): MessageMeta {
  const h = headerGetter(m.payload);
  const from = parseAddressList(h("from"))[0] ?? { name: "", email: "" };
  const labels = new Set(m.labelIds ?? []);
  return {
    id: m.id,
    from,
    to: parseAddressList(h("to")),
    cc: parseAddressList(h("cc")),
    date: new Date(Number(m.internalDate ?? 0)),
    subject: h("subject") ?? "",
    snippet: m.snippet ?? "",
    fromAccount: labels.has("SENT") || from.email === account,
    isDraft: labels.has("DRAFT"),
    inInbox: labels.has("INBOX"),
    unread: labels.has("UNREAD"),
    automated: isAutomated(from.email, h),
  };
}

// Thread metadata cached per instance, keyed by Gmail's historyId (changes whenever the thread does),
// so pending → replied → search calls in a row don't pay the quota twice for the same thread.
const metaCache = new Map<string, { historyId: string; meta: ThreadMeta }>();
const META_CACHE_MAX = 3_000;

async function threadMeta(account: string, id: string, historyId: string | undefined, deadline: number): Promise<ThreadMeta> {
  const key = `${account}:${id}`;
  const hit = metaCache.get(key);
  if (hit && historyId && hit.historyId === historyId) return hit.meta;
  const t = await gmailGet<{ id: string; historyId?: string; messages?: GmailMessage[] }>(account, `/threads/${id}`, {
    format: "metadata", metadataHeaders: META_HEADERS,
  }, deadline);
  const messages = (t.messages ?? []).map((m) => toMeta(account, m)).sort((a, b) => a.date.getTime() - b.date.getTime());
  const meta = { threadId: t.id, messages };
  if (t.historyId) {
    metaCache.delete(key);
    metaCache.set(key, { historyId: t.historyId, meta });
    if (metaCache.size > META_CACHE_MAX) metaCache.delete(metaCache.keys().next().value!);
  }
  return meta;
}

// Pages through threads.list (newest activity first), reading metadata in small chunks and stopping
// as soon as want + 1 threads pass `select`, the candidate cap is reached, or the soft deadline passes.
export async function gmailThreads(account: string, query: string, opts: FetchOptions): Promise<FetchResult> {
  const selected: ThreadMeta[] = [];
  const hardStop = opts.deadline + 4_000;   // retries stop here; the per-account hard timeout is later
  let inspected = 0;
  let failed = 0;
  let pageToken: string | undefined;
  let stop: TruncationReason | undefined;

  pages: do {
    let list: { threads?: { id: string; historyId?: string }[]; nextPageToken?: string };
    try {
      list = await gmailGet(account, "/threads", {
        q: query,
        maxResults: String(Math.min(LIMITS.gmailPageSize, LIMITS.candidatesPerAccount - inspected)),
        ...(pageToken ? { pageToken } : {}),
      }, inspected ? hardStop : Infinity);
    } catch (e) {
      if (!inspected) throw e;                // first page failed: report the account as an error
      stop = "partial_fetch";
      break;
    }
    const items = list.threads ?? [];
    pageToken = list.nextPageToken;

    for (let i = 0; i < items.length; i += LIMITS.gmailChunk) {
      if (Date.now() > opts.deadline) { stop = "time_budget"; break pages; }
      const chunk = items.slice(i, i + LIMITS.gmailChunk);
      const metas = await mapLimit(chunk, LIMITS.gmailConcurrency, (t) => threadMeta(account, t.id, t.historyId, hardStop).catch((e) => {
        if (e instanceof ReconnectNeeded) throw e;
        failed++;
        return null;
      }));
      inspected += chunk.length;
      for (const t of metas) if (t && opts.select(t)) selected.push(t);
      if (selected.length > opts.want) { stop = "result_limit"; break pages; }
    }
    if (pageToken && inspected >= LIMITS.candidatesPerAccount) { stop = "scan_limit"; break; }
    if (pageToken && Date.now() > opts.deadline) { stop = "time_budget"; break; }
  } while (pageToken);

  if (failed && failed === inspected) throw new Error(`Gmail API: none of ${failed} threads could be read (throttled or failing)`);
  if (failed && stop !== "result_limit") stop = "partial_fetch";
  return { threads: selected.slice(0, opts.want), truncated: stop };
}

/** Conversations in the inbox with something unread. */
export async function gmailInboxUnread(account: string): Promise<number> {
  return (await gmailGet<{ threadsUnread?: number }>(account, "/labels/INBOX")).threadsUnread ?? 0;
}

function decodeBody(data?: string): string {
  return data ? Buffer.from(data, "base64url").toString("utf8") : "";
}

function bodyText(part?: GmailPart): string {
  if (!part) return "";
  const plain: string[] = [];
  const html: string[] = [];
  const walk = (p: GmailPart) => {
    if (p.filename) return; // attachments
    if (p.mimeType === "text/plain") plain.push(decodeBody(p.body?.data));
    else if (p.mimeType === "text/html") html.push(decodeBody(p.body?.data));
    p.parts?.forEach(walk);
  };
  walk(part);
  if (plain.length) return plain.join("\n");
  return html.map((h) => convert(h, { wordwrap: false, selectors: [{ selector: "img", format: "skip" }, { selector: "a", options: { ignoreHref: true } }] })).join("\n");
}

export async function gmailThreadMessages(account: string, threadId: string): Promise<{ subject: string; messages: ThreadMessage[] } | null> {
  if (!/^[0-9a-f]{6,24}$/i.test(threadId)) return null;
  const t = await gmailGet<{ messages?: GmailMessage[] }>(account, `/threads/${threadId}`, { format: "full" });
  const msgs = (t.messages ?? []).filter((m) => !m.labelIds?.includes("DRAFT"));
  if (!msgs.length) return null;
  const messages = msgs.map((m) => {
    const h = headerGetter(m.payload);
    const from: Address = parseAddressList(h("from"))[0] ?? { name: "", email: "" };
    return {
      from,
      to: parseAddressList(h("to")),
      cc: parseAddressList(h("cc")),
      date: new Date(Number(m.internalDate ?? 0)).toISOString(),
      subject: cleanText(h("subject") ?? "", 300),
      text: cleanText(stripQuoted(bodyText(m.payload)), LIMITS.messageChars),
    };
  });
  return { subject: messages[0].subject, messages };
}
