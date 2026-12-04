/**
 * 📐 LECTOR DE PLANOS PARA OFICIALES — "no sé leer planos, ¿cuánto cobro?"
 *
 * Dos pasos separados a propósito:
 *  1. LECTURA: la IA transcribe lo que literalmente dice la lámina (título,
 *     cuadros, símbolos contados, cotas). Aquí NO se calcula nada.
 *  2. CÁLCULO: con esa transcripción + el oficio + la base de precios, la IA
 *     deriva las cantidades citando el dato de origen.
 * Los totales (días, mano de obra, materiales, precio a cobrar) los calcula
 * ESTE CÓDIGO con los jornales de la base — la IA no pone precios totales,
 * porque tiende a repetir los ejemplos del prompt en vez de calcular.
 */

import type { PriceItem } from "@/lib/prices";
import { sanitizeCounts } from "./quantities";
import { spacesFromReading, type PlanSpace } from "../plan-map";

export type SheetReading = {
  tipo: string;
  titulo: string;
  escala: string;
  /** 0–100: qué tan claro quedó el contenido útil de la lámina */
  legible: number;
  tablas: Array<{ nombre: string; filas: string[][] }>;
  simbolos: Array<{ descripcion: string; cantidad: number; origen: string }>;
  cotas: string[];
  areas: Array<{ espacio: string; m2: number | null }>;
  /** solo en plantas: tramos de muro con su longitud (por cota o estimada con la escala) */
  muros: Array<{ ubicacion: string; longitudM: number; origen: string }>;
  /** solo en plantas o fachadas: puertas y ventanas con sus medidas */
  vanos: Array<{ tipo: string; ubicacion: string; anchoM: number; altoM: number | null }>;
  /** altura libre escrita en cortes o fachadas (null si no aparece) */
  alturaLibreM: number | null;
  /** 📍 solo en plantas: caja de cada espacio con nombre, en coordenadas de la imagen (0 a 1) */
  espaciosPos?: Array<{ nombre: string; x0: number; y0: number; x1: number; y1: number }>;
  notas: string[];
  partesIlegibles: string[];
};

export type CountMaterial = {
  nombre: string;
  /** código en la base de precios, o null si es un precio estimado */
  codigo: string | null;
  cantidad: number;
  unidad: string;
  precioUnitarioCOP: number;
  esEstimado: boolean;
  /** true = la cantidad la puso el código (rendimiento estándar), no venía así de la IA */
  ajustado?: boolean;
};

export type CountItem = {
  item: string;
  cantidad: number;
  unidad: string;
  /** dato de la lámina del que sale esta cantidad */
  origen: string;
  rendimiento: string;
  dias: number;
  /** true = la cantidad se estimó (por escala o por rendimiento), no está escrita en el plano */
  estimada: boolean;
  materiales: CountMaterial[];
  nota: string;
};

export type BlueprintResult = {
  sirve: boolean;
  resumenSimple: string;
  faltan: string[];
  lecturas: SheetReading[];
  conteo: CountItem[];
  tiempoDias: number;
  cuadrilla: string;
  jornalDiarioCOP: number;
  precio: {
    manoDeObra: number;
    materiales: number;
    costoDirecto: number;
    /** costo directo + 25% (administración, imprevistos y utilidad), sin IVA */
    recomendado: number;
    /** costo directo + 35%, para acabados de primera línea */
    premium: number;
    materialesSinPrecio: number;
  };
  consejos: string[];
  advertencias: string[];
  promptParaPresupuesto: string;
  /** 📍 espacios del plano numerados con su posición (vacío si ninguna lámina es una planta con espacios) */
  espacios: PlanSpace[];
  /** índice (0 based) de la lámina de donde salieron los espacios: es la imagen del plano */
  laminaPlano: number | null;
};

const API = "https://api.openai.com/v1/chat/completions";

