import { createClient } from "@/lib/supabase/server";
import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

/**
 * POST /api/budgets/receipt-ocr
 * Lee la foto de una factura de ferretería, remisión o recibo de nómina
 * y extrae proveedor, fecha, monto en COP y capítulo de obra.
 */
export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "OPENAI_API_KEY no configurada." }, { status: 500 });
  }
  let body: { imageBase64?: string; chapters?: string[] };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }
  if (!body.imageBase64) {
    return NextResponse.json({ error: "Falta la foto de la factura o recibo." }, { status: 400 });
  }

  const chapterHint = (body.chapters ?? []).join(", ") || "Preliminares, Estructura, Mampostería, Instalaciones, Acabados, Pintura";

  try {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        temperature: 0.1,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content: `Eres un contador de obra en Colombia. Lee esta foto de factura/recibo de ferretería o nómina y devuelve SOLO JSON:
{
  "vendor": "Nombre proveedor o ferretería",
  "date": "YYYY-MM-DD",
  "amountCOP": 185000,
  "chapter": "El capítulo más cercano de esta lista: ${chapterHint}",
  "description": "Resumen corto de lo comprado o pagado"
}`,
          },
          {
            role: "user",
            content: [
              { type: "text", text: "Extrae los datos exactos de este recibo/factura de obra en pesos colombianos (COP)." },
              { type: "image_url", image_url: { url: body.imageBase64, detail: "low" } },
            ],
          },
        ],
      }),
    });
    if (!res.ok) return NextResponse.json({ error: "No se pudo leer la factura." }, { status: 502 });
    const data = await res.json();
    const parsed = JSON.parse(data.choices?.[0]?.message?.content ?? "{}");
    return NextResponse.json({
      vendor: String(parsed.vendor ?? "Ferretería / Proveedor"),
      date: String(parsed.date ?? new Date().toISOString().slice(0, 10)),
      amountCOP: Math.max(0, Math.round(Number(parsed.amountCOP) || 0)),
      chapter: String(parsed.chapter ?? (body.chapters?.[0] || "General")),
      description: String(parsed.description ?? "Compra de obra"),
    });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Error leyendo recibo" }, { status: 500 });
  }
}
