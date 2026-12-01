/**
 * 📕 Base de Conocimiento Técnico Verificada — Mampostería Confinada (NSR-10 Título E).
 *
 * Extraída y verificada contra `kb/text/nsr10.txt` para que las entregas de
 * Skill 1 (casa 1–2 pisos) y Skill 2 (conjuntos en masa ≤ 1,900 m² sin STI)
 * sean técnicamente indisputables ante Curaduría Urbana.
 */

export type TitleERule = {
  section: string;
  topic: string;
  requirement: string;
  curaduriaCheck: string;
};

export const NSR10_TITULO_E_RULES: TitleERule[] = [
  {
    section: "NSR-10 E.2.2.1",
    topic: "Vigas de cimentación (amarre inferior)",
    requirement: "Las vigas de cimentación deben conformar anillos cerrados bajo todos los muros estructurales, con refuerzo longitudinal superior e inferior y estribos de confinamiento en toda su longitud.",
    curaduriaCheck: "Plano S-01 muestra malla cerrada de vigas de cimentación + zapatas + recubrimiento 7.5 cm contra suelo.",
  },
  {
    section: "NSR-10 E.3.5",
    topic: "Espesor de muros y mortero de pega",
    requirement: "Muros estructurales de mampostería confinada de 1 y 2 pisos con espesor mínimo normativo (≥ 110 mm / bloque H-10 o 120–150 mm según zona sísmica). No se admite mortero tipo N — usar mortero tipo M o S (1:3 a 1:4).",
    curaduriaCheck: "Especificación de unidad de mampostería (NTC 4205 / NTC 4026) y mortero tipo S/M en notas generales S-00.",
  },
  {
    section: "NSR-10 E.3.6.6",
    topic: "Distribución simétrica y continuidad de muros",
    requirement: "Los muros estructurales deben distribuirse de forma simétrica en ambas direcciones ortogonales y mantener continuidad vertical del segundo piso al primero hasta la cimentación.",
    curaduriaCheck: "Verificación de longitud mínima de muros en X y Y + continuidad vertical N2→N1.",
  },
  {
    section: "NSR-10 E.4.3.2",
    topic: "Columnas de confinamiento — dimensiones",
    requirement: "Área transversal mínima de 20,000 mm² (200 cm²), con espesor igual al del muro que confinan (ej. 15×15 cm o 15×20 cm).",
    curaduriaCheck: "Cuadro de columnas en S-04 con sección ≥ 200 cm² y vaciado posterior al levante de muros.",
  },
  {
    section: "NSR-10 E.4.3.3",
    topic: "Columnas de confinamiento — ubicación",
    requirement: "Colocar columnas en extremos de muros estructurales, en intersecciones con otros muros estructurales y a distancias intermedias no mayores a 35 veces el espesor del muro, 1.5 veces la distancia vertical entre elementos horizontales de confinamiento, ni 4.0 m.",
    curaduriaCheck: "Planta estructural con columnas en todas las intersecciones y luces libres ≤ 4.0 m.",
  },
  {
    section: "NSR-10 E.4.3.4",
    topic: "Columnas de confinamiento — refuerzo mínimo",
    requirement: "Mínimo 4 barras #3 (Ø3/8\") longitudinales (fy = 420 MPa, NTC 2289) con estribos cerrados #2 (Ø1/4\") con ganchos a 135°, espaciados cada 100 mm en los primeros 600 mm adyacentes a las vigas y cada 200 mm en la zona central.",
    curaduriaCheck: "Despiece de columna en S-04 detallando 4#3 + estribos #2 @0.10 / @0.20 + ganchos 135°.",
  },
  {
    section: "NSR-10 E.4.4.2 – E.4.4.4",
    topic: "Vigas de amarre (corona) — dimensiones y refuerzo",
    requirement: "Ancho igual al espesor del muro, área mínima 20,000 mm² (200 cm²), formando anillos cerrados en plano horizontal en cada nivel. Refuerzo mínimo 4 barras #3 (Ø3/8\") con estribos #2 @ 100 mm en extremos y @ 200 mm en centro.",
    curaduriaCheck: "Anillo continuo de vigas de amarre en S-02/S-03 + ganchos de anclaje en encuentros de esquina y en T.",
  },
  {
    section: "NSR-10 E.5 / E.6",
    topic: "Losas de entrepiso y cubierta",
    requirement: "Diafragma rígido/semirrígido debidamente anclado a las vigas de amarre. Cubierta liviana cerchada anclada a la viga corona sin empujes laterales no confinados.",
    curaduriaCheck: "Detalle de anclaje de cubierta/losa a viga de amarre y ausencia de dinteles/dientes innecesarios.",
  },
  {
    section: "NSR-10 K.3.8.3",
    topic: "Escaleras con descanso obligatorio",
    requirement: "Toda escalera de entrepiso debe contar con contrahuella ≤ 0.18 m, huella ≥ 0.28 m y descanso intermedio lógico con ancho mínimo igual al del tramo, vaciado monolítico con armadura continua.",
    curaduriaCheck: "Tramo 1 + Descanso intermedio (IFCSLAB .LANDING.) + Tramo 2 en cortes 2D y modelo 3D IFC.",
  },
];

