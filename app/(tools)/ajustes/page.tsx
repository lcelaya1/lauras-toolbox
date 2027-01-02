"use client";

import { useEffect, useState } from "react";
import Icon from "@/components/Icons";
import { post } from "@/components/Lists";
import { useMe } from "@/components/Profile";

interface AccountInfo {
  email: string;
  label: string;
  kind: "oauth" | "imap";
  group: "work" | "mine";
  removable: boolean;
  status: "connected" | "not_connected" | "needs_reconnect" | "error";
  detail: string | null;
  connected_at: string | null;
}

const STATUS: Record<AccountInfo["status"], { text: string; dot: string; tone: string }> = {
  connected: { text: "Conectada", dot: "bg-emerald-500", tone: "text-emerald-700" },
  not_connected: { text: "Sin conectar", dot: "bg-gray-400", tone: "text-gray-500" },
  needs_reconnect: { text: "Hay que reconectar", dot: "bg-amber-500", tone: "text-amber-700" },
  error: { text: "Error", dot: "bg-red-500", tone: "text-red-700" },
};

const ERRORS: Record<string, string> = {
  invalid_state: "La solicitud caducó. Vuelve a intentarlo.",
  cancelled: "Se canceló la conexión con Google.",
  missing_code: "Google no devolvió el código de autorización.",
  scope_missing: "No se concedió el permiso de lectura de Gmail.",
  wrong_account: "Has autorizado una cuenta distinta a la seleccionada.",
  no_refresh_token: "Google no devolvió un token de larga duración. Vuelve a intentarlo.",
  exchange_failed: "No se pudo completar la conexión con Google.",
  not_ready: "Falta crear en Google el permiso para las cuentas que no son de Teamlabs.",
  unknown_account: "Esa cuenta no está en la lista permitida.",
};

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" });
}

