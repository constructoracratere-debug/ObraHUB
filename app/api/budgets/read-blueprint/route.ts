import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { listPriceItems } from "@/lib/prices";
import { readBlueprint } from "@/lib/blueprint/reader";

export const runtime = "nodejs";
export const maxDuration = 90;

/**
 * POST /api/budgets/read-blueprint
 * Body: { images: string[] (data URLs, máx. 6), trade: string, country?: string }
 * Traduce planos (arquitectónicos, eléctricos, hidráulicos, estructurales o de
 * taller) a palabras simples y entrega el conteo del oficio, los días y cuánto
 * cobrar, calculado con la base de precios del proyecto.
 */
export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });

  let body: { images?: string[]; imageBase64?: string; trade?: string; country?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }

  const images = Array.isArray(body.images) ? body.images : body.imageBase64 ? [body.imageBase64] : [];
  if (images.length === 0) {
    return NextResponse.json({ error: "Sube o toma una foto del plano." }, { status: 400 });
  }

  try {
    const prices = await listPriceItems(supabase, body.country ?? "colombia");
    const result = await readBlueprint({ images, trade: body.trade ?? "", prices });
    return NextResponse.json(result);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[read-blueprint]", msg.slice(0, 300));
    return NextResponse.json({ error: `No se pudo analizar el plano: ${msg.slice(0, 160)}` }, { status: 502 });
  }
}
