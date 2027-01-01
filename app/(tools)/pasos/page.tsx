"use client";

import { useState } from "react";
import Steps from "@/components/Steps";

const ADDRESS = "https://lauras-toolbox.vercel.app/api/steps";

// The steps of the week, and how to make the iPhone shortcut that sends them.
export default function StepsPage() {
  const [key, setKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function create() {
    if (!confirm("Si ya tenías una clave, dejará de funcionar. ¿Crear una nueva?")) return;
    setBusy(true);
    const res = await fetch("/api/steps/key", { method: "POST" }).catch(() => null);
    setBusy(false);
    if (res?.ok) setKey((await res.json()).key);
    else alert("No se ha podido crear la clave. Vuelve a intentarlo.");
  }

  return (
    <div className="page">
      <h1 className="page-title">Pasos</h1>
      <Steps />

      <details className="mt-10 border-t border-gray-200 pt-4">
      <summary className="cursor-pointer text-[15px] font-medium text-indigo-600">Cómo conectar el iPhone</summary>
      <p className="mt-4 text-gray-600">Abre esta página en el iPhone y crea un atajo nuevo. «Send to Toolbox» no se toca.</p>

      <ol className="mt-7 list-decimal space-y-4 pl-5 text-[15px] text-gray-900 marker:text-gray-500">
        <li>En Atajos, pulsa + y ponle de nombre <b className="font-medium">Mis pasos</b>.</li>
        <li>
          Añade <b className="font-medium">Buscar muestras de Salud</b>. Tipo: Pasos. Fecha de inicio: en los últimos 7 días. Agrupar por: Día.
        </li>
        <li>
          Añade <b className="font-medium">Obtener contenido de URL</b> y pega esta dirección:
          <Copy text={ADDRESS} />
        </li>
        <li>En esa acción, pulsa la flecha. Método: POST. Cuerpo de la solicitud: JSON.</li>
        <li>
          Añade tres campos de texto:
          <ul className="mt-2 space-y-3">
            <li>
              <Field>clave</Field> con tu clave:
              {key ? <><Copy text={key} /><span className="mt-1.5 block text-[13px] text-gray-600">Cópiala ahora: no se vuelve a mostrar.</span></>
                : <button onClick={create} disabled={busy} className="btn-primary mt-2 block">{busy ? "Creando…" : "Crear mi clave"}</button>}
            </li>
            <li><Field>dias</Field> con la variable Muestras de Salud. Púlsala y elige Fecha de inicio.</li>
            <li><Field>pasos</Field> con la variable Muestras de Salud. Púlsala y elige Valor.</li>
          </ul>
        </li>
        <li>Ejecútalo y acepta los permisos. Tiene que responder «Guardados los pasos de 7 días» o parecido.</li>
      </ol>
      </details>
    </div>
  );
}

const Field = ({ children }: { children: string }) => <code className="rounded-md bg-gray-100 px-1.5 py-0.5 text-sm">{children}</code>;

function Copy({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <span className="mt-2 flex items-center gap-2">
      <code className="min-w-0 flex-1 select-all break-all rounded-xl bg-gray-100 px-3 py-2 text-[13px]">{text}</code>
      <button onClick={() => navigator.clipboard.writeText(text).then(() => setCopied(true)).catch(() => {})} className="btn shrink-0">{copied ? "Copiado" : "Copiar"}</button>
    </span>
  );
}