async function chatJson(apiKey: string, model: string, messages: Array<{ role: string; content: unknown }>, temperature: number): Promise<any> {
  const res = await fetch(API, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ model, temperature, response_format: { type: "json_object" }, messages }),
  });
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`IA no disponible (${res.status}): ${txt.slice(0, 140)}`);
  }
  const data = await res.json();
  return JSON.parse(data.choices?.[0]?.message?.content ?? "{}");
}

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : Number(String(v ?? "").replace(/[^\d.\-]/g, "")) || 0);
const str = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : String(v));

// ── PASO 1 · LECTURA ────────────────────────────────────────────────────────

const READ_PROMPT = `Eres un dibujante de obra que TRANSCRIBE planos técnicos para alguien que no sabe leerlos.
Recibes la foto de UNA lámina o plano. Tu único trabajo es escribir lo que literalmente se ve. NO calcules, NO presupuestes, NO inventes.

Devuelve SOLO JSON:
{
  "tipo": "uno de: planta arquitectonica | instalacion electrica | instalacion hidrosanitaria | estructural / despiece | cimentacion | acabados | fachada o corte | cubierta | plano de taller / mueble | indice del set | memoria | localizacion | otro",
  "titulo": "título escrito en la lámina, tal cual",
  "escala": "escala impresa, tal cual (ej. 1:50)",
  "legible": 0,
  "tablas": [{"nombre": "CUADRO DE CARGAS", "filas": [["C1","ILUMINACION","6","600","1P 15A","AWG 12","20 mA"]]}],
  "simbolos": [{"descripcion": "punto de iluminacion", "cantidad": 6, "origen": "contados uno a uno en el dibujo"}],
  "cotas": ["6.20", "10.00"],
  "areas": [{"espacio": "ALCOBA 1", "m2": 9.45}],
  "muros": [{"ubicacion": "muro sur perimetral", "longitudM": 6.2, "origen": "cota 6.20"}],
  "vanos": [{"tipo": "puerta", "ubicacion": "acceso principal", "anchoM": 1.0, "altoM": 2.1}],
  "espaciosPos": [{"nombre": "SALA", "x0": 0.12, "y0": 0.30, "x1": 0.42, "y1": 0.62}],
  "alturaLibreM": 2.75,
  "notas": ["texto de cada nota impresa"],
  "partesIlegibles": ["texto pequeño del cuadro de aparatos que no se alcanza a leer"]
}

Reglas:
- "legible" (0 a 100) dice qué TANTO del contenido útil se lee con claridad: 90+ si se leen cuadros, símbolos y cotas; menos de 50 si está borroso, lejano, chueco o recortado.
- "tablas": copia cada tabla o cuadro de la lámina celda por celda, con sus encabezados como primera fila. Copia los números EXACTOS que están impresos y respeta la columna de cada uno (un total no es una longitud).
- "simbolos": cuenta uno a uno los símbolos del dibujo por tipo (puertas, ventanas, luminarias, tomacorrientes, aparatos, columnas, zapatas…). Si una tabla del plano da un total distinto a tu conteo, reporta el conteo y menciónalo en "notas".
- "cotas": números de las líneas de dimensión, tal cual (en metros si la lámina lo dice).
- Si es una PLANTA arquitectónica, estructural o de acabados: en "muros" lista CADA tramo de muro con su longitud en metros. Usa las cotas cuando existan; si no, mide con la escala impresa y escribe "origen": "estimado con la escala 1:50". Incluye muros exteriores e interiores, uno por tramo recto. En "vanos" lista cada puerta y ventana con su ancho y alto (por cota, por el cuadro de puertas y ventanas, o estimado con la escala). En "areas" copia el cuadro de áreas si la lámina lo trae; si no, calcula largo × ancho de cada espacio con las cotas.
- Si es una lámina de CORTES o FACHADAS: anota en "alturaLibreM" la altura libre de piso a techo que muestren las cotas.
- Si es una PLANTA con espacios: en "espaciosPos" pon CADA espacio que tenga nombre (sala, cocina, alcoba, baño, patio…) con el rectángulo que lo encierra, medido sobre la IMAGEN completa: coordenadas de 0 a 1, x de la izquierda (0) a la derecha (1) e y de ARRIBA (0) hacia abajo (1). x0,y0 es la esquina superior izquierda y x1,y1 la inferior derecha. El rectángulo debe cubrir el piso del espacio, sin incluir los muros ni el cuadro de áreas. Si la lámina no es una planta con espacios, deja la lista vacía.
- Si es un PLANO DE TALLER o de mueble: cuenta las puertas y cajones FILA POR FILA y módulo por módulo (ej. "fila baja M1: 2 puertas", "fila alta A3: 2 puertas"), escribe el total de cada fila en "notas", y verifica que la suma de los anchos de módulos coincida con la cota de desarrollo total. En "areas" pon las medidas de cada elemento con medidas (ej. "mesón 3.60 x 0.60").
- Si algo no se ve o no existe en la lámina, deja la lista vacía o anótalo en "partesIlegibles". Jamás pongas una cifra que no esté escrita o que no hayas contado.
- Una lámina de índice o de localización NO trae el detalle de los espacios: dilo en "partesIlegibles" (ej. "es el índice: falta la lámina A-01").`;

