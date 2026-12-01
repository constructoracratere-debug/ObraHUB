/**
 * 🔩 Catálogo constructivo de uniones — Guadua (NSR-10 G.12), Timberframe (G), Steelframe (F).
 *
 * Fuente única para:
 *  - Geometría 3D en IFC (pletinas + pernos)
 *  - Lámina de detalles 2D
 *  - Conteo exacto en takeoff (kg acero pletina, pernos, litros grout)
 */

import type { JointType } from "./schema";

export type JointSpec = {
  type: JointType;
  label: string;
  system: "guadua" | "timberframe" | "steelframe";
  norm: string;
  summary: string;
  /** Peso estimado de acero en pletinas/herrajes por unión (kg). */
  plateKg: number;
  /** Litros de mortero fluido (grout 1:3) por unión (solo guadua). */
  groutLiters: number;
  /** Dimensiones visuales de la pletina/herraje en IFC (m). */
  plateBox?: { w: number; d: number; h: number };
};

export const JOINT_CATALOG: Record<JointType, JointSpec> = {
  guadua_base_dado: {
    type: "guadua_base_dado",
    label: "Base guadua sobre dado con platina y grout",
    system: "guadua",
    norm: "NSR-10 G.12.7.2",
    summary: "Dado concreto 3000 PSI + platina A36 + varilla roscada Ø1/2\" + 2 entrenudos rellenos con grout 1:3 (separa guadua de humedad).",
    plateKg: 3.2,
    groutLiters: 4.5,
    plateBox: { w: 0.22, d: 0.22, h: 0.012 },
  },
  guadua_boca_pescado: {
    type: "guadua_boca_pescado",
    label: "Unión boca de pescado + perno pasante + grout",
    system: "guadua",
    norm: "NSR-10 G.12.7.3",
    summary: "Corte boca de pescado ajustado al diámetro del culmo + perno pasante Ø1/2\" con arandelas + inyección de grout 1:3 en canuto perforado.",
    plateKg: 0.4,
    groutLiters: 2.2,
  },
  guadua_pletina_nudo: {
    type: "guadua_pletina_nudo",
    label: "Nudo guadua con doble pletina A36 + pernos + grout",
    system: "guadua",
    norm: "NSR-10 G.12.7.4",
    summary: "Doble pletina lateral A36 e=6mm + 2 a 4 pernos pasantes Ø1/2\" + grout en todos los entrenudos perforados (ideal para columnas en V / trípode).",
    plateKg: 4.8,
    groutLiters: 4.0,
    plateBox: { w: 0.24, d: 0.14, h: 0.20 },
  },
  timber_base_herraje: {
    type: "timber_base_herraje",
    label: "Herraje base en U galvanizado sobre dado",
    system: "timberframe",
    norm: "NSR-10 G.6.2",
    summary: "Dado concreto + herraje U en acero galvanizado e=6mm elevando la madera 5 cm sobre el piso + 2 pernos pasantes Ø1/2\".",
    plateKg: 3.8,
    groutLiters: 0,
    plateBox: { w: 0.18, d: 0.18, h: 0.16 },
  },
  timber_pletina_pernos: {
    type: "timber_pletina_pernos",
    label: "Pletina metálica con pernos pasantes",
    system: "timberframe",
    norm: "NSR-10 G.6.4",
    summary: "Pletina A36 e=6mm (lateral u oculta en ranura) + pernos pasantes Ø1/2\" con arandelas de presión.",
    plateKg: 3.5,
    groutLiters: 0,
    plateBox: { w: 0.22, d: 0.14, h: 0.18 },
  },
  timber_caja_espiga: {
    type: "timber_caja_espiga",
    label: "Ensamble caja y espiga con pasador",
    system: "timberframe",
    norm: "NSR-10 G.6.3",
    summary: "Ensamble carpintero tradicional caja-espiga con pasador de madera dura o acero Ø16mm.",
    plateKg: 0.3,
    groutLiters: 0,
  },
  steel_placa_base: {
    type: "steel_placa_base",
    label: "Placa base A36 + 4 pernos de anclaje A325",
    system: "steelframe",
    norm: "NSR-10 F.2.10",
    summary: "Placa base A36 e=12mm sobre mortero de nivelación + 4 pernos de anclaje Ø5/8\" empotrados en dado.",
    plateKg: 6.5,
    groutLiters: 1.5,
    plateBox: { w: 0.26, d: 0.26, h: 0.012 },
  },
  steel_cartela_empernada: {
    type: "steel_cartela_empernada",
    label: "Cartela (gusset plate) A36 + pernos A325",
    system: "steelframe",
    norm: "NSR-10 F.2.10.3",
    summary: "Cartela A36 e=8mm soldada/empernada al nudo con pernos de alta resistencia A325 Ø5/8\".",
    plateKg: 5.2,
    groutLiters: 0,
    plateBox: { w: 0.26, d: 0.012, h: 0.26 },
  },
  steel_soldada_rigida: {
    type: "steel_soldada_rigida",
    label: "Unión rígida soldada E70XX con rigidizadores",
    system: "steelframe",
    norm: "NSR-10 F.2.10.2",
    summary: "Soldadura de penetración completa E70XX con placas rigidizadoras de continuidad en nudo.",
    plateKg: 3.0,
    groutLiters: 0,
    plateBox: { w: 0.20, d: 0.20, h: 0.20 },
  },
};
