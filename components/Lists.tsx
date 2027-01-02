import Link from "next/link";
import type { TodayCalendar } from "@/lib/calendar";
import type { TaskView } from "@/lib/meetings-tasks";

// Pieces shared by "Hoy", "Semana" and the block pages.

export const CATEGORY: Record<string, string> = { "4o": "4º", COPSUP: "COP / SUP" };

export function post(url: string, body: unknown) {
  return fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
}

export function Heading({ title, count, note, href }: { title: string; count?: number; note?: string; href?: string }) {
  return (
    <div className="mb-2 flex items-baseline justify-between gap-3">
      <h2 className="font-serif text-[22px] leading-tight text-gray-900">{href ? <Link href={href} className="hover:text-indigo-600">{title}</Link> : title}</h2>
      {count !== undefined && <span className="font-serif text-[22px] leading-tight lining-nums text-gray-900">{count}</span>}
      {note && <span className="text-[13px] text-gray-500">{note}</span>}
    </div>
  );
}

export const Empty = ({ children }: { children: React.ReactNode }) => (
  <p className="border-t border-gray-200 py-3 text-[15px] text-gray-500">{children}</p>
);

export const More = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <Link href={href} className="block border-t border-gray-200 py-3 text-sm font-medium text-indigo-600 hover:text-indigo-800">{children}</Link>
);

export function Row({ t, done, late, meta, onToggle }: { t: TaskView; done: boolean; late?: boolean; meta: string; onToggle: (t: TaskView) => void }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-start gap-3 border-t border-gray-200 py-2.5 text-[15px]">
      <input type="checkbox" checked={done} onChange={() => onToggle(t)} className="check mt-[3px]" />
      <span className={`min-w-0 flex-1 break-words ${done ? "text-gray-500 line-through" : "text-gray-900"}`}>{t.text}</span>
      <span className={`shrink-0 pt-0.5 text-[13px] ${late && !done ? "text-[#9a4a22]" : "text-gray-600"}`}>{done ? "Hecha" : meta}</span>
    </label>
  );
}

/** The switch between the two views of "Hoy". */
export function DayOrWeek({ week }: { week?: boolean }) {
  const option = (href: string, label: string, on: boolean) => (
    <Link href={href} aria-current={on ? "page" : undefined}
      className={`flex min-h-9 items-center rounded-full px-4.5 text-[15px] ${on ? "bg-white font-medium text-gray-900" : "text-gray-700 hover:text-gray-900"}`}>{label}</Link>
  );
  return <div className="flex w-fit gap-1 rounded-full bg-gray-100 p-1">{option("/", "Día", !week)}{option("/semana", "Semana", !!week)}</div>;
}

const CONNECT_CALENDAR = "/api/mail/oauth/start?account=laura.celaya%40teamlabs.es&from=hoy";

export function CalendarOff({ status }: { status: Exclude<TodayCalendar["status"], "ok"> }) {
  if (status !== "not_connected") {
    return <Empty>{status === "api_off" ? "Falta activar Google Calendar en el proyecto de Google Cloud." : "No se ha podido leer tu calendario."}</Empty>;
  }
  return (
    <div className="border-t border-gray-200 pt-4">
      <div className="rounded-2xl bg-indigo-50 px-5 py-5">
        <p className="text-[15px] text-gray-700">Aquí verás tus reuniones y lo que hablasteis la última vez.</p>
        <a href={CONNECT_CALENDAR} className="btn-primary mt-4">Conectar mi calendario</a>
      </div>
    </div>
  );
}
