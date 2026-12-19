/**
 * ✏️ Diseño IA — KB paramétrica de materiales y "bloques" (obra gris + MEP).
 *
 * Ensamblajes reales por sistema constructivo colombiano (espesores en m):
 * cada muro = capas de material de afuera hacia adentro. Los aparatos
 * sanitarios/eléctricos son cajas/cilindros paramétricos con dimensiones de
 * Neufert/Panero — seleccionables por nombre en el visor IFC propio.
 */

import type { Enclosure, StructuralSystem } from "./schema";

export type MaterialSpec = { name: string; thickness: number };

export type WallAssembly = { label: string; layers: MaterialSpec[] };

/** MAMPOSTERÍA CONFINADA "EN MASA" — TODAS las capas constructivas reales
 *  que el albañil pone en obra, en orden de ejecución:
 *  1. Mortero de pega 1:4 (asienta cada curso de ladrillo)
 *  2. Ladrillo H-10 (mampostería portante)
 *  3. DAL Ø1/4" horizontal cada 2 cursos (NSR-10 E.3.2)
 *  4. Pañete exterior 1:3 e=2cm (más resistente a intemperie)
 *  5. Estuco + pintura exterior (acabado)
 *  6. Pañete interior 1:4 e=1.5cm (rayado + afinado)
 *  7. Estuco interior + pintura vinílica (acabado)
 */
const LADRILLO_EXT: WallAssembly = {
  label: "Muro exterior ladrillo H-10 tableado",
  layers: [
    { name: "Pañete exterior 1:4", thickness: 0.02 },
    { name: "Ladrillo H-10 tableado", thickness: 0.15 },
    { name: "Pañete interior 1:4", thickness: 0.02 },
  ],
};
const LADRILLO_INT: WallAssembly = {
  label: "División ladrillo H-10",
  layers: [
    { name: "Pañete 1:4", thickness: 0.015 },
    { name: "Ladrillo H-10", thickness: 0.10 },
    { name: "Pañete 1:4", thickness: 0.015 },
  ],
};

const LADRILLO_EXT_MASA: WallAssembly = {
  label: "Muro exterior mampostería confinada EN MASA (NSR-10 E.3)",
  layers: [
    { name: "Pintura exterior acrílica 2 manos", thickness: 0.0003 },
    { name: "Estuco exterior e=0.2cm", thickness: 0.002 },
    { name: "Pañete exterior 1:3 e=2.0cm", thickness: 0.020 },
    { name: "Mortero de pega 1:4 entre cursos", thickness: 0.010 },
    { name: "Ladrillo H-10 tableado e=15cm + DAL Ø1/4\" c/2 cursos", thickness: 0.150 },
    { name: "Mortero de pega 1:4 entre cursos", thickness: 0.010 },
    { name: "Pañete interior 1:4 e=1.5cm", thickness: 0.015 },
    { name: "Estuco interior e=0.2cm", thickness: 0.002 },
    { name: "Pintura vinílica interior 2 manos", thickness: 0.0003 },
  ],
};

const LADRILLO_INT_MASA: WallAssembly = {
  label: "División mampostería confinada (NSR-10 E.3)",
  layers: [
    { name: "Pintura vinílica 2 manos", thickness: 0.0003 },
    { name: "Estuco interior", thickness: 0.002 },
    { name: "Pañete interior 1:4 e=1.5cm", thickness: 0.015 },
    { name: "Mortero de pega 1:4", thickness: 0.010 },
    { name: "Ladrillo H-10 e=10cm + DAL Ø1/4\" c/2 cursos", thickness: 0.100 },
    { name: "Mortero de pega 1:4", thickness: 0.010 },
    { name: "Pañete interior 1:4 e=1.5cm", thickness: 0.015 },
    { name: "Estuco interior", thickness: 0.002 },
    { name: "Pintura vinílica 2 manos", thickness: 0.0003 },
  ],
};

const DRYWALL_INT: WallAssembly = { label: "División drywall s/pórtico", layers: [{ name: "Muro en drywall 1/2 pulg doble cara", thickness: 0.10 }] };

/** Variante con cerramiento liviano: steel framing + drywall por dentro y por fuera. */
export const STEEL_DRYWALL_EXT: WallAssembly = {
  label: "Fachada panel negro mate sobre steel framing (s/pórtico de acero)",
  layers: [
    { name: "Panel metálico prepintado negro mate", thickness: 0.005 },
    { name: "Aislante lana de roca 50mm + montantes C 89mm", thickness: 0.09 },
    { name: "Tablero yeso 12.7mm", thickness: 0.013 },
  ],
};

/** Ensamble de muro según sistema y, en la casa en acero, según el cerramiento elegido. */
export function wallAssemblyOf(system: StructuralSystem, enclosure?: Enclosure): { ext: WallAssembly; int: WallAssembly } {
  const base = WALL_ASSEMBLIES[system];
  if (system === "acero_estructural" && enclosure === "drywall") return { ext: STEEL_DRYWALL_EXT, int: base.int };
  return base;
}

