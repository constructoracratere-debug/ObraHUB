# Skill 0.0 — Freestyle Estructural con Propósito (Guadua · Timberframe · Steelframe)

**Fecha:** 2026-12-01  
**Estado:** Diseño aprobado — listo para plan de implementación  
**Ámbito:** ObraHub Construction OS (`lib/freestyle/*`, `app/api/freestyle/*`, UI en Diseño Arquitectónico)

---

## 1. Propósito

Permitir diseñar estructuras no convencionales y de forma libre mediante **prompt + imagen de referencia**, con precisión milimétrica, geometría construible y liviana (~40–120 KB IFC), enfocada en tipologías reales para Colombia/LATAM:

- **Umbrales y pórticos en V / trípode** (ej. *Umbral Tibabuyes 6×4 m*)
- **Paraderos y mobiliario urbano cubierto**
- **Kioskos y pabellones**
- **Graderías cubiertas y miradores**
- **Centros comunitarios y cubiertas con cerchas**

Sistemas soportados: **Guadua (NSR-10 G.12)**, **Timberframe (NSR-10 Título G)**, **Steelframe (NSR-10 Título F)** y **Mixto**.

---

## 2. Arquitectura (SSOT Determinístico)

**Regla de oro ObraHub:** *La IA piensa, los motores dibujan.*

```
Prompt + Imagen ref. ──► LLM (JSON FreestyleModel)
                              │
                              ▼
                  sanitizeFreestyle(model)  ◄── valida conectividad, apoyos z=0, uniones
                              │
         ┌────────────────────┼────────────────────┬────────────────────┐
         ▼                    ▼                    ▼                    ▼
  checkFreestyle()     freestyleToIfc()    freestyleTo2D()     freestyleTakeoff()
  (NSR-10 G.12/G/F)    (IFC4 liviano)     (DXF/SVG/PDF +      (ml, kg, pernos,
                        3D vivo 6 vistas   detalles uniones)   grout, dados m³)
```

---

## 3. Modelo de Datos (`lib/freestyle/schema.ts`)

```ts
export type FreestyleSystem = "guadua" | "timberframe" | "steelframe" | "mixto";
export type FreestyleTypology =
  | "umbral" | "paradero" | "kiosko" | "gradas"
  | "centro_comunitario" | "mirador" | "pergola" | "libre";

export type FreestyleNode = {
  id: string;
  x: number; y: number; z: number; // metros, origen local (0,0,0), z>=0
  role: "apoyo" | "nudo" | "cumbrera" | "alero" | "grada";
};

export type MemberProfile =
  | { kind: "guadua_hueca"; d: number; t: number }            // ej. d=0.11, t=0.015
  | { kind: "madera_rect"; w: number; h: number }             // ej. 0.10 x 0.20
  | { kind: "acero_i"; d: number; b: number; tw: number; tf: number }
  | { kind: "acero_tubo"; w: number; h: number; t: number };

export type FreestyleMember = {
  id: string;
  from: string; // node.id
  to: string;   // node.id
  role: "columna" | "viga" | "par" | "tirante" | "diagonal" | "correa" | "riostra" | "grada";
  material: "guadua" | "madera" | "acero";
  profile: MemberProfile;
};

export type JointType =
  | "guadua_base_dado" | "guadua_boca_pescado" | "guadua_pletina_nudo"
  | "timber_base_herraje" | "timber_pletina_pernos" | "timber_caja_espiga"
  | "steel_placa_base" | "steel_cartela_empernada" | "steel_soldada_rigida";

export type FreestyleJoint = {
  nodeId: string;
  type: JointType;
  bolts: number;
  boltDiameterMm: number;
  plateThicknessMm?: number;
  grout?: boolean;
};

export type FreestyleSurface = {
  id: string;
  kind: "cubierta" | "esterilla" | "panel" | "grada" | "placa_piso";
  corners: Array<[number, number, number]>; // polígono 3D (3 o 4 vértices)
  thickness: number;
  material: string;
};

export type FreestyleFooting = {
  nodeId: string;
  w: number; d: number; h: number; // dado de concreto
};

export type FreestyleModel = {
  version: 1;
  name: string;
  system: FreestyleSystem;
  typology: FreestyleTypology;
  description: string;
  nodes: FreestyleNode[];
  members: FreestyleMember[];
  joints: FreestyleJoint[];
  surfaces: FreestyleSurface[];
  footings: FreestyleFooting[];
};
```

### Reglas del Sanitizador (`sanitizeFreestyle`)
1. Descarta miembros con `from === to`, nodos inexistentes o longitud `< 0.05 m`.
2. Todo nodo `role === "apoyo"` se asienta en `z = 0` y recibe automáticamente un `footing` (dado) y una unión de base si faltaban.
3. Todo nodo donde concurren `≥ 2` miembros recibe automáticamente la unión del catálogo correspondiente al sistema si la IA no la especificó.

