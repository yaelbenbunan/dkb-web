import type { Metadata } from "next";
import { enlaceDesdeCodigo, negocioDeLead } from "@/lib/propuesta-db";
import { Comentar } from "./Comentar";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Tu propuesta de web" };

/** La propuesta del cliente para comentarla con pines. Sin decir por qué un enlace no vale. */
export default async function PropuestaPage({ params }: { params: Promise<{ codigo: string }> }) {
  const { codigo } = await params;
  const enlace = await enlaceDesdeCodigo(codigo, new Date());
  const negocio = enlace ? await negocioDeLead(enlace.lead_id) : null;
  if (!enlace || !negocio) {
    return (
      <main className="grid min-h-svh place-items-center bg-[radial-gradient(60%_60%_at_50%_30%,#123a73,#0f172a)] px-6 text-center">
        <p className="max-w-sm">
          <b className="mb-2 block text-2xl">Este enlace ya no está activo</b>
          Si necesitas ver tu propuesta, escríbenos y te mandamos uno nuevo.
        </p>
      </main>
    );
  }
  return <Comentar codigo={codigo} negocio={negocio} />;
}
