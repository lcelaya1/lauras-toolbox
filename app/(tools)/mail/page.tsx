"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Empty, Heading } from "@/components/Lists";
import { FIRST_FROM, type Inbox, type Sender, type WaitingMail } from "@/lib/mail/inbox";

interface Tray { email: string; label: string; group: "work" | "mine"; connected: boolean }

const FIRST = 5, LATER = 6, SENDERS = 6; // rows per list; the rest behind a button
const REFRESH = 20_000; // on coming back from Gmail, so what was just opened is no longer counted
const WORK = ["#7fa593", "#a08fc8", "#9db7cf", "#e39a5f", "#b9bdb0", "#b58f9e"];
const MINE = ["#dea38a", "#c98a8a", "#b58f7a", "#c4a86a"];

const NUMBERS = ["Ningún", "Un", "Dos", "Tres", "Cuatro", "Cinco"];

function ago(iso: string) {
  const n = Math.floor((Date.now() - Date.parse(iso)) / 86_400_000);
  return n < 1 ? "Hoy" : n === 1 ? "1 día" : `${n} días`;
}

// Every mailbox in one place: who to answer first, and what can go. Read only; each mail opens in Gmail.
export default function MailPage() {
  const [trays, setTrays] = useState<Tray[] | "error" | null>(null);
  const [inboxes, setInboxes] = useState<Record<string, Inbox | "error">>({});
  const [chosen, setChosen] = useState("");
  const loadedAt = useRef(0);

  useEffect(() => {
    const load = async () => {
      if (document.visibilityState !== "visible" || Date.now() - loadedAt.current < REFRESH) return;
      loadedAt.current = Date.now();
      const res = await fetch("/api/mail/trays", { cache: "no-store" }).catch(() => null);
      if (res?.status === 401) { window.location.reload(); return; } // session expired: sign in again
      if (!res?.ok) { loadedAt.current = 0; setTrays("error"); return; }
      const list: Tray[] = (await res.json()).trays;
      setTrays(list);
      for (const t of list.filter((x) => x.connected)) {
        fetch(`/api/mail/inbox?account=${encodeURIComponent(t.email)}`, { cache: "no-store" })
          .then((r) => (r.ok ? r.json() : Promise.reject()))
          .catch(() => "error" as const)
          .then((inbox) => setInboxes((prev) => ({ ...prev, [t.email]: inbox })));
      }
    };
    load();
    document.addEventListener("visibilitychange", load);
    return () => document.removeEventListener("visibilitychange", load);
  }, []);

  if (trays === "error") return <div className="page"><h1 className="page-title">Correos</h1><p className="mt-2 text-gray-600">No se han podido cargar tus buzones. Vuelve a abrir la página.</p></div>;

  const list = trays ?? [];
  const work = list.filter((t) => t.group === "work"), mine = list.filter((t) => t.group === "mine");
  const info = new Map(list.map((t) => [t.email, { label: t.label, color: t.group === "work" ? WORK[work.indexOf(t) % WORK.length] : MINE[mine.indexOf(t) % MINE.length] }]));

  const shown = list.filter((t) => t.connected && (!chosen || t.email === chosen));
  const read = shown.map((t) => inboxes[t.email]).filter((x): x is Inbox => !!x && x !== "error");
  const reading = trays === null || shown.some((t) => !inboxes[t.email]);
  const failed = shown.filter((t) => inboxes[t.email] === "error");

  const waiting = read.flatMap((x) => x.waiting).sort((a, b) => b.score - a.score || b.at.localeCompare(a.at));
  const people = new Set<string>(); // one mail per person; their others wait below
  const first = waiting.filter((m) => m.score >= FIRST_FROM && !people.has(m.from) && people.add(m.from)).slice(0, FIRST);
  const later = waiting.filter((m) => !first.includes(m)).sort((a, b) => b.score - a.score || b.at.localeCompare(a.at));
  const senders = read.flatMap((x) => x.clean).sort((a, b) => b.count - a.count);

  const linked = list.filter((t) => t.connected);
  const allUnread = !linked.length || linked.some((t) => !inboxes[t.email]) ? "…"
    : count(linked.reduce((n, t) => { const x = inboxes[t.email]; return n + (x === "error" ? 0 : x.unread); }, 0));

  const trayProps = (t: Tray) => ({ t, color: info.get(t.email)!.color, inbox: inboxes[t.email], on: chosen === t.email, pick: () => setChosen(t.email) });

  return (
    <div className="mx-auto max-w-6xl px-5 py-8 md:px-10 md:py-11">
      <header className="mb-8 flex flex-wrap items-start justify-between gap-x-8 gap-y-4">
        <div className="min-w-0">
          <h1 className="min-h-[1.12em] text-balance font-serif text-[30px] leading-[1.12] tracking-tight text-gray-900 md:text-[40px]">
            {reading ? "Mirando tus buzones…" : first.length ? `${NUMBERS[first.length]} ${first.length === 1 ? "correo" : "correos"} que contestar primero` : "Nada urgente que contestar"}
          </h1>
          <p className="mt-1.5 text-gray-600">Sin abrir, por importancia. Al abrirlos en Gmail, salen de aquí</p>
        </div>
      </header>

      <div className="grid gap-x-9 gap-y-9 lg:grid-cols-[13.5rem_minmax(0,1fr)] xl:grid-cols-[13.5rem_minmax(0,1fr)_15.5rem]">
        <section className="min-w-0 lg:row-span-2 xl:row-span-1" aria-label="Bandejas">
          <div className="hidden lg:block"><Heading title="Bandejas" /></div>
          <div className="-mx-5 flex gap-1 overflow-x-auto px-5 pb-1 lg:-mx-3 lg:flex-col lg:gap-0.5 lg:overflow-visible lg:px-0 lg:pb-0">
            <button onClick={() => setChosen("")} aria-pressed={!chosen} className={tray(!chosen)}>
              <Dot color="var(--a-600)" /><span className="flex-1">Todas</span>
              <Count>{allUnread}</Count>
            </button>
            {work.length > 0 && <p className="hidden px-3 pb-1 pt-3.5 text-sm text-gray-600 lg:block">Trabajo</p>}
            {work.map((t) => <TrayButton key={t.email} {...trayProps(t)} />)}
            {mine.length > 0 && <p className="hidden px-3 pb-1 pt-3.5 text-sm text-gray-600 lg:block">Personales</p>}
            {mine.map((t) => <TrayButton key={t.email} {...trayProps(t)} />)}
          </div>
        </section>

        <div className="flex min-w-0 flex-col gap-8">
          {failed.length > 0 && (
            <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
              No he podido leer {failed.map((t) => t.label).join(", ")}. <Link href="/ajustes" className="font-medium underline">Revisar la cuenta</Link>
            </p>
          )}
          <section>
            <Heading title="Contesta primero" />
            {first.map((m) => <Mail key={m.id} m={m} {...info.get(m.account)!} />)}
            {first.length === 0 && <Empty>{reading ? "Leyendo…" : chosen ? "Nada urgente en esta bandeja." : "Nada urgente."}</Empty>}
          </section>
          <Later key={chosen} mails={later} info={info} reading={reading} />
        </div>

        <Senders key={chosen} senders={senders} info={info} reading={reading} all={!chosen} />
      </div>
      {read.some((x) => x.partial) && !reading && (
        <p className="mt-8 text-[13px] text-gray-500">Hay tanto correo que alguna bandeja no se ha leído entera. Puede faltar algo de las últimas semanas.</p>
      )}
    </div>
  );
}

