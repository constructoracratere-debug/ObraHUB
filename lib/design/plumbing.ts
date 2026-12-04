/**
 * 🚰 RED HIDROSANITARIA DETERMINÍSTICA — Tuberías, acoples y registros.
 *
 * Fuente única (SSOT) de la instalación hidráulica de la vivienda. Convierte
 * los PUNTOS de aparato del plan (plan.hydro.points) en una RED completa, con
 * la lógica de una casa real:
 *
 *   UNA SOLA ACOMETIDA + UN SOLO REGISTRO (los dos en el primer piso, fuera
 *   de la casa, en la esquina suroeste). Los pisos de arriba NO tienen
 *   acometida propia: comen de la misma montante y descargan al mismo registro.
 *   NÚCLEOS HÚMEDOS (wetClusters): los aparatos cercanos (baño, cocina, patio
 *   de ropas) comparten UNA bajante. Un baño lejano de la cocina es otro núcleo
 *   con su propia bajante — nunca un tubo de cada aparato cruzando la casa
 *   hasta una esquina.
 *   ALIMENTACIÓN (Título B RAS): acometida Ø13 mm mínimo → montante vertical
 *                  → ramal a cada aparato (sube al aparato por detrás).
 *   DESAGÜE (Título J RAS): sifón bajo cada aparato → tramo con pendiente
 *                  → bajante del núcleo → colector con pendiente → registro.
 *   VENTILACIÓN: la bajante del último piso sube hasta 30 cm sobre la losa;
 *                el piso que tiene otro piso arriba NO se atraviesa el de
 *                arriba: lleva válvula de admisión de aire (VAA) bajo techo.
 *
 * Norma verificada en kb/raw/ras-titulo-b.txt y kb/raw/ras-titulo-j.txt
 * (PDF oficiales Minvivienda) — NO de memoria:
 *   • B: "El diámetro mínimo de la acometida domiciliaria debe ser de 13 mm."
 *   • B: acometidas < 25 mm "mediante el uso de collares de derivación".
 *   • J: "100 mm (4") para las conexiones domiciliarias" de alcantarillado.
 *   • J: registro / caja de inspección "que recibe la tubería de desagüe de
 *     la instalación sanitaria de cada vivienda".
 *
 * NOTA HONESTA: los diámetros de ramales INTERNOS (Ø1/2", Ø3", Ø4"), la
 * pendiente del 2 % y el uso de VAA son práctica común de diseño domiciliario
 * colombiano, NO un artículo literal del RAS. Se marcan `source: "práctica"`.
 *
 * ALTURAS: `from`/`to`/`at` llevan z ABSOLUTO desde el NPT (el piso 2 empieza
 * en floorToFloor). Quien dibuje relativo a un piso debe restarle level×altura.
 */

import type { FloorPlan, HydroPoint } from "./schema";

export type PipeKind = "alimentacion" | "desague" | "ventilacion";
export type FittingKind = "codo90" | "tee" | "collar" | "sifon" | "registro" | "acometida" | "vaa";

export type Pipe = {
  id: string;
  kind: PipeKind;
  /** extremos en coordenadas de plano (m); z absoluto desde NPT */
  from: [number, number, number];
  to: [number, number, number];
  /** diámetro EXTERIOR en metros */
  dia: number;
  material: string;
  fixture?: string;
  source: "RAS" | "práctica";
};

export type Fitting = {
  id: string;
  kind: FittingKind;
  at: [number, number, number];
  dia: number;
  material: string;
  source: "RAS" | "práctica";
};

/** Núcleo húmedo: aparatos cercanos que comparten una misma bajante. */
export type WetCluster = {
  id: string;
  /** eje de la bajante (m), redondeado a 5 cm */
  x: number;
  y: number;
  points: HydroPoint[];
};

