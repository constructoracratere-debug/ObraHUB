/**
 * 🌧️ DRENAJE DE CUBIERTA PLANA (terraza / losa plana).
 *
 * Una losa plana SIN pendiente ni desagüe se encharca y filtra. Lo que una
 * cubierta plana debe llevar, en planta y en el modelo:
 *
 *   PENDIENTE 2 %  — hacia los sumideros (mínimo 1 %; se dibuja en planta).
 *   SUMIDEROS     — uno por cada área de drenaje (máx ~50 m² de losa).
 *   BAJANTES     — un Ø4" por sumidero, pegado al muro, hasta la red pluvial.
 *   RELLAS        — rebalse en el antepecho de cada sumidero: si el sumidero
 *                   se tapa, el agua sale por ahí y no por la puerta.
 *   CANALETA      — gárgol o canaleta de recogida en el borde de la rella.
 *
 * Diámetro, pendiente y rella son PRÁCTICA de diseño (NSR-10 deja el drenaje
 * de cubiertas a las disposiciones sanitarias del RAS); no se cita artículo.
 *
 * Coordenadas del plan (m): x a la derecha, y hacia abajo (norte = y grande).
 * Determinista: misma losa, mismos sumideros.
 */
export type RoofDrain = {
  /** eje del sumidero */
  x: number;
  y: number;
  /** bajante: misma posición, baja pegada al muro */
  bajante: { x: number; y: number };
  /** rella de rebalse en el antepecho */
  rella: { x: number; y: number; side: "sur" | "norte" };
  /** flechas de pendiente hacia este sumidero (de → hasta) */
  slopes: Array<{ x1: number; y1: number; x2: number; y2: number }>;
};

/** Máximo de losa por sumidero con pendiente 2 % (m²) — práctica. */
export const ROOF_AREA_PER_DRAIN = 50;

/**
 * Sumideros de una losa W×D. Uno si la losa es chica; dos en diagonal
 * (suroeste ↔ noreste) si supera el área por sumidero — así cada esquina
 * drena al sumidero más cercano y las bajantes van pegadas a muros opuestos.
 */
export function flatRoofDrainage(W: number, D: number): RoofDrain[] {
  const inset = Math.min(0.45, Math.min(W, D) * 0.12);
  const mk = (x: number, y: number, side: "sur" | "norte", corners: Array<[number, number]>): RoofDrain => {
    const s: RoofDrain = { x, y, bajante: { x, y: side === "sur" ? inset * 0.5 : D - inset * 0.5 }, rella: { x, y: side === "sur" ? 0 : D, side }, slopes: [] };
    for (const [cx, cy] of corners) {
      // la flecha nace cerca de la esquina y muere antes del sumidero
      const dx = s.x - cx, dy = s.y - cy, L = Math.hypot(dx, dy) || 1;
      const stop = Math.min(0.55, L * 0.35);
      s.slopes.push({ x1: cx, y1: cy, x2: s.x - (dx / L) * stop, y2: s.y - (dy / L) * stop });
    }
    return s;
  };
  const c = Math.min(1.2, W * 0.18), d = Math.min(1.2, D * 0.2);
  if (W * D <= ROOF_AREA_PER_DRAIN || Math.min(W, D) < 5) {
    // losa chica: un solo sumidero, pegado al muro sur (nunca al centro: la
    // bajante tendría que bajar por el medio de un cuarto)
    return [mk(W / 2, inset, "sur", [[c, d], [W - c, d], [c, D - d], [W - c, D - d]])];
  }
  return [
    mk(W * 0.27, inset, "sur", [[c, d], [W / 2, d]]),
    mk(W * 0.73, D - inset, "norte", [[W - c, D - d], [W / 2, D - d]]),
  ];
}