async function readSheet(apiKey: string, imageBase64: string): Promise<SheetReading> {
  const d = await chatJson(
    apiKey,
    "gpt-4o",
    [
      { role: "system", content: READ_PROMPT },
      {
        role: "user",
        content: [
          { type: "text", text: "Transcribe esta lámina completa. Primero di qué tipo de lámina es y cuánto se logra leer." },
          { type: "image_url", image_url: { url: imageBase64, detail: "high" } },
        ],
      },
    ],
    0.1,
  );
  return {
    tipo: str(d.tipo) || "otro",
    titulo: str(d.titulo),
    escala: str(d.escala),
    legible: Math.max(0, Math.min(100, num(d.legible))),
    tablas: Array.isArray(d.tablas)
      ? d.tablas.map((t: any) => ({ nombre: str(t?.nombre), filas: Array.isArray(t?.filas) ? t.filas.map((r: any) => (Array.isArray(r) ? r.map(str) : [str(r)])) : [] })).filter((t: any) => t.filas.length)
      : [],
    simbolos: Array.isArray(d.simbolos) ? d.simbolos.map((s: any) => ({ descripcion: str(s?.descripcion), cantidad: num(s?.cantidad), origen: str(s?.origen) })) : [],
    cotas: Array.isArray(d.cotas) ? d.cotas.map(str).filter(Boolean) : [],
    areas: Array.isArray(d.areas) ? d.areas.map((a: any) => ({ espacio: str(a?.espacio), m2: a?.m2 == null || a?.m2 === "" ? null : num(a?.m2) })) : [],
    muros: Array.isArray(d.muros) ? d.muros.map((m: any) => ({ ubicacion: str(m?.ubicacion), longitudM: num(m?.longitudM), origen: str(m?.origen) })).filter((m: { longitudM: number }) => m.longitudM > 0) : [],
    vanos: Array.isArray(d.vanos) ? d.vanos.map((v: any) => ({ tipo: str(v?.tipo), ubicacion: str(v?.ubicacion), anchoM: num(v?.anchoM), altoM: v?.altoM == null || v?.altoM === "" ? null : num(v?.altoM) })).filter((v: { anchoM: number }) => v.anchoM > 0) : [],
    alturaLibreM: d.alturaLibreM == null || d.alturaLibreM === "" ? null : num(d.alturaLibreM),
    espaciosPos: Array.isArray(d.espaciosPos) ? d.espaciosPos.map((p: any) => ({ nombre: str(p?.nombre), x0: num(p?.x0), y0: num(p?.y0), x1: num(p?.x1), y1: num(p?.y1) })) : [],
    notas: Array.isArray(d.notas) ? d.notas.map(str).filter(Boolean) : [],
    partesIlegibles: Array.isArray(d.partesIlegibles) ? d.partesIlegibles.map(str).filter(Boolean) : [],
  };
}

// ── PASO 2 · CÁLCULO ────────────────────────────────────────────────────────

