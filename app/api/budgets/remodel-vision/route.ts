import { createClient } from "@/lib/supabase/server";
import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "OPENAI_API_KEY no configurada en el servidor." }, { status: 500 });
  }

  let body: {
    imageBase64?: string;
    frames?: string[];
    spaceType?: string;
    style?: string;
    specs?: string;
    city?: string;
    tradeLabel?: string;
    /** Todos los oficios elegidos en el paso 1: la captura presupuesta solo esos. */
    trades?: string[];
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }

  const frames = (body.frames ?? []).filter((f) => typeof f === "string" && f.startsWith("data:image/")).slice(0, 10);
  if (frames.length === 0 && typeof body.imageBase64 === "string" && body.imageBase64.startsWith("data:image/")) {
    frames.push(body.imageBase64);
  }
  if (frames.length === 0) {
    return NextResponse.json({ error: "Graba el video de 20s o sube una foto del espacio actual." }, { status: 400 });
  }

  const spaceType = body.spaceType || "Lo que muestra el video (Auto)";
  const style = body.style || "Moderno Contemporáneo";
  const specs = (body.specs ?? "").trim();
  const city = body.city || "Bogotá / Cundinamarca";
  const tradeLabel = (body.tradeLabel ?? "").trim();
  const tradesLabel = (Array.isArray(body.trades) ? body.trades : []).filter((t) => typeof t === "string" && t.trim()).slice(0, 8).join(" · ") || tradeLabel;

  try {
    // 1) Análisis técnico + cantidades reales + cronograma + verificación normativa (RETIE / RAS / NTC)
    const visionRes = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        temperature: 0.25,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content: `Eres un arquitecto e ingeniero de costos senior en Colombia (experto en remodelaciones, presupuestos APU, RETIE, RAS/NTC 1500 y cronogramas reales de obra).
Analizas la foto del estado ACTUAL de un espacio y generas una propuesta REALISTA, CONSTRUCTIBLE y NORMATIVA para entregar al cliente.

Devuelve EXCLUSIVAMENTE un JSON con esta estructura exacta:
{
  "diagnostico": "Descripción concisa (2-3 frases) del estado actual visible en la foto y qué se debe demoler/corregir.",
  "propuesta": "Descripción arquitectónica clara (2-3 frases) de la remodelación propuesta manteniendo la geometría real del espacio.",
  "normaCheck": [
    { "norma": "RETIE", "detalle": "Circuito dedicado 20A con toma GFCI a >0.60m de zonas húmedas" },
    { "norma": "RAS / NTC 1500", "detalle": "Desagüe PVC Ø2\" con pendiente 2% y acoples accesibles" }
  ],
  "cantidades": [
    { "codigo": "REM-01", "descripcion": "Demolición enchape y mesón existente incl. retiro de escombros", "unidad": "m2", "cantidad": 12, "valorUnitarioCOP": 58000 }
  ],
  "cronograma": [
    { "fase": "1. Demolición y retiro de escombros", "dias": 2, "detalle": "Desmonte muebles, picado enchape y limpieza" }
  ],
  "renderPrompt": "Photorealistic interior architectural photography of a newly remodeled [space] keeping the exact camera perspective and room layout, [style], [materials], warm natural daylight + concealed LED lighting, magazine quality, ultra realistic, no text, no watermark."
}

Reglas:
- Cantidades REALES según el tamaño visible del espacio (6 a 10 ítems APU con precios unitarios reales 2026 en COP para ${city}).
- Cronograma REALISTA en días hábiles (4 a 6 fases, total 8 a 25 días según alcance).
- Incluye SIEMPRE 2 a 4 chequeos normativos colombianos reales (RETIE, RAS/NTC 1500, NTC 2505 gas si es cocina, NSR-10 si toca muros).`,
          },
          {
            role: "user",
            content: [
              {
                type: "text",
                text: `Oficio seleccionado: ${tradesLabel || "General / Remodelación"}\nEspacio: ${spaceType}\nEstilo deseado: ${style}\nEspecificaciones adicionales del usuario: ${specs || "(Ninguna — deduce el 100% de lo que realmente se ve en el video)"}\nCiudad: ${city}\nREGLA ESTRICTA: Limítate EXCLUSIVAMENTE a los elementos que realmente aparecen en los ${frames.length} fotogramas del video y al oficio seleccionado (por ejemplo, si el oficio es Carpintería y el video muestra puertas, presupuesta puertas, marcos, chapas, clósets o muebles en madera/RH — JAMÁS inventes mesones de cocina ni desagües si no aparecen en el video).`,
              },
              ...frames.map((url) => ({ type: "image_url" as const, image_url: { url, detail: "low" as const } })),
            ],
          },
        ],
      }),
    });

    if (!visionRes.ok) {
      const errTxt = await visionRes.text();
      return NextResponse.json({ error: `Error analizando foto (${visionRes.status}): ${errTxt.slice(0, 160)}` }, { status: 502 });
    }

    const visionJson = await visionRes.json();
    const raw = visionJson.choices?.[0]?.message?.content ?? "{}";
    const parsed = JSON.parse(raw);

    // 2) Generar Render fotorrealista del "Después" con DALL·E 3 (degrada graciosamente si falla)
    let renderUrl: string | null = null;
    try {
      const imgRes = await fetch("https://api.openai.com/v1/images/generations", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: "dall-e-3",
          prompt: String(
            parsed.renderPrompt ||
              `Photorealistic interior architectural render of a modern remodeled ${spaceType} in ${style} style, ${specs}, warm lighting, ultra realistic photography, no text`,
          ).slice(0, 950),
          n: 1,
          size: "1024x1024",
          quality: "standard",
        }),
      });
      if (imgRes.ok) {
        const imgJson = await imgRes.json();
        renderUrl = imgJson.data?.[0]?.url ?? null;
      }
    } catch {
      renderUrl = null;
    }

    const cantidades: Array<{ codigo: string; descripcion: string; unidad: string; cantidad: number; valorUnitarioCOP: number }> =
      Array.isArray(parsed.cantidades) ? parsed.cantidades : [];
    const cronograma: Array<{ fase: string; dias: number; detalle: string }> =
      Array.isArray(parsed.cronograma) ? parsed.cronograma : [];

    const totalEstimado = cantidades.reduce((s, c) => s + (Number(c.cantidad) || 0) * (Number(c.valorUnitarioCOP) || 0), 0);
    const totalDias = cronograma.reduce((s, f) => s + (Number(f.dias) || 0), 0);

    const promptParaPresupuesto = [
      `Remodelación de ${spaceType} — Estilo ${style} (${city}).`,
      `Especificaciones: ${specs}`,
      `Ítems y cantidades medidas en sitio:`,
      ...cantidades.map((c) => `- ${c.descripcion}: ${c.cantidad} ${c.unidad}`),
      `Duración estimada de obra: ${totalDias} días hábiles. Incluir cumplimiento RETIE y RAS.`,
    ].join("\n");

    return NextResponse.json({
      diagnostico: parsed.diagnostico ?? "",
      propuesta: parsed.propuesta ?? "",
      normaCheck: Array.isArray(parsed.normaCheck) ? parsed.normaCheck : [],
      cantidades,
      cronograma,
      totalEstimado,
      totalDias,
      renderUrl,
      promptParaPresupuesto,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: `Fallo en Remodelación IA: ${msg.slice(0, 180)}` }, { status: 500 });
  }
}
