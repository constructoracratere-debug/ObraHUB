/**
 * ✏️ Diseño IA — Formato intermedio JSON (el contrato IA ↔ motor).
 *
 * Filosofía del roadmap: "AI thinks, deterministic engines draw". El LLM
 * NUNCA dibuja: emite este esquema; el sanitizador de aquí y los motores
 * (dxf.ts / svg en design-tool.tsx) producen la geometría real.
 *
 * v2 añade lo del estudio multi-agente: sitio investigado (POT/clima/
 * materiales), sistema estructural con retícula, capas de instalaciones
 * (eléctrico/hidrosanitario) y acabados por espacio.
 */

export type RoomType =
  | "sala"
  | "comedor"
  | "cocina"
  | "habitacion"
  | "habitacion_principal"
  | "estudio"
  | "bano"
  | "lavanderia"
  | "pasillo"
  | "balcon"
  | "patio"
  | "garaje"
  | "escalera"
  | "otro";

export type WallSide = "norte" | "sur" | "este" | "oeste";

/** Skill de diseño activa — declara el alcance normativo y de producto. */
import { fitWindows } from "./openings-fit";
export type DesignSkill = 1 | 2 | 3;
// Skill 1: CASAS 1-2 PISOS · Título E (E.3 confinada + E.4 bahareque)
// Skill 2: VIVIENDA VIS 5-20 PISOS · Título C (pórticos RC) o F (acero)
// Skill 3: CASA MODERNA EN ACERO 1-3 PISOS · Título F (pórtico I + deck + cerramiento ligero)
/** Cerramiento de la casa en acero (Skill 3): bloquelón o steel framing con drywall. */
export type Enclosure = "bloquelon" | "drywall";

export type StructuralSystem =
  | "mamposteria_confinada" // SKILL 1 · NSR-10 E.3 (viviendas 1-2 pisos)
  | "bahareque_encamisado"  // SKILL 1 · NSR-10 E.4 (viviendas 1-2 pisos)
  | "concreto"              // NSR-10 Título C · pórticos RC (gama alta skill)
  | "acero_estructural"     // NSR-10 Título F · pórticos I + riostras
  | "madera"                // timber/guadua frame (como F en madera)
  | "acero_liviano"
  | "guadua"
  | "tierra"
  | "mixto";

export type Room = {
  name: string;
  type: RoomType;
  /** Esquina inferior-izquierda del interior limpio (m). */
  x: number;
  y: number;
  /** Dimensiones INTERIORES limpias (m). */
  width: number;
  depth: number;
  /** Nivel (0 = primer piso). */
  level: number;
  /** Planta TIPO (se repite en niveles superiores — Skill 2 VIS). */
  isTypical?: boolean;
};

export type Door = {
  from: string;
  to: string;
  /** Centro del vano sobre el muro (m). */
  x: number;
  y: number;
  width: number;
  hinge: "left" | "right";
  swing: "in" | "out";
  level: number;
  /** Orientación del vano: "x" corre sobre un muro N/S (abre hacia ±y),
   *  "y" sobre un muro E/O (abre hacia ±x). Lo DERIVA el sanitizador de la
   *  arista compartida — el LLM ya no decide esto. */
  axis: "x" | "y";
  /** Hacia qué lado perpendicular abre (+1 = norte/este, −1 = sur/oeste).
   *  Derivado: siempre hacia el interior del espacio destino (Ching). */
  swingDir: 1 | -1;
  /** Posición preferida sobre el muro (m desde el inicio del segmento útil).
   *  La fija el usuario ARRASTRANDO la puerta; si no, va al centro. */
  along?: number;
};

export type Window = {
  room: string;
  wall: WallSide;
  /** Centro del vano sobre el muro indicado (m, eje correspondiente). */
  x: number;
  width: number;
  sill: number;
  height: number;
  level: number;
};

export type StructureAxis = {
  id: string;
  orientation: "vertical" | "horizontal";
  /** Coordenada del eje (m) — x si vertical, y si horizontal. */
  at: number;
};

export type ElectricalDevice =
  | "tomacorriente"
  | "tomacorriente_especial"
  | "interruptor"
  | "iluminacion"
  | "tablero";

export type ElectricalPoint = {
  kind: ElectricalDevice;
  room: string;
  x: number;
  y: number;
  level: number;
};

export type HydroFixture =
  | "lavamanos"
  | "sanitario"
  | "ducha"
  | "lavaplatos"
  | "lavadero"
  | "calentador"
  | "punto_hidraulico";

export type HydroPoint = {
  kind: HydroFixture;
  room: string;
  x: number;
  y: number;
  level: number;
};

export type FinishRow = { room: string; floor: string; walls: string; ceiling: string };

/** Memoria de diseño del arquitecto — POR QUÉ es así el proyecto
 *  (requisito de expediente para licencia). */
export type DesignReport = {
  orientation: string;        // estrategias de orientación/aparente solar
  wind: string;               // ventilación según vientos del sitio
  lighting: string;           // iluminación natural por espacio
  zoning: string;             // lógica de agrupación (húmedas, social/privada)
  dimensioning: string;       // criterio dimensional (Neufert/Plazola/Panero)
  potCompliance: string;      // cómo atiende el POT/ficha de sitio
  decisions: Array<{ issue: string; decision: string; reason: string }>;
};

