import { NextResponse } from "next/server";

export const runtime = "nodejs";

/**
 * POST /api/budgets/measure-vision
 * Recibe 1–4 fotogramas JPEG capturados automáticamente de un video de 5 s del sitio
 * y estima con Vision AI las medidas aproximadas de muros, pisos y cielorrasos
 * usando referencias arquitectónicas reales (puertas 2.10 m, baldosas, vanos).
 */
export async function POST(req: Request) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "OPENAI_API_KEY no configurada en el servidor." }, { status: 500 });
  }

  let body: { frames?: string[]; note?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }

  const frames = (body.frames ?? []).filter((f) => typeof f === "string" && f.startsWith("data:image/")).slice(0, 4);
  if (frames.length === 0) {
    return NextResponse.json({ error: "Envía al menos 1 fotograma del video o foto." }, { status: 400 });
  }

  const systemPrompt = `Eres un ingeniero presupuestador colombiano experto en levantamiento rápido de cantidades en obra por video/fotogrametría visual.
A partir de los fotogramas de un recorrido en video de un espacio (habitación, baño, cocina, fachada o local), estima medidas aproximadas REALISTAS usando referencias visuales estándar en Colombia:
- Puerta estándar: 2.10 m alto × 0.80–0.90 m ancho
- Altura libre típica de vivienda: 2.45–2.70 m
- Baldosa cerámica típica: 0.45×0.45 m o 0.60×0.60 m
- Mesón de cocina: 0.85–0.90 m alto × 0.60 m profundidad

Devuelve EXCLUSIVAMENTE un JSON válido con esta estructura:
{
  "summary": "Descripción breve de lo observado en el video (ej. Sala-comedor con 3 muros en pañete, piso cerámico y cielorraso plano).",
  "referenceUsed": "Referencia de escala detectada (ej. Puerta estándar ~2.10 m / altura libre ~2.60 m)",
  "items": [
    { "label": "Muros interiores (área neta sin vanos)", "widthM": 12.5, "heightM": 2.6, "qty": 1, "unit": "m²" },
    { "label": "Piso del espacio", "widthM": 4.2, "heightM": 3.5, "qty": 1, "unit": "m²" },
    { "label": "Cielorraso", "widthM": 4.2, "heightM": 3.5, "qty": 1, "unit": "m²" }
  ]
}
Sé conservador, realista y redondea a 2 decimales.`;

  try {
    const content: Array<{ type: string; text?: string; image_url?: { url: string; detail: string } }> = [
      {
        type: "text",
        text: `Analiza estos ${frames.length} fotogramas del recorrido en video y entrega las medidas aproximadas de muros, pisos, cielorrasos y elementos visibles.${body.note ? ` Nota del usuario: ${body.note}` : ""}`,
      },
      ...frames.map((url) => ({ type: "image_url", image_url: { url, detail: "low" } })),
    ];

    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        temperature: 0.2,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content },
        ],
      }),
      signal: AbortSignal.timeout(25000),
    });

    if (!res.ok) {
      const errTxt = await res.text().catch(() => "");
      return NextResponse.json({ error: `Vision AI error (${res.status}): ${errTxt.slice(0, 140)}` }, { status: 502 });
    }

    const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const raw = data.choices?.[0]?.message?.content ?? "{}";
    const parsed = JSON.parse(raw) as {
      summary?: string;
      referenceUsed?: string;
      items?: Array<{ label?: string; widthM?: number; heightM?: number; qty?: number; unit?: "m²" | "ml" | "und" }>;
    };

    const items = (parsed.items ?? [])
      .filter((it) => it && typeof it.label === "string")
      .map((it, idx) => ({
        id: `AI-${Date.now()}-${idx}`,
        label: String(it.label),
        widthM: Math.max(0.1, Number(it.widthM) || 3),
        heightM: Math.max(0.1, Number(it.heightM) || 2.6),
        qty: Math.max(1, Number(it.qty) || 1),
        unit: (it.unit === "ml" || it.unit === "und" ? it.unit : "m²") as "m²" | "ml" | "und",
      }));

    return NextResponse.json({
      summary: parsed.summary ?? "Espacio escaneado por video.",
      referenceUsed: parsed.referenceUsed ?? "Referencia arquitectónica estándar (puerta 2.10 m / altura ~2.60 m)",
      items,
    });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Error analizando video" }, { status: 500 });
  }
}
