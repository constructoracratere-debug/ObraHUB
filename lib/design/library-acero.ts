/**
 * 🏠 SKILL 3 — CASAS MODERNAS EN ACERO (NSR-10 Título F).
 *
 * Casas de líneas limpias, cubierta plana y ventanal de piso a techo, sobre un
 * pórtico de perfil I con riostras y losas aligeradas sobre deck. El cerramiento
 * se ELIGE: bloquelón (mampostería de relleno) o drywall sobre steel framing.
 * Cada modelo entra en las dos variantes, con redes RAS + RETIE completas.
 */

import { sanitizeFloorPlan, type Enclosure, type FloorPlan } from "./schema";
import type { LibraryTemplate } from "./library";

const enclosureName = (e: Enclosure) => (e === "bloquelon" ? "Bloquelón" : "Drywall");

/** Programa de una casa (sin cerramiento): se instancia en las dos variantes. */
type SteelHouse = {
  id: string;
  name: string;
  subtitle: string;
  areaM2: number;
  levels: 1 | 2;
  floorToFloor: number;
  width: number;
  depth: number;
  city: string;
  department: string;
  rooms: unknown[];
  doors: unknown[];
  windows: unknown[];
  axes: Array<[string, number]>; // ejes verticales (x)
  axesH: Array<[string, number]>; // ejes horizontales (y)
  hydro: Array<[string, string, number, number]>; // kind, room, x, y (se repite en cada nivel húmedo)
  hydroLevels: number[];
  electrical: Array<[string, string, number, number]>;
  electricalLevels: number[];
};

const R = (name: string, type: string, x: number, y: number, width: number, depth: number, level = 0) => ({ name, type, x, y, width, depth, level } as unknown);
const D = (from: string, to: string, x: number, y: number, width: number, level = 0) => ({ from, to, x, y, width, level } as unknown);
const W = (room: string, wall: string, x: number, width: number, sill: number, height: number, level = 0) => ({ room, wall, x, width, sill, height, level } as unknown);