/** Cuadrilla y jornales (de la base de precios) por oficio. */
const TRADE_CREW: Array<{ match: RegExp; cuadrilla: string; jornales: RegExp[]; queCotiza: string; rendimientos: string }> = [
  {
    match: /electric/i, cuadrilla: "1 electricista + 1 ayudante", jornales: [/electricista profesional/i, /ayudante electricista/i],
    queCotiza: "tablero, circuitos y breakers, puntos de iluminación, tomacorrientes e interruptores, metros de cable por calibre, conduit y cajas, polo a tierra.",
    rendimientos: "punto eléctrico (cable + conduit + caja + dispositivo): 6–8 puntos/día por electricista con ayudante · tablero con 3–5 breakers: 1 día · polo a tierra: 0.5 día",
  },
  {
    match: /plomer|hidro/i, cuadrilla: "1 fontanero + 1 ayudante", jornales: [/fontanero|plomero/i, /ayudante de obra civil/i],
    queCotiza: "aparatos sanitarios (inodoro, lavamanos, ducha, lavaplatos, lavadero), puntos de agua y desagüe, metros de tubería por diámetro (hidráulica y sanitaria), accesorios y bajantes.",
    rendimientos: "punto hidrosanitario: 2–3 puntos/día · aparato sanitario instalado: 3–4/día · metro de tubería ya ranurada: 8–10 m/día",
  },
  {
    match: /mamposter|obra negra/i, cuadrilla: "1 albañil + 1 ayudante", jornales: [/albañil/i, /ayudante de albañil/i],
    queCotiza: "metros cuadrados de muro por espesor, ladrillos o bloques, mortero, pañete o repello, dinteles y columnas de confinamiento.",
    rendimientos: "muro en ladrillo o bloque: 8–12 m²/día por albañil con ayudante · pañete: 12–15 m²/día",
  },
  {
    match: /hierro|armadura|fleje|acero/i, cuadrilla: "1 ferrajista + 1 ayudante", jornales: [/ferrajista/i, /ayudante de obra civil/i],
    queCotiza: "varillas por diámetro en kilos o metros (con traslapos), estribos o flejes por elemento, alambre de amarre, zapatas, columnas, vigas y losas.",
    rendimientos: "armadura en zapatas y vigas de fundación: 250–350 kg/día · columnas: 150–200 kg/día · vigas y losas: 200–300 kg/día",
  },
  {
    match: /blanca|pintura|estuco|enchape/i, cuadrilla: "1 pintor o oficial de acabados + 1 ayudante", jornales: [/pintor profesional/i, /ayudante de pintor/i],
    queCotiza: "metros cuadrados de estuco o pañete fino, de pintura (por manos), de enchape en piso y pared, y de contrapiso.",
    rendimientos: "estuco: 20–30 m²/día por pintor con ayudante · pintura dos manos: 30–40 m²/día · enchape porcelanato: 10–14 m²/día",
  },
  {
    match: /carpinter/i, cuadrilla: "1 carpintero + 1 ayudante", jornales: [/carpintero de obra/i, /ayudante de obra civil/i],
    queCotiza: "puertas y frentes con sus medidas, cajones, módulos, metros lineales y cuadrados de tablero, mesones, bisagras, correderas y tiradores, instalación.",
    rendimientos: "mueble en tablero (fabricación en taller): 1.5–2 m² de frente/día · instalación en sitio: 4–6 m lineales/día · puerta: 3–4/día",
  },
  {
    match: /total|general|construccion/i, cuadrilla: "1 maestro + 1 oficial + 1 ayudante", jornales: [/maestro de obra/i, /oficial de obra civil/i, /ayudante de obra civil/i],
    queCotiza: "por etapa: m² de muro, m³ de concreto, kg de acero, m² de losa y cubierta, puntos de instalaciones, m² de acabados y de enchape.",
    rendimientos: "usa los rendimientos de cada etapa (muro 8–12 m²/día, concreto vaciado 6–8 m³/día, acero 200–300 kg/día, estuco 20–30 m²/día, enchape 10–14 m²/día)",
  },
];

