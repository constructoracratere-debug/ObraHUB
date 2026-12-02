/**
 * ⚖️ VERIFICADOR NORMATIVO NSR-10 Título E — "constructor experto" determinístico.
 *
 * Es el PUENTE que antes no existía entre la norma y el modelo: cada regla es
 * una FUNCIÓN que inspecciona el IFC REAL (geometría web-ifc, en coordenadas de
 * mundo) y emite un veredicto ✓/✗ con el artículo citado. Corre dentro de
 * `npm run verify`: un modelo que viole la norma ROMPE el build.
 *
 * Los valores provienen del texto de la norma en kb/text/nsr10.txt
 * (Tabla E.2.2-1, E.2.2.4, E.4.3.2–4, E.4.4.2–4) — NO de memoria.
 */

export type NsrRuleId = "E.2.2.1" | "E.2.2.4" | "E.4.3.2" | "E.4.3.3" | "E.4.3.4" | "E.4.4.2";

export type NsrFinding = {
  rule: NsrRuleId;
  ok: boolean;
  /** Texto del requisito, citado de la norma. */
  requirement: string;
  /** Lo que se midió en el modelo. */
  measured: string;
  /** Elementos afectados (ids IFC) cuando falla. */
  offenders: string[];
};

export type NsrReport = {
  findings: NsrFinding[];
  failed: number;
  passed: number;
  ok: boolean;
};

/** Entidades web-ifc (ids estables del schema IFC4). */
export const IFC_TYPE = {
  COLUMN: 843113511,
  BEAM: 753842376,
  FOOTING: 900683007,
  WALL: 3512223829,
  REBAR: 979691226,
  SLAB: 1529196076,
} as const;

/** Caja de un elemento en coordenadas de mundo (Y-up, convención three). */
export type WorldBox = {
  id: number;
  type: number;
  name: string;
  min: [number, number, number];
  max: [number, number, number];
};

/** Tabla E.2.2-1 — mínimos de vigas de cimentación en mampostería. */
export const FDN_BEAM_MIN = {
  1: { width: 0.25, height: 0.20, longBars: 4, longDia: 3, stirrupDia: 2, stirrupSpacing: 0.20 },
  2: { width: 0.25, height: 0.30, longBars: 4, longDia: 4, stirrupDia: 2, stirrupSpacing: 0.20 },
} as const;

const sizeOf = (b: WorldBox): [number, number, number] => [b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]];
const isFdnBeam = (b: WorldBox) => b.type === IFC_TYPE.BEAM && /viga de cimentaci[oó]n/i.test(b.name);
const isColumn = (b: WorldBox) => b.type === IFC_TYPE.COLUMN && !/pedestal/i.test(b.name);

/**
 * Regla E.2.2.1 + Tabla E.2.2-1 — Vigas de cimentación: deben existir bajo los
 * muros estructurales formando anillos cerrados, con acero longitudinal
 * superior e inferior y estribos en toda su longitud; sección mínima según
 * número de pisos.
 */
function checkFoundationBeams(boxes: WorldBox[], levels: number): NsrFinding {
  const min = levels >= 2 ? FDN_BEAM_MIN[2] : FDN_BEAM_MIN[1];
  const beams = boxes.filter(isFdnBeam);
  const footings = boxes.filter((b) => b.type === IFC_TYPE.FOOTING);
  const requirement = `Vigas de cimentación con refuerzo longitudinal sup. e inf. y estribos en toda su longitud. Mínimo ${levels} piso(s) (Tabla E.2.2-1): ${min.width * 1000}×${min.height * 1000} mm, ${min.longBars} No.${min.longDia}, estribos No.${min.stirrupDia} a ${min.stirrupSpacing * 1000} mm.`;
  if (footings.length === 0) return { rule: "E.2.2.1", ok: true, requirement, measured: "Modelo sin cimentación (caja limpia) — regla no aplica.", offenders: [] };
  if (beams.length === 0) {
    return { rule: "E.2.2.1", ok: false, requirement, measured: `0 vigas de cimentación para ${footings.length} zapatas — las zapatas quedan sueltas, sin anillo de amarre inferior.`, offenders: footings.map((f) => `#${f.id}`) };
  }
  // Sección mínima: la dimensión menor del corte (ancho) y la vertical (alto).
  const thin = beams.filter((b) => {
    const [, h, d2] = sizeOf(b);
    const [w] = sizeOf(b);
    const sectionWidth = Math.min(w, d2);
    return sectionWidth < min.width - 0.005 || h < min.height - 0.005;
  });
  return {
    rule: "E.2.2.1",
    ok: thin.length === 0,
    requirement,
    measured: thin.length === 0 ? `${beams.length} vigas de cimentación, sección ≥ ${min.width * 1000}×${min.height * 1000} mm.` : `${thin.length} vigas con sección inferior al mínimo.`,
    offenders: thin.map((b) => `#${b.id} ${b.name}`),
  };
}

