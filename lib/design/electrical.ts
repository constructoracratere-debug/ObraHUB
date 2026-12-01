/**
 * ⚡ RED ELÉCTRICA DETERMINÍSTICA — Cables, canalizaciones, tacos y dispositivos.
 *
 * Fuente única (SSOT) de la instalación eléctrica de la vivienda. Convierte
 * los PUNTOS del plan (plan.electrical.points) en una RED completa:
 *
 *   TABLERO      (centro de carga) con interruptor general termomagnético
 *                bipolar + diferencial ≤ 30 mA + breakers por circuito.
 *   CIRCUITOS    derivados: iluminación, tomacorrientes, electrodomésticos.
 *   CANALIZACIÓN tubería conduit empotrada por muros y techo (no diagonal
 *                por el aire): sube del dispositivo al techo, corre horizontal
 *                y baja al tablero.
 *   CONDUCTORES  cable 3 hilos (fase, neutro, tierra) por cada circuito.
 *   TACOS        (IFCMOUNTINGACCESSORY): placa/cesta que fija cada dispositivo.
 *   PUESTA A TIERRA: electrodo + conductor de tierra al tablero.
 *
 * Norma verificada en kb/text/retie.txt (Res. 40284 de 2026) — NO de memoria:
 *   • "El interruptor general debe ser termomagnético y bipolar en el caso de
 *     instalaciones monofásicas."
 *   • Protegido por "interruptor diferencial con una corriente residual de
 *     funcionamiento que no exceda de 30 mA".
 *   • "Electrodo de puesta a tierra: es el conductor o conjunto de conductores
 *     enterrados que sirven para establecer una conexión con el suelo."
 *
 * NOTA HONESTA: calibres (AWG 14/12/10) y amperajes por circuito (15/20 A)
 * son práctica de diseño que el RETIE remite a la NTC 2050 (no incluida en el
 * repo). Se marcan `source: "práctica"` para no atribuirlos al RETIE.
 */

import type { FloorPlan, ElectricalPoint } from "./schema";

export type CircuitKind = "iluminacion" | "tomacorriente" | "electrodomestico";
export type ConductorKind = "fase" | "neutro" | "tierra";
export type MountKind = "taco" | "placa" | "caja";

export type Circuit = {
  id: string;
  kind: CircuitKind;
  /** dispositivos (puntos del plan) que alimenta */
  points: Array<{ kind: string; room: string; x: number; y: number }>;
  /** calibre AWG — práctica NTC 2050 */
  awg: number;
  /** breaker en amperios — práctica NTC 2050 */
  breakerA: number;
  /** diámetro exterior del conduit en metros */
  conduitDia: number;
  source: "RETIE" | "práctica";
};

export type Conduit = {
  id: string;
  circuit: string;
  from: [number, number, number];
  to: [number, number, number];
  dia: number;
  /** tubería conduit (vacía) o con conductores dentro */
  hasCables: boolean;
};

export type Cable = {
  id: string;
  circuit: string;
  conductor: ConductorKind;
  from: [number, number, number];
  to: [number, number, number];
  awg: number;
  color: string;
};

export type Mount = {
  id: string;
  kind: MountKind;
  at: [number, number, number];
  device: string;
};

export type ElectricalNetwork = {
  panel: { at: [number, number, number]; circuits: number; hasDiff: boolean; diffMa: number; mainPoles: number };
  circuits: Circuit[];
  conduits: Conduit[];
  cables: Cable[];
  mounts: Mount[];
  ground: { electrode: [number, number, number]; conductorTo: [number, number, number] };
  connected: number;
  unconnected: number;
  stats: { circuits: number; conduits: number; cables: number; mounts: number; cableM: number; conduitM: number };
};

// ── Práctica de diseño (NTC 2050) — NO texto literal del RETIE ──────────────
/** Diámetro del conductor en MILÍMETROS por calibre AWG. */
export const AWG_MM: Record<number, number> = { 14: 1.63, 12: 2.05, 10: 2.59, 8: 3.26 };
const CIRCUIT_SPEC: Record<CircuitKind, { awg: number; breakerA: number; conduit: number; maxPoints: number }> = {
  iluminacion: { awg: 14, breakerA: 15, conduit: 0.019, maxPoints: 8 },   // 3/4" conduit
  tomacorriente: { awg: 12, breakerA: 20, conduit: 0.019, maxPoints: 8 },
  electrodomestico: { awg: 10, breakerA: 30, conduit: 0.025, maxPoints: 1 }, // 1" conduit, circuito dedicado
};
const CIRCUIT_OF: Record<string, CircuitKind> = {
  iluminacion: "iluminacion",
  tomacorriente: "tomacorriente",
  tomacorriente_especial: "electrodomestico",
  interruptor: "iluminacion", // el interruptor pertenece al circuito de luz que manda
};
const MAT_CONDUIT = "Tubería conduit PVC";
const CABLE_COLOR: Record<ConductorKind, string> = { fase: "Cable THHN fase (negro)", neutro: "Cable THHN neutro (blanco)", tierra: "Cable THHN tierra (verde)" };