const crewFor = (trade: string) => TRADE_CREW.find((t) => t.match.test(trade)) ?? TRADE_CREW[6];

const CALC_PROMPT = `Eres un presupuesto de obra colombiano. Recibes: el OFICIO, la TRANSCRIPCIÓN de lo que dice el plano (hecha por otro), la BASE DE PRECIOS y RENDIMIENTOS de referencia.
Tu trabajo es decir cuánto hay que hacer y comprar PARA ESE OFICIO. Cada cantidad debe salir de un dato de la transcripción.

Devuelve SOLO JSON:
{
  "sirve": true,
  "resumenSimple": "3 frases cortas y sencillas: qué muestra el plano y qué le toca hacer a este oficio. Sin tecnicismos.",
  "faltan": ["lámina o dato que hace falta para cotizar completo"],
  "conteo": [
    {
      "item": "Puntos de iluminación (cable + conduit + caja + luminaria)",
      "cantidad": 6, "unidad": "und",
      "origen": "CUADRO DE CARGAS fila C1: ILUMINACION, 6 unidades",
      "rendimiento": "7 puntos/día",
      "dias": 0.9,
      "estimada": false,
      "materiales": [
        {"nombre": "Cable THW cal. 12 AWG (m)", "codigo": "MAT-032", "cantidad": 90, "unidad": "m", "precioUnitarioCOP": 3800, "esEstimado": false}
      ],
      "nota": "texto breve o vacío"
    }
  ],
  "consejos": ["lo que debe verificar en obra antes de cerrar precio"]
}

Reglas estrictas:
1. SOLO el oficio pedido. "sirve" es false ÚNICO caso: que la transcripción no tenga NINGÚN dato de este oficio (ej. solo el índice del set). Si tiene una parte, cotiza esa parte, pon "sirve": true y en "faltan" di qué láminas o datos hacen falta para completar. "resumenSimple" siempre se escribe.
   - Con una PLANTA ya se puede cotizar muros (Σ longitudes de "muros" × altura, restando vanos), pañete y pintura de paredes y techos, enchape y contrapiso (áreas de piso). Si "alturaLibreM" es null usa 2.50 m y dilo en "nota". Área de pared ≈ perímetro de muros × altura − área de vanos; área de techo ≈ área de piso.
   - Para estucar y pintar son superficies de PARED y TECHO, no el área de piso.
   - Una lámina de ACABADOS sola SIRVE: pisos por el cuadro de áreas o por espacio, y paredes con muros estimados con la escala o, si no hay muros dibujados, 2.5 m de pared por cada m² de piso (relación típica de vivienda) marcado "estimada" y explicado en "origen".
2. "origen" es obligatorio: cita la tabla, el conteo de símbolos o la cota de la que sale la cantidad. Si no tienes un dato de origen, NO pongas esa línea.
3. Las unidades son EXACTAMENTE las de la BASE DE PRECIOS: "unidad", "m", "ml", "m²", "m³", "kg", "bulto", "litro", "galón", "lamina", "tabla", "tubo", "rollo", "caja", "par". Copia la unidad tal cual del ítem, sin abreviar. Una cifra de una columna NO se puede usar como si fuera de otra (un total de dotación no es una longitud en metros). Una partida va en la unidad con la que se cobra: superficie (muro, pañete, pintura, enchape, losa) en m²; longitud (tubería, cable, zócalo) en m o ml; volumen (concreto, excavación) en m³; acero en kg; puntos, aparatos, puertas en unidad.
4. "dias" = cantidad ÷ rendimiento indicado, para UNA cuadrilla. Suma parcial: deben ser realistas para una vivienda.
5. Materiales: busca en la BASE DE PRECIOS el ítem exacto y copia su código, unidad y precio. La cantidad debe quedar expresada en la unidad de ese ítem: si el ítem es "bulto", divide los kilos entre el peso del bulto (ej. 658 kg ÷ 50 kg = 13.2 bultos), si es "tubo" de 6 m divide los metros entre 6, si es "lámina" divide los m² entre 2.97. Nunca pongas una cifra en kg junto a una unidad en bulto. Si no existe un ítem para ese material, usa "codigo": null, "esEstimado": true y un precio unitario realista de Colombia 2026. Incluye desperdicio en la cantidad (5% tubería y cable, 8% cerámica).
6. NO escribas totales de dinero ni precios de la obra: eso se calcula aparte.
7. "estimada": true cuando la cantidad NO está escrita ni contada en el plano sino deducida (ej. metros de cable a 15 m por punto, tubería medida con la escala, altura asumida). En "origen" explica la deducción (ej. "estimado: 6 puntos × 15 m de cable"). Es mejor una estimación marcada que una línea vacía.
8. Cada partida lleva TODOS sus materiales (para un punto eléctrico: cable por circuito, conduit, cajas, el dispositivo, breaker; para un muro: ladrillo o bloque, mortero o cemento y arena; para armadura: varilla, estribos y alambre de amarre). Si falta un material obligatorio, agrégalo.
9. Rendimiento de MATERIALES de referencia: pintura vinílica 30 m² por galón y por mano (dos manos = 15 m² por galón) · masilla o estuco en polvo: un bulto de 25 kg rinde 14 m² · adhesivo cerámico 5 kg por m² · ladrillo o bloque: 12.5 unidades por m² de pared de 10 cm y 25 unidades en pared de 20 cm · mortero de pega: 8 kg por m² de pared · cable: 3 conductores por circuito más 10% de reserva · tubería: suma de recorridos más 5%.`;