export type PlumbingNetwork = {
  pipes: Pipe[];
  fittings: Fitting[];
  /** aparatos de origen que quedaron efectivamente conectados */
  connected: string[];
  /** núcleos húmedos de este nivel */
  clusters: WetCluster[];
  /** registro de inspección (solo el primer piso; los demás descargan a él) */
  outlet: [number, number, number] | null;
  /** acometida de agua potable (solo el primer piso) */
  inlet: [number, number, number] | null;
  stats: { pipes: number; fittings: number; lengthM: number };
};

// Diámetros exteriores (m) — PVC presión para alimentación, PVC sanitario para desagüe
export const DIA = {
  acometida: 0.013,     // 13 mm — RAS B, mínimo legal acometida domiciliaria
  alimentacion: 0.0213, // 1/2" (21.3 mm) — práctica
  desagueAparato: 0.050, // 2" (50 mm) — práctica: lavamanos, lavadero, cocina
  desagueSanitario: 0.075, // 3" (75 mm) — práctica: inodoro
  desaguePrincipal: 0.100, // 4" (100 mm) — RAS J: conexión domiciliaria
  ventilacion: 0.050,   // 2" — práctica
} as const;

/** PENDIENTE de desagüe: 2 % (2 cm por metro) — autolimpieza en redes domiciliarias. */
export const DRAIN_SLOPE = 0.02;

/**
 * Punto fijo de acometida, montante y registro: FUERA de la casa, en la
 * esquina suroeste (lindero con la vía). Un solo punto para todos los pisos.
 * (Antes iba en la esquina de adentro: la caja quedaba dentro de un cuarto.)
 */
export const HYDRAULIC_MAIN = {
  /** montante de agua potable y acometida */
  feed: [-0.60, 0.30] as const,
  /** bajante principal y registro de inspección */
  drain: [-0.60, -0.60] as const,
  /** cota del registro: caja enterrada */
  registroZ: -0.80,
  /** altura de la acometida medida desde el NPT */
  inletZ: 0.30,
  /** los colectores de todos los pisos llegan a esta cota, sobre el registro */
  joinZ: -0.50,
} as const;

const MAT_PRESION = "Tubería PVC presión";
const MAT_SANITARIO = "Tubería PVC sanitario";
const MAT_FITTING = "Acople PVC";

/** Alturas de conexión (m desde NPT) por aparato — práctica de instalación. */
const H_IN: Record<string, number> = { lavamanos: 0.75, sanitario: 0.20, ducha: 1.0, lavaplatos: 0.85, lavadero: 0.85, calentador: 1.5, punto_hidraulico: 0.15 };
const H_OUT: Record<string, number> = { lavamanos: 0.45, sanitario: 0.15, ducha: 0.0, lavaplatos: 0.55, lavadero: 0.55, calentador: 1.5, punto_hidraulico: 0.1 };
const DESAGUE_DIA: Record<string, number> = { sanitario: DIA.desagueSanitario, ducha: DIA.desagueAparato };

const r3 = (n: number) => Math.round(n * 1000) / 1000;
const r2c = (n: number) => Math.round(n * 20) / 20; // a 5 cm
const len2 = (a: [number, number], b: [number, number]) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
const len3 = (a: [number, number, number], b: [number, number, number]) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);

/**
 * Agrupa los aparatos en NÚCLEOS HÚMEDOS: un aparato se une al núcleo cuyo
 * eje quede a menos de `reach` m (Manhattan); si no hay ninguno, abre uno
 * nuevo. Determinista: recorre los puntos en el orden del plan.
 */
export function wetClusters(pts: HydroPoint[], reach = 2.6): WetCluster[] {
  const live: Array<WetCluster & { sx: number; sy: number }> = [];
  for (const p of pts) {
    let best: (typeof live)[number] | null = null;
    let bestD = Infinity;
    for (const c of live) {
      const d = len2([c.x, c.y], [p.x, p.y]);
      if (d <= reach && d < bestD) { best = c; bestD = d; }
    }
    if (best) {
      best.sx += p.x; best.sy += p.y; best.points.push(p);
      best.x = r2c(best.sx / best.points.length);
      best.y = r2c(best.sy / best.points.length);
    } else {
      live.push({ id: `NH${live.length + 1}`, x: r2c(p.x), y: r2c(p.y), sx: p.x, sy: p.y, points: [p] });
    }
  }
  return live.map(({ id, x, y, points }) => ({ id, x, y, points }));
}

