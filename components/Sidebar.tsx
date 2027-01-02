"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import Icon, { type IconName } from "./Icons";
import { Avatar, useMe } from "./Profile";

// The two blocks of work have a colour dot instead of an icon; "short" is for the phone bar.
interface Tool { href: string; label: string; short?: string; icon?: IconName; dot?: string }

const WORK: Tool[] = [
  { href: "/", label: "Hoy", icon: "sun" },
  { href: "/cuarto", label: "4º", dot: "#d9b93a" },
  { href: "/incubacion", label: "Incubación y aceleración", short: "I&A", dot: "#6fa3cc" },
  { href: "/tasks", label: "Tareas", icon: "check" },
  { href: "/meetings", label: "Reuniones", icon: "calendar" },
  { href: "/recordings", label: "Grabaciones", short: "Audios", icon: "mic" },
  { href: "/mail", label: "Correos", icon: "mail" },
];

const PERSONAL: Tool[] = [
  { href: "/habitos", label: "Hábitos", icon: "squares" },
  { href: "/pasos", label: "Pasos", icon: "steps" },
  { href: "/menu", label: "Menú", icon: "bowl" },
];

function WorkOrPersonal({ personal, className }: { personal: boolean; className: string }) {
  const option = (href: string, label: string, on: boolean) => (
    <Link href={href} aria-current={on ? "true" : undefined}
      className={`flex min-h-9 flex-1 items-center justify-center rounded-full px-4 text-sm ${on ? "bg-white font-medium text-gray-900" : "text-gray-700 hover:text-gray-900"}`}>{label}</Link>
  );
  return <div className={`flex gap-1 rounded-full bg-white/45 p-1 ${className}`}>{option("/", "Trabajo", !personal)}{option("/habitos", "Personal", personal)}</div>;
}

function Mark({ t, className }: { t: Tool; className: string }) {
  if (t.icon) return <Icon name={t.icon} className={`h-5 w-5 shrink-0 ${className}`} />;
  return (
    <span aria-hidden="true" className="flex h-5 w-5 shrink-0 items-center justify-center">
      <span className="h-2.5 w-2.5 rounded-full" style={{ background: t.dot }} />
    </span>
  );
}

export default function Sidebar() {
  const path = usePathname(), me = useMe();
  const isActive = (href: string) => path === href || (href === "/" && path === "/semana") || (href !== "/" && path.startsWith(href + "/"));

  const personal = PERSONAL.some((t) => isActive(t.href));
  const tools = personal ? PERSONAL : WORK;

  return (
    <>
      <aside data-mode={personal ? "personal" : "work"} className="hidden md:flex w-64 shrink-0 flex-col px-3 pb-4 pt-6">
        <Link href="/" className="mb-5 px-3 font-serif text-[22px] leading-none tracking-tight text-gray-900">
          Laura&apos;s Toolbox
        </Link>

        <WorkOrPersonal personal={personal} className="mx-1 mb-5" />

        <nav className="flex flex-1 flex-col gap-1">
          {tools.map((t) => {
            const active = isActive(t.href);
            return (
              <Link key={t.href} href={t.href} aria-current={active ? "page" : undefined}
                className={`flex items-center gap-3 whitespace-nowrap rounded-xl px-3 py-2.5 text-sm transition-colors ${t.href === "/tasks" ? "mt-4" : ""}
                  ${active
                    ? "bg-white font-medium text-gray-900 shadow-[0_1px_3px_rgb(0_0_0/0.08)]"
                    : "text-gray-700 hover:bg-white/50 hover:text-gray-900"}`}>
                <Mark t={t} className={active ? "text-indigo-600" : "text-gray-500"} />
                {t.label}
              </Link>
            );
          })}
        </nav>

        <Link href="/ajustes" aria-current={path === "/ajustes" ? "page" : undefined}
          className={`flex items-center gap-3 rounded-xl px-3 py-2 ${path === "/ajustes" ? "bg-white shadow-[0_1px_3px_rgb(0_0_0/0.08)]" : "hover:bg-white/50"}`}>
          <Avatar me={me} />
          <span className="min-w-0">
            <span className="block truncate text-sm text-gray-900">{me?.name ?? "Laura Celaya"}</span>
            <span className="block text-[13px] text-gray-600">Ajustes</span>
          </span>
        </Link>
      </aside>

      {/* Phone: the switch at the top, and the same sections as a bar at the bottom */}
      <div className="flex items-center gap-2 px-3 py-2 md:hidden">
        <WorkOrPersonal personal={personal} className="ml-11 flex-1" />
        <Link href="/ajustes" aria-label="Ajustes" className="flex h-11 w-9 shrink-0 items-center justify-center"><Avatar me={me} /></Link>
      </div>
      <nav className="order-last flex shrink-0 px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1.5 md:hidden">
        {tools.map((t) => {
          const active = isActive(t.href);
          return (
            <Link key={t.href} href={t.href} aria-current={active ? "page" : undefined}
              className={`flex min-w-0 flex-1 flex-col items-center gap-1 rounded-xl py-2 text-[10.5px] ${active ? "bg-white font-medium text-gray-900" : "text-gray-600"}`}>
              <Mark t={t} className={active ? "text-indigo-600" : ""} />
              {t.short ?? t.label}
            </Link>
          );
        })}
      </nav>
    </>
  );
}