/**
 * Espacios del plano: se toman de la lámina de PLANTA que más espacios con
 * posición trajo (la que mejor se dejó ubicar), ya numerados.
 */
function planSpaces(lecturas: SheetReading[]): { espacios: PlanSpace[]; laminaPlano: number | null } {
  const cands = lecturas.map((l, i) => ({ i, espacios: spacesFromReading(l.espaciosPos) })).filter((c) => c.espacios.length > 0);
  if (cands.length === 0) return { espacios: [], laminaPlano: null };
  const best = cands.reduce((m, c) => (c.espacios.length > m.espacios.length ? c : m), cands[0]);
  return { espacios: best.espacios, laminaPlano: best.i };
}

export async function readBlueprint(input: { images: string[]; trade: string; prices: PriceItem[] }): Promise<BlueprintResult> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error("IA no configurada en el servidor.");
  const images = (input.images ?? []).filter((i) => typeof i === "string" && i.startsWith("data:image/")).slice(0, 6);
  if (images.length === 0) throw new Error("Sube al menos una foto del plano.");
  const trade = input.trade?.trim() || "Obra Total / Construcción Completa";

  // 1 · Lectura (una por lámina, en paralelo)
  const lecturas = await Promise.all(images.map((img) => readSheet(apiKey, img)));

  const crew = crewFor(trade);
  const labor = input.prices.filter((p) => p.category === "labor");
  const jornalDiario = crew.jornales.reduce((s, re) => s + (labor.find((p) => re.test(p.name))?.priceCop ?? 0), 0);
  const priceLines = input.prices
    .filter((p) => p.category !== "equipment")
    .filter((p, i, all) => all.findIndex((q) => (p.code && q.code === p.code) || q.name === p.name) === i) // sin filas repetidas
    .map((p) => `${p.category === "labor" ? "MANO DE OBRA" : "MATERIAL"} | ${p.code ?? "-"} | ${p.name} | ${p.unit} | ${p.priceCop}`)
    .join("\n");

  // 2 · Cálculo
  const calcMessages = (nudge?: string) => [
    { role: "system", content: CALC_PROMPT },
    {
      role: "user",
      content: [
        `OFICIO: ${trade}`,
        `QUÉ SE COTIZA EN ESTE OFICIO: ${crew.queCotiza}`,
        `CUADRILLA: ${crew.cuadrilla}. RENDIMIENTOS DE REFERENCIA: ${crew.rendimientos}`,
        `TRANSCRIPCIÓN DE LAS ${lecturas.length} LÁMINA(S):\n${JSON.stringify(lecturas)}`,
        `BASE DE PRECIOS (código | nombre | unidad | COP):\n${priceLines}`,
        nudge ?? "",
      ].filter(Boolean).join("\n\n"),
    },
  ];
  let d = await chatJson(apiKey, "gpt-4o", calcMessages(), 0.2);

  // La IA a veces responde "no sirve" aunque la transcripción traiga medidas, símbolos
  // o tablas. Se le recuerda una sola vez antes de rendirse.
  const hayDatos = lecturas.some((l) => l.areas.length > 0 || l.simbolos.length > 0 || l.tablas.length > 0);
  if (d.sirve === false && hayDatos) {
    const vistos = lecturas.flatMap((l) => [...l.areas, ...l.simbolos]).slice(0, 25).join(" | ");
    d = await chatJson(apiKey, "gpt-4o", calcMessages(`CORRECCIÓN: la transcripción SÍ tiene datos (${vistos}). Cotiza ese trabajo parcial con "sirve": true; lo que falte va en "faltan".`), 0.2);
  }

  const rawItems: any[] = Array.isArray(d.conteo) ? d.conteo : [];
  // Unidades, áreas, materiales y días: los decide el código (lib/blueprint/quantities.ts).
  const { conteo, advertencias } = sanitizeCounts(rawItems, { prices: input.prices, lecturas });

  const tiempoDias = Math.max(0, Math.ceil(conteo.reduce((s, c) => s + c.dias, 0) * 2) / 2);
  const materialesSinPrecio = conteo.reduce((s, c) => s + c.materiales.filter((m) => m.esEstimado).length, 0);
  const materiales = conteo.reduce((s, c) => s + c.materiales.reduce((x, m) => x + m.cantidad * m.precioUnitarioCOP, 0), 0);
  const manoDeObra = tiempoDias * jornalDiario;
  const costoDirecto = Math.round(manoDeObra + materiales);
  const sirve = d.sirve !== false && conteo.length > 0;
  const faltan: string[] = Array.isArray(d.faltan) ? d.faltan.map(str).filter(Boolean) : [];

  // Avisos honestos: lo que la lectura NO alcanzó a ver
  for (const l of lecturas) {
    if (l.legible < 60) advertencias.push(`La lámina "${l.titulo || l.tipo}" se leyó poco (${l.legible}%): acércate y tómala más nítida.`);
    if (l.legible < 100) for (const p of l.partesIlegibles.slice(0, 3)) advertencias.push(`No se alcanzó a leer: ${p}`);
  }
  if (jornalDiario === 0) advertencias.push("No hay jornales de este oficio en la base de precios: falta la mano de obra.");
  if (materialesSinPrecio > 0) advertencias.push(`${materialesSinPrecio} material(es) no están en la base de precios: su valor es estimado.`);

  const promptParaPresupuesto = [
    `Presupuesto APU para oficio: ${trade} — cantidades leídas del plano del cliente.`,
    ...conteo.map((c) => `- ${c.item}: ${c.cantidad} ${c.unidad} (${c.origen})`),
    `Duración estimada: ${tiempoDias} días con ${crew.cuadrilla}.`,
  ].join("\n");

  return {
    sirve,
    resumenSimple: str(d.resumenSimple),
    faltan,
    lecturas,
    conteo,
    tiempoDias,
    cuadrilla: crew.cuadrilla,
    jornalDiarioCOP: jornalDiario,
    precio: {
      manoDeObra: Math.round(manoDeObra),
      materiales: Math.round(materiales),
      costoDirecto,
      recomendado: Math.round(costoDirecto * 1.25),
      premium: Math.round(costoDirecto * 1.35),
      materialesSinPrecio,
    },
    consejos: Array.isArray(d.consejos) ? d.consejos.map(str).filter(Boolean).slice(0, 5) : [],
    advertencias,
    promptParaPresupuesto,
    ...planSpaces(lecturas),
  };
}
