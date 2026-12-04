import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { cleanPayload, isValidLinkId, getQuoteLink, listApprovals, saveQuoteLink, type QuoteLinkPayload } from "@/lib/quotes/link-store";

export const runtime = "nodejs";

/**
 * POST /api/quotes/link  (con sesión)  body: cotización → { url, id }
 * Crea el enlace corto que el contratista le manda al cliente.
 */
export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });

  let body: Partial<QuoteLinkPayload>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }
  if (!Array.isArray(body.items) || body.items.length === 0) {
    return NextResponse.json({ error: "La cotización no tiene partidas." }, { status: 400 });
  }
  try {
    const id = await saveQuoteLink(cleanPayload(body), user.id);
    const origin = req.nextUrl.origin;
    return NextResponse.json({ id, url: `${origin}/approve/${id}` });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "No se pudo crear el enlace" }, { status: 502 });
  }
}

/**
 * GET /api/quotes/link?id=   (público: lo abre el cliente desde WhatsApp)
 *   → la cotización y, si ya firmó, la firma.
 * GET /api/quotes/link       (con sesión)
 *   → las cotizaciones del contratista con su estado de firma.
 */
export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("id");
  if (!id) {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
    const list = await listApprovals(user.id);
    return NextResponse.json({ table: list !== null, approvals: list ?? [] }, { headers: { "cache-control": "no-store" } });
  }
  if (!isValidLinkId(id)) return NextResponse.json({ error: "Enlace inválido" }, { status: 400 });
  const found = await getQuoteLink(id);
  if (!found) return NextResponse.json({ error: "Enlace no encontrado" }, { status: 404 });
  const headers = { "cache-control": "no-store" };
  return NextResponse.json(found, { headers });
}
