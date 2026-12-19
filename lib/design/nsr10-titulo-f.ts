/**
 * 📐 SKILL 3 · NSR-10 TÍTULO F — ESTRUCTURAS DE ACERO (casa moderna en acero).
 *
 * Criterios de predimensionamiento y construcción que comparten el agente, la
 * memoria S-00 y el despiece S-05. La sección definitiva y el diseño
 * sismo-resistente los diseña y firma el ingeniero matriculado: aquí van las
 * reglas de OBJETO (qué se dibuja y se presupuesta), no un cálculo.
 */

export const TITULO_F_CRITERIA = [
  "Sistema: pórticos de perfil I ASTM A36 con riostras en vanos perimetrales; uniones articuladas con pletinas y pernos A325 (NSR-10 Título F.4).",
  "Perfiles: columna I 160×160×8×12 (≈38,7 kg/m) · viga I 200×100×6×9 (≈22,7 kg/m) · riostra L 50×50×5 (≈3,0 kg/m).",
  "Luces entre ejes de 3,5 a 6,0 m; retícula ortogonal; cada nudo lleva placa base 220×220 e=12 con 2 anclajes.",
  "Cimentación: zapata de concreto 21 MPa con pedestal 0,30×0,30 bajo cada placa base.",
  "Pisos y cubierta: losa aligerada sobre deck metálico, e=10 cm con malla electrosoldada (≈3,95 kg/m²).",
  "Cerramiento (no estructural): bloquelón e=14 cm con pañete, o steel framing (perfil C 89 mm) + aislante + drywall.",
  "Protección: pintura anticorrosiva de toda la estructura (limpieza, imprimante y dos manos).",
  "Los muros no cargan: no hay columnas de confinamiento, cadenas de amarre ni dinteles.",
] as const;

/** Bloque compacto inyectable en prompts de agentes Skill 3. */
export function tituloFSummaryForPrompt(): string {
  return `NSR-10 TÍTULO F (acero estructural):\n${TITULO_F_CRITERIA.map((c, i) => `${i + 1}. ${c}`).join("\n")}`;
}