const HOUSES: SteelHouse[] = [
  {
    id: "loft-78-1p",
    name: "Loft 78 m²",
    subtitle: "10.0 × 7.8 m · Espacio continuo · Ventanal de piso a techo · 2 alcobas",
    areaM2: 78,
    levels: 1,
    floorToFloor: 3.0,
    width: 10.0,
    depth: 7.8,
    city: "Madrid",
    department: "Cundinamarca",
    rooms: [
      R("Sala-comedor", "sala", 0, 0, 5.4, 4.2),
      R("Cocina abierta", "cocina", 5.4, 0, 4.6, 4.2),
      R("Alcoba 1", "habitacion", 0, 4.2, 3.6, 3.6),
      R("Baño", "bano", 3.6, 4.2, 1.8, 3.6),
      R("Alcoba 2", "habitacion", 5.4, 4.2, 4.6, 3.6),
    ],
    doors: [
      D("exterior", "Sala-comedor", 1.6, 0, 1.2),
      D("Sala-comedor", "Alcoba 1", 1.6, 4.2, 0.9),
      D("Sala-comedor", "Baño", 4.2, 4.2, 0.75),
      D("Cocina abierta", "Alcoba 2", 7.4, 4.2, 0.9),
    ],
    windows: [
      W("Sala-comedor", "sur", 3.0, 3.6, 0.1, 2.6),
      W("Cocina abierta", "sur", 7.4, 2.6, 0.9, 1.6),
      W("Alcoba 1", "norte", 1.8, 2.4, 0.5, 1.9),
      W("Baño", "este", 6.0, 0.8, 1.5, 0.7),
      W("Alcoba 2", "norte", 7.6, 3.0, 0.5, 1.9),
    ],
    axes: [["A", 0], ["B", 5.4], ["C", 10.0]],
    axesH: [["1", 0], ["2", 4.2], ["3", 7.8]],
    hydro: [["sanitario", "Baño", 4.9, 6.6], ["lavamanos", "Baño", 4.0, 7.2], ["ducha", "Baño", 4.9, 5.0], ["lavaplatos", "Cocina abierta", 9.4, 3.6]],
    hydroLevels: [0],
    electrical: [
      ["tablero", "Sala-comedor", 0.3, 0.4], ["iluminacion", "Sala-comedor", 2.7, 2.1], ["iluminacion", "Cocina abierta", 7.7, 2.1],
      ["iluminacion", "Alcoba 1", 1.8, 6.0], ["iluminacion", "Baño", 4.5, 6.0], ["iluminacion", "Alcoba 2", 7.7, 6.0],
      ["tomacorriente", "Sala-comedor", 0.3, 2.1], ["tomacorriente", "Cocina abierta", 9.6, 2.1], ["tomacorriente", "Alcoba 1", 0.3, 6.0], ["tomacorriente", "Alcoba 2", 9.6, 6.0],
    ],
    electricalLevels: [0],
  },
  {
    id: "terraza-126-2p",
    name: "Casa Terraza 126 m²",
    subtitle: "9.0 × 7.0 m × 2 pisos · Social arriba con terraza propia · 2 baños apilados",
    areaM2: 126,
    levels: 2,
    floorToFloor: 3.0,
    width: 9.0,
    depth: 7.0,
    city: "La Calera",
    department: "Cundinamarca",
    rooms: [
      R("Sala", "sala", 0, 0, 5.4, 3.5),
      R("Cocina abierta", "cocina", 5.4, 0, 3.6, 3.5),
      R("Alcoba 1", "habitacion", 0, 3.5, 3.6, 3.5),
      R("Baño social", "bano", 3.6, 3.5, 1.8, 3.5),
      R("Escalera", "escalera", 5.4, 3.5, 3.6, 3.5),
      R("Terraza", "patio", 0, 0, 4.5, 3.5, 1),
      R("Alcoba Principal", "habitacion", 4.5, 0, 4.5, 3.5, 1),
      R("Alcoba 2", "habitacion", 0, 3.5, 3.6, 3.5, 1),
      R("Baño P2", "bano", 3.6, 3.5, 1.8, 3.5, 1),
      R("Escalera", "escalera", 5.4, 3.5, 3.6, 3.5, 1),
    ],
    doors: [
      D("exterior", "Sala", 2.0, 0, 1.2),
      D("Sala", "Alcoba 1", 1.8, 3.5, 0.9),
      D("Sala", "Baño social", 4.2, 3.5, 0.75),
      D("Alcoba Principal", "Terraza", 4.5, 1.8, 1.2, 1),
      D("Escalera", "Alcoba Principal", 7.2, 3.5, 0.9, 1),
      D("Escalera", "Baño P2", 5.4, 5.0, 0.75, 1),
      D("Terraza", "Alcoba 2", 1.8, 3.5, 0.9, 1),
    ],
    windows: [
      W("Sala", "sur", 2.8, 3.2, 0.1, 2.6),
      W("Cocina abierta", "sur", 7.2, 2.4, 0.9, 1.6),
      W("Alcoba 1", "norte", 1.8, 2.4, 0.5, 1.9),
      W("Baño social", "este", 5.3, 0.8, 1.5, 0.7),
      W("Alcoba Principal", "sur", 6.7, 2.8, 0.5, 1.9, 1),
      W("Alcoba 2", "norte", 1.8, 2.4, 0.5, 1.9, 1),
      W("Baño P2", "este", 5.3, 0.8, 1.5, 0.7, 1),
    ],
    axes: [["A", 0], ["B", 4.5], ["C", 9.0]],
    axesH: [["1", 0], ["2", 3.5], ["3", 7.0]],
    hydro: [["sanitario", "Baño social", 4.5, 6.0], ["lavamanos", "Baño social", 4.5, 4.6], ["ducha", "Baño social", 4.5, 6.9], ["lavaplatos", "Cocina abierta", 8.6, 3.0]],
    hydroLevels: [0],
    electrical: [
      ["tablero", "Sala", 0.3, 0.4], ["iluminacion", "Sala", 2.7, 1.8], ["iluminacion", "Cocina abierta", 7.2, 1.8], ["iluminacion", "Alcoba 1", 1.8, 5.2], ["iluminacion", "Baño social", 4.5, 5.2], ["iluminacion", "Escalera", 7.2, 5.2],
      ["tomacorriente", "Sala", 5.0, 1.8], ["tomacorriente", "Cocina abierta", 8.7, 1.8], ["tomacorriente", "Alcoba 1", 0.3, 5.2],
    ],
    electricalLevels: [0],
  },
  {
    id: "angosta-108-2p",
    name: "Casa Angosta 108 m²",
    subtitle: "6.0 × 9.0 m × 2 pisos · Lote estrecho · Fachada en negro · 2 baños apilados",
    areaM2: 108,
    levels: 2,
    floorToFloor: 3.0,
    width: 6.0,
    depth: 9.0,
    city: "Chía",
    department: "Cundinamarca",
    rooms: [
      R("Sala-comedor", "sala", 0, 0, 6.0, 4.5),
      R("Cocina", "cocina", 0, 4.5, 3.0, 4.5),
      R("Baño social", "bano", 3.0, 4.5, 1.5, 4.5),
      R("Escalera", "escalera", 4.5, 4.5, 1.5, 4.5),
      R("Alcoba Principal", "habitacion", 0, 0, 3.6, 4.5, 1),
      R("Estudio", "estudio", 3.6, 0, 2.4, 4.5, 1),
      R("Alcoba 2", "habitacion", 0, 4.5, 3.0, 4.5, 1),
      R("Baño P2", "bano", 3.0, 4.5, 1.5, 4.5, 1),
      R("Escalera", "escalera", 4.5, 4.5, 1.5, 4.5, 1),
    ],
    doors: [
      D("exterior", "Sala-comedor", 1.6, 0, 1.1),
      D("Sala-comedor", "Cocina", 1.5, 4.5, 0.9),
      D("Sala-comedor", "Baño social", 3.75, 4.5, 0.75),
      D("Estudio", "Alcoba Principal", 3.6, 2.2, 0.9, 1),
      D("Escalera", "Baño P2", 4.5, 5.6, 0.75, 1),
      D("Alcoba Principal", "Alcoba 2", 1.5, 4.5, 0.85, 1),
    ],
    windows: [
      W("Sala-comedor", "sur", 3.0, 4.4, 0.1, 2.6),
      W("Cocina", "oeste", 6.6, 1.6, 1.1, 1.3),
      W("Baño social", "este", 6.6, 0.8, 1.5, 0.7),
      W("Alcoba Principal", "sur", 1.8, 3.0, 0.5, 1.9, 1),
      W("Estudio", "sur", 4.8, 1.6, 0.9, 1.4, 1),
      W("Alcoba 2", "norte", 1.5, 1.8, 0.5, 1.9, 1),
      W("Baño P2", "este", 6.6, 0.8, 1.5, 0.7, 1),
    ],
    axes: [["A", 0], ["B", 3.6], ["C", 6.0]],
    axesH: [["1", 0], ["2", 4.5], ["3", 9.0]],
    hydro: [["sanitario", "Baño social", 3.75, 8.2], ["lavamanos", "Baño social", 3.75, 6.8], ["ducha", "Baño social", 3.75, 7.5], ["lavaplatos", "Cocina", 2.6, 8.2]],
    hydroLevels: [0],
    electrical: [
      ["tablero", "Sala-comedor", 0.3, 0.4], ["iluminacion", "Sala-comedor", 3.0, 2.2], ["iluminacion", "Cocina", 1.5, 6.7], ["iluminacion", "Baño social", 3.75, 6.7], ["iluminacion", "Escalera", 5.25, 6.7],
      ["tomacorriente", "Sala-comedor", 5.6, 2.2], ["tomacorriente", "Cocina", 0.3, 6.7],
    ],
    electricalLevels: [0],
  },
];