// Opened from Laura's name in the menu.
export default function SettingsPage() {
  const me = useMe();
  const [accounts, setAccounts] = useState<AccountInfo[] | null>(null);
  const [ready, setReady] = useState(true); // Google's permission for the accounts outside Teamlabs exists
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  async function load() {
    setLoading(true);
    try {
      const res = await fetch("/api/mail/accounts", { cache: "no-store" });
      const data = await res.json();
      setAccounts(data.accounts ?? []);
      setReady(data.personal_ready !== false);
    } catch {
      setAccounts([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const connected = q.get("connected");
    const error = q.get("error");
    if (connected) setNotice({ kind: "ok", text: `${connected} conectada.` });
    else if (error) {
      const got = q.get("got");
      setNotice({ kind: "error", text: (ERRORS[error] ?? "Algo salió mal.") + (got ? ` (autorizada: ${got})` : "") });
    }
    if (connected || error) window.history.replaceState(null, "", "/ajustes");
    load();
  }, []);

  async function disconnect(email: string) {
    if (!confirm(`¿Desconectar ${email}? El Toolbox dejará de leer este buzón.`)) return;
    await fetch(`/api/mail/accounts?account=${encodeURIComponent(email)}`, { method: "DELETE" });
    setNotice({ kind: "ok", text: `${email} desconectada.` });
    load();
  }

  async function remove(email: string) {
    if (!confirm(`¿Quitar ${email} de la lista?`)) return;
    await fetch(`/api/mail/accounts?account=${encodeURIComponent(email)}&remove=1`, { method: "DELETE" });
    setNotice({ kind: "ok", text: `${email} ya no está en la lista.` });
    load();
  }

  const teamlabs = accounts?.filter((a) => a.kind === "oauth" && !a.removable) ?? [];
  const others = accounts?.filter((a) => a.kind === "imap" || a.removable) ?? [];

  return (
    <div className="page">
      <div className="mb-6 flex items-start justify-between gap-4">
        <div>
          <h1 className="page-title">Ajustes</h1>
          <p className="mt-1 text-sm text-gray-500">
            Tus cuentas de correo. El Toolbox solo las lee: no puede enviar ni borrar nada.
          </p>
        </div>
        <button onClick={load} disabled={loading}
          className="btn shrink-0">
          {loading ? "Comprobando…" : "Comprobar estado"}
        </button>
      </div>

      {me && !me.picture && (
        <p className="mb-6 rounded-xl bg-indigo-50 px-4 py-3 text-sm text-gray-900">
          Para ver tu foto en el menú, <a href="/api/auth/google/login?next=/ajustes" className="font-medium text-indigo-600 underline">vuelve a entrar con Google</a>.
        </p>
      )}

      {notice && (
        <div className={`mb-6 rounded-lg px-4 py-3 text-sm ${notice.kind === "ok" ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-800"}`}>
          {notice.text}
        </div>
      )}

      <section className="mb-8">
        <h2 className="section-title mb-3">Teamlabs (Google Workspace)</h2>
        <div className="card divide-y divide-gray-100">
          {accounts === null
            ? <p className="px-5 py-6 text-sm text-gray-400">Cargando…</p>
            : teamlabs.map((a) => <AccountRow key={a.email} a={a} onDisconnect={disconnect} />)}
        </div>
      </section>

      <section>
        <h2 className="section-title mb-3">Otras cuentas de Gmail</h2>
        <div className="card divide-y divide-gray-100">
          {accounts === null
            ? <p className="px-5 py-6 text-sm text-gray-400">Cargando…</p>
            : others.length === 0 ? <p className="px-5 py-4 text-sm text-gray-500">Todavía no hay ninguna.</p>
            : others.map((a) => (a.kind === "imap"
              ? <PersonalRow key={a.email} a={a} onSaved={() => { setNotice({ kind: "ok", text: `${a.email} reconectada.` }); load(); }} />
              : <AccountRow key={a.email} a={a} onDisconnect={disconnect} onRemove={remove} waiting={!ready} />
            ))}
        </div>
        <AddAccount onAdded={(email) => { setNotice({ kind: "ok", text: `${email} añadida. Falta conectarla.` }); load(); }} />
      </section>
    </div>
  );
}

function PersonalRow({ a, onSaved }: { a: AccountInfo; onSaved: () => void }) {
  const s = STATUS[a.status];
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/mail/app-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setError(data.error ?? "No se pudo guardar."); return; }
      setPassword("");
      setOpen(false);
      onSaved();
    } catch {
      setError("No se pudo contactar con el Toolbox. Inténtalo de nuevo.");
    } finally {
      setSaving(false);
    }
  }

  const failed = a.status === "needs_reconnect" || a.status === "error";
  return (
    <div className="px-5 py-4">
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm font-medium text-gray-900 truncate">{a.email}</p>
          <p className={`mt-0.5 flex items-center gap-1.5 text-xs ${s.tone}`}>
            <span className={`inline-block h-1.5 w-1.5 rounded-full ${s.dot}`} />
            {s.text}
          </p>
          {a.status === "needs_reconnect" && (
            <p className="mt-1 text-xs text-gray-500">Gmail ha rechazado la contraseña de aplicación (se ha revocado o ha caducado).</p>
          )}
          {a.status === "error" && a.detail && <p className="mt-1 text-xs text-gray-500">{a.detail}</p>}
        </div>
        {!open && (
          <button onClick={() => setOpen(true)}
            className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${failed
              ? "bg-indigo-600 text-white hover:bg-indigo-700"
              : "border border-gray-200 text-gray-600 hover:bg-gray-50"}`}>
            {failed ? "Reconectar" : "Cambiar contraseña"}
          </button>
        )}
      </div>

      {open && (
        <form onSubmit={save} className="mt-4 flex flex-col gap-3 rounded-lg bg-gray-50 p-4">
          <ol className="list-decimal pl-4 text-xs leading-relaxed text-gray-600">
            <li>
              Abre{" "}
              <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noopener noreferrer" className="text-indigo-600 underline">
                myaccount.google.com/apppasswords
              </a>{" "}
              con {a.email}.
            </li>
            <li>Crea una contraseña llamada &quot;Laura&apos;s Toolbox&quot; (si ya existe una antigua, bórrala).</li>
            <li>Pega aquí las 16 letras. El Toolbox la prueba con Gmail antes de guardarla.</li>
          </ol>
          <label htmlFor="app-password" className="sr-only">Contraseña de aplicación</label>
          <input id="app-password" type="password" autoComplete="off" spellCheck={false}
            value={password} onChange={(e) => setPassword(e.target.value)}
            placeholder="abcd efgh ijkl mnop"
            className="rounded-lg border border-gray-200 bg-white px-3 py-2 font-mono text-sm tracking-wider text-gray-900 focus:border-indigo-400 focus:outline-none" />
          {error && <p className="text-xs text-red-700">{error}</p>}
          <div className="flex gap-2">
            <button type="submit" disabled={saving || password.replace(/\s+/g, "").length < 16}
              className="rounded-full bg-indigo-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50">
              {saving ? "Probando con Gmail…" : "Probar y guardar"}
            </button>
            <button type="button" onClick={() => { setOpen(false); setPassword(""); setError(null); }}
              className="rounded-lg px-3 py-1.5 text-xs text-gray-500 hover:text-gray-700">
              Cancelar
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

function AddAccount({ onAdded }: { onAdded: (email: string) => void }) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [group, setGroup] = useState("mine");
  const [error, setError] = useState<string | null>(null);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const res = await post("/api/mail/accounts", { email, group }).catch(() => null);
    if (!res?.ok) { setError((await res?.json().catch(() => null))?.error ?? "No se ha podido añadir."); return; }
    setOpen(false); setEmail(""); setError(null);
    onAdded(email);
  }

  if (!open) return <button onClick={() => setOpen(true)} className="btn mt-3"><Icon name="plus" className="h-3.5 w-3.5" />Añadir una cuenta</button>;
  return (
    <form onSubmit={add} className="mt-3 flex flex-wrap items-center gap-2">
      <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} aria-label="Dirección de Gmail" placeholder="nombre@gmail.com" className="field min-w-0 flex-[1_1_14rem]" />
      <select value={group} onChange={(e) => setGroup(e.target.value)} aria-label="Tipo de cuenta" className="field">
        <option value="mine">Personal</option>
        <option value="work">Trabajo</option>
      </select>
      <button className="btn-primary">Añadir</button>
      <button type="button" onClick={() => setOpen(false)} className="px-2 text-xs text-gray-500 hover:text-gray-700">Cancelar</button>
      {error && <p className="w-full text-xs text-red-700">{error}</p>}
    </form>
  );
}

function AccountRow({ a, onDisconnect, onRemove, waiting }: {
  a: AccountInfo; onDisconnect?: (email: string) => void; onRemove?: (email: string) => void; waiting?: boolean;
}) {
  const s = STATUS[a.status];
  const connectHref = `/api/mail/oauth/start?account=${encodeURIComponent(a.email)}`;
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 px-5 py-4">
      <div className="min-w-0">
        <p className="text-sm font-medium text-gray-900 truncate">{a.email}</p>
        <p className={`mt-0.5 flex items-center gap-1.5 text-xs ${s.tone}`}>
          <span className={`inline-block h-1.5 w-1.5 rounded-full ${s.dot}`} />
          {s.text}
          {a.status === "connected" && a.connected_at && <span className="hidden text-gray-400 sm:inline">· desde {formatDate(a.connected_at)}</span>}
        </p>
        {a.detail && a.status !== "connected" && <p className="mt-1 text-xs text-gray-500">{a.detail}</p>}
      </div>
      {a.kind === "oauth" && (
        <div className="flex shrink-0 items-center gap-2">
          {a.status !== "not_connected" && onDisconnect && (
            <button onClick={() => onDisconnect(a.email)} className="text-xs text-gray-400 hover:text-gray-600">Desconectar</button>
          )}
          {a.status === "not_connected" && onRemove && (
            <button onClick={() => onRemove(a.email)} className="text-xs text-gray-500 hover:text-gray-700">Quitar</button>
          )}
          {!waiting && <a href={connectHref}
            className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${a.status === "connected"
              ? "border border-gray-200 text-gray-600 hover:bg-gray-50"
              : "bg-indigo-600 text-white hover:bg-indigo-700"}`}>
            {a.status === "not_connected" ? "Conectar" : "Reconectar"}
          </a>}
        </div>
      )}
    </div>
  );
}