const r3 = (n: number) => Math.round(n * 1000) / 1000;
const len3 = (a: [number, number, number], b: [number, number, number]) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);

/**
 * Genera la red eléctrica completa de un nivel. Los puntos del interruptor se
 * agrupan con la iluminación de su mismo espacio (un interruptor no es un
 * circuito propio). Determinista.
 */
export function buildElectricalNetwork(plan: FloorPlan, level: number): ElectricalNetwork {
  const pts = (plan.electrical?.points ?? []).filter((p) => p.level === level);
  const { width: W, depth: D } = plan.outline;
  const z0 = level * plan.floorToFloor;
  const fft = plan.floorToFloor;

  // Tablero: junto a la puerta de acceso (esquina suroeste), a 1.40 m
  const panelAt: [number, number, number] = [r3(0.15 + 0.3), r3(0.15 + 0.3), r3(z0 + 1.40)];
  const groundElectrode: [number, number, number] = [0.15, 0.15, r3(z0 - 0.60)];

  const empty: ElectricalNetwork = {
    panel: { at: panelAt, circuits: 0, hasDiff: true, diffMa: 30, mainPoles: 2 },
    circuits: [], conduits: [], cables: [], mounts: [], ground: { electrode: groundElectrode, conductorTo: panelAt },
    connected: 0, unconnected: pts.length, stats: { circuits: 0, conduits: 0, cables: 0, mounts: 0, cableM: 0, conduitM: 0 },
  };
  if (pts.length === 0) return empty;

  // ── 1. Agrupar puntos en circuitos por tipo, respetando máx. puntos ──────
  const circuits: Circuit[] = [];
  const byKind = new Map<CircuitKind, typeof pts>();
  for (const p of pts) {
    const k = CIRCUIT_OF[p.kind] ?? "tomacorriente";
    byKind.set(k, [...(byKind.get(k) ?? []), p]);
  }
  const circuitsByPoint = new Map<ElectricalPoint, string>();
  for (const [kind, list] of byKind.entries()) {
    const spec = CIRCUIT_SPEC[kind];
    for (let i = 0; i < list.length; i += spec.maxPoints) {
      const chunk = list.slice(i, i + spec.maxPoints);
      const c: Circuit = {
        id: `C${circuits.length + 1}-${kind.slice(0, 3).toUpperCase()}`,
        kind,
        points: chunk.map((p) => ({ kind: p.kind, room: p.room, x: p.x, y: p.y })),
        awg: spec.awg,
        breakerA: spec.breakerA,
        conduitDia: spec.conduit,
        source: "práctica",
      };
      for (const p of chunk) circuitsByPoint.set(p, c.id);
      circuits.push(c);
    }
  }

  // ── 2. Canalización: dispositivo → techo → tablero (por muros/techo) ─────
  const conduits: Conduit[] = [];
  const cables: Cable[] = [];
  const mounts: Mount[] = [];
  let nC = 0, nK = 0, nM = 0;
  const ceilingZ = z0 + fft - 0.15;
  // altura del dispositivo (interruptor 1.10, tomacorriente 0.40, luz = techo)
  const deviceZ = (kind: string) => (kind === "interruptor" ? z0 + 1.10 : kind === "iluminacion" ? ceilingZ : z0 + 0.40);

  for (const c of circuits) {
    const panelTop: [number, number, number] = [panelAt[0], panelAt[1], ceilingZ];
    for (const q of c.points) {
      const start: [number, number, number] = [r3(q.x), r3(q.y), r3(deviceZ(q.kind))];
      // a) taco / placa que fija el dispositivo a la pared o caja
      mounts.push({ id: `MT${++nM}`, kind: q.kind === "iluminacion" ? "caja" : "taco", at: start, device: q.kind });
      // b) sube del dispositivo al techo (o ya está en el techo si es luz)
      const up: [number, number, number] = [start[0], start[1], ceilingZ];
      const way: Array<[number, number, number]> = q.kind === "iluminacion" ? [start] : [start, up];
      // c) corre por el techo en L hasta encima del tablero y baja al tablero
      way.push([panelAt[0], start[1], ceilingZ]);   // horizontal en X
      way.push([panelAt[0], panelAt[1], ceilingZ]); // horizontal en Y
      way.push([panelAt[0], panelAt[1], panelAt[2]]); // baja al tablero
      for (let i = 1; i < way.length; i++) {
        const a = way[i - 1], b = way[i];
        if (len3(a, b) < 0.01) continue;
        conduits.push({ id: `CD${++nC}`, circuit: c.id, from: a, to: b, dia: c.conduitDia, hasCables: true });
        // 3 conductores por circuito (fase, neutro, tierra) dentro del mismo conduit
        for (const conductor of ["fase", "neutro", "tierra"] as ConductorKind[]) {
          cables.push({ id: `CB${++nK}`, circuit: c.id, conductor, from: a, to: b, awg: c.awg, color: CABLE_COLOR[conductor] });
        }
      }
    }
  }

  // ── 3. Puesta a tierra: electrodo → tablero (conductor de tierra AWG 8) ──
  mounts.push({ id: `MT${++nM}`, kind: "caja", at: groundElectrode, device: "electrodo_puesta_tierra" });
  cables.push({ id: `CB${++nK}`, circuit: "TIERRA", conductor: "tierra", from: groundElectrode, to: panelAt, awg: 8, color: CABLE_COLOR.tierra });

  const cableM = r3(cables.reduce((s, k) => s + len3(k.from, k.to), 0));
  const conduitM = r3(conduits.reduce((s, k) => s + len3(k.from, k.to), 0));
  return {
    panel: { at: panelAt, circuits: circuits.length, hasDiff: true, diffMa: 30, mainPoles: 2 },
    circuits,
    conduits,
    cables,
    mounts,
    ground: { electrode: groundElectrode, conductorTo: panelAt },
    connected: pts.length,
    unconnected: 0,
    stats: { circuits: circuits.length, conduits: conduits.length, cables: cables.length, mounts: mounts.length, cableM, conduitM },
  };
}

