"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import Icon, { type IconName } from "./Icons";

const tools: { href: string; label: string; short: string; icon: IconName }[] = [
  { href: "/recordings", label: "Mis grabaciones", short: "Grabaciones", icon: "mic" },
  { href: "/meetings", label: "Mis reuniones", short: "Reuniones", icon: "calendar" },
  { href: "/tasks", label: "Mis tareas", short: "Tareas", icon: "check" },
  { href: "/mail", label: "Mis correos", short: "Correos", icon: "mail" },
];

export default function Sidebar() {
  const path = usePathname();
  const isActive = (href: string) => path === href || path.startsWith(href + "/");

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
                className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-colors
                  ${active
                    ? "bg-white font-medium text-gray-900 shadow-[0_1px_3px_rgb(0_0_0/0.08)]"
                    : "text-gray-700 hover:bg-white/50 hover:text-gray-900"}`}>
                <Icon name={t.icon} className={`h-5 w-5 ${active ? "text-indigo-600" : "text-gray-500"}`} />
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

      {/* Phone: the same four sections as a bar at the bottom */}
      <nav className="order-last flex shrink-0 px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1.5 md:hidden">
        {tools.map((t) => {
          const active = isActive(t.href);
          return (
            <Link key={t.href} href={t.href} aria-current={active ? "page" : undefined}
              className={`flex flex-1 flex-col items-center gap-1 rounded-xl py-2 text-[11px] ${active ? "bg-white font-medium text-gray-900" : "text-gray-600"}`}>
              <Icon name={t.icon} className={`h-5 w-5 ${active ? "text-indigo-600" : ""}`} />
              {t.short}
            </Link>
          );
        })}
      </nav>
    </>
  );
}