/**
 * Genera la red hidráulica completa de UN nivel. Determinista: los mismos
 * puntos producen exactamente los mismos tubos, acoples y registros.
 */
export function buildPlumbingNetwork(plan: FloorPlan, level: number): PlumbingNetwork {
  const pts = (plan.hydro?.points ?? []).filter((p) => p.level === level);
  const empty = (): PlumbingNetwork => ({ pipes: [], fittings: [], connected: [], clusters: [], outlet: null, inlet: null, stats: { pipes: 0, fittings: 0, lengthM: 0 } });
  if (pts.length === 0) return empty();

  const pipes: Pipe[] = [];
  const fittings: Fitting[] = [];
  const connected: string[] = [];
  const fft = plan.floorToFloor;
  const z0 = level * fft;
  const first = level === 0;
  const top = level === Math.max(1, plan.levels) - 1;
  let n = 0;
  const id = (s: string) => `${s}${++n}`;
  const addPipe = (kind: PipeKind, from: [number, number, number], to: [number, number, number], dia: number, material: string, source: "RAS" | "práctica", fixture?: string) => {
    if (len3(from, to) < 0.01) return;
    pipes.push({ id: id(kind === "alimentacion" ? "AP" : kind === "desague" ? "DP" : "VP"), kind, from, to, dia, material, source, ...(fixture ? { fixture } : {}) });
  };
  const addFitting = (kind: FittingKind, at: [number, number, number], dia: number, source: "RAS" | "práctica") =>
    fittings.push({ id: id("FT"), kind, at, dia, material: MAT_FITTING, source });

  // ── Punto fijo fuera de la casa: acometida / montante / registro ──────────
  const [feedX, feedY] = HYDRAULIC_MAIN.feed;
  const [drainX, drainY] = HYDRAULIC_MAIN.drain;
  const inlet: [number, number, number] = [feedX, feedY, HYDRAULIC_MAIN.inletZ];
  const outlet: [number, number, number] = [drainX, drainY, HYDRAULIC_MAIN.registroZ];
  const joinZ = HYDRAULIC_MAIN.joinZ;

  // Solo el PRIMER piso tiene acometida, contador y registro (RAS Título J: uno por vivienda)
  if (first) {
    addFitting("registro", outlet, DIA.desaguePrincipal, "RAS");
    addFitting("acometida", inlet, DIA.acometida, "RAS");
    addPipe("desague", [drainX, drainY, joinZ], outlet, DIA.desaguePrincipal, MAT_SANITARIO, "RAS");
  }

  for (const cl of wetClusters(pts)) {
    const sx = cl.x, sy = cl.y;

    // ── ALIMENTACIÓN del núcleo: de la montante (muro oeste) al colector ─────
    // La montante sube por todos los pisos en (feedX, feedY); en el primer piso
    // nace en la acometida, en los demás baja al piso de abajo a buscarla.
    const zFeed = z0 + 0.30;
    const manifold: [number, number, number] = [sx, sy, zFeed];
    if (first) addFitting("collar", [feedX, feedY, zFeed], DIA.acometida, "RAS");
    addPipe("alimentacion", first ? inlet : [feedX, feedY, zFeed - fft], [feedX, feedY, zFeed], DIA.acometida, MAT_PRESION, "RAS");
    addFitting("tee", [feedX, feedY, zFeed], DIA.alimentacion, "práctica");
    addPipe("alimentacion", [feedX, feedY, zFeed], [feedX, sy, zFeed], DIA.alimentacion, MAT_PRESION, "práctica");
    addPipe("alimentacion", [feedX, sy, zFeed], manifold, DIA.alimentacion, MAT_PRESION, "práctica");

    // ── Por cada aparato del núcleo ───────────────────────────────────────────
    for (const p of cl.points) {
      const hIn = H_IN[p.kind] ?? 0.75;
      const hOut = H_OUT[p.kind] ?? 0.3;
      const dOut = DESAGUE_DIA[p.kind] ?? DIA.desagueAparato;

      // ALIMENTACIÓN: colector → ramal en X → codo → subida al aparato
      const teeAt: [number, number, number] = [sx, p.y, zFeed];
      const foot: [number, number, number] = [p.x, p.y, zFeed];
      const tap: [number, number, number] = [p.x, p.y, z0 + hIn];
      if (Math.abs(p.y - sy) > 0.05) addFitting("tee", teeAt, DIA.alimentacion, "práctica");
      addPipe("alimentacion", manifold, teeAt, DIA.alimentacion, MAT_PRESION, "práctica", p.kind);
      addPipe("alimentacion", teeAt, foot, DIA.alimentacion, MAT_PRESION, "práctica", p.kind);
      addFitting("codo90", foot, DIA.alimentacion, "práctica");
      addPipe("alimentacion", foot, tap, DIA.alimentacion, MAT_PRESION, "práctica", p.kind);
      addFitting("codo90", tap, DIA.alimentacion, "práctica");

      // DESAGÜE: sifón → baja bajo la losa → corre en L con pendiente a la bajante
      const sifon: [number, number, number] = [p.x, p.y, z0 + hOut];
      addFitting("sifon", sifon, dOut, "práctica");
      const zLow = z0 - 0.15;
      const low: [number, number, number] = [p.x, p.y, zLow];
      const corner: [number, number, number] = [sx, p.y, zLow - Math.abs(sx - p.x) * DRAIN_SLOPE];
      const end: [number, number, number] = [sx, sy, zLow - (Math.abs(sx - p.x) + Math.abs(sy - p.y)) * DRAIN_SLOPE];
      addPipe("desague", sifon, low, dOut, MAT_SANITARIO, "práctica", p.kind);
      addPipe("desague", low, corner, dOut, MAT_SANITARIO, "práctica", p.kind);
      addPipe("desague", corner, end, dOut, MAT_SANITARIO, "práctica", p.kind);
      addFitting("tee", end, dOut, "práctica");

      connected.push(`${p.kind}@${p.room}`);
    }

    // ── BAJANTE del núcleo: de donde entran los desagües al colector ─────────
    // colector justo debajo de la losa del piso; en el primer piso queda
    // enterrado y siempre por ENCIMA de la cota de encuentro del registro
    const distMain = Math.abs(sx - drainX) + Math.abs(sy - drainY);
    const zCol = first ? Math.max(-0.25, joinZ + distMain * DRAIN_SLOPE + 0.05) : z0 - 0.25;
    addPipe("desague", [sx, sy, z0 - 0.15], [sx, sy, zCol], DIA.desaguePrincipal, MAT_SANITARIO, "práctica");
    addFitting("codo90", [sx, sy, zCol], DIA.desaguePrincipal, "práctica");

    // ── COLECTOR: en L con pendiente hasta el eje del registro y baja al punto
    // de encuentro. Todos los pisos (y todos los núcleos) desembocan ahí.
    const corner: [number, number, number] = [drainX, sy, zCol - Math.abs(sx - drainX) * DRAIN_SLOPE];
    const runEnd: [number, number, number] = [drainX, drainY, zCol - distMain * DRAIN_SLOPE];
    addPipe("desague", [sx, sy, zCol], corner, DIA.desaguePrincipal, MAT_SANITARIO, "práctica");
    addPipe("desague", corner, runEnd, DIA.desaguePrincipal, MAT_SANITARIO, "práctica");
    addFitting("codo90", corner, DIA.desaguePrincipal, "práctica");
    addFitting("tee", [drainX, drainY, joinZ], DIA.desaguePrincipal, "práctica");
    // bajada vertical desde el colector hasta la cota de encuentro
    addPipe("desague", runEnd, [drainX, drainY, joinZ], DIA.desaguePrincipal, MAT_SANITARIO, "práctica");

    // ── VENTILACIÓN: sube por la bajante del núcleo hasta salir a aire libre.
    // Sale por la losa cuando es el último piso, o cuando encima NO hay un
    // cuarto (bajo terraza o balcón). Si tiene un cuarto arriba, no lo
    // atraviesa: válvula de admisión de aire (VAA) bajo su propio techo.
    const covered = plan.rooms.some(
      (r) => r.level === level + 1 && sx >= r.x - 0.05 && sx <= r.x + r.width + 0.05 && sy >= r.y - 0.05 && sy <= r.y + r.depth + 0.05,
    );
    const toRoof = top || !covered;
    const zVentBase = z0 - 0.15;
    const zVentTop = toRoof ? z0 + (Math.max(1, plan.levels) - level) * fft + 0.30 : z0 + fft - 0.12;
    addPipe("ventilacion", [sx, sy, zVentBase], [sx, sy, zVentTop], DIA.ventilacion, MAT_SANITARIO, "práctica");
    addFitting(toRoof ? "codo90" : "vaa", [sx, sy, zVentTop], DIA.ventilacion, "práctica");
  }

  const lengthM = r3(pipes.reduce((s, q) => s + len3(q.from, q.to), 0));
  return {
    pipes: pipes.map((q) => ({ ...q, from: q.from.map(r3) as [number, number, number], to: q.to.map(r3) as [number, number, number] })),
    fittings: fittings.map((q) => ({ ...q, at: q.at.map(r3) as [number, number, number] })),
    connected,
    clusters: wetClusters(pts),
    outlet: first ? outlet : null,
    inlet: first ? inlet : null,
    stats: { pipes: pipes.length, fittings: fittings.length, lengthM },
  };
}