export function buildElectricalAllLevels(plan: FloorPlan): ElectricalNetwork[] {
  return Array.from({ length: Math.max(1, plan.levels) }, (_, lvl) => buildElectricalNetwork(plan, lvl));
}

// ─────────────────────────────────────────────────────────────────────────────
// VERIFICADOR RETIE — cada regla inspecciona la RED generada (el mismo objeto
// que va al IFC). Los requisitos citados son texto de kb/text/retie.txt.
// ─────────────────────────────────────────────────────────────────────────────

export type RetieFinding = { rule: string; ok: boolean; requirement: string; measured: string };

export function checkRetie(net: ElectricalNetwork, points: ElectricalPoint[]): RetieFinding[] {
  const out: RetieFinding[] = [];

  // 1. Conectividad: todo punto debe pertenecer a un circuito con conductores
  const inCircuit = new Set(net.circuits.flatMap((c) => c.points.map((p) => `${p.kind}@${p.room}@${p.x},${p.y}`)));
  const orphan = points.filter((p) => !inCircuit.has(`${p.kind}@${p.room}@${p.x},${p.y}`));
  out.push({
    rule: "RETIE — conectividad",
    ok: points.length === 0 || orphan.length === 0,
    requirement: "Todo dispositivo eléctrico debe quedar conectado a un circuito derivado que llega al tablero (sin puntos sueltos).",
    measured: points.length === 0 ? "Sin dispositivos eléctricos en este nivel." : orphan.length === 0 ? `${points.length}/${points.length} dispositivos conectados a ${net.circuits.length} circuito(s).` : `${orphan.length} dispositivos sin circuito.`,
  });

  // 2. Interruptor general termomagnético bipolar (monofásico)
  out.push({
    rule: "RETIE — interruptor general bipolar",
    ok: net.panel.mainPoles === 2,
    requirement: "El interruptor general debe ser termomagnético y bipolar en el caso de instalaciones monofásicas.",
    measured: net.panel.mainPoles === 2 ? "Interruptor general termomagnético bipolar (monofásico)." : `Interruptor general con ${net.panel.mainPoles} polos.`,
  });

  // 3. Protección diferencial ≤ 30 mA
  out.push({
    rule: "RETIE — diferencial ≤ 30 mA",
    ok: net.panel.hasDiff && net.panel.diffMa <= 30,
    requirement: "Protección por interruptor diferencial con corriente residual de funcionamiento que no exceda de 30 mA.",
    measured: net.panel.hasDiff ? `Diferencial de ${net.panel.diffMa} mA.` : "Sin protección diferencial.",
  });

  // 4. Puesta a tierra: electrodo + conductor al tablero
  const hasGround = net.cables.some((k) => k.circuit === "TIERRA" && len3(k.from, k.to) > 0.05);
  out.push({
    rule: "RETIE — puesta a tierra",
    ok: hasGround,
    requirement: "Electrodo de puesta a tierra enterrado, conectado al tablero por conductor de puesta a tierra.",
    measured: hasGround ? "Electrodo de puesta a tierra con conductor al tablero." : "Sin conductor de puesta a tierra.",
  });

  // 5. Tres conductores por tramo (fase, neutro y tierra)
  const badPhase = net.conduits.filter((cd) => {
    const ks = net.cables.filter((k) => k.circuit === cd.circuit && len3(k.from, cd.from) < 0.01 && len3(k.to, cd.to) < 0.01);
    return new Set(ks.map((k) => k.conductor)).size < 3;
  });
  out.push({
    rule: "RETIE — fase + neutro + tierra por circuito",
    ok: net.conduits.length === 0 || badPhase.length === 0,
    requirement: "Cada circuito derivado debe llevar conductor de fase, neutro y conductor de puesta a tierra de equipo.",
    measured: net.conduits.length === 0 ? "Sin canalización." : badPhase.length === 0 ? `${net.conduits.length} tramos de conduit con 3 conductores.` : `${badPhase.length} tramos con conductores incompletos.`,
  });

  return out;
}
