import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { listPriceItems } from "@/lib/prices";

export const runtime = "nodejs";

/**
 * GET /api/prices/base  (con sesión)
 * La base de precios de referencia del proyecto, para mostrarla en la app
 * (p. ej. mientras se genera un presupuesto). Solo lectura.
 */
export async function GET(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  const country = req.nextUrl.searchParams.get("country") ?? "colombia";
  try {
    const items = await listPriceItems(supabase, country);
    const body = {
      country,
      items: items.map((i) => ({ code: i.code ?? null, name: i.name, unit: i.unit, priceCop: i.priceCop, category: i.category })),
    };
    return NextResponse.json(body, { headers: { "cache-control": "private, max-age=300" } });
  } catch {
    return NextResponse.json({ error: "No se pudo leer la base de precios" }, { status: 502 });
  }
}