/**
 * Regla E.2.2.4 — Sobrecimientos: el nivel INFERIOR de las vigas de
 * cimentación debe estar a ≥ 500 mm bajo el nivel de acabado del primer piso.
 * (Aquí: fondo de viga ≤ −0.50 en el eje Y del modelo, cuyo 0 es el NPT.)
 */
function checkSobrecimiento(boxes: WorldBox[]): NsrFinding {
  const beams = boxes.filter(isFdnBeam);
  const requirement = "El nivel inferior de las vigas de cimentación debe estar a una profundidad mínima de 500 mm por debajo del nivel de acabado del primer piso.";
  if (beams.length === 0) return { rule: "E.2.2.4", ok: true, requirement, measured: "Sin vigas de cimentación en el modelo — regla no aplica.", offenders: [] };
  const shallow = beams.filter((b) => b.min[1] > -0.50 + 0.005);
  return {
    rule: "E.2.2.4",
    ok: shallow.length === 0,
    requirement,
    measured: shallow.length === 0
      ? `Fondo de viga más alto: ${Math.max(...beams.map((b) => b.min[1])).toFixed(2)} m (≥ −0.50 m).`
      : `${shallow.length} vigas con fondo por encima de −0.50 m.`,
    offenders: shallow.map((b) => `#${b.id} ${b.name}`),
  };
}

/** Regla E.4.3.2 — Área transversal de columnas de confinamiento ≥ 20 000 mm². */
function checkColumnSection(boxes: WorldBox[]): NsrFinding {
  const cols = boxes.filter(isColumn);
  const requirement = "La sección transversal de las columnas de amarre debe tener un área no inferior a 20 000 mm² (200 cm²).";
  if (cols.length === 0) return { rule: "E.4.3.2", ok: true, requirement, measured: "Sin columnas de confinamiento — regla no aplica.", offenders: [] };
  const bad = cols.filter((b) => {
    const [sx, , sz] = sizeOf(b);
    return sx * sz < 0.02 - 1e-6;
  });
  return {
    rule: "E.4.3.2",
    ok: bad.length === 0,
    requirement,
    measured: bad.length === 0 ? `${cols.length}/${cols.length} columnas con área ≥ 200 cm².` : `${bad.length} columnas con área < 200 cm².`,
    offenders: bad.map((b) => `#${b.id} ${b.name}`),
  };
}

/**
 * Regla E.4.3.3 — Ubicación: separación máxima entre columnas de confinamiento
 * = min(35·t, 1.5·h, 4.0 m). Aquí se usa el límite absoluto 4.0 m entre
 * columnas colineales sobre un mismo eje (t y h dependen del muro).
 */
function checkColumnSpacing(boxes: WorldBox[]): NsrFinding {
  const cols = boxes.filter(isColumn);
  const requirement = "Columnas de amarre a distancias no mayores de 35 veces el espesor del muro, 1.5 veces la distancia vertical entre confinamientos horizontales, ni 4.0 m.";
  if (cols.length < 2) return { rule: "E.4.3.3", ok: true, requirement, measured: "Menos de 2 columnas — regla no aplica.", offenders: [] };
  // Proyección en planta: agrupar por X y por Z (columnas alineadas).
  const pts = cols.map((c) => ({ id: c.id, name: c.name, x: (c.min[0] + c.max[0]) / 2, z: (c.min[2] + c.max[2]) / 2 }));
  const near = (a: number, b: number) => Math.abs(a - b) < 0.05;
  const gaps: string[] = [];
  for (const axis of ["x", "z"] as const) {
    const lines = new Map<number, typeof pts>();
    for (const p of pts) {
      const other = axis === "x" ? p.z : p.x;
      const key = [...lines.keys()].find((k) => near(k, other));
      if (key != null) lines.get(key)!.push(p);
      else lines.set(other, [p]);
    }
    for (const line of lines.values()) {
      const sorted = [...line].sort((a, b) => (axis === "x" ? a.x - b.x : a.z - b.z));
      for (let i = 1; i < sorted.length; i++) {
        const d = axis === "x" ? sorted[i].x - sorted[i - 1].x : sorted[i].z - sorted[i - 1].z;
        if (d > 4.0 + 0.05) gaps.push(`eje ${axis.toUpperCase()}: ${sorted[i - 1].name} ↔ ${sorted[i].name} = ${d.toFixed(2)} m`);
      }
    }
  }
  return {
    rule: "E.4.3.3",
    ok: gaps.length === 0,
    requirement,
    measured: gaps.length === 0 ? "Todas las luces entre columnas ≤ 4.0 m." : `${gaps.length} luces > 4.0 m.`,
    offenders: gaps,
  };
}