/**
 * Puntos que se repiten en el segundo piso de las casas de dos niveles: por cada
 * punto del primer nivel, la sala del segundo nivel a la que va (vacío = no se repite).
 */
const upstairs: Record<string, Record<number, Record<string, string>>> = {
  // El lavaplatos no se repite: la cocina queda en el primer piso.
  "terraza-126-2p": {
    1: { "Baño social": "Baño P2", Sala: "Terraza", "Cocina abierta": "Alcoba Principal", "Alcoba 1": "Alcoba 2", Escalera: "Escalera" },
  },
  "angosta-108-2p": {
    1: { "Baño social": "Baño P2", "Sala-comedor": "Alcoba Principal", Cocina: "Estudio", Escalera: "Escalera" },
  },
};

export const ACERO_LIBRARY: LibraryTemplate[] = HOUSES.flatMap((h): LibraryTemplate[] =>
  (["bloquelon", "drywall"] as Enclosure[]).map((enc) => {
    const encName = enclosureName(enc);
    return {
      id: `${h.id}-${enc}`,
      category: "vivienda_acero",
      name: `${h.name} · ${encName}`,
      subtitle: `${h.subtitle} · Cerramiento en ${encName.toLowerCase()}`,
      areaM2: h.areaM2,
      levels: h.levels,
      roofType: "terraza_plana",
      badge: `${h.levels === 1 ? "1 piso" : "2 pisos"} · Acero · ${encName}`,
      enclosure: enc,
      maxUnits1900: h.levels === 1 ? 24 : 14,
      build: () =>
        sanitizeFloorPlan({
          version: 1,
          skill: 3,
          name: `${h.name} (${encName})`,
          units: "m",
          levels: h.levels,
          floorToFloor: h.floorToFloor,
          roofType: "terraza_plana",
          outline: { width: h.width, depth: h.depth },
          wallThickness: { exterior: enc === "bloquelon" ? 0.18 : 0.11, interior: 0.1 },
          site: { city: h.city, department: h.department },
          rooms: h.rooms,
          doors: h.doors,
          windows: h.windows,
          structure: {
            system: "acero_estructural",
            enclosure: enc,
            justification: `NSR-10 Título F — pórtico de perfil I A36 con riostras (luces ≤ 6 m), losas aligeradas sobre deck y cerramiento en ${encName.toLowerCase()}`,
            axes: [
              ...h.axes.map(([id, at]) => ({ id, orientation: "vertical" as const, at })),
              ...h.axesH.map(([id, at]) => ({ id, orientation: "horizontal" as const, at })),
            ],
          },
          hydro: {
            points: [
              ...h.hydro.map(([kind, room, x, y]) => ({ kind, room, x, y, level: 0 })),
              ...(h.levels > 1 ? h.hydro.map(([kind, room, x, y]) => ({ kind, room: upstairs[h.id]?.[1]?.[room] ?? "", x, y, level: 1 })) : []),
            ],
          },
          electrical: {
            points: [
              ...h.electrical.map(([kind, room, x, y]) => ({ kind, room, x, y, level: 0 })),
              ...(h.levels > 1 ? h.electrical.filter(([kind, room]) => upstairs[h.id]?.[1]?.[room] && (kind === "iluminacion" || room !== "Sala-comedor")).map(([kind, room, x, y]) => ({ kind, room: upstairs[h.id][1][room], x, y, level: 1 })) : []),
            ],
          },
        } as unknown as Parameters<typeof sanitizeFloorPlan>[0]),
    };
  }),
);
