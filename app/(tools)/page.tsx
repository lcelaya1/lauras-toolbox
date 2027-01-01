import Link from "next/link";
import Icon, { type IconName } from "@/components/Icons";

const tools: { href: string; icon: IconName; tint: string; title: string; description: string }[] = [
  { href: "/recordings", icon: "mic", tint: "from-[#cfded8] to-[#e9eee4]", title: "Mis grabaciones", description: "Tus audios, con resumen y transcripción." },
  { href: "/meetings", icon: "calendar", tint: "from-[#f1e3c6] to-[#f8f2e4]", title: "Mis reuniones", description: "Las notas de Granola, guardadas para siempre." },
  { href: "/tasks", icon: "check", tint: "from-[#dcd6ea] to-[#f0ecf4]", title: "Mis tareas", description: "Lo que sale de las reuniones y lo que añades tú." },
  { href: "/mail", icon: "mail", tint: "from-[#f0d5c8] to-[#f8ece4]", title: "Mis correos", description: "Los buzones que lee el morning brief." },
];

export default function Home() {
  return (
    <div className="page">
      <h1 className="page-title mb-8 md:text-[40px]">Hola, Laura</h1>
      <div className="grid gap-4 sm:grid-cols-2">
        {tools.map((t) => (
          <Link key={t.href} href={t.href} className="card group overflow-hidden transition-shadow hover:shadow-[0_6px_24px_rgb(0_0_0/0.07)]">
            <div className={`flex h-20 items-end bg-linear-to-br px-5 pb-4 text-gray-800 md:h-28 ${t.tint}`}>
              <Icon name={t.icon} className="h-7 w-7" />
            </div>
            <div className="px-5 py-4">
              <p className="section-title">{t.title}</p>
              <p className="mt-1 text-sm leading-relaxed text-gray-500">{t.description}</p>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
