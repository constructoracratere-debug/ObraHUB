/**
 * 📚 BIBLIOTECA DE TIPOLOGÍAS ARQUITECTÓNICAS OBRAHUB.
 *
 * Arquitectura escalable por categorías:
 *  - vivienda_titulo_e (ACTIVA: 6 casas tipo en mampostería confinada NSR-10 Título E,
 *    auditadas milimétricamente: ejes estructurales ≤ 4.0 m, ductos húmedos alineados,
 *    iluminación/ventilación en 100% de alcobas, redes RAS + RETIE completas)
 *  - edificios_acero   (Próximamente: vivienda en altura / pórticos Título F)
 *  - salud_educacion   (Próximamente: clínicas, hospitales, universidades)
 *  - infraestructura   (Próximamente: puentes, aeropuertos, equipamiento urbano)
 */

import { sanitizeFloorPlan, type Enclosure, type FloorPlan } from "./schema";
import { ACERO_LIBRARY } from "./library-acero";

export type LibraryCategory =
  | "vivienda_titulo_e"
  | "vivienda_acero"
  | "edificios_acero"
  | "salud_educacion"
  | "infraestructura";

export type LibraryTemplate = {
  id: string;
  category: LibraryCategory;
  name: string;
  subtitle: string;
  areaM2: number;
  levels: 1 | 2;
  roofType: "dos_aguas" | "terraza_plana";
  badge: string;
  /** Casa en acero (Skill 3): cerramiento con el que se arma. */
  enclosure?: Enclosure;
  /** Cuántas unidades caben en una mini-urbanización ≤ 1,900 m² sin STI */
  maxUnits1900: number;
  build: () => FloorPlan;
};

export const LIBRARY_CATEGORIES: Array<{ id: LibraryCategory; label: string; ready: boolean }> = [
  { id: "vivienda_titulo_e", label: "🏡 Casas Título E (Mampostería Confinada)", ready: true },
  { id: "vivienda_acero", label: "⬛ Casas en Acero (Título F · Skill 3)", ready: true },
  { id: "edificios_acero", label: "🏢 Edificios en Acero / Concreto (Próximamente)", ready: false },
  { id: "salud_educacion", label: "🏥 Hospitales & Universidades (Próximamente)", ready: false },
  { id: "infraestructura", label: "🌉 Puentes & Aeropuertos (Próximamente)", ready: false },
];