/** Regla E.4.3.4 — Refuerzo mínimo: 4 barras No.3 + estribos No.2 @100/200. */
function checkColumnRebar(boxes: WorldBox[], levels: number): NsrFinding {
  const requirement = `Refuerzo mínimo de columnas de confinamiento: 4 barras No. 3 (Ø3/8"), estribos No. 2 (Ø1/4") con ganchos a 135°, a 100 mm en extremos y 200 mm en el centro.`;
  const cols = boxes.filter(isColumn);
  if (cols.length === 0) return { rule: "E.4.3.4", ok: true, requirement, measured: "Sin columnas — regla no aplica.", offenders: [] };
  // Cada columna debe tener ≥ 4 barras verticales cuyo XY caiga dentro de su huella.
  const rebars = boxes.filter((b) => b.type === IFC_TYPE.REBAR && /vert col/i.test(b.name));
  const lacking: string[] = [];
  for (const c of cols) {
    const n = rebars.filter((r) => {
      const rx = (r.min[0] + r.max[0]) / 2, rz = (r.min[2] + r.max[2]) / 2;
      return rx >= c.min[0] - 0.05 && rx <= c.max[0] + 0.05 && rz >= c.min[2] - 0.05 && rz <= c.max[2] + 0.05 && r.max[1] > c.min[1] && r.min[1] < c.max[1];
    }).length;
    if (n < 4) lacking.push(`#${c.id} ${c.name}: ${n}/4 barras verticales`);
  }
  return {
    rule: "E.4.3.4",
    ok: lacking.length === 0,
    requirement,
    measured: lacking.length === 0 ? `${cols.length}/${cols.length} columnas con ≥ 4 barras verticales (${levels} nivel(es)).` : `${lacking.length} columnas con refuerzo vertical insuficiente.`,
    offenders: lacking,
  };
}

/** Regla E.4.4.2 — Vigas de amarre: ancho = espesor del muro, área ≥ 20 000 mm². */
function checkTieBeamSection(boxes: WorldBox[]): NsrFinding {
  const beams = boxes.filter((b) => b.type === IFC_TYPE.BEAM && /viga de amarre|cadena/i.test(b.name));
  const requirement = "El ancho mínimo de las vigas de amarre debe ser igual al espesor del muro, con un área transversal mínima de 20 000 mm².";
  if (beams.length === 0) return { rule: "E.4.4.2", ok: true, requirement, measured: "Sin vigas de amarre explícitas — regla no aplica.", offenders: [] };
  const bad = beams.filter((b) => {
    const [sx, h, sz] = sizeOf(b);
    return Math.min(sx, sz) * h < 0.02 - 1e-6;
  });
  return {
    rule: "E.4.4.2",
    ok: bad.length === 0,
    requirement,
    measured: bad.length === 0 ? `${beams.length}/${beams.length} vigas de amarre con área ≥ 200 cm².` : `${bad.length} vigas de amarre con área < 200 cm².`,
    offenders: bad.map((b) => `#${b.id} ${b.name}`),
  };
}

/** Ejecuta todas las reglas sobre el modelo y devuelve el informe. */
export function checkNsr10TituloE(boxes: WorldBox[], levels: number): NsrReport {
  const findings: NsrFinding[] = [
    checkFoundationBeams(boxes, levels),
    checkSobrecimiento(boxes),
    checkColumnSection(boxes),
    checkColumnSpacing(boxes),
    checkColumnRebar(boxes, levels),
    checkTieBeamSection(boxes),
  ];
  const failed = findings.filter((f) => !f.ok).length;
  return { findings, failed, passed: findings.length - failed, ok: failed === 0 };
}