/** Red completa de todos los niveles. */
export function buildPlumbingAllLevels(plan: FloorPlan): PlumbingNetwork[] {
  return Array.from({ length: Math.max(1, plan.levels) }, (_, lvl) => buildPlumbingNetwork(plan, lvl));
}

// ─────────────────────────────────────────────────────────────────────────────
// VERIFICADOR RAS — cada regla inspecciona la RED generada (mismo objeto que
// va al IFC). Devuelve hallazgos con el artículo citado.
// ─────────────────────────────────────────────────────────────────────────────

export type RasFinding = {
  rule: string;
  ok: boolean;
  requirement: string;
  measured: string;
};

export function checkRas(net: PlumbingNetwork, hydroPoints: HydroPoint[]): RasFinding[] {
  const out: RasFinding[] = [];
  const fixtures = hydroPoints.length;

  // 1. Conectividad: cada aparato debe tener su ramal de alimentación Y desagüe
  const fed = new Set(net.pipes.filter((p) => p.kind === "alimentacion" && p.fixture).map((p) => p.fixture));
  const drained = new Set(net.pipes.filter((p) => p.kind === "desague" && p.fixture).map((p) => p.fixture));
  const unconnected = hydroPoints.filter((p) => !fed.has(p.kind) || !drained.has(p.kind)).map((p) => `${p.kind}@${p.room}`);
  out.push({
    rule: "RAS B/J — conectividad",
    ok: fixtures === 0 || unconnected.length === 0,
    requirement: "Todo aparato sanitario debe quedar conectado a la red de agua potable y a la de desagüe (sin puntos sueltos).",
    measured: fixtures === 0 ? "Sin aparatos hidráulicos en este nivel." : unconnected.length === 0 ? `${fixtures}/${fixtures} aparatos con alimentación y desagüe.` : `${unconnected.length} aparatos sin conexión: ${unconnected.slice(0, 3).join(", ")}`,
  });

  // 2. Diámetro mínimo de acometida (RAS Título B: 13 mm)
  const feed = net.pipes.filter((p) => p.kind === "alimentacion");
  const thin = feed.filter((p) => p.dia < DIA.acometida - 1e-6);
  out.push({
    rule: "RAS B — acometida Ø ≥ 13 mm",
    ok: feed.length === 0 || thin.length === 0,
    requirement: "El diámetro mínimo de la acometida domiciliaria debe ser de 13 mm.",
    measured: feed.length === 0 ? "Sin alimentación en este nivel." : thin.length === 0 ? `${feed.length} tramos de alimentación ≥ Ø13 mm.` : `${thin.length} tramos por debajo de Ø13 mm.`,
  });

  // 3. Salida de desagüe Ø4" (RAS Título J: 100 mm conexiones domiciliarias)
  const mains = net.pipes.filter((p) => p.kind === "desague" && !p.fixture);
  const badMain = mains.filter((p) => p.dia < DIA.desaguePrincipal - 1e-6);
  out.push({
    rule: "RAS J — salida desagüe Ø ≥ 100 mm (4\")",
    ok: mains.length === 0 || badMain.length === 0,
    requirement: "Se adopta 100 mm (4\") para las conexiones domiciliarias de alcantarillado.",
    measured: mains.length === 0 ? "Sin bajante principal." : badMain.length === 0 ? `${mains.length} tramo(s) principal(es) ≥ Ø100 mm.` : `${badMain.length} tramos principales < Ø100 mm.`,
  });

  // 4. Pendiente de desagüe ≥ 2 % en tramos horizontales.
  //    Tolerancia 1 mm de desnivel: las coordenadas se redondean a 1 mm al
  //    emitir, y en tramos cortos eso puede recortar la pendiente un 0.02 %.
  const SLOPE_TOL_M = 0.001;
  const drains = net.pipes.filter((p) => p.kind === "desague");
  const isHorizontal = (p: Pipe) => Math.hypot(p.to[0] - p.from[0], p.to[1] - p.from[1]) >= 0.2;
  const flatBad = drains.filter((p) => {
    if (!isHorizontal(p)) return false;
    const horiz = Math.hypot(p.to[0] - p.from[0], p.to[1] - p.from[1]);
    const fall = p.from[2] - p.to[2];
    return fall + SLOPE_TOL_M < horiz * DRAIN_SLOPE;
  });
  out.push({
    rule: "RAS J — pendiente de desagüe ≥ 2 %",
    ok: flatBad.length === 0,
    requirement: "Los tramos horizontales de desagüe deben guardar pendiente suficiente para autolimpieza (se adopta 2 % en instalación domiciliaria).",
    measured: flatBad.length === 0 ? `${drains.filter(isHorizontal).length} tramos horizontales con pendiente ≥ 2 %.` : `${flatBad.length} tramos horizontales sin pendiente.`,
  });

  // 5. Registro de inspección: UNO por vivienda, en el primer piso. Los pisos
  //    de arriba cumplen si su colector llega al punto de encuentro del registro.
  const hasRegistro = net.fittings.some((f) => f.kind === "registro");
  const [dx, dy] = HYDRAULIC_MAIN.drain;
  const toRegistro = net.pipes.some((p) => p.kind === "desague" && Math.hypot(p.to[0] - dx, p.to[1] - dy) < 0.01);
  out.push({
    rule: "RAS J — registro de inspección",
    ok: fixtures === 0 || hasRegistro || toRegistro,
    requirement: "Debe existir un registro o caja de inspección que reciba la tubería de desagüe de la instalación sanitaria de la vivienda.",
    measured: hasRegistro ? "Registro de inspección en la salida." : toRegistro ? "Descarga al registro de inspección del primer piso." : "Sin registro de inspección.",
  });

  return out;
}
