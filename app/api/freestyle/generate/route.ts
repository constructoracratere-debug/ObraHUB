import { NextResponse } from "next/server";
import OpenAI from "openai";
import { sanitizeFreestyle, type FreestyleModel } from "@/lib/freestyle/schema";
import { checkFreestyle } from "@/lib/freestyle/check";
import { freestyleTakeoff } from "@/lib/freestyle/takeoff";
import { freestyleProjections } from "@/lib/freestyle/views";

export const maxDuration = 60;

const SYSTEM_PROMPT = `Eres un ingeniero estructural y arquitecto paramétrico experto en Colombia (NSR-10 Título G.12 guadua, Título G timberframe, Título F steelframe).
Devuelve ÚNICAMENTE un JSON válido de tipo FreestyleModel (sin markdown, sin texto fuera del JSON):
{
  "version": 1,
  "name": "Nombre descriptivo",
  "system": "guadua" | "timberframe" | "steelframe" | "mixto",
  "typology": "umbral" | "paradero" | "kiosko" | "gradas" | "centro_comunitario" | "mirador" | "pergola" | "libre",
  "description": "Resumen constructivo breve",
  "nodes": [{ "id": "B1", "x": 0.5, "y": 2.0, "z": 0, "role": "apoyo" | "nudo" | "cumbrera" | "alero" | "grada" }],
  "members": [{
    "id": "C1", "from": "B1", "to": "T1",
    "role": "columna" | "viga" | "par" | "tirante" | "diagonal" | "correa" | "riostra" | "grada",
    "material": "guadua" | "madera" | "acero",
    "profile": { "kind": "guadua_hueca", "d": 0.12, "t": 0.015 }
             | { "kind": "madera_rect", "w": 0.14, "h": 0.22 }
             | { "kind": "acero_i", "d": 0.18, "b": 0.12, "tw": 0.007, "tf": 0.011 }
             | { "kind": "acero_tubo", "w": 0.08, "h": 0.08, "t": 0.004 }
  }],
  "surfaces": [{ "id": "CUB1", "kind": "cubierta" | "esterilla" | "panel" | "grada" | "placa_piso", "corners": [[0,0,3],[6,0,3],[6,4,3.4],[0,4,3.4]], "thickness": 0.05, "material": "Cubierta" }]
}
Reglas estrictas:
1. Todos los apoyos ("apoyo") tienen z=0.
2. Toda barra conecta 2 nodos reales. No dejes barras flotando.
3. En guadua, mantén luces <= 3.2 m entre apoyos/nudos para cumplir NSR-10 G.12.
4. Si recibes currentModel, modifícalo según la instrucción preservando lo que el usuario no pidió cambiar.`;

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const prompt = String(body.prompt ?? "").trim();
    const currentModel = body.currentModel as FreestyleModel | undefined;
    const imageDataUrl = typeof body.imageDataUrl === "string" && body.imageDataUrl.startsWith("data:image/") ? body.imageDataUrl : null;
    if (!prompt && !imageDataUrl) {
      return NextResponse.json({ error: "Escribe una instrucción o sube una imagen de referencia." }, { status: 400 });
    }

    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ error: "OPENAI_API_KEY no configurada." }, { status: 500 });
    }

    const client = new OpenAI({ apiKey });
    const userContent: Array<OpenAI.Chat.Completions.ChatCompletionContentPart> = [];
    const textParts = [
      prompt ? `Instrucción: ${prompt}` : "Analiza la imagen de referencia y construye el modelo estructural paramétrico equivalente.",
      currentModel ? `Modelo actual (edítalo según la instrucción):\n${JSON.stringify(currentModel)}` : "",
    ].filter(Boolean);
    userContent.push({ type: "text", text: textParts.join("\n\n") });
    if (imageDataUrl) {
      userContent.push({ type: "image_url", image_url: { url: imageDataUrl } });
    }

    const resp = await client.chat.completions.create({
      model: imageDataUrl ? "gpt-4o" : "gpt-4o-mini",
      temperature: 0.25,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: userContent },
      ],
    });

    const rawText = resp.choices[0]?.message?.content ?? "{}";
    const parsed = JSON.parse(rawText);
    const model = sanitizeFreestyle(parsed);
    if (model.members.length === 0) {
      return NextResponse.json({ error: "El modelo generado no tiene barras válidas. Intenta dar dimensiones o forma más clara." }, { status: 422 });
    }

    return NextResponse.json({
      model,
      check: checkFreestyle(model),
      takeoff: freestyleTakeoff(model),
      projections: freestyleProjections(model),
    });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Error generando modelo Freestyle" }, { status: 500 });
  }
}