/** Una revisión pedida por el profesional + qué cambió el arquitecto. */
export type RevisionLog = {
  feedback: string;
  changes: Array<{ change: string; why: string }>;
  at: string; // ISO
};

/** Reporte legible de lo que el SANITIZADOR corrigió del boceto del LLM
 *  (review de exportaciones: un plano ajustado en silencio no puede verse
 *  como autoritativo — el usuario debe saber qué se movió). Determinista:
 *  compara el raw contra el plan saneado, mismos índices. */
export function sanitizerFixes(raw: unknown, plan: FloorPlan): string[] {
  const o = (raw ?? {}) as Record<string, unknown>;
  const fixes: string[] = [];
  // Cuartos movidos/ajustados (clamps + resolveOverlaps).
  const rawRooms = Array.isArray(o.rooms) ? (o.rooms as Array<Record<string, unknown>>) : [];
  let moved = 0;
  rawRooms.forEach((r0, i) => {
    const r = plan.rooms[i];
    if (!r) return;
    const dx = Math.abs(((r0.x as number) ?? r.x) - r.x);
    const dy = Math.abs(((r0.y as number) ?? r.y) - r.y);
    const dw = Math.abs(((r0.width as number) ?? r.width) - r.width);
    const dd = Math.abs(((r0.depth as number) ?? r.depth) - r.depth);
    if (dx + dy + dw + dd > 0.06) moved++;
  });
  if (moved > 0) fixes.push(`${moved} espacio${moved > 1 ? "s" : ""} reubicado${moved > 1 ? "s" : ""} para eliminar solapes y caber en la envolvente`);
  // Puertas: el sanitizador DERIVA posición/eje/giro (las del LLM no se dibujan tal cual).
  const rawDoors = Array.isArray(o.doors) ? (o.doors as unknown[]).length : 0;
  if (rawDoors !== plan.doors.length) {
    fixes.push(`${rawDoors} puerta(s) propuestas → ${plan.doors.length} válidas sobre aristas reales (posición y giro derivados de la geometría)`);
  } else if (rawDoors > 0) {
    fixes.push(`${plan.doors.length} puertas re-ancladas a su arista compartida (eje y giro derivados, no los del modelo)`);
  }
  // Ventanas fuera de su cuarto descartadas.
  const rawWins = Array.isArray(o.windows) ? (o.windows as unknown[]).length : 0;
  if (rawWins > plan.windows.length) fixes.push(`${rawWins - plan.windows.length} ventana(s) descartada(s): su cuarto no existe o no da a esa fachada`);
  // MEP fuera del outline (clamped a la envolvente).
  const mepRaw = [
    ...(Array.isArray((o.electrical as Record<string, unknown>)?.points) ? (o.electrical as any).points : []),
    ...(Array.isArray((o.hydro as Record<string, unknown>)?.points) ? (o.hydro as any).points : []),
  ] as Array<Record<string, unknown>>;
  const mepOut = mepRaw.filter(
    (p) => (p.x as number) < -0.01 || (p.x as number) > plan.outline.width + 0.01 || (p.y as number) < -0.01 || (p.y as number) > plan.outline.depth + 0.01,
  ).length;
  if (mepOut > 0) fixes.push(`${mepOut} punto(s) eléctrico/hidráulico(s) trajinado(s) al interior de la envolvente`);
  return fixes;
}

export type SiteFicha = {
  city: string;
  department: string;
  latitude?: number;
  longitude?: number;
  climate: string;
  wind: string;
  potNotes: string;
  localMaterials: string[];
  localMethods: string[];
  risks: string[];
};

export type FloorPlan = {
  version: 2;
  name: string;
  units: "m";
  /** Número de niveles del proyecto. */
  levels: number;
  /** Altura piso a piso (m). */
  floorToFloor: number;
  /** Tipo de cubierta: "dos_aguas" (inclinada 30% con cerchas) o "terraza_plana" (losa plana + antepecho 1.0 m). */
  roofType?: "dos_aguas" | "terraza_plana";
  outline: { width: number; depth: number };
  wallThickness: { exterior: number; interior: number };
  site?: SiteFicha;
  rooms: Room[];
  doors: Door[];
  windows: Window[];
  /** Skill activa (1 = Título E casas · 2 = VIS 5-20 pisos C/F · 3 = casa moderna en acero). */
  skill?: DesignSkill;
  structure?: {
    system: StructuralSystem;
    justification: string;
    axes: StructureAxis[];
    /** Cerramiento (solo casa en acero, Skill 3): bloquelón o drywall. */
    enclosure?: Enclosure;
  };
  electrical?: { points: ElectricalPoint[]; notes: string };
  hydro?: { points: HydroPoint[]; notes: string };
  finishes?: FinishRow[];
  /** Memoria de diseño del arquitecto (por qué así: viento/luz/orientación). */
  designReport?: DesignReport;
};

// ─── Sanitizador ────────────────────────────────────────────────────────────
// El LLM propone; estas funciones DISPONEN. Todo lo que llega del exterior
// pasa por aquí antes de tocar los motores de dibujo.

const ROOM_TYPES: RoomType[] = [
  "sala", "comedor", "cocina", "habitacion", "habitacion_principal", "estudio",
  "bano", "lavanderia", "pasillo", "balcon", "patio", "garaje", "escalera", "otro",
];

