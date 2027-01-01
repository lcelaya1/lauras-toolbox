"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import Icon, { type IconName } from "./Icons";

// The two blocks of work have a colour dot instead of an icon; "short" is for the phone bar.
const tools: { href: string; label: string; short?: string; icon?: IconName; dot?: string }[] = [
  { href: "/", label: "Hoy", icon: "sun" },
  { href: "/cuarto", label: "4º", dot: "#d9b93a" },
  { href: "/incubacion", label: "Incubación y aceleración", short: "I&A", dot: "#a08fc8" },
  { href: "/tasks", label: "Tareas", icon: "check" },
  { href: "/meetings", label: "Reuniones", icon: "calendar" },
  { href: "/recordings", label: "Grabaciones", short: "Audios", icon: "mic" },
  { href: "/mail", label: "Correos", icon: "mail" },
];

function Mark({ t, className }: { t: (typeof tools)[number]; className: string }) {
  if (t.icon) return <Icon name={t.icon} className={`h-5 w-5 shrink-0 ${className}`} />;
  return (
    <span aria-hidden="true" className="flex h-5 w-5 shrink-0 items-center justify-center">
      <span className="h-2.5 w-2.5 rounded-full" style={{ background: t.dot }} />
    </span>
  );
}

export default function Sidebar() {
  const path = usePathname();
  const isActive = (href: string) => path === href || (href === "/" && path === "/semana") || (href !== "/" && path.startsWith(href + "/"));

  return (
    <>
      <aside className="hidden md:flex w-60 shrink-0 flex-col px-3 pb-4 pt-6">
        <Link href="/" className="mb-8 px-3 font-serif text-[22px] leading-none tracking-tight text-gray-900">
          Laura&apos;s Toolbox
        </Link>

        <nav className="flex flex-1 flex-col gap-1">
          {tools.map((t) => {
            const active = isActive(t.href);
            return (
              <Link key={t.href} href={t.href} aria-current={active ? "page" : undefined}
                className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-colors ${t.href === "/tasks" ? "mt-4" : ""}
                  ${active
                    ? "bg-white font-medium text-gray-900 shadow-[0_1px_3px_rgb(0_0_0/0.08)]"
                    : "text-gray-700 hover:bg-white/50 hover:text-gray-900"}`}>
                <Mark t={t} className={active ? "text-indigo-600" : "text-gray-500"} />
                {t.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-3 px-3">
          <span className="flex h-8 w-8 select-none items-center justify-center rounded-full bg-indigo-600 font-serif text-sm text-white">L</span>
          <span className="truncate text-sm text-gray-700">Laura Celaya</span>
        </div>
      </aside>

      {/* Phone: the same sections as a bar at the bottom */}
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
