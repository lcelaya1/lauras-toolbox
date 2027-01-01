import type { Metadata } from "next";

// Public page: Google asks for a privacy policy to connect Laura's own Gmail accounts.
export const metadata: Metadata = { title: "Privacidad · Laura's Toolbox" };

export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-xl px-6 py-16 text-base leading-relaxed text-gray-800">
      <h1 className="mb-6 font-serif text-4xl text-gray-900">Privacidad</h1>
      <div className="flex flex-col gap-4">
        <p>Laura&apos;s Toolbox es una web personal. Solo la usa su propietaria, con sus propias cuentas, y nadie más puede entrar.</p>
        <p>Lee los correos de las cuentas que ella conecta, sin poder enviarlos, cambiarlos ni borrarlos, para enseñarle cuáles esperan respuesta. Los correos no se guardan en la web: se leen cada vez. Lo que sí se guarda, cifrado, es el permiso de cada cuenta.</p>
        <p>Su asistente, Claude, también puede leerlos cuando ella se lo pide o lo ha programado. No se venden, no se usan para publicidad y no se comparten con nadie más.</p>
        <p>El permiso se puede retirar en cualquier momento en <a className="underline" href="https://myaccount.google.com/connections">la cuenta de Google</a>.</p>
      </div>
    </main>
  );
}
