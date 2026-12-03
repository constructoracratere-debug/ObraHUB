import { NextRequest, NextResponse } from "next/server";
import { isValidLinkId, signQuoteLink } from "@/lib/quotes/link-store";

export const runtime = "nodejs";

/**
 * POST /api/quotes/sign  (público: lo usa el cliente en el enlace)
 * body: { id, name, idNumber, signature (PNG en data URL) }
 */
export async function POST(req: NextRequest) {
  let body: { id?: string; name?: string; idNumber?: string; signature?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }
  const id = String(body.id ?? "");
  const name = String(body.name ?? "").trim();
  const idNumber = String(body.idNumber ?? "").trim();
  const signature = String(body.signature ?? "");
  if (!isValidLinkId(id)) return NextResponse.json({ error: "Enlace inválido" }, { status: 400 });
  if (name.length < 3) return NextResponse.json({ error: "Escribe tu nombre completo." }, { status: 400 });
  if (idNumber.length < 4) return NextResponse.json({ error: "Escribe tu cédula o NIT." }, { status: 400 });
  if (!signature.startsWith("data:image/png;base64,") || signature.length < 500) {
    return NextResponse.json({ error: "Firma en el recuadro con el dedo o el mouse." }, { status: 400 });
  }
  try {
    const signed = await signQuoteLink(id, { name, idNumber, signature });
    if (!signed) return NextResponse.json({ error: "No se encontró la cotización de este enlace." }, { status: 404 });
    return NextResponse.json({ signed });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "No se pudo guardar la firma" }, { status: 502 });
  }
}