type Info = Map<string, { label: string; color: string }>;

const Dot = ({ color, className = "" }: { color: string; className?: string }) => (
  <span aria-hidden="true" className={`h-2.5 w-2.5 shrink-0 rounded-full ${className}`} style={{ background: color }} />
);

const count = (n: number) => n.toLocaleString("es-ES", { useGrouping: "always" });

const Count = ({ children }: { children: string }) => (
  <span className="text-sm font-normal tabular-nums text-gray-600" title="Sin abrir">{children}</span>
);

const tray = (on: boolean) => `flex min-h-11 shrink-0 items-center gap-3 whitespace-nowrap rounded-xl px-3 text-left text-[15px] text-gray-900 lg:whitespace-normal ${on ? "bg-indigo-100 font-medium" : "hover:bg-gray-50"}`;

function TrayButton({ t, color, inbox, on, pick }: { t: Tray; color: string; inbox?: Inbox | "error"; on: boolean; pick: () => void }) {
  if (!t.connected) {
    return <Link href="/ajustes" title={t.email} className={tray(false)}><Dot color={color} /><span className="min-w-0 flex-1 lg:truncate">{t.label}</span><span className="text-[13px] font-normal text-gray-600">Por conectar</span></Link>;
  }
  return (
    <button onClick={pick} aria-pressed={on} title={t.email} className={tray(on)}>
      <Dot color={color} /><span className="min-w-0 flex-1 lg:truncate">{t.label}</span>
      <Count>{!inbox ? "…" : inbox === "error" ? "Error" : count(inbox.unread)}</Count>
    </button>
  );
}