export const MATERIAL_SPECS_TITULO_E = {
  concreto: "f'c = 21 MPa (3000 PSI) a 28 días, asentamiento 4\"–5\", vibrado mecánico en columnas y vigas.",
  aceroLongitudinal: "Barras corrugadas fy = 420 MPa (60,000 PSI) NTC 2289 — Ø3/8\" (#3) y Ø1/2\" (#4).",
  aceroTransversal: "Estribos/flejes cerrados Ø1/4\" (#2) con gancho sísmico a 135° y extensión ≥ 6 db.",
  mamposteria: "Ladrillo de arcilla perforación horizontal H-10 o bloque estructural de concreto (NTC 4205 / NTC 4026), humedecido antes de pegar.",
  morteroPega: "Mortero cemento-arena tipo S o M (1:3 a 1:4) — prohibido tipo N (NSR-10 E.3.5). Junta 10–12 mm.",
  amarreMuroColumna: "Vaciar columnas DESPUÉS de levantar muros dejando endientado (traba) o conectores #2 @ 2 hiladas (DAL).",
  vanosSinDientes: "Diseñar alturas libres espaciosas (2.70–2.80 m) llevando vanos limpios hasta viga de amarre para evitar dinteles y dientes innecesarios.",
} as const;

export const CURADURIA_CHECKLIST_TITULO_E = [
  "Formulario Único Nacional (FUN) + Certificado de Tradición y Libertad + Paz y salvo predial",
  "Memoria estructural NSR-10 Título E (verificación de longitud mínima de muros, confinamiento y cimentación)",
  "Planos arquitectónicos completos (A-00 a A-07): plantas, cortes por escalera, fachadas, cubierta, cuadro de áreas",
  "Planos estructurales completos (S-00 a S-05): cimentación, entrepiso, cubierta, despieces de columnas/vigas y detalles de amarre",
  "Planos de instalaciones (I-01 Eléctrico RETIE · I-02 Hidrosanitario RAS)",
  "Verificación de área total < 2,000 m² para exención de Supervisión Técnica Independiente (Ley 1796)",
] as const;

/** Bloque compacto inyectable en prompts de agentes Skill 1 y Skill 2. */
export function tituloESummaryForPrompt(): string {
  return [
    "REGLAS OBLIGATORIAS NSR-10 TÍTULO E (MAMPOSTERÍA CONFINADA):",
    ...NSR10_TITULO_E_RULES.map((r) => `- ${r.section} (${r.topic}): ${r.requirement}`),
    `- Proceso natural: Excavación → Zapatas → Vigas cimentación → Arranque columnas → Placa piso → Levantar muros (sin dinteles/dientes innecesarios, altura libre >= 2.70m) → Fundir columnas → Vigas de amarre → Entrepiso/Cubierta.`,
  ].join("\n");
}
