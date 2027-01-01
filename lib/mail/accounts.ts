import type { Client } from "@libsql/client";
import type { MailAccount } from "./common";
import { init } from "./store";

// The mailboxes the Toolbox knows. The Teamlabs ones are fixed; Laura's other Gmail addresses live in
// the database (and one in GMAIL_PERSONAL_ADDRESS), because this repository is public.

export const WORKSPACE_ACCOUNTS: MailAccount[] = [
  { email: "laura.celaya@teamlabs.es", kind: "oauth", label: "Laura Teamlabs", group: "work" },
  { email: "copsup@teamlabs.es", kind: "oauth", label: "COP y SUP", group: "work", program: true },
  { email: "operaciones@teamlabs.es", kind: "oauth", label: "Operaciones", group: "work", program: true },
  { email: "futuregame@teamlabs.es", kind: "oauth", label: "Future Game", group: "work", program: true },
  { email: "techinbiz@teamlabs.es", kind: "oauth", label: "Tech in Biz", group: "work", program: true },
];

const clean = (email: string) => email.trim().toLowerCase();

export const isWorkspaceAccount = (email: string) => WORKSPACE_ACCOUNTS.some((a) => a.email === clean(email));

/** The first personal Gmail, set in Vercel. It reads over IMAP until it's connected with Google. */
export function personalAccount(): MailAccount | null {
  const email = clean(process.env.GMAIL_PERSONAL_ADDRESS ?? "");
  return email ? { email, kind: "imap", label: email.split("@")[0], group: "mine" } : null;
}

async function db(): Promise<Client> {
  const c = await init();
  await c.execute(`CREATE TABLE IF NOT EXISTS mail_inboxes (
    email TEXT PRIMARY KEY, label TEXT NOT NULL, box_group TEXT NOT NULL, created_at TEXT NOT NULL)`);
  return c;
}

export async function allAccounts(): Promise<MailAccount[]> {
  const { rows } = await (await db()).execute("SELECT email, label, box_group FROM mail_inboxes ORDER BY created_at");
  const extra = rows.map((r): MailAccount => ({
    email: String(r.email), kind: "oauth", label: String(r.label), group: r.box_group === "work" ? "work" : "mine", removable: true,
  }));
  const first = personalAccount();
  const personal = first && !extra.some((a) => a.email === first.email) ? [first] : [];
  return [...WORKSPACE_ACCOUNTS, ...extra.filter((a) => a.group === "work"), ...personal, ...extra.filter((a) => a.group === "mine")];
}

export async function findAccount(email: string): Promise<MailAccount | null> {
  return (await allAccounts()).find((a) => a.email === clean(email)) ?? null;
}

/** Adds a Gmail address, to be connected with Google. Adding the IMAP one switches it over. */
export async function addInbox(email: string, label: string, group: MailAccount["group"]): Promise<void> {
  await (await db()).execute({
    sql: "INSERT INTO mail_inboxes (email, label, box_group, created_at) VALUES (?, ?, ?, ?) ON CONFLICT (email) DO UPDATE SET label = excluded.label, box_group = excluded.box_group",
    args: [clean(email), label, group, new Date().toISOString()],
  });
}

export async function removeInbox(email: string): Promise<void> {
  await (await db()).execute({ sql: "DELETE FROM mail_inboxes WHERE email = ?", args: [clean(email)] });
}