const HYDRO_KINDS: HydroFixture[] = [
  "lavamanos", "sanitario", "ducha", "lavaplatos", "lavadero", "calentador", "punto_hidraulico",
];

const ELEC_KINDS: ElectricalDevice[] = [
  "tomacorriente", "tomacorriente_especial", "interruptor", "iluminacion", "tablero",
];

const SYSTEMS: StructuralSystem[] = [
  "mamposteria_confinada", "bahareque_encamisado",
  "concreto", "acero_estructural", "madera",
  "acero_liviano", "guadua", "tierra", "mixto",
];

/** NORMALIZA el nombre de un sistema estructural por INTENCIÓN — el LLM y
 *  el usuario escriben "bahareque encementado", "Bahareque Encamisado",
 *  "guadua", "mampostería confinada", "pórtico en concreto"… y un enum
 *  estricto los mandaba al fallback "concreto" (¡pórticos donde pedían
 *  bahareque!). Esta función es la FUENTE ÚNICA anti-alucinación: acentos,
 *  mayúsculas, espacios y sinónimos → el StructuralSystem canónico.
 *  null si el texto NO nombra ningún sistema. */
export function normalizeSystem(raw: unknown): StructuralSystem | null {
  const s = String(raw ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")   // sin acentos
    .replace(/[_\s-]+/g, " ")
    .trim();
  if (!s) return null;
  if (/bahareque|encamis|encement|encementado|barro y cemento|quincha/.test(s)) return "bahareque_encamisado";
  if (/guadua|bamboo|bambu/.test(s)) return "guadua";
  if (/confin|mamposter|ladrillo/.test(s)) return "mamposteria_confinada";
  if (/timber|frame de madera|madera/.test(s)) return "madera";
  if (/titulo f|estructural en acero|acero estructural|portico en acero|perfil i|pórtico met/i.test(s)) return "acero_estructural";
  if (/steel framing|acero liviano|metallico|metalico|steel/.test(s)) return "acero_liviano";
  if (/tierra|tapia|adobe|cted|earth/.test(s)) return "tierra";
  if (/portico|concreto|concret|cemento|rc\b/.test(s)) return "concreto";
  if (/mixto|hibrido/.test(s)) return "mixto";
  return SYSTEMS.includes(s as StructuralSystem) ? (s as StructuralSystem) : null;
}

const MIN_DIM = 0.9;      // m — ninguna habitación más pequeña que esto
const MAX_DIM = 30;       // m — tampoco más grande que esto (sanity)
const MAX_ROOMS = 40;
const MAX_OUTLINE = 60;   // m

/** Redondea a centímetros y acota a [min, max]. */
function dim(v: unknown, min: number, max: number, fallback: number): number {
  const n = typeof v === "number" && Number.isFinite(v) ? v : fallback;
  return Math.round(Math.min(max, Math.max(min, n)) * 100) / 100;
}

function coord(v: unknown, min: number, max: number): number {
  return dim(v, min, max, 0);
}

function str(v: unknown, fallback: string, max = 120): string {
  if (typeof v !== "string" || !v.trim()) return fallback;
  return v.trim().slice(0, max);
}

function enumOf<T extends string>(v: unknown, allowed: T[], fallback: T): T {
  return typeof v === "string" && (allowed as string[]).includes(v) ? (v as T) : fallback;
}

/** Normaliza un nombre de espacio para buscar por sala ("Baño 1" ≈ "bano1"). */
export function roomKey(name: unknown): string {
  return str(name, "", 60).toLowerCase().replace(/[\s_-]+/g, "");
}

/** Convierte un JSON crudo (del LLM o de disco) en un FloorPlan confiable. */
/** Arista compartida entre dos espacios (muro): axis "x" = muro horizontal
 *  (la puerta corre en X), "y" = muro vertical. null si no comparten muro. */
function sharedEdge(a: Room, b: Room): { axis: "x" | "y"; at: number; lo: number; hi: number } | null {
  const tol = 0.12;
  // Muro vertical: cara este de uno ≈ cara oeste del otro.
  const vAt = Math.abs(a.x + a.width - b.x) < tol ? a.x + a.width
    : Math.abs(b.x + b.width - a.x) < tol ? b.x + b.width : null;
  if (vAt != null) {
    const lo = Math.max(a.y, b.y), hi = Math.min(a.y + a.depth, b.y + b.depth);
    if (hi - lo >= 0.7) return { axis: "y", at: vAt, lo, hi };
  }
  // Muro horizontal: cara norte de uno ≈ cara sur del otro.
  const hAt = Math.abs(a.y + a.depth - b.y) < tol ? a.y + a.depth
    : Math.abs(b.y + b.depth - a.y) < tol ? b.y + b.depth : null;
  if (hAt != null) {
    const lo = Math.max(a.x, b.x), hi = Math.min(a.x + a.width, b.x + b.width);
    if (hi - lo >= 0.7) return { axis: "x", at: hAt, lo, hi };
  }
  return null;
}

/** Arista del espacio contra el muro EXTERIOR (puerta principal). Los
 *  espacios están retranqueados el espesor del muro (te): su cara sur está
 *  en y≈te, no en 0. Prefiere la MÁS LARGA; empate → sur > este > norte >
 *  oeste (convención de entrada). */
function exteriorEdge(r: Room, W: number, D: number, te: number): { axis: "x" | "y"; at: number; lo: number; hi: number } | null {
  const tol = 0.03;
  const cands: Array<{ axis: "x" | "y"; at: number; lo: number; hi: number; prio: number }> = [];
  if (r.y <= te + tol) cands.push({ axis: "x", at: r.y, lo: r.x, hi: r.x + r.width, prio: 4 });
  if (r.y + r.depth >= D - te - tol) cands.push({ axis: "x", at: r.y + r.depth, lo: r.x, hi: r.x + r.width, prio: 2 });
  if (r.x <= te + tol) cands.push({ axis: "y", at: r.x, lo: r.y, hi: r.y + r.depth, prio: 1 });
  if (r.x + r.width >= W - te - tol) cands.push({ axis: "y", at: r.x + r.width, lo: r.y, hi: r.y + r.depth, prio: 3 });
  if (cands.length === 0) return null;
  cands.sort((a, b) => b.hi - b.lo - (a.hi - a.lo) || b.prio - a.prio);
  const c = cands[0];
  return { axis: c.axis, at: c.at, lo: c.lo, hi: c.hi };
}

/** ── DERIVACIÓN de puertas (anti-random) ───────────────────────────────────
 *  Para cada conexión (from,to): arista compartida exacta; el vano se centra
 *  en el segmento útil con margen de esquina 10 cm; la bisagra va hacia el
 *  extremo MÁS CERCANO (la hoja abre contra la pared próxima — práctica
 *  estándar, Ching); el giro apunta SIEMPRE al interior del espacio destino.
 *  Dos puertas en la misma arista se reparten el segmento de forma
 *  determinista; conexiones alucinadas (sin muro compartido) se descartan. */
export function rederiveDoors(rooms: Room[], raw: Door[], W: number, D: number, te = 0.15): Door[] {
  const byKey = new Map<string, Room>();
  for (const r of rooms) byKey.set(roomKey(r.name), r);
  const pairDone = new Set<string>();
  const edgeCenters = new Map<string, number[]>();
  const out: Door[] = [];

  for (const d of raw) {
    const extA = roomKey(d.from) === "exterior";
    const A = extA ? null : byKey.get(roomKey(d.from)) ?? undefined;
    const B = byKey.get(roomKey(d.to)) ?? undefined;
    const pairKey = [roomKey(d.from), roomKey(d.to)].sort().join("↔") + `:${d.level}`;
    if (pairDone.has(pairKey)) continue; // una puerta por conexión

    let edge: ReturnType<typeof sharedEdge> = null;
    let dest: Room | undefined;
    if (A && B && A !== B && A.level === d.level && B.level === d.level) {
      edge = sharedEdge(A, B);
      dest = B;
    }
    if (!edge) {
      const R = B?.level === d.level ? B : A?.level === d.level ? A : undefined;
      if (R && (extA || roomKey(d.from) === roomKey(R.name))) {
        edge = exteriorEdge(R, W, D, te);
        dest = R;
      }
    }
    if (!edge || !dest) continue; // sin muro compartido → puerta inválida, fuera

    const w = Math.min(d.width, Math.max(0.6, edge.hi - edge.lo - 0.2));
    const lo = edge.lo + 0.1 + w / 2, hi = edge.hi - 0.1 - w / 2;
    if (hi < lo) continue; // muro demasiado corto para el vano
    const key = `${edge.axis}:${edge.at.toFixed(2)}:${d.level}`;
    const centers = edgeCenters.get(key) ?? [];
    // Posición del usuario (arrastre) respetada; si no, centro del segmento.
    let c = d.along != null ? Math.min(hi, Math.max(lo, edge.lo + 0.1 + w / 2 + (d.along - (edge.lo + 0.1)))) : lo + (hi - lo) / 2;
    if (d.along != null) c = Math.min(hi, Math.max(lo, d.along));
    // Si ya hay puerta pegada, desplaza determinista hacia el extremo libre.
    let shifted = false;
    for (let i = 0; i < 4 && centers.some((cc) => Math.abs(cc - c) < w + 0.15); i++) {
      c = i % 2 === 0 ? Math.min(hi, c + w + 0.2) : Math.max(lo, c - w - 0.2);
      shifted = true;
    }
    if (centers.some((cc) => Math.abs(cc - c) < w + 0.1)) continue; // no cabe otra
    centers.push(c);
    edgeCenters.set(key, centers);
    pairDone.add(pairKey);

    // Bisagra hacia el extremo más cercano; giro hacia el interior de dest.
    const hinge: "left" | "right" = c - edge.lo <= edge.hi - c ? "left" : "right";
    let swingDir: 1 | -1 = 1;
    if (edge.axis === "x") swingDir = dest.y + dest.depth / 2 >= edge.at ? 1 : -1;
    else swingDir = dest.x + dest.width / 2 >= edge.at ? 1 : -1;

    out.push({
      from: d.from, to: d.to, width: w, hinge, swing: "in", level: d.level,
      axis: edge.axis,
      x: edge.axis === "x" ? c : edge.at,
      y: edge.axis === "x" ? edge.at : c,
      swingDir,
    });
  }
  return out;
}

/** Espacios exteriores de un piso alto: sin una puerta que los toque, no sirven. */
const isOpenSpace = (r: Pick<Room, "type" | "name">) => r.type === "balcon" || /balc[oó]n|terraza/i.test(r.name);
const NO_HABITA = new Set(["bano", "lavanderia", "escalera", "balcon", "patio", "garaje"]);
const isHabitable = (r: Room) => !NO_HABITA.has(r.type) && !/balc[oó]n|terraza|patio|ba[ñn]o|servicio/i.test(r.name);
const ACCESS_RANK: Record<string, number> = { habitacion_principal: 0, habitacion: 1, estudio: 2, sala: 3, comedor: 4, otro: 5, cocina: 6, pasillo: 7 };

/**
 * Puertas de acceso que el LLM no propuso (se agregan ANTES de derivar la
 * geometría, así pasan por rederiveDoors como cualquier otra):
 *  1. todo balcón o terraza de un piso alto (espacio "balcon") sin puerta que
 *     lo toque recibe una desde el espacio habitable vecino;
 *  2. el balcón en voladizo que dibuja el modelo 3D va al muro sur del último
 *     piso: si ningún espacio del sur tiene puerta al exterior, la recibe la
 *     alcoba (o el espacio habitable) más amplia.
 * Sin muro donde ponerla no se inventa: el modelo 3D entonces no dibuja balcón.
 */
export function addMissingAccess(rooms: Room[], rawDoors: Door[], topLevel: number, W: number, D: number, te = 0.15): Door[] {
  const out = [...rawDoors];
  const touched = (r: Room) => out.some((d) => d.level === r.level && (roomKey(d.from) === roomKey(r.name) || roomKey(d.to) === roomKey(r.name)));
  const stub = (from: string, to: string, r: Room): Door => ({
    from, to, x: r.x + r.width / 2, y: r.y, width: 0.9, hinge: "left", swing: "in", level: r.level, axis: "x", swingDir: 1,
  });

  for (const r of rooms) {
    if (r.level < 1 || !isOpenSpace(r) || touched(r)) continue;
    const n = rooms
      .filter((o) => o !== r && o.level === r.level && sharedEdge(o, r))
      .map((o) => ({ o, e: sharedEdge(o, r)! }))
      .sort((a, b) => Number(isHabitable(b.o)) - Number(isHabitable(a.o)) || (b.e.hi - b.e.lo) - (a.e.hi - a.e.lo))[0];
    if (n && isHabitable(n.o)) out.push(stub(n.o.name, r.name, r));
  }

  if (topLevel >= 1) {
    const south = (r: Room) => r.level === topLevel && r.y <= te + 0.03;
    const hasDoor = out.some((d) => d.level === topLevel && d.axis === "x" && [d.from, d.to].some((n) => roomKey(n) === "exterior")
      && rooms.some((r) => south(r) && [d.from, d.to].some((n) => roomKey(n) === roomKey(r.name)) && Math.abs(d.y - r.y) < 0.3));
    if (!hasDoor) {
      const r = rooms.filter((r) => south(r) && isHabitable(r))
        .sort((a, b) => (ACCESS_RANK[a.type] ?? 8) - (ACCESS_RANK[b.type] ?? 8) || b.width * b.depth - a.width * a.depth)[0];
      if (r && exteriorEdge(r, W, D, te)) out.push(stub(r.name, "Exterior", r));
    }
  }
  return out;
}

/**
 * Dónde va el balcón en voladizo del último piso (muro sur): el eje de la
 * puerta que da a él. null = ese muro no tiene puerta al exterior y el modelo
 * NO debe dibujar balcón (nadie podría salir).
 */
export function balconySpot(plan: Pick<FloorPlan, "doors" | "levels">): { x: number; level: number } | null {
  const lvl = Math.max(1, plan.levels) - 1;
  if (lvl < 1) return null;
  const d = plan.doors.find((d) => d.level === lvl && d.axis === "x" && d.y < 0.3 && [d.from, d.to].some((n) => roomKey(n) === "exterior"));
  return d ? { x: d.x, level: lvl } : null;
}

/** ANTI-SOLAPE por CONSTRUCCION: los espacios del LLM pueden llegar
 *  traslapados; aqui se RESUELVEN (no se reportan): por orden de llegada,
 *  cada espacio empuja los bordes del siguiente fuera de si (recortando
 *  por el eje de menor invasión). El que queda < 0.9 m de lado se DROPS
 *  (mejor un espacio menos que un plano imposible). Resultado garantizado:
 *  cero traslapes en la salida. */
/** Resuelve SOLAPAMIENTOS entre espacios — el plano BIM jamás muestra un
 *  cuarto encima de otro, venga del modelo que venga (GPT-4.1 arma
 *  programas ricos y a veces se pisa; el motor lo separa SIEMPRE).
 *  Determinista: grandes primero; cada pieza se EMPUJA por el eje de menor
 *  invasión (una u otra dirección, la que quede dentro del outline y no
 *  choque con otro fijo); si no cabe, se ADELGAZA; si tras 12 intentos
 *  sigue en conflicto, se DESCARTA (mejor un espacio menos que un plano
 *  imposible). */
function resolveOverlaps(rooms: Room[], W = 60, D = 60): Room[] {
  const MIN = 0.9;
  // Baños necesitan lado mayor (el gate lo exige): el adelgazamiento lo
  // respeta — si no cabe así, la pieza se descarta.
  const minFor = (r: Room) => (/ba[nñ]o|bano/i.test(r.type + " " + r.name) ? 1.35 : MIN);
  const TOL = 0.12; // m² de solape tolerado (muros compartidos ≈ 0)
  const area = (r: Room) => r.width * r.depth;
  const overlap = (a: Room, b: Room) => {
    const ox = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
    const oy = Math.min(a.y + a.depth, b.y + b.depth) - Math.max(a.y, b.y);
    return ox > 0.03 && oy > 0.03 ? ox * oy : 0;
  };
  const inside = (r: Room) => r.x >= -0.02 && r.y >= -0.02 && r.x + r.width <= W + 0.02 && r.y + r.depth <= D + 0.02;
  const out: Room[] = [];
  for (const r of [...rooms].sort((a, b) => area(b) - area(a))) {
    let room = { ...r };
    let guard = 0;
    while (guard++ < 12) {
      const hit = out.find((f) => f.level === room.level && overlap(f, room) > TOL);
      if (!hit) break;
      const ox = Math.min(hit.x + hit.width, room.x + room.width) - Math.max(hit.x, room.x);
      const oy = Math.min(hit.y + hit.depth, room.y + room.depth) - Math.max(hit.y, room.y);
      const cands: Room[] = [];
      if (ox <= oy) {
        cands.push({ ...room, x: room.x - ox - 0.01 }, { ...room, x: room.x + ox + 0.01 });
        // sin hueco a ningún lado → adelgazar
        cands.push({ ...room, x: room.x + room.width / 2 < hit.x + hit.width / 2 ? hit.x - room.width - 0.01 : hit.x + hit.width + 0.01 });
        cands.push({ ...room, width: Math.max(minFor(room), room.width - ox) });
      } else {
        cands.push({ ...room, y: room.y - oy - 0.01 }, { ...room, y: room.y + oy + 0.01 });
        cands.push({ ...room, y: room.y + room.depth / 2 < hit.y + hit.depth / 2 ? hit.y - room.depth - 0.01 : hit.y + hit.depth + 0.01 });
        cands.push({ ...room, depth: Math.max(minFor(room), room.depth - oy) });
      }
      const viable = cands.find((c) =>
        c.width >= minFor(c) && c.depth >= MIN && inside(c) &&
        !out.some((f) => f.level === c.level && overlap(f, c) > TOL));
      if (!viable) break; // se intenta en la próxima pasada o se descarta
      room = viable;
    }
    if (room.width >= minFor(room) && room.depth >= MIN && !out.some((f) => f.level === room.level && overlap(f, room) > TOL)) {
      out.push(room);
    }
  }
  return out;
}

export function sanitizeFloorPlan(raw: unknown): FloorPlan {
  const o = (raw ?? {}) as Record<string, unknown>;
  const outlineW = dim((o.outline as any)?.width, 3, MAX_OUTLINE, 10);
  const outlineD = dim((o.outline as any)?.depth, 3, MAX_OUTLINE, 8);
  const skill: DesignSkill = (o as any).skill === 2 ? 2 : (o as any).skill === 3 ? 3 : 1;
  const levels = Math.round(dim(o.levels, 1, skill === 2 ? 20 : 4, 1));
  // la skill viaja en el plan para que gates y agentes la respeten
  const wallExt = dim((o.wallThickness as any)?.exterior, 0.1, 0.4, 0.15);
  const wallInt = dim((o.wallThickness as any)?.interior, 0.08, 0.3, 0.1);

  const roomsRaw = Array.isArray(o.rooms) ? o.rooms.slice(0, MAX_ROOMS) : [];
  let rooms: Room[] = roomsRaw.map((r0, i) => {
    const r = (r0 ?? {}) as Record<string, unknown>;
        const isTypical = r.isTypical === true;
    const type = enumOf(r.type, ROOM_TYPES, "otro");
    const width = dim(r.width, MIN_DIM, MAX_DIM, 3);
    const depth = dim(r.depth, MIN_DIM, MAX_DIM, 3);
    // Clamp del interior dentro del outline.
    const x = coord(r.x, 0, Math.max(0, outlineW - width));
    const y = coord(r.y, 0, Math.max(0, outlineD - depth));
    return {
      name: str(r.name, `${type} ${i + 1}`, 40),
      type,
      x: Math.min(x, outlineW - width),
      y: Math.min(y, outlineD - depth),
      width,
      depth,
      level: Math.round(dim(r.level, 0, levels - 1, 0)),
    };
  });

  const keyOf = (n: unknown) => roomKey(n);
  const roomKeys = new Set(rooms.map((r) => keyOf(r.name)));

  const doorsRaw = Array.isArray(o.doors) ? o.doors.slice(0, 60) : [];
  const rawDoors: Door[] = doorsRaw
    .map((d0) => {
      const d = (d0 ?? {}) as Record<string, unknown>;
      return {
        from: str(d.from, "exterior", 40),
        to: str(d.to, "interior", 40),
        x: coord(d.x, 0, outlineW),
        y: coord(d.y, 0, outlineD),
        width: dim(d.width, 0.6, 1.6, 0.9),
        hinge: enumOf(d.hinge, ["left", "right"] as const, "left"),
        swing: enumOf(d.swing, ["in", "out"] as const, "in"),
        level: Math.round(dim(d.level, 0, levels - 1, 0)),
        axis: enumOf(d.axis, ["x", "y"] as const, "x"),
        swingDir: d.swingDir === -1 || d.swingDir === 1 ? d.swingDir : 1,
      } satisfies Door;
    })
    .filter((d) => roomKeys.size === 0 || roomKeys.has(keyOf(d.from)) || roomKeys.has(keyOf(d.to)) || keyOf(d.from) === "exterior");
  // GEOMETRÍA DERIVADA, no alucinada: el LLM propone CONEXIONES (from/to);
  // la posición, el eje, la bisagra y el sentido de giro salen de la arista
  // compartida entre los espacios. Se acabaron las puertas random.
  // ANTI-SOLAPE garantizado antes de derivar puertas (las aristas
  // compartidas salen de geometria YA limpia).
  rooms = resolveOverlaps(rooms, outlineW, outlineD);
  // Nadie llega a un balcón sin puerta: la que falta se propone aquí.
  const doors = rederiveDoors(rooms, addMissingAccess(rooms, rawDoors, levels - 1, outlineW, outlineD, wallExt), outlineW, outlineD, wallExt);

  const windowsRaw = Array.isArray(o.windows) ? o.windows.slice(0, 80) : [];
  const windows: Window[] = windowsRaw
    .map((w0) => {
      const w = (w0 ?? {}) as Record<string, unknown>;
      return {
        room: str(w.room, rooms[0]?.name ?? "espacio", 40),
        wall: enumOf(w.wall, ["norte", "sur", "este", "oeste"] as const, "norte"),
        x: coord(w.x, 0, Math.max(outlineW, outlineD)),
        width: dim(w.width, 0.4, 4, 1.2),
        sill: dim(w.sill, 0, 2, 0.9),
        height: dim(w.height, 0.3, 3, 1.1),
        level: Math.round(dim(w.level, 0, levels - 1, 0)),
      } satisfies Window;
    })
    .filter((w) => roomKeys.size === 0 || roomKeys.has(keyOf(w.room)));

  const structureRaw = o.structure as Record<string, unknown> | undefined;
  const structure = structureRaw
    ? {
        // Anti-alucinación: "bahareque encementado"/"guadua"/"mampostería
        // confinada"… → sistema canónico. Default Skill 1 = mampostería
        // confinada (Título E), NUNCA concreto/pórticos por accidente.
        system: normalizeSystem(structureRaw.system) ?? "mamposteria_confinada",
        justification: str(structureRaw.justification, "", 600),
        axes: (Array.isArray(structureRaw.axes) ? structureRaw.axes.slice(0, 20) : []).map((a0) => {
          const a = (a0 ?? {}) as Record<string, unknown>;
          const orientation = enumOf(a.orientation, ["vertical", "horizontal"] as const, "vertical");
          return {
            id: str(a.id, "?", 4),
            orientation,
            at: coord(a.at, 0, orientation === "vertical" ? outlineW : outlineD),
          };
        }),
        ...(structureRaw.system === "acero_estructural" || normalizeSystem(structureRaw.system) === "acero_estructural"
          ? { enclosure: structureRaw.enclosure === "bloquelon" ? ("bloquelon" as const) : ("drywall" as const) }
          : {}),
      }
    : undefined;

  const electricalRaw = o.electrical as Record<string, unknown> | undefined;
  const electrical = electricalRaw && Array.isArray(electricalRaw.points)
    ? {
        points: electricalRaw.points.slice(0, 150).map((p0) => {
          const p = (p0 ?? {}) as Record<string, unknown>;
          return {
            kind: enumOf(p.kind, ELEC_KINDS, "tomacorriente"),
            room: str(p.room, "", 40),
            x: coord(p.x, 0, outlineW),
            y: coord(p.y, 0, outlineD),
            level: Math.round(dim(p.level, 0, levels - 1, 0)),
          } satisfies ElectricalPoint;
        }),
        notes: str(electricalRaw.notes, "", 600),
      }
    : undefined;

  const hydroRaw = o.hydro as Record<string, unknown> | undefined;
  const hydro = hydroRaw && Array.isArray(hydroRaw.points)
    ? {
        points: hydroRaw.points.slice(0, 100).map((p0) => {
          const p = (p0 ?? {}) as Record<string, unknown>;
          return {
            kind: enumOf(p.kind, HYDRO_KINDS, "punto_hidraulico"),
            room: str(p.room, "", 40),
            x: coord(p.x, 0, outlineW),
            y: coord(p.y, 0, outlineD),
            level: Math.round(dim(p.level, 0, levels - 1, 0)),
          } satisfies HydroPoint;
        }),
        notes: str(hydroRaw.notes, "", 600),
      }
    : undefined;

  const finishes = Array.isArray(o.finishes)    ? o.finishes.slice(0, MAX_ROOMS).map((f0) => {
        const f = (f0 ?? {}) as Record<string, unknown>;
        return {
          room: str(f.room, "", 40),
          floor: str(f.floor, "", 80),
          walls: str(f.walls, "", 80),
          ceiling: str(f.ceiling, "", 80),
        } satisfies FinishRow;
      })
    : undefined;

  // Memoria de diseño del arquitecto (se regenera en cada redibujo).
  const reportRaw = o.designReport as Record<string, unknown> | undefined;
  const designReport = reportRaw
    ? {
        orientation: str(reportRaw.orientation, "", 600),
        wind: str(reportRaw.wind, "", 500),
        lighting: str(reportRaw.lighting, "", 500),
        zoning: str(reportRaw.zoning, "", 500),
        dimensioning: str(reportRaw.dimensioning, "", 500),
        potCompliance: str(reportRaw.potCompliance, "", 600),
        decisions: (Array.isArray(reportRaw.decisions) ? reportRaw.decisions.slice(0, 12) : []).map((d0) => {
          const dd = (d0 ?? {}) as Record<string, unknown>;
          return {
            issue: str(dd.issue, "", 120),
            decision: str(dd.decision, "", 160),
            reason: str(dd.reason, "", 240),
          };
        }),
      }
    : undefined;

  const siteRaw = o.site as Record<string, unknown> | undefined;
  const site = siteRaw
    ? {
        city: str(siteRaw.city, "", 60),
        department: str(siteRaw.department, "", 60),
        latitude: typeof siteRaw.latitude === "number" && Number.isFinite(siteRaw.latitude) ? siteRaw.latitude : undefined,
        longitude: typeof siteRaw.longitude === "number" && Number.isFinite(siteRaw.longitude) ? siteRaw.longitude : undefined,
        climate: str(siteRaw.climate, "", 400),
        wind: str(siteRaw.wind, "", 300),
        potNotes: str(siteRaw.potNotes, "", 800),
        localMaterials: (Array.isArray(siteRaw.localMaterials) ? siteRaw.localMaterials.slice(0, 10) : []).map((m) => str(m, "", 80)),
        localMethods: (Array.isArray(siteRaw.localMethods) ? siteRaw.localMethods.slice(0, 10) : []).map((m) => str(m, "", 80)),
        risks: (Array.isArray(siteRaw.risks) ? siteRaw.risks.slice(0, 8) : []).map((m) => str(m, "", 120)),
      }
    : undefined;

  // Recortar franjas muertas vacías del outline cuando el arquitecto deja espacio sin habitaciones
  let finalW = outlineW;
  let finalD = outlineD;
  if (rooms.length > 0) {
    const maxRX = Math.max(...rooms.map((r) => r.x + r.width));
    const maxRY = Math.max(...rooms.map((r) => r.y + r.depth));
    if (finalW > maxRX + 0.5 && maxRX >= 3) finalW = Math.round(maxRX * 100) / 100;
    if (finalD > maxRY + 0.5 && maxRY >= 3) finalD = Math.round(maxRY * 100) / 100;
  }

  const plan: FloorPlan = {
    version: 2,
    skill,
    name: str(o.name, "Proyecto sin nombre", 80),
    units: "m",
    levels,
    floorToFloor: dim(o.floorToFloor, 2.2, 4, 2.6),
    roofType: o.roofType === "terraza_plana" ? "terraza_plana" : "dos_aguas",
    outline: { width: finalW, depth: finalD },
    wallThickness: { exterior: wallExt, interior: wallInt },
    site,
    rooms,
    doors,
    windows,
    structure,
    electrical,
    hydro,
    finishes,
    designReport,
  };
  // 🪟🚪 puertas y ventanas fuera de columnas, puertas y divisiones (lib/design/openings-fit.ts)
  const fitted = fitWindows(plan);
  plan.windows = fitted.windows;
  plan.doors = fitted.doors;
  return plan;
}

/** Área interior de un espacio (m²). */
export function roomArea(r: Pick<Room, "width" | "depth">): number {
  return Math.round(r.width * r.depth * 100) / 100;
}

/** Área total construida (suma de interiores × niveles declarados). */
export function totalArea(plan: FloorPlan): number {
  return Math.round(plan.rooms.reduce((s, r) => s + roomArea(r), 0) * 100) / 100;
}

/** Paleta por tipo de espacio (SVG + leyenda). */
export const ROOM_COLORS: Record<RoomType, string> = {
  sala: "#3b82f6",
  comedor: "#6366f1",
  cocina: "#f59e0b",
  habitacion: "#10b981",
  habitacion_principal: "#14b8a6",
  estudio: "#8b5cf6",
  bano: "#06b6d4",
  lavanderia: "#22d3ee",
  pasillo: "#64748b",
  balcon: "#f97316",
  patio: "#84cc16",
  garaje: "#94a3b8",
  escalera: "#a855f7",
  otro: "#475569",
};

export const STRUCTURE_LABELS: Record<StructuralSystem, string> = {
  mamposteria_confinada: "Mampostería confinada (NSR-10 E.3)",
  bahareque_encamisado: "Bahareque encementado (NSR-10 E.4)",
  concreto: "Pórticos en concreto armado (NSR-10 Título C)",
  acero_estructural: "Pórticos en acero estructural (NSR-10 Título F)",
  madera: "Pórticos en madera/guadua (timber frame)",
  acero_liviano: "Acero liviano (steel framing)",
  guadua: "Guadua (bamboo)",
  tierra: "Tierra (bahareque/tapia)",
  mixto: "Mixto",
};