const Mail = ({ m, label, color }: { m: WaitingMail; label: string; color: string }) => (
  <a href={m.link} target="_blank" rel="noopener noreferrer" className="group flex gap-3.5 border-t border-gray-200 py-3.5 text-[15px] leading-normal">
    <Dot color={color} className="mt-[7px]" />
    <span className="min-w-0 flex-1">
      <span className="flex gap-3">
        <span className="min-w-0 flex-1 truncate font-medium text-gray-900">{m.from}</span>
        <span className="shrink-0 text-sm text-gray-600">{ago(m.at)}</span>
      </span>
      <span className="block break-words text-gray-900">{m.subject}</span>
      {m.snippet && <span className="line-clamp-2 break-words text-sm text-gray-600">{m.snippet}</span>}
      <span className="mt-1 flex gap-3 text-sm text-gray-600">
        <span className="min-w-0 flex-1 truncate">{label}</span>
        <span className="font-medium text-indigo-600 group-hover:underline">Abrir en Gmail</span>
      </span>
    </span>
  </a>
);

const ShowAll = ({ n, onClick }: { n: number; onClick: () => void }) => (
  <button onClick={onClick} className="block w-full border-t border-gray-200 py-3 text-left text-sm font-medium text-indigo-600 hover:text-indigo-800">Ver los {n}</button>
);

function Later({ mails, info, reading }: { mails: WaitingMail[]; info: Info; reading: boolean }) {
  const [all, setAll] = useState(false);
  return (
    <section>
      <Heading title="Cuando puedas" note={mails.length ? "Último mes" : undefined} />
      {(all ? mails : mails.slice(0, LATER)).map((m) => <Mail key={m.id} m={m} {...info.get(m.account)!} />)}
      {!all && mails.length > LATER && <ShowAll n={mails.length} onClick={() => setAll(true)} />}
      {mails.length === 0 && <Empty>{reading ? "Leyendo…" : "Nada más por aquí."}</Empty>}
    </section>
  );
}

function Senders({ senders, info, reading, all: everyTray }: { senders: Sender[]; info: Info; reading: boolean; all: boolean }) {
  const [all, setAll] = useState(false);
  return (
    <section className="min-w-0 self-start rounded-[18px] bg-indigo-50 px-5 py-5 lg:col-start-2 xl:col-start-auto">
      <Heading title="Para vaciar" note={senders.length ? "Último mes" : undefined} />
      <p className="-mt-1 mb-3 text-sm text-gray-600">Avisos, promociones e invitaciones sin abrir</p>
      {(all ? senders : senders.slice(0, SENDERS)).map((s) => (
        <a key={s.id} href={s.link} target="_blank" rel="noopener noreferrer" className="group block border-t border-indigo-200 py-3 text-[15px]">
          <span className="flex gap-2.5 text-gray-900"><span className="min-w-0 flex-1 truncate font-medium">{s.name}</span><span>{s.count}</span></span>
          <span className="block truncate text-sm text-gray-600">{everyTray ? info.get(s.account)!.label : s.subject}</span>
          <span className="text-sm font-medium text-indigo-600 group-hover:underline">{s.count === 1 ? "Ver en Gmail" : "Ver todos en Gmail"}</span>
        </a>
      ))}
      {!all && senders.length > SENDERS && <ShowAll n={senders.length} onClick={() => setAll(true)} />}
      {senders.length === 0 && <p className="border-t border-indigo-200 py-3 text-[15px] text-gray-600">{reading ? "Leyendo…" : "Nada que quitar."}</p>}
    </section>
  );
}