/** SKILL 3 · Título F: perfiles del pórtico (predimensionamiento S-00), deck y densidad. */
export const STEEL = {
  column: { h: 0.16, b: 0.16, tw: 0.008, tf: 0.012 }, // I 160×160×8×12
  beam: { h: 0.20, b: 0.10, tw: 0.006, tf: 0.009 },   // I 200×100×6×9
  brace: { leg: 0.05, t: 0.005 },                    // L 50×50×5
  plate: 0.22,                                      // placa base
  deck: { thickness: 0.10 },                        // losa aligerada: deck + concreto 10 cm
  rho: 7850,                                        // kg/m³
};
/** Área (m²) de un perfil I simétrico. */
export const areaI = (p: { h: number; b: number; tw: number; tf: number }) => 2 * p.b * p.tf + (p.h - 2 * p.tf) * p.tw;
/** Área (m²) de un perfil L de lados iguales. */
export const areaL = (p: { leg: number; t: number }) => 2 * p.leg * p.t - p.t * p.t;
/** Peso lineal (kg/m) de los perfiles del pórtico. */
export const STEEL_KG_M = {
  column: areaI(STEEL.column) * STEEL.rho,
  beam: areaI(STEEL.beam) * STEEL.rho,
  brace: areaL(STEEL.brace) * STEEL.rho,
};

export const WALL_ASSEMBLIES: Record<StructuralSystem, { ext: WallAssembly; int: WallAssembly }> = {
  // SKILL 1 (NSR-10 Título E): confinada = mampostería con cadenas y
  // columnas de confinamiento; bahareque encamisado = estructura de madera
  // + malla + repello (E.4) — mismos ensambles de tierra.
  mamposteria_confinada: { ext: LADRILLO_EXT_MASA, int: LADRILLO_INT_MASA },
  concreto: { ext: LADRILLO_EXT, int: LADRILLO_INT },
  mixto: { ext: LADRILLO_EXT, int: LADRILLO_INT },
  acero_liviano: {
    ext: {
      label: "Muro exterior steel framing + tablero",
      layers: [
        { name: "Tablero fibrocemento 8mm", thickness: 0.008 },
        { name: "Fibra de vidrio 50mm + perfil C 89mm", thickness: 0.09 },
        { name: "Tablero yeso 12.7mm", thickness: 0.013 },
      ],
    },
    int: {
      label: "División steel framing",
      layers: [{ name: "Tablero yeso + perfil C 70 + aislante", thickness: 0.09 }],
    },
  },
  // TÍTULO F · SKILL 3 (casa moderna en acero): el pórtico carga; el cerramiento
  // va aparte y se ELIGE: bloquelón (mampostería de relleno) o steel framing con
  // drywall. Fachada negro mate por fuera, blanco por dentro.
  acero_estructural: {
    ext: {
      label: "Fachada bloquelón e=14cm pintada (s/pórtico de acero)",
      layers: [
        { name: "Pintura fachada negro mate", thickness: 0.0003 },
        { name: "Pañete exterior 1:3", thickness: 0.02 },
        { name: "Bloquelón e=14cm", thickness: 0.14 },
        { name: "Pañete interior 1:4", thickness: 0.015 },
        { name: "Estuco interior", thickness: 0.002 },
        { name: "Pintura vinílica 2 manos", thickness: 0.0003 },
      ],
    },
    int: DRYWALL_INT,
  },
  madera: {
    ext: {
      label: "Muro timber frame",
      layers: [
        { name: "Entablado madera 20mm", thickness: 0.02 },
        { name: "Estructura 2x4 + aislante", thickness: 0.09 },
        { name: "Tablero interior", thickness: 0.012 },
      ],
    },
    int: { label: "División madera", layers: [{ name: "Estructura 2x3 + tableros", thickness: 0.08 }] },
  },
  guadua: {
    ext: {
      label: "Muro bahareque de guadua",
      layers: [
        { name: "Pañete mortero malla", thickness: 0.02 },
        { name: "Guadua θ=10cm + esterilla", thickness: 0.10 },
        { name: "Pañete interior", thickness: 0.02 },
      ],
    },
    int: { label: "División esterilla + guadua", layers: [{ name: "Guadua + esterilla", thickness: 0.08 }] },
  },
  tierra: {
    ext: {
      label: "Bahareque encamisado (tierra)",
      layers: [
        { name: "Encamisado tierra-arena 3cm", thickness: 0.03 },
        { name: "Estructura madera/caña", thickness: 0.10 },
        { name: "Encamisado interior", thickness: 0.03 },
      ],
    },
    int: { label: "División tierra", layers: [{ name: "Estructura + tierra", thickness: 0.08 }] },
  },
  // SKILL 1 · NSR-10 E.4: bahareque ENCEMENTADO — DIAFRAGMA estructural de
  // GUADUA angustifolia (montantes y riostras, G.12) + esterilla de guadua +
  // relleno de arcilla, encamisado con mortero cemento-arena y malla en
  // ambas caras. Sin pórticos de concreto: los nodos van sobre pedestales.
  bahareque_encamisado: {
    ext: {
      label: "Bahareque encementado (NSR-10 E.4) — diafragma de guadua",
      layers: [
        { name: "Encamisado exterior: mortero cemento-arena e=3cm + malla", thickness: 0.03 },
        { name: "Esterilla de guadua angustifolia", thickness: 0.02 },
        { name: "Guadua angustifolia tratada: montantes y riostras", thickness: 0.10 },
        { name: "Relleno arcilla/barro + esterilla interior", thickness: 0.02 },
        { name: "Encamisado interior: mortero cemento-arena e=2cm", thickness: 0.02 },
      ],
    },
    int: { label: "División bahareque de guadua", layers: [{ name: "Esterilla de guadua + montantes 0.08", thickness: 0.08 }] },
  },
};

