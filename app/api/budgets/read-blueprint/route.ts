import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * POST /api/budgets/read-blueprint
 * Lee una foto o captura de cualquier plano (arquitectónico, eléctrico, hidráulico,
 * estructural o de taller) y lo traduce a español MUY SIMPLE para un oficial/maestro,
 * entregando conteos exactos para su oficio, días estimados y CUÁNTO COBRAR en COP.
 */
export async function POST(req: NextRequest) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "OPENAI_API_KEY no configurada." }, { status: 500 });
  }

  let body: { imageBase64?: string; tradeLabel?: string; city?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }

  if (!body.imageBase64) {
    return NextResponse.json({ error: "Sube o toma una foto del plano." }, { status: 400 });
  }

  const trade = body.tradeLabel || "Obra General / Construcción";
  const city = body.city || "Colombia (Bogotá / Cundinamarca)";

  try {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        temperature: 0.2,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content: `Eres un maestro de obra e ingeniero residente colombiano que explica planos técnicos en PALABRAS MUY SIMPLES (como explicándole a alguien que no sabe leer planos) para que un oficial o contratista sepa exactamente QUÉ HACER, QUÉ COMPRAR, CUÁNTO TIEMPO TOMA y CUÁNTO COBRAR en ${city}.

Devuelve EXCLUSIVAMENTE este JSON:
{
  "resumenSimple": "Explicación clara en 3 frases muy sencillas (cero jerga complicada) de qué muestra este plano y qué le toca hacer al oficio seleccionado.",
  "conteo": [
    { "item": "Tomas dobles / puntos eléctricos", "cantidad": 14, "unidad": "und", "nota": "Distribuidos en sala, cocina y 2 alcobas" }
  ],
  "tiempoDias": 6,
  "cuadrilla": "1 oficial + 1 ayudante",
  "rangoCobroCOP": {
    "soloManoDeObra": 1800000,
    "todoCostoRecomendado": 4200000,
    "todoCostoPremium": 5400000
  },
  "consejosClave": [
    "Verifica en obra si las regatas son en ladrillo o concreto antes de cerrar precio."
  ]
}

Reglas:
- Enfócate 100% en el oficio "${trade}" (ej. si es Electricidad: acometidas, tableros, circuitos, metros de cable, conduit, tomas, interruptores, luminarias; si es Hierro/Armadura: varillas 6m, flejes, alambre #18, kg de acero; si es Mampostería: m² de muro, ladrillos, mortero; si es Plomería: puntos hidráulicos, desagües, metros de tubo PVC; si es Obra Blanca/Pintura: m² de estuco, pintura, enchape).
- Precios 100% REALISTAS de Colombia 2026 en COP (nunca inflados ni multiplicando jornales por m²).`,
          },
          {
            role: "user",
            content: [
              {
                type: "text",
                text: `Oficio del usuario: ${trade}\nCiudad: ${city}\nLee este plano, explícalo en palabras muy simples y dime exactamente qué cantidades tiene para este oficio, cuántos días toma y cuánto cobrar en COP.`,
              },
              { type: "image_url", image_url: { url: body.imageBase64, detail: "high" } },
            ],
          },
        ],
      }),
    });

    if (!res.ok) {
      return NextResponse.json({ error: "No se pudo analizar el plano. Intenta con una foto más nítida." }, { status: 502 });
    }
    const data = await res.json();
    const parsed = JSON.parse(data.choices?.[0]?.message?.content ?? "{}");
    const conteo: Array<{ item: string; cantidad: number; unidad: string; nota?: string }> =
      Array.isArray(parsed.conteo) ? parsed.conteo : [];

    const promptParaPresupuesto = [
      `Presupuesto APU para oficio: ${trade} (${city}) — leído desde plano del cliente.`,
      `Resumen del trabajo: ${parsed.resumenSimple ?? ""}`,
      `Cantidades identificadas en el plano:`,
      ...conteo.map((c) => `- ${c.item}: ${c.cantidad} ${c.unidad}${c.nota ? ` (${c.nota})` : ""}`),
      `Duración estimada: ${parsed.tiempoDias ?? 5} días (${parsed.cuadrilla ?? "1 oficial + 1 ayudante"}).`,
    ].join("\n");

    return NextResponse.json({
      resumenSimple: parsed.resumenSimple ?? "",
      conteo,
      tiempoDias: Number(parsed.tiempoDias) || 5,
      cuadrilla: parsed.cuadrilla ?? "1 oficial + 1 ayudante",
      rangoCobroCOP: parsed.rangoCobroCOP ?? { soloManoDeObra: 0, todoCostoRecomendado: 0, todoCostoPremium: 0 },
      consejosClave: Array.isArray(parsed.consejosClave) ? parsed.consejosClave : [],
      promptParaPresupuesto,
    });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Error analizando plano" }, { status: 500 });
  }
}