export const ARCHITECTURAL_LIBRARY: LibraryTemplate[] = [
  {
    id: "vis-compacta-62-1p-inclinada",
    category: "vivienda_titulo_e",
    name: "VIS Compacta 62 m² (Progresiva)",
    subtitle: "6.2 × 10.0 m · 2 alcobas · Patio de luz + tragaluz · Lista para 2° piso",
    areaM2: 62,
    levels: 1,
    roofType: "dos_aguas",
    badge: "1 piso · Dos aguas",
    maxUnits1900: 30,
    build: () =>
      sanitizeFloorPlan({
        version: 1, name: "VIS Compacta 62 m²", units: "m", levels: 1, floorToFloor: 2.8, roofType: "dos_aguas",
        outline: { width: 6.2, depth: 10.0 }, wallThickness: { exterior: 0.15, interior: 0.10 },
        site: { city: "Chía", department: "Cundinamarca" },
        rooms: [
          { name: "Sala-comedor", type: "sala", x: 0, y: 0, width: 6.2, depth: 3.2, level: 0 },
          { name: "Cocina", type: "cocina", x: 0, y: 3.2, width: 2.7, depth: 2.3, level: 0 },
          { name: "Circulación", type: "pasillo", x: 2.7, y: 3.2, width: 1.2, depth: 5.3, level: 0 },
          { name: "Baño social", type: "bano", x: 3.9, y: 3.2, width: 2.3, depth: 2.3, level: 0 },
          { name: "Alcoba 1", type: "habitacion", x: 0, y: 5.5, width: 2.7, depth: 3.0, level: 0 },
          { name: "Alcoba 2", type: "habitacion", x: 3.9, y: 5.5, width: 2.3, depth: 3.0, level: 0 },
          { name: "Patio de luz", type: "patio", x: 0, y: 8.5, width: 6.2, depth: 1.5, level: 0 },
        ],
        doors: [
          { from: "exterior", to: "Sala-comedor", x: 1.5, y: 0, width: 1.0, level: 0 },
          { from: "Sala-comedor", to: "Cocina", x: 1.3, y: 3.2, width: 0.9, level: 0 },
          { from: "Circulación", to: "Baño social", x: 3.9, y: 4.2, width: 0.75, level: 0 },
          { from: "Circulación", to: "Alcoba 1", x: 2.7, y: 6.5, width: 0.85, level: 0 },
          { from: "Circulación", to: "Alcoba 2", x: 3.9, y: 6.5, width: 0.85, level: 0 },
          { from: "Circulación", to: "Patio de luz", x: 3.3, y: 8.5, width: 0.85, level: 0 },
        ],
        windows: [
          { room: "Sala-comedor", wall: "sur", x: 4.4, width: 2.0, sill: 0.45, height: 1.9, level: 0 },
          { room: "Cocina", wall: "oeste", x: 4.3, width: 1.2, sill: 1.1, height: 1.1, level: 0 },
          { room: "Baño social", wall: "este", x: 4.3, width: 0.8, sill: 1.5, height: 0.7, level: 0 },
          { room: "Alcoba 1", wall: "oeste", x: 7.0, width: 1.4, sill: 0.9, height: 1.4, level: 0 },
          { room: "Alcoba 2", wall: "este", x: 7.0, width: 1.4, sill: 0.9, height: 1.4, level: 0 },
        ],
        structure: {
          system: "mamposteria_confinada",
          justification: "NSR-10 Título E — Mampostería confinada progresiva a 2 pisos (luces ≤ 3.2 m)",
          axes: [
            { id: "A", orientation: "vertical", at: 0 },
            { id: "B", orientation: "vertical", at: 2.7 },
            { id: "C", orientation: "vertical", at: 3.9 },
            { id: "D", orientation: "vertical", at: 6.2 },
            { id: "1", orientation: "horizontal", at: 0 },
            { id: "2", orientation: "horizontal", at: 3.2 },
            { id: "3", orientation: "horizontal", at: 5.5 },
            { id: "4", orientation: "horizontal", at: 8.5 },
            { id: "5", orientation: "horizontal", at: 10.0 },
          ],
        },
        hydro: { points: [
          { kind: "sanitario", room: "Baño social", x: 5.4, y: 4.4, level: 0 },
          { kind: "lavamanos", room: "Baño social", x: 4.6, y: 3.5, level: 0 },
          { kind: "ducha", room: "Baño social", x: 5.6, y: 5.0, level: 0 },
          { kind: "lavaplatos", room: "Cocina", x: 0.4, y: 4.3, level: 0 },
          { kind: "lavadero", room: "Patio de luz", x: 0.8, y: 9.2, level: 0 },
        ] },
        electrical: { points: [
          { kind: "tablero", room: "Sala-comedor", x: 0.3, y: 0.4, level: 0 },
          { kind: "iluminacion", room: "Sala-comedor", x: 3.1, y: 1.6, level: 0 },
          { kind: "iluminacion", room: "Cocina", x: 1.3, y: 4.3, level: 0 },
          { kind: "iluminacion", room: "Circulación", x: 3.3, y: 5.8, level: 0 },
          { kind: "iluminacion", room: "Baño social", x: 5.0, y: 4.3, level: 0 },
          { kind: "iluminacion", room: "Alcoba 1", x: 1.3, y: 7.0, level: 0 },
          { kind: "iluminacion", room: "Alcoba 2", x: 5.0, y: 7.0, level: 0 },
          { kind: "tomacorriente", room: "Sala-comedor", x: 5.8, y: 1.5, level: 0 },
          { kind: "tomacorriente", room: "Cocina", x: 0.3, y: 3.8, level: 0 },
          { kind: "tomacorriente", room: "Alcoba 1", x: 0.3, y: 6.8, level: 0 },
          { kind: "tomacorriente", room: "Alcoba 2", x: 5.8, y: 6.8, level: 0 },
        ] },
      }),
  },
  {
    id: "vis-moderna-64-1p-plana",
    category: "vivienda_titulo_e",
    name: "VIS Moderna 64 m² (Terraza Plana)",
    subtitle: "8.0 × 8.0 m · Cubierta plana transitable + porche · Progresiva a 2° piso",
    areaM2: 64,
    levels: 1,
    roofType: "terraza_plana",
    badge: "1 piso · Terraza plana",
    maxUnits1900: 29,
    build: () =>
      sanitizeFloorPlan({
        version: 1, name: "VIS Moderna 64 m²", units: "m", levels: 1, floorToFloor: 2.8, roofType: "terraza_plana",
        outline: { width: 8.0, depth: 8.0 }, wallThickness: { exterior: 0.15, interior: 0.10 },
        site: { city: "Cajicá", department: "Cundinamarca" },
        rooms: [
          { name: "Sala-comedor", type: "sala", x: 0, y: 0, width: 4.8, depth: 4.0, level: 0 },
          { name: "Cocina abierta", type: "cocina", x: 4.8, y: 0, width: 3.2, depth: 4.0, level: 0 },
          { name: "Alcoba 1", type: "habitacion", x: 0, y: 4.0, width: 3.2, depth: 4.0, level: 0 },
          { name: "Baño social", type: "bano", x: 3.2, y: 4.0, width: 1.6, depth: 2.4, level: 0 },
          { name: "Patio de luz", type: "patio", x: 3.2, y: 6.4, width: 1.6, depth: 1.6, level: 0 },
          { name: "Alcoba 2", type: "habitacion", x: 4.8, y: 4.0, width: 3.2, depth: 4.0, level: 0 },
        ],
        doors: [
          { from: "exterior", to: "Sala-comedor", x: 1.8, y: 0, width: 1.0, level: 0 },
          { from: "Sala-comedor", to: "Alcoba 1", x: 1.6, y: 4.0, width: 0.85, level: 0 },
          { from: "Sala-comedor", to: "Baño social", x: 4.0, y: 4.0, width: 0.75, level: 0 },
          { from: "Cocina abierta", to: "Alcoba 2", x: 6.2, y: 4.0, width: 0.85, level: 0 },
        ],
        windows: [
          { room: "Sala-comedor", wall: "sur", x: 3.6, width: 1.8, sill: 0.4, height: 1.95, level: 0 },
          { room: "Cocina abierta", wall: "sur", x: 6.4, width: 1.5, sill: 1.0, height: 1.3, level: 0 },
          { room: "Alcoba 1", wall: "norte", x: 1.6, width: 1.6, sill: 0.9, height: 1.4, level: 0 },
          { room: "Alcoba 2", wall: "norte", x: 6.4, width: 1.6, sill: 0.9, height: 1.4, level: 0 },
        ],
        structure: {
          system: "mamposteria_confinada",
          justification: "NSR-10 Título E — Cubierta plana en losa maciza e=12cm lista para 2° piso",
          axes: [
            { id: "A", orientation: "vertical", at: 0 },
            { id: "B", orientation: "vertical", at: 3.2 },
            { id: "C", orientation: "vertical", at: 4.8 },
            { id: "D", orientation: "vertical", at: 8.0 },
            { id: "1", orientation: "horizontal", at: 0 },
            { id: "2", orientation: "horizontal", at: 4.0 },
            { id: "3", orientation: "horizontal", at: 6.4 },
            { id: "4", orientation: "horizontal", at: 8.0 },
          ],
        },
        hydro: { points: [
          { kind: "sanitario", room: "Baño social", x: 4.2, y: 5.2, level: 0 },
          { kind: "lavamanos", room: "Baño social", x: 3.6, y: 4.4, level: 0 },
          { kind: "ducha", room: "Baño social", x: 4.2, y: 5.9, level: 0 },
          { kind: "lavaplatos", room: "Cocina abierta", x: 5.2, y: 3.4, level: 0 },
          { kind: "lavadero", room: "Patio de luz", x: 4.0, y: 7.4, level: 0 },
        ] },
        electrical: { points: [
          { kind: "tablero", room: "Sala-comedor", x: 0.3, y: 0.4, level: 0 },
          { kind: "iluminacion", room: "Sala-comedor", x: 2.4, y: 2.0, level: 0 },
          { kind: "iluminacion", room: "Cocina abierta", x: 6.4, y: 2.0, level: 0 },
          { kind: "iluminacion", room: "Baño social", x: 4.0, y: 5.2, level: 0 },
          { kind: "iluminacion", room: "Alcoba 1", x: 1.6, y: 6.0, level: 0 },
          { kind: "iluminacion", room: "Alcoba 2", x: 6.4, y: 6.0, level: 0 },
          { kind: "tomacorriente", room: "Sala-comedor", x: 0.3, y: 2.2, level: 0 },
          { kind: "tomacorriente", room: "Cocina abierta", x: 7.6, y: 2.0, level: 0 },
          { kind: "tomacorriente", room: "Alcoba 1", x: 0.3, y: 6.0, level: 0 },
          { kind: "tomacorriente", room: "Alcoba 2", x: 7.6, y: 6.0, level: 0 },
        ] },
      }),
  },
  {
    id: "campestre-92-1p-inclinada",
    category: "vivienda_titulo_e",
    name: "Casa Campestre 92 m²",
    subtitle: "9.2 × 10.0 m · 3 alcobas · Baño social · Patio de luz central con tragaluz",
    areaM2: 92,
    levels: 1,
    roofType: "dos_aguas",
    badge: "1 piso · Dos aguas",
    maxUnits1900: 20,
    build: () =>
      sanitizeFloorPlan({
        version: 1, name: "Casa Campestre 92 m²", units: "m", levels: 1, floorToFloor: 2.85, roofType: "dos_aguas",
        outline: { width: 9.2, depth: 10.0 }, wallThickness: { exterior: 0.15, interior: 0.10 },
        site: { city: "Sopó", department: "Cundinamarca" },
        rooms: [
          { name: "Sala-comedor", type: "sala", x: 0, y: 0, width: 5.6, depth: 4.0, level: 0 },
          { name: "Cocina con barra", type: "cocina", x: 5.6, y: 0, width: 3.6, depth: 4.0, level: 0 },
          { name: "Alcoba 1", type: "habitacion", x: 0, y: 4.0, width: 3.6, depth: 3.0, level: 0 },
          { name: "Circulación + Patio de luz", type: "pasillo", x: 3.6, y: 4.0, width: 2.0, depth: 6.0, level: 0 },
          { name: "Baño social", type: "bano", x: 5.6, y: 4.0, width: 3.6, depth: 2.4, level: 0 },
          { name: "Alcoba 2", type: "habitacion", x: 0, y: 7.0, width: 3.6, depth: 3.0, level: 0 },
          { name: "Alcoba Principal", type: "habitacion", x: 5.6, y: 6.4, width: 3.6, depth: 3.6, level: 0 },
        ],
        doors: [
          { from: "exterior", to: "Sala-comedor", x: 2.4, y: 0, width: 1.0, level: 0 },
          { from: "Circulación + Patio de luz", to: "Alcoba 1", x: 3.6, y: 5.2, width: 0.85, level: 0 },
          { from: "Circulación + Patio de luz", to: "Alcoba 2", x: 3.6, y: 8.2, width: 0.85, level: 0 },
          { from: "Circulación + Patio de luz", to: "Baño social", x: 5.6, y: 5.0, width: 0.75, level: 0 },
          { from: "Circulación + Patio de luz", to: "Alcoba Principal", x: 5.6, y: 7.8, width: 0.85, level: 0 },
        ],
        windows: [
          { room: "Sala-comedor", wall: "sur", x: 4.2, width: 2.2, sill: 0.4, height: 2.0, level: 0 },
          { room: "Cocina con barra", wall: "sur", x: 7.4, width: 1.6, sill: 1.0, height: 1.3, level: 0 },
          { room: "Baño social", wall: "este", x: 5.2, width: 0.9, sill: 1.5, height: 0.7, level: 0 },
          { room: "Alcoba 1", wall: "oeste", x: 5.5, width: 1.5, sill: 0.9, height: 1.4, level: 0 },
          { room: "Alcoba 2", wall: "oeste", x: 8.5, width: 1.5, sill: 0.9, height: 1.4, level: 0 },
          { room: "Alcoba Principal", wall: "este", x: 8.2, width: 1.8, sill: 0.9, height: 1.4, level: 0 },
        ],
        structure: {
          system: "mamposteria_confinada",
          justification: "NSR-10 Título E — Ejes ortogonales cada ≤ 3.6 m con cubierta a dos aguas",
          axes: [
            { id: "A", orientation: "vertical", at: 0 },
            { id: "B", orientation: "vertical", at: 3.6 },
            { id: "C", orientation: "vertical", at: 5.6 },
            { id: "D", orientation: "vertical", at: 9.2 },
            { id: "1", orientation: "horizontal", at: 0 },
            { id: "2", orientation: "horizontal", at: 4.0 },
            { id: "3", orientation: "horizontal", at: 6.4 },
            { id: "4", orientation: "horizontal", at: 10.0 },
          ],
        },
        hydro: { points: [
          { kind: "sanitario", room: "Baño social", x: 7.2, y: 5.2, level: 0 },
          { kind: "lavamanos", room: "Baño social", x: 6.2, y: 4.4, level: 0 },
          { kind: "ducha", room: "Baño social", x: 8.5, y: 5.4, level: 0 },
          { kind: "lavaplatos", room: "Cocina con barra", x: 8.4, y: 3.4, level: 0 },
        ] },
        electrical: { points: [
          { kind: "tablero", room: "Sala-comedor", x: 0.3, y: 0.4, level: 0 },
          { kind: "iluminacion", room: "Sala-comedor", x: 2.8, y: 2.0, level: 0 },
          { kind: "iluminacion", room: "Cocina con barra", x: 7.4, y: 2.0, level: 0 },
          { kind: "iluminacion", room: "Baño social", x: 7.4, y: 5.2, level: 0 },
          { kind: "iluminacion", room: "Alcoba 1", x: 1.8, y: 5.5, level: 0 },
          { kind: "iluminacion", room: "Alcoba 2", x: 1.8, y: 8.5, level: 0 },
          { kind: "iluminacion", room: "Alcoba Principal", x: 7.4, y: 8.2, level: 0 },
          { kind: "tomacorriente", room: "Sala-comedor", x: 0.3, y: 2.0, level: 0 },
          { kind: "tomacorriente", room: "Cocina con barra", x: 8.8, y: 1.8, level: 0 },
          { kind: "tomacorriente", room: "Alcoba Principal", x: 8.8, y: 8.2, level: 0 },
        ] },
      }),
  },
  {
    id: "duplex-112-2p-inclinada",
    category: "vivienda_titulo_e",
    name: "Dúplex Familiar 112 m²",
    subtitle: "7.0 × 8.0 m × 2 pisos · 2 baños apilados · Balcón estructural P2 · Escalera",
    areaM2: 112,
    levels: 2,
    roofType: "dos_aguas",
    badge: "2 pisos · Dos aguas",
    maxUnits1900: 16,
    build: () =>
      sanitizeFloorPlan({
        version: 1, name: "Dúplex Familiar 112 m²", units: "m", levels: 2, floorToFloor: 2.8, roofType: "dos_aguas",
        outline: { width: 7.0, depth: 8.0 }, wallThickness: { exterior: 0.15, interior: 0.10 },
        site: { city: "Zipaquirá", department: "Cundinamarca" },
        rooms: [
          // P1: Zona social al frente, cocina + baño social + escalera atrás (núcleo húmedo alineado en X=0..4.5, Y=4..8)
          { name: "Sala-comedor", type: "sala", x: 0, y: 0, width: 7.0, depth: 4.0, level: 0 },
          { name: "Cocina", type: "cocina", x: 0, y: 4.0, width: 2.8, depth: 4.0, level: 0 },
          { name: "Baño social", type: "bano", x: 2.8, y: 4.0, width: 1.7, depth: 4.0, level: 0 },
          { name: "Escalera", type: "escalera", x: 4.5, y: 4.0, width: 2.5, depth: 4.0, level: 0 },
          // P2: Baño P2 apilado EXACTAMENTE sobre Baño social P1 (x: 2.8..4.5, y: 4..8)
          { name: "Alcoba Principal", type: "habitacion", x: 0, y: 0, width: 4.5, depth: 4.0, level: 1 },
          { name: "Estudio / Hall", type: "estudio", x: 4.5, y: 0, width: 2.5, depth: 4.0, level: 1 },
          { name: "Alcoba 2", type: "habitacion", x: 0, y: 4.0, width: 2.8, depth: 4.0, level: 1 },
          { name: "Baño P2", type: "bano", x: 2.8, y: 4.0, width: 1.7, depth: 4.0, level: 1 },
          { name: "Escalera", type: "escalera", x: 4.5, y: 4.0, width: 2.5, depth: 4.0, level: 1 },
        ],
        doors: [
          { from: "exterior", to: "Sala-comedor", x: 2.0, y: 0, width: 1.0, level: 0 },
          { from: "Sala-comedor", to: "Cocina", x: 1.4, y: 4.0, width: 0.9, level: 0 },
          { from: "Sala-comedor", to: "Baño social", x: 3.6, y: 4.0, width: 0.75, level: 0 },
          { from: "Estudio / Hall", to: "Alcoba Principal", x: 4.5, y: 2.2, width: 0.85, level: 1 },
          { from: "Escalera", to: "Baño P2", x: 4.5, y: 5.2, width: 0.75, level: 1 },
          { from: "Alcoba Principal", to: "Alcoba 2", x: 1.4, y: 4.0, width: 0.85, level: 1 },
        ],
        windows: [
          { room: "Sala-comedor", wall: "sur", x: 4.8, width: 2.2, sill: 0.4, height: 1.95, level: 0 },
          { room: "Cocina", wall: "norte", x: 1.4, width: 1.4, sill: 1.1, height: 1.1, level: 0 },
          { room: "Baño social", wall: "norte", x: 3.6, width: 0.8, sill: 1.5, height: 0.7, level: 0 },
          { room: "Alcoba Principal", wall: "sur", x: 2.2, width: 2.2, sill: 0.4, height: 1.95, level: 1 },
          { room: "Estudio / Hall", wall: "sur", x: 5.7, width: 1.3, sill: 0.9, height: 1.4, level: 1 },
          { room: "Alcoba 2", wall: "norte", x: 1.4, width: 1.5, sill: 0.9, height: 1.4, level: 1 },
          { room: "Baño P2", wall: "norte", x: 3.6, width: 0.8, sill: 1.5, height: 0.7, level: 1 },
        ],
        structure: {
          system: "mamposteria_confinada",
          justification: "NSR-10 Título E — 2 pisos con ejes continuos P1–P2 y ducto sanitario vertical",
          axes: [
            { id: "A", orientation: "vertical", at: 0 },
            { id: "B", orientation: "vertical", at: 2.8 },
            { id: "C", orientation: "vertical", at: 4.5 },
            { id: "D", orientation: "vertical", at: 7.0 },
            { id: "1", orientation: "horizontal", at: 0 },
            { id: "2", orientation: "horizontal", at: 4.0 },
            { id: "3", orientation: "horizontal", at: 8.0 },
          ],
        },
        hydro: { points: [
          { kind: "lavaplatos", room: "Cocina", x: 2.4, y: 6.2, level: 0 },
          { kind: "sanitario", room: "Baño social", x: 3.4, y: 6.0, level: 0 },
          { kind: "lavamanos", room: "Baño social", x: 3.4, y: 4.8, level: 0 },
          { kind: "ducha", room: "Baño social", x: 3.6, y: 7.3, level: 0 },
          { kind: "sanitario", room: "Baño P2", x: 3.4, y: 6.0, level: 1 },
          { kind: "lavamanos", room: "Baño P2", x: 3.4, y: 4.8, level: 1 },
          { kind: "ducha", room: "Baño P2", x: 3.6, y: 7.3, level: 1 },
        ] },
        electrical: { points: [
          { kind: "tablero", room: "Sala-comedor", x: 0.3, y: 0.4, level: 0 },
          { kind: "iluminacion", room: "Sala-comedor", x: 3.5, y: 2.0, level: 0 },
          { kind: "iluminacion", room: "Cocina", x: 1.4, y: 6.0, level: 0 },
          { kind: "iluminacion", room: "Baño social", x: 3.6, y: 6.0, level: 0 },
          { kind: "iluminacion", room: "Escalera", x: 5.7, y: 6.0, level: 0 },
          { kind: "iluminacion", room: "Alcoba Principal", x: 2.2, y: 2.0, level: 1 },
          { kind: "iluminacion", room: "Estudio / Hall", x: 5.7, y: 2.0, level: 1 },
          { kind: "iluminacion", room: "Alcoba 2", x: 1.4, y: 6.0, level: 1 },
          { kind: "iluminacion", room: "Baño P2", x: 3.6, y: 6.0, level: 1 },
          { kind: "tomacorriente", room: "Sala-comedor", x: 6.6, y: 2.0, level: 0 },
          { kind: "tomacorriente", room: "Cocina", x: 0.4, y: 6.0, level: 0 },
          { kind: "tomacorriente", room: "Alcoba Principal", x: 0.4, y: 2.0, level: 1 },
          { kind: "tomacorriente", room: "Alcoba 2", x: 0.4, y: 6.0, level: 1 },
        ] },
      }),
  },
  {
    id: "modernista-128-2p-plana",
    category: "vivienda_titulo_e",
    name: "Casa Modernista 128 m² (Terraza Plana)",
    subtitle: "8.0 × 8.0 m × 2 pisos · 2 baños apilados · Balcón voladizo 1m + Terraza",
    areaM2: 128,
    levels: 2,
    roofType: "terraza_plana",
    badge: "2 pisos · Terraza plana",
    maxUnits1900: 14,
    build: () =>
      sanitizeFloorPlan({
        version: 1, name: "Casa Modernista 128 m²", units: "m", levels: 2, floorToFloor: 2.85, roofType: "terraza_plana",
        outline: { width: 8.0, depth: 8.0 }, wallThickness: { exterior: 0.15, interior: 0.10 },
        site: { city: "La Calera", department: "Cundinamarca" },
        rooms: [
          { name: "Sala-comedor", type: "sala", x: 0, y: 0, width: 8.0, depth: 4.0, level: 0 },
          { name: "Cocina abierta", type: "cocina", x: 0, y: 4.0, width: 3.6, depth: 4.0, level: 0 },
          { name: "Baño social", type: "bano", x: 3.6, y: 4.0, width: 1.9, depth: 4.0, level: 0 },
          { name: "Escalera", type: "escalera", x: 5.5, y: 4.0, width: 2.5, depth: 4.0, level: 0 },
          { name: "Alcoba Principal", type: "habitacion", x: 0, y: 0, width: 5.5, depth: 4.0, level: 1 },
          { name: "Estudio P2", type: "estudio", x: 5.5, y: 0, width: 2.5, depth: 4.0, level: 1 },
          { name: "Alcoba 2", type: "habitacion", x: 0, y: 4.0, width: 3.6, depth: 4.0, level: 1 },
          { name: "Baño P2", type: "bano", x: 3.6, y: 4.0, width: 1.9, depth: 4.0, level: 1 },
          { name: "Escalera", type: "escalera", x: 5.5, y: 4.0, width: 2.5, depth: 4.0, level: 1 },
        ],
        doors: [
          { from: "exterior", to: "Sala-comedor", x: 2.0, y: 0, width: 1.0, level: 0 },
          { from: "Sala-comedor", to: "Cocina abierta", x: 1.8, y: 4.0, width: 1.0, level: 0 },
          { from: "Sala-comedor", to: "Baño social", x: 4.5, y: 4.0, width: 0.75, level: 0 },
          { from: "Estudio P2", to: "Alcoba Principal", x: 5.5, y: 2.2, width: 0.85, level: 1 },
          { from: "Escalera", to: "Baño P2", x: 5.5, y: 5.2, width: 0.75, level: 1 },
          { from: "Alcoba Principal", to: "Alcoba 2", x: 1.8, y: 4.0, width: 0.85, level: 1 },
        ],
        windows: [
          { room: "Sala-comedor", wall: "sur", x: 5.2, width: 2.6, sill: 0.35, height: 2.1, level: 0 },
          { room: "Cocina abierta", wall: "norte", x: 1.8, width: 1.8, sill: 1.0, height: 1.3, level: 0 },
          { room: "Baño social", wall: "norte", x: 4.5, width: 0.9, sill: 1.5, height: 0.7, level: 0 },
          { room: "Alcoba Principal", wall: "sur", x: 2.8, width: 2.4, sill: 0.35, height: 2.1, level: 1 },
          { room: "Estudio P2", wall: "sur", x: 6.7, width: 1.4, sill: 0.9, height: 1.4, level: 1 },
          { room: "Alcoba 2", wall: "norte", x: 1.8, width: 1.8, sill: 0.9, height: 1.4, level: 1 },
          { room: "Baño P2", wall: "norte", x: 4.5, width: 0.9, sill: 1.5, height: 0.7, level: 1 },
        ],
        structure: {
          system: "mamposteria_confinada",
          justification: "NSR-10 Título E — 2 pisos con terraza plana, balcón voladizo E.4.4 y ducto vertical",
          axes: [
            { id: "A", orientation: "vertical", at: 0 },
            { id: "B", orientation: "vertical", at: 3.6 },
            { id: "C", orientation: "vertical", at: 5.5 },
            { id: "D", orientation: "vertical", at: 8.0 },
            { id: "1", orientation: "horizontal", at: 0 },
            { id: "2", orientation: "horizontal", at: 4.0 },
            { id: "3", orientation: "horizontal", at: 8.0 },
          ],
        },
        hydro: { points: [
          { kind: "lavaplatos", room: "Cocina abierta", x: 3.2, y: 6.2, level: 0 },
          { kind: "sanitario", room: "Baño social", x: 4.4, y: 6.0, level: 0 },
          { kind: "lavamanos", room: "Baño social", x: 4.4, y: 4.8, level: 0 },
          { kind: "ducha", room: "Baño social", x: 4.5, y: 7.3, level: 0 },
          { kind: "sanitario", room: "Baño P2", x: 4.4, y: 6.0, level: 1 },
          { kind: "lavamanos", room: "Baño P2", x: 4.4, y: 4.8, level: 1 },
          { kind: "ducha", room: "Baño P2", x: 4.5, y: 7.3, level: 1 },
        ] },
        electrical: { points: [
          { kind: "tablero", room: "Sala-comedor", x: 0.3, y: 0.4, level: 0 },
          { kind: "iluminacion", room: "Sala-comedor", x: 4.0, y: 2.0, level: 0 },
          { kind: "iluminacion", room: "Cocina abierta", x: 1.8, y: 6.0, level: 0 },
          { kind: "iluminacion", room: "Baño social", x: 4.5, y: 6.0, level: 0 },
          { kind: "iluminacion", room: "Escalera", x: 6.7, y: 6.0, level: 0 },
          { kind: "iluminacion", room: "Alcoba Principal", x: 2.7, y: 2.0, level: 1 },
          { kind: "iluminacion", room: "Estudio P2", x: 6.7, y: 2.0, level: 1 },
          { kind: "iluminacion", room: "Alcoba 2", x: 1.8, y: 6.0, level: 1 },
          { kind: "iluminacion", room: "Baño P2", x: 4.5, y: 6.0, level: 1 },
          { kind: "tomacorriente", room: "Sala-comedor", x: 7.6, y: 2.0, level: 0 },
          { kind: "tomacorriente", room: "Cocina abierta", x: 0.4, y: 6.0, level: 0 },
          { kind: "tomacorriente", room: "Alcoba Principal", x: 0.4, y: 2.0, level: 1 },
          { kind: "tomacorriente", room: "Alcoba 2", x: 0.4, y: 6.0, level: 1 },
        ] },
      }),
  },
  {
    id: "lote-angosto-96-2p-inclinada",
    category: "vivienda_titulo_e",
    name: "Casa Lote Angosto 96 m²",
    subtitle: "6.0 × 8.0 m × 2 pisos · 2 baños apilados · Ideal conjuntos ≤ 1,900 m² (19 casas)",
    areaM2: 96,
    levels: 2,
    roofType: "dos_aguas",
    badge: "2 pisos · Dos aguas",
    maxUnits1900: 19,
    build: () =>
      sanitizeFloorPlan({
        version: 1, name: "Casa Lote Angosto 96 m²", units: "m", levels: 2, floorToFloor: 2.8, roofType: "dos_aguas",
        outline: { width: 6.0, depth: 8.0 }, wallThickness: { exterior: 0.15, interior: 0.10 },
        site: { city: "Mosquera", department: "Cundinamarca" },
        rooms: [
          { name: "Sala-comedor", type: "sala", x: 0, y: 0, width: 6.0, depth: 4.0, level: 0 },
          { name: "Cocina", type: "cocina", x: 0, y: 4.0, width: 2.2, depth: 4.0, level: 0 },
          { name: "Baño social", type: "bano", x: 2.2, y: 4.0, width: 1.6, depth: 4.0, level: 0 },
          { name: "Escalera", type: "escalera", x: 3.8, y: 4.0, width: 2.2, depth: 4.0, level: 0 },
          { name: "Alcoba 1", type: "habitacion", x: 0, y: 0, width: 3.8, depth: 4.0, level: 1 },
          { name: "Estudio P2", type: "estudio", x: 3.8, y: 0, width: 2.2, depth: 4.0, level: 1 },
          { name: "Alcoba 2", type: "habitacion", x: 0, y: 4.0, width: 2.2, depth: 4.0, level: 1 },
          { name: "Baño P2", type: "bano", x: 2.2, y: 4.0, width: 1.6, depth: 4.0, level: 1 },
          { name: "Escalera", type: "escalera", x: 3.8, y: 4.0, width: 2.2, depth: 4.0, level: 1 },
        ],
        doors: [
          { from: "exterior", to: "Sala-comedor", x: 1.5, y: 0, width: 1.0, level: 0 },
          { from: "Sala-comedor", to: "Cocina", x: 1.1, y: 4.0, width: 0.9, level: 0 },
          { from: "Sala-comedor", to: "Baño social", x: 3.0, y: 4.0, width: 0.75, level: 0 },
          { from: "Estudio P2", to: "Alcoba 1", x: 3.8, y: 2.2, width: 0.85, level: 1 },
          { from: "Escalera", to: "Baño P2", x: 3.8, y: 5.2, width: 0.75, level: 1 },
          { from: "Alcoba 1", to: "Alcoba 2", x: 1.1, y: 4.0, width: 0.85, level: 1 },
        ],
        windows: [
          { room: "Sala-comedor", wall: "sur", x: 4.2, width: 1.8, sill: 0.45, height: 1.9, level: 0 },
          { room: "Cocina", wall: "norte", x: 1.1, width: 1.2, sill: 1.1, height: 1.1, level: 0 },
          { room: "Baño social", wall: "norte", x: 3.0, width: 0.8, sill: 1.5, height: 0.7, level: 0 },
          { room: "Alcoba 1", wall: "sur", x: 1.9, width: 1.8, sill: 0.45, height: 1.9, level: 1 },
          { room: "Estudio P2", wall: "sur", x: 4.9, width: 1.2, sill: 0.9, height: 1.4, level: 1 },
          { room: "Alcoba 2", wall: "norte", x: 1.1, width: 1.2, sill: 0.9, height: 1.4, level: 1 },
          { room: "Baño P2", wall: "norte", x: 3.0, width: 0.8, sill: 1.5, height: 0.7, level: 1 },
        ],
        structure: {
          system: "mamposteria_confinada",
          justification: "NSR-10 Título E — Lote angosto 6×8 m con ducto sanitario vertical apilado",
          axes: [
            { id: "A", orientation: "vertical", at: 0 },
            { id: "B", orientation: "vertical", at: 2.2 },
            { id: "C", orientation: "vertical", at: 3.8 },
            { id: "D", orientation: "vertical", at: 6.0 },
            { id: "1", orientation: "horizontal", at: 0 },
            { id: "2", orientation: "horizontal", at: 4.0 },
            { id: "3", orientation: "horizontal", at: 8.0 },
          ],
        },
        hydro: { points: [
          { kind: "lavaplatos", room: "Cocina", x: 1.9, y: 6.2, level: 0 },
          { kind: "sanitario", room: "Baño social", x: 2.9, y: 6.0, level: 0 },
          { kind: "lavamanos", room: "Baño social", x: 2.9, y: 4.8, level: 0 },
          { kind: "ducha", room: "Baño social", x: 3.0, y: 7.3, level: 0 },
          { kind: "sanitario", room: "Baño P2", x: 2.9, y: 6.0, level: 1 },
          { kind: "lavamanos", room: "Baño P2", x: 2.9, y: 4.8, level: 1 },
          { kind: "ducha", room: "Baño P2", x: 3.0, y: 7.3, level: 1 },
        ] },
        electrical: { points: [
          { kind: "tablero", room: "Sala-comedor", x: 0.3, y: 0.4, level: 0 },
          { kind: "iluminacion", room: "Sala-comedor", x: 3.0, y: 2.0, level: 0 },
          { kind: "iluminacion", room: "Cocina", x: 1.1, y: 6.0, level: 0 },
          { kind: "iluminacion", room: "Baño social", x: 3.0, y: 6.0, level: 0 },
          { kind: "iluminacion", room: "Escalera", x: 4.9, y: 6.0, level: 0 },
          { kind: "iluminacion", room: "Alcoba 1", x: 1.9, y: 2.0, level: 1 },
          { kind: "iluminacion", room: "Estudio P2", x: 4.9, y: 2.0, level: 1 },
          { kind: "iluminacion", room: "Alcoba 2", x: 1.1, y: 6.0, level: 1 },
          { kind: "iluminacion", room: "Baño P2", x: 3.0, y: 6.0, level: 1 },
          { kind: "tomacorriente", room: "Sala-comedor", x: 5.6, y: 2.0, level: 0 },
          { kind: "tomacorriente", room: "Cocina", x: 0.4, y: 6.0, level: 0 },
          { kind: "tomacorriente", room: "Alcoba 1", x: 0.4, y: 2.0, level: 1 },
          { kind: "tomacorriente", room: "Alcoba 2", x: 0.4, y: 6.0, level: 1 },
        ] },
      }),
  },
  // ── SKILL 3: casas modernas en acero (lib/design/library-acero.ts) ──
  ...ACERO_LIBRARY,
];