/** Concreto estructural por sistema. */
export const CONCRETE = {
  concretePSI: "3000 PSI",
  column: { w: 0.30, d: 0.30 },          // pórtico/mampostería confinada
  columnLigero: { w: 0.10, d: 0.10 },    // acero liviano: postes metálicos
  beam: { w: 0.30, d: 0.25 },
  slab: { thickness: 0.12 },             // losa maciza; steel framing → losa ligera
  slabLigera: { thickness: 0.10 },
  /** Casa en acero (Título F): pedestales bajo placa base. */
  pedestal: { pad: 1.0, thickness: 0.25, height: 0.30 },
  footing: { pad: 1.1, thickness: 0.30, pedestal: 0.30 },
};

/** Bloques MEP — dimensiones (m) y altura de montaje (z desde piso). */
export type Block3D = { kind: string; w: number; d: number; h: number; z: number; shape: "box" | "cyl" };

export const MEP_BLOCKS: Record<string, Block3D> = {
  // Eléctrico (RETIE)
  tablero: { kind: "Tablero eléctrico", w: 0.45, d: 0.12, h: 0.60, z: 1.40, shape: "box" },
  tomacorriente: { kind: "Tomacorriente dúplex", w: 0.11, d: 0.06, h: 0.11, z: 0.40, shape: "cyl" },
  tomacorriente_especial: { kind: "Tomacorriente especial 220V", w: 0.12, d: 0.07, h: 0.12, z: 1.20, shape: "cyl" },
  interruptor: { kind: "Interruptor simple", w: 0.09, d: 0.05, h: 0.12, z: 1.10, shape: "cyl" },
  iluminacion: { kind: "Punto de iluminación", w: 0.16, d: 0.06, h: 0.16, z: -0.30, shape: "cyl" }, // z negativo = techo (relativo)
  // Hidrosanitario (RAS/Neufert)
  sanitario: { kind: "Inodoro", w: 0.38, d: 0.70, h: 0.75, z: 0, shape: "box" },
  lavamanos: { kind: "Lavamanos", w: 0.55, d: 0.42, h: 0.85, z: 0, shape: "box" },
  ducha: { kind: "Ducha + punto agua", w: 0.90, d: 0.90, h: 0.10, z: 0.02, shape: "box" },
  lavaplatos: { kind: "Lavaplatos", w: 0.60, d: 0.55, h: 0.85, z: 0, shape: "box" },
  lavadero: { kind: "Lavadero", w: 0.65, d: 0.50, h: 0.85, z: 0, shape: "box" },
  calentador: { kind: "Calentador", w: 0.45, d: 0.45, h: 0.60, z: 1.80, shape: "box" },
  punto_hidraulico: { kind: "Punto hidráulico", w: 0.10, d: 0.10, h: 0.10, z: 0.15, shape: "cyl" },
};

/** Materiales con nombre comercial para el IFC. */
export const MATERIALS = {
  concreto: "Concreto estructural 3000 PSI",
  ladrillo: "Ladrillo cerámico H-10",
  panete: "Mortero de pañete 1:4",
  acero: "Perfil metálico galvanizado",
  maderaMat: "Madera aserrada tratada",
  guaduaMat: "Guadua angustifolia tratada",
  tierraMat: "Tierra estabilizada (bahareque)",
  losa: "Losa de concreto 3000 PSI e=12cm",
  vidrio: "Vidrio templado 6mm",
  hojaPuerta: "Puerta madera contrachapada",
  griferia: "PVC hidráulico / grifería",
  cobre: "Cobre THW 12AWG + canalización PVC",
};