---

## 4. Catálogo Constructivo de Uniones (`lib/freestyle/joints.ts`)

| Sistema | Tipo de unión | Piezas generadas en IFC y Takeoff | Norma |
|---|---|---|---|
| **Guadua** | `guadua_base_dado` | Dado concreto + platina A36 + varilla roscada Ø1/2" + grout 1:3 (2 entrenudos) | NSR-10 G.12.7 |
| **Guadua** | `guadua_boca_pescado` | Perno pasante Ø1/2" + arandelas/tuercas + grout en canuto perforado | NSR-10 G.12.7 |
| **Guadua** | `guadua_pletina_nudo` | 2 pletinas A36 e=6mm + 2–4 pernos pasantes Ø1/2" + grout | NSR-10 G.12.7 |
| **Timberframe** | `timber_base_herraje` | Dado concreto + herraje U galvanizado (+5 cm libre de humedad) + 2 pernos | NSR-10 G.6 |
| **Timberframe** | `timber_pletina_pernos` | Pletina lateral/oculta + pernos pasantes con arandela | NSR-10 G.6 |
| **Timberframe** | `timber_caja_espiga` | Ensamble caja-espiga + pasador Ø16mm | NSR-10 G.6 |
| **Steelframe** | `steel_placa_base` | Dado concreto + placa base A36 e=12mm + 4 anclajes A325 Ø5/8" | NSR-10 F.2 |
| **Steelframe** | `steel_cartela_empernada` | Cartela (gusset plate) e=8mm + pernos A325 | NSR-10 F.2.10 |
| **Steelframe** | `steel_soldada_rigida` | Unión rígida soldada + rigidizadores | NSR-10 F.2.10 |

---

## 5. Pre-chequeo Estructural NSR-10 (`lib/freestyle/check.ts`)

- **Esbeltez por barra (`KL/r`):**
  - Guadua G.12: `λ ≤ 150` (compresión); `L/h ≤ 24` en vigas/correas.
  - Timberframe G: `KL/d ≤ 50`; `L/h ≤ 20`.
  - Steelframe F: `KL/r ≤ 200` (compresión) / `≤ 300` (tensión).
- **Chequeo de uniones:** verifica grout obligatorio en guadua perforada, número mínimo de pernos según cantidad de barras concurrentes, y dado de concreto en todo apoyo.
- **Resultado:** lista de hallazgos con estado `OK` / `REVISAR` / `CRÍTICO` y artículo NSR-10 citado.

---

## 6. Salidas (IFC4 · 2D · Takeoff)

1. **IFC4 (`lib/freestyle/ifc.ts`):**
   - `IfcFooting` (dados), `IfcColumn` / `IfcBeam` / `IfcMember` con perfiles reales (`IfcCircleHollowProfileDef`, `IfcRectangleProfileDef`, `IfcIShapeProfileDef`), `IfcPlate` (pletinas/cartelas), `IfcMechanicalFastener` (pernos), `IfcSlab` / `IfcCovering` (cubierta, esterilla, paneles, gradas).
   - Guardián determinístico (`scripts/test-freestyle.mjs`): 0 barras desconectadas, apoyos en `z=0`, IFC válido.
2. **2D + Detalles (`lib/freestyle/views.ts` → DXF/SVG):**
   - Proyección ortogonal automática del mismo `FreestyleModel`: **Planta**, **Elevación frontal**, **Elevación lateral** y **Lámina de detalles de uniones** (esquema acotado por tipo de unión usada + tabla de herrajes).
3. **Takeoff (`lib/freestyle/takeoff.ts`):**
   - Longitud total (ml) por perfil/material, concreto de dados (m³), acero en pletinas (kg), conteo exacto de pernos/arandelas/tuercas, litros de grout y área de cubierta/paneles (m²).

---

## 7. UX en ObraHub

- Selector en el encabezado de Diseño: **Skill 0.0 Freestyle** · **Skill 1 Título E** · **Skill 2 VIS 5–20 pisos**.
- En Skill 0.0:
  - Prompt libre + carga de **imagen de referencia** (opcional).
  - 5 plantillas rápidas con propósito (*Umbral en V 6×4 m*, *Paradero en guadua*, *Kiosko octogonal*, *Gradería cubierta*, *Centro comunitario con cerchas*).
  - Panel simultáneo **2D (Planta/Elevaciones/Detalles) + 3D IFC vivo (6 vistas)** + semáforo NSR-10 + botón de descarga IFC/DXF y paso a Presupuesto/Takeoff.
  - Iteración por chat (*"abre las columnas en V"*, *"cambia a steelframe"*, *"agrega 2 módulos más"*).
