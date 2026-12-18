/**
 * Pruebas de UNIDADES Y CANTIDADES (sin IA): respuestas basura → lo que publica el código.
 *   npx tsx scripts/test-units.mts
 */
import assert from "node:assert/strict";
import { convertUnit, inferItemUnit, normalizeUnit, packSize } from "../lib/units";
import { sanitizeCounts } from "../lib/blueprint/quantities";
import { recalcTotals, sanitizeApuBudget, type APUBudget } from "../lib/budget";
import { fixLineQuantity, unitCostAlert } from "../lib/budget-guards";
import type { PriceItem } from "../lib/prices";
import type { SheetReading } from "../lib/blueprint/reader";

let n = 0;
const ok = (name: string, fn: () => void) => { fn(); n++; console.log(`  ✓ ${name}`); };

// ── Base de precios de prueba (mismos códigos y empaques que la real) ──
const P = (code: string, name: string, unit: string, priceCop: number, category: "material" | "labor" = "material"): PriceItem =>
  ({ id: code, country: "colombia", category, code, name, unit, priceCop, source: "test", updatedAt: null }) as unknown as PriceItem;
const prices: PriceItem[] = [
  P("LAB-005", "Albañil / constructor de muros", "día", 90000, "labor"), P("LAB-015", "Ayudante de albañil", "día", 60000, "labor"),
  P("MAT-001", "Cemento gris structural (bulto 50kg)", "bulto", 32500),
  P("MAT-003", "Mortero premezclado (bulto 50kg)", "bulto", 38000),
  P("MAT-004", "Arena triturada limpia", "m³", 65000), P("MAT-006", "Gravilla de río ½\"", "m³", 72000),
  P("MAT-008", "Acero de refuerzo ASTM A615 Gr.60 (varilla)", "kg", 4900),
  P("MAT-010", "Alambre negro recocido cal. 18", "kg", 9500),
  P("MAT-011", "Ladrillo tolete hueco", "unidad", 950),
  P("MAT-013", "Bloque de arcilla 10x20x40 cm", "unidad", 1950),
  P("MAT-041", "Caja de paso PVC cuadrada con tapa", "unidad", 6500),
  P("MAT-015", "Pintura vinílica interior blanco (galón)", "galón", 48000),
  P("MAT-018", "Masilla para pared (bulto 25kg)", "bulto", 55000),
  P("MAT-020", "Baldosa cerámica 60x60 cm", "m²", 42000),
  P("MAT-022", "Adhesivo cerámico Sika (bulto 25kg)", "bulto", 62000),
  P("MAT-023", "Boquilla / lechada cementicia (bulto 5kg)", "bulto", 28000),
  P("MAT-026", "Lámina de fibrocemento (2.44x1.10m)", "lamina", 58000),
  P("MAT-028", "Plywood / tablero contrachapado (lámina 1.22x2.44m)", "lamina", 89000),
  P("MAT-030", "Tubo PVC hidráulico ½\" (6m)", "tubo", 22000),
  P("MAT-031", "Tubo PVC sanitario 4\" (6m)", "tubo", 85000),
  P("MAT-032", "Cable THW cal. 12 AWG (m)", "m", 3800),
  P("MAT-051", "Cable THW cal. 14 AWG (m)", "m", 2800),
  P("MAT-039", "Tubo PVC conduit rígido ½\" (6m)", "tubo", 18000),
  P("MAT-042", "Caja de conexión PVC octogonal", "unidad", 5500),
  P("MAT-046", "Cinta aislante negra (rollo 20m)", "rollo", 3500),
  P("MAT-056", "Portalámpara rosca E27 bakelita", "unidad", 8500),
  P("MAT-060", "Tornillo para madera 1\" caja 100 und", "caja", 14000),
  P("MAT-074", "Imprimación / sellador para pared (galón)", "galón", 52000),
  P("MAT-075", "Aditivo plastificante para concreto (litro)", "litro", 12000),
];
const price = (code: string) => prices.find((p) => p.code === code)!;

const lectura = (patch: Partial<SheetReading> = {}): SheetReading => ({
  tipo: "planta arquitectonica", titulo: "A-01", escala: "1:50", legible: 95, tablas: [], simbolos: [], cotas: [],
  areas: [], muros: [], vanos: [], alturaLibreM: null, notas: [], partesIlegibles: [], ...patch,
});
const mat = (codigo: string, cantidad: number, unidad: string) => ({ codigo, cantidad, unidad });

console.log("\nUNIDADES · normalización");
ok("m2 / M² / metros cuadrados → m²", () => {
  for (const u of ["m2", "M²", "M2", "metros cuadrados", "m^2", "metro cuadrado", " m2 "]) assert.equal(normalizeUnit(u), "m²", u);
});
ok("m3 / m³ / metros cúbicos → m³", () => { for (const u of ["m3", "m³", "metros cubicos", "metro cúbico"]) assert.equal(normalizeUnit(u), "m³", u); });
ok("unidad / und / pza / unidades → und", () => { for (const u of ["unidad", "und", "UND", "pza", "unidades", "Ud"]) assert.equal(normalizeUnit(u), "und", u); });
ok("ml / m.l / metro lineal → ml ; mtro / metros → m", () => {
  assert.equal(normalizeUnit("m.l"), "ml"); assert.equal(normalizeUnit("metro lineal"), "ml"); assert.equal(normalizeUnit("ml"), "ml");
  assert.equal(normalizeUnit("mtro"), "m"); assert.equal(normalizeUnit("metros"), "m"); assert.equal(normalizeUnit("m"), "m");
});
ok("gal / galón / galones → galón ; l / litros → litro ; kg / kilos → kg ; bultos → bulto ; láminas → lamina", () => {
  assert.equal(normalizeUnit("gal"), "galón"); assert.equal(normalizeUnit("GALON"), "galón"); assert.equal(normalizeUnit("galones"), "galón");
  assert.equal(normalizeUnit("l"), "litro"); assert.equal(normalizeUnit("litros"), "litro");
  assert.equal(normalizeUnit("kilos"), "kg"); assert.equal(normalizeUnit("bultos"), "bulto"); assert.equal(normalizeUnit("láminas"), "lamina");
});
ok("m y ml NO se confunden con m²", () => { assert.notEqual(normalizeUnit("m"), "m²"); assert.notEqual(normalizeUnit("ml"), "m²"); assert.equal(normalizeUnit(""), "und"); });

console.log("\nUNIDADES · empaques (lo que dice el nombre del ítem)");
ok("bulto 50kg / 25kg / 5kg", () => { assert.equal(packSize("Cemento gris structural (bulto 50kg)")?.size, 50); assert.equal(packSize("Masilla para pared (bulto 25kg)")?.size, 25); assert.equal(packSize("Boquilla (bulto 5kg)")?.size, 5); });
ok("tubo (6m) → 6 m ; lámina 1.22x2.44 → 2.97 m² ; 2.44x1.10 → 2.68 m²", () => {
  assert.equal(packSize(price("MAT-030").name)?.size, 6); assert.ok(Math.abs(packSize(price("MAT-028").name)!.size - 2.9768) < 1e-6); assert.ok(Math.abs(packSize(price("MAT-026").name)!.size - 2.684) < 1e-6);
});
ok("caja 100 und → 100 ; rollo 20m → 20 m", () => { assert.equal(packSize(price("MAT-060").name)?.size, 100); assert.equal(packSize(price("MAT-046").name)?.size, 20); });

console.log("\nUNIDADES · conversión");
ok("672 kg de mortero → 13.44 bultos (no 672)", () => assert.equal(convertUnit(672, "kg", "bulto", price("MAT-003").name), 13.44));
ok("90 m de conduit → 15 tubos ; 18 m → 3 tubos", () => { assert.equal(convertUnit(90, "m", "tubo", price("MAT-039").name), 15); assert.equal(convertUnit(18, "m", "tubo", price("MAT-039").name), 3); });
ok("5.94 m² de plywood → ~2 láminas ; 300 tornillos → 3 cajas ; 40 m de cinta → 2 rollos", () => {
  assert.ok(Math.abs(convertUnit(5.94, "m²", "lamina", price("MAT-028").name)! - 1.995) < 0.01);
  assert.equal(convertUnit(300, "und", "caja", price("MAT-060").name), 3);
  assert.equal(convertUnit(40, "m", "rollo", price("MAT-046").name), 2);
});
ok("3.785 litros → 1 galón ; 1 galón → 3.785 L ; m ↔ ml", () => { assert.ok(Math.abs(convertUnit(3.785, "litro", "galón", "")! - 1) < 1e-9); assert.ok(Math.abs(convertUnit(1, "galón", "litro", "")! - 3.785) < 1e-9); assert.equal(convertUnit(5, "ml", "m", ""), 5); });
ok("2 bultos de cemento → 100 kg (empaque → contenido)", () => assert.equal(convertUnit(2, "bulto", "kg", price("MAT-001").name), 100));
ok("kg → m, m² → und, m → m², m³ → m² NO se convierten (null, nunca inventa)", () => { assert.equal(convertUnit(100, "kg", "m", ""), null); assert.equal(convertUnit(40, "m²", "und", "Pintura"), null); assert.equal(convertUnit(1, "m", "m²", ""), null); assert.equal(convertUnit(1, "m³", "m²", ""), null); });

console.log("\nUNIDADES · inferir la unidad de una partida");
ok("unidad declarada válida se respeta (m2 → m², M3 → m³)", () => { assert.equal(inferItemUnit("m2", "pintar", 40), "m²"); assert.equal(inferItemUnit("M3", "x", 5), "m³"); assert.equal(inferItemUnit("ml", "zócalo", 30), "ml"); });
ok("'und' pero el texto dice '40 m2' y la cantidad es 40 → m²", () => { assert.equal(inferItemUnit("und", "Pintar 40 m2 de muro exterior", 40), "m²"); assert.equal(inferItemUnit("unidad", "Enchape de 55,32 m² en pisos", 55.32), "m²"); });
ok("'und' con 'Excavación de 12 m3' → m³ ; 'Tubería de 86 ml' → ml ; 'Acero 336 kg' → kg", () => {
  assert.equal(inferItemUnit("und", "Excavación de 12 m3", 12), "m³"); assert.equal(inferItemUnit("und", "Tubería de 86 ml", 86), "ml"); assert.equal(inferItemUnit("und", "Acero de refuerzo 336 kg", 336), "kg");
});
ok("una cifra del texto que NO es la cantidad no cambia la unidad (6 puntos, cable cal. 12)", () => assert.equal(inferItemUnit("und", "Puntos de iluminación con cable 12 AWG", 6), "und"));
ok("sin dato → und ; global se conserva", () => { assert.equal(inferItemUnit("", "instalación", 1), "und"); assert.equal(inferItemUnit("global", "obra completa", 1), "global"); });

console.log("\nLECTOR · unidades de partidas y materiales");
const run = (conteo: any[], lecturas: SheetReading[] = []) => sanitizeCounts(conteo, { prices, lecturas });
const itemDe = (c: ReturnType<typeof run>, item: string) => c.conteo.find((x) => x.item === item)!;
const matDe = (c: ReturnType<typeof run>, item: string, code: string) => itemDe(c, item).materiales.find((m) => m.codigo === code)!;

ok("partida en 'm2' sale como m² y el galón como 'galón' (unidad de la base)", () => {
  const c = run([{ item: "Pintura de paredes", cantidad: 40, unidad: "m2", dias: 1.3, materiales: [mat("MAT-015", 3, "gal")] }]);
  assert.equal(c.conteo[0].unidad, "m²"); assert.equal(c.conteo[0].materiales[0].unidad, "galón");
});
ok("MORTERO: la IA pone 658 'bulto' para 82 m² de muro → 13.12 bultos (8 kg/m² ÷ 50 kg)", () => {
  const m = matDe(run([{ item: "Muros perimetrales", cantidad: 82, unidad: "m2", dias: 8, materiales: [mat("MAT-003", 658, "bulto")] }]), "Muros perimetrales", "MAT-003");
  assert.equal(m.cantidad, 13.12); assert.equal(m.ajustado, true);
});
ok("MORTERO: la IA lo manda en kg (672 kg) → 13.44 bultos, sin marcar", () => {
  const m = matDe(run([{ item: "Muros perimetrales", cantidad: 84, unidad: "m²", dias: 8, materiales: [mat("MAT-003", 672, "kg")] }]), "Muros perimetrales", "MAT-003");
  assert.equal(m.cantidad, 13.44); assert.equal(m.ajustado, undefined);
});
ok("MORTERO: la IA lo divide entre 5 (134 bultos) → vuelve a 13.44", () => {
  assert.equal(matDe(run([{ item: "Muros perimetrales", cantidad: 84, unidad: "m²", dias: 8, materiales: [mat("MAT-003", 134.448, "bulto")] }]), "Muros perimetrales", "MAT-003").cantidad, 13.44);
});
ok("PAÑETE con mortero premezclado: 24 kg/m² → 84 m² = 40.32 bultos; la IA mandó 20 y 65 (fuera de banda) y se corrigen", () => {
  const r = (q: number) => matDe(run([{ item: "Pañete de muros", cantidad: 84, unidad: "m²", dias: 6, materiales: [mat("MAT-003", q, "bulto")] }]), "Pañete de muros", "MAT-003");
  assert.equal(r(20).cantidad, 40.32); assert.equal(r(65).cantidad, 40.32);
  assert.equal(r(45).cantidad, 45); // en banda: se respeta
});
ok("PAÑETE con cemento y arena: 93 m² → 8 bultos de cemento y 1.12 m³ de arena, no 37 bultos y 7.4 m³", () => {
  const c = run([{ item: "Pañete de muros", cantidad: 92.65, unidad: "m²", dias: 6, materiales: [mat("MAT-001", 37.06, "bulto"), mat("MAT-004", 7.41, "m³")] }]);
  assert.equal(matDe(c, "Pañete de muros", "MAT-001").cantidad, 7.97);
  assert.equal(matDe(c, "Pañete de muros", "MAT-004").cantidad, 1.11);
});
ok("PINTURA: dos manos = 15 m²/galón → 40 m² = 2.67 galones (la IA puso 9)", () => {
  const m = matDe(run([{ item: "Pintura vinílica en paredes", cantidad: 40, unidad: "m²", dias: 1.3, materiales: [mat("MAT-015", 9, "galón")] }]), "Pintura vinílica en paredes", "MAT-015");
  assert.equal(m.cantidad, 2.67); assert.equal(m.ajustado, true);
});
ok("ENCHAPE: 50 m² → 54 m² de baldosa, 10 bultos de adhesivo (5 kg/m²), 5 de boquilla", () => {
  const c = run([{ item: "Enchape de piso en cerámica", cantidad: 50, unidad: "m2", dias: 4, materiales: [mat("MAT-020", 54, "m²"), mat("MAT-022", 10, "bulto"), mat("MAT-023", 5, "bulto")] }]);
  assert.equal(matDe(c, "Enchape de piso en cerámica", "MAT-020").cantidad, 54);
  assert.equal(matDe(c, "Enchape de piso en cerámica", "MAT-022").cantidad, 10);
  assert.equal(matDe(c, "Enchape de piso en cerámica", "MAT-023").cantidad, 5);
});
ok("ENCHAPE: si la IA manda el adhesivo en kg (250 kg) → 10 bultos de 25 kg", () => {
  assert.equal(matDe(run([{ item: "Enchape de piso en cerámica", cantidad: 50, unidad: "m²", dias: 4, materiales: [mat("MAT-022", 250, "kg")] }]), "Enchape de piso en cerámica", "MAT-022").cantidad, 10);
});
ok("LADRILLO: 82 m² de muro → 1.076,25 unidades aunque la IA no lo mande (obligatorio)", () => {
  const c = run([{ item: "Muros perimetrales", cantidad: 82, unidad: "m²", dias: 8, materiales: [mat("MAT-003", 13, "bulto")] }]);
  assert.equal(matDe(c, "Muros perimetrales", "MAT-011").cantidad, 1076.25); assert.equal(matDe(c, "Muros perimetrales", "MAT-011").unidad, "unidad");
});
ok("ELÉCTRICO: 6 puntos de luz → 3 tubos de conduit (18 m), 90 m de cable (la IA los mandó y está en banda), 6 cajas, 6 portalamparas", () => {
  const c = run([{ item: "Puntos de iluminación", cantidad: 6, unidad: "und", dias: 0.9, materiales: [mat("MAT-032", 90, "m"), mat("MAT-039", 15.75, "tubo")] }]);
  assert.equal(matDe(c, "Puntos de iluminación", "MAT-039").cantidad, 3);
  assert.equal(matDe(c, "Puntos de iluminación", "MAT-032").cantidad, 90);
  assert.equal(matDe(c, "Puntos de iluminación", "MAT-041").cantidad, 6);
});
ok("ELÉCTRICO: conduit en metros (94 m) → se convierte y se corrige a 3 tubos", () => {
  const m = matDe(run([{ item: "Puntos de iluminación", cantidad: 6, unidad: "und", dias: 0.9, materiales: [mat("MAT-039", 94, "m")] }]), "Puntos de iluminación", "MAT-039");
  assert.equal(m.cantidad, 3); assert.equal(m.unidad, "tubo");
});
ok("TOMAS: 4 tomas → 120 m de cable cal. 14 (30 m/punto), 2 tubos de conduit, 4 cajas", () => {
  const c = run([{ item: "Tomacorrientes", cantidad: 4, unidad: "und", dias: 0.6 }]);
  assert.equal(matDe(c, "Tomacorrientes", "MAT-051").cantidad, 120);
  assert.equal(matDe(c, "Tomacorrientes", "MAT-039").cantidad, 2);
  assert.equal(matDe(c, "Tomacorrientes", "MAT-041").cantidad, 4);
});
ok("HIERRO: 336 kg de varilla → 1:1 en kg ; alambre 12 kg/tonelada → 4.03 kg (obligatorio)", () => {
  const c = run([{ item: "Varillas para vigas", cantidad: 336, unidad: "kg", dias: 1.7, materiales: [mat("MAT-008", 336, "kg")] }]);
  assert.equal(matDe(c, "Varillas para vigas", "MAT-008").cantidad, 336);
  assert.equal(matDe(c, "Varillas para vigas", "MAT-010").cantidad, 4.03);
});
ok("HIERRO: varillas en 'm' (420 m) junto al ítem que se vende por kg NO se convierte: queda marcado para revisar", () => {
  const c = run([{ item: "Varillas para columnas", cantidad: 139, unidad: "kg", dias: 1, materiales: [mat("MAT-008", 420, "m")] }]);
  assert.ok(c.advertencias.some((a) => /unidad distinta/.test(a)));
});
ok("un ESTUCO de 90 m² NO recibe ladrillo ni mortero de muro", () => {
  const x = itemDe(run([{ item: "Estuco en paredes", cantidad: 90, unidad: "m²", dias: 3.6 }]), "Estuco en paredes");
  assert.equal(x.materiales.some((m) => ["MAT-011", "MAT-013", "MAT-003"].includes(m.codigo ?? "")), false);
});
ok("si la IA eligió BLOQUE para el muro no se agrega ladrillo", () => {
  const x = itemDe(run([{ item: "Muros en bloque", cantidad: 78, unidad: "m²", dias: 7, materiales: [mat("MAT-013", 1000, "unidad"), mat("MAT-003", 12.5, "bulto")] }]), "Muros en bloque");
  assert.equal(x.materiales.some((m) => m.codigo === "MAT-011"), false);
  assert.equal(x.materiales.find((m) => m.codigo === "MAT-013")!.cantidad, 1000); // 1000 frente a 1023,75 esta en banda
});
ok("un PUNTO ELÉCTRICO no recibe tubería de agua", () => {
  const x = itemDe(run([{ item: "Puntos de iluminación", cantidad: 6, unidad: "und", dias: 0.9 }]), "Puntos de iluminación");
  assert.equal(x.materiales.some((m) => ["MAT-030", "MAT-031"].includes(m.codigo ?? "")), false);
});
ok("las TOMAS que ya traen caja de paso no reciben otra caja", () => {
  const x = itemDe(run([{ item: "Tomacorrientes", cantidad: 4, unidad: "und", dias: 0.6, materiales: [mat("MAT-041", 4, "unidad"), mat("MAT-034", 4, "unidad")] }]), "Tomacorrientes");
  assert.equal(x.materiales.filter((m) => ["MAT-041", "MAT-042"].includes(m.codigo ?? "")).length, 1);
});
ok("el cemento/arena del CONCRETO se exige solo si la partida es concreto (una excavación en m³ no)", () => {
  assert.equal(itemDe(run([{ item: "Excavación manual", cantidad: 12, unidad: "m³", dias: 1.5 }]), "Excavación manual").materiales.length, 0);
});
ok("CONCRETO: 10 m³ vaciados → 70 bultos de cemento, 5.5 m³ de arena, 7.5 m³ de gravilla", () => {
  const c = run([{ item: "Concreto 3000 psi vaciado en zapatas", cantidad: 10, unidad: "m3", dias: 1.5 }]);
  assert.equal(itemDe(c, "Concreto 3000 psi vaciado en zapatas").unidad, "m³");
  assert.equal(matDe(c, "Concreto 3000 psi vaciado en zapatas", "MAT-001").cantidad, 70);
  assert.equal(matDe(c, "Concreto 3000 psi vaciado en zapatas", "MAT-004").cantidad, 5.5);
  assert.equal(matDe(c, "Concreto 3000 psi vaciado en zapatas", "MAT-006").cantidad, 7.5);
});
ok("PLOMERÍA: 5 aparatos → 5 tubos de agua ½\" (6 m cada uno)", () => {
  assert.equal(matDe(run([{ item: "Aparatos sanitarios", cantidad: 5, unidad: "und", dias: 1.5 }]), "Aparatos sanitarios", "MAT-030").cantidad, 5);
});

console.log("\nLECTOR · días imposibles");
ok("82 m² de muro en 1 día → mínimo 2.05 días ; en 60 días → máximo 41", () => {
  const a = run([{ item: "Muros perimetrales", cantidad: 82, unidad: "m²", dias: 1 }]).conteo[0];
  const b = run([{ item: "Muros perimetrales", cantidad: 82, unidad: "m²", dias: 60 }]).conteo[0];
  assert.equal(a.dias, 2.05); assert.equal(b.dias, 41); assert.match(b.nota, /demasiados/);
});
ok("336 kg de acero en 12 días → máximo 6.72 ; 6 puntos en 3 días (no cambia)", () => {
  assert.equal(run([{ item: "Varillas para vigas", cantidad: 336, unidad: "kg", dias: 12 }]).conteo[0].dias, 6.72);
  assert.equal(run([{ item: "Puntos de iluminación", cantidad: 6, unidad: "und", dias: 3 }]).conteo[0].dias, 3);
});
ok("partida sin unidad: 'Enchape de piso' se toma como m² y se avisa", () => {
  const c = run([{ item: "Enchape de piso en cerámica", cantidad: 50, dias: 4 }]);
  assert.equal(c.conteo[0].unidad, "m²"); assert.ok(c.advertencias.some((a) => /sin unidad clara/.test(a)));
});

console.log("\nLECTOR · áreas calculadas con los muros leídos");
const casa: SheetReading[] = [lectura({
  muros: [
    { ubicacion: "norte", longitudM: 6.2, origen: "cota" }, { ubicacion: "sur", longitudM: 6.2, origen: "cota" }, { ubicacion: "este", longitudM: 10, origen: "cota" },
    { ubicacion: "oeste", longitudM: 10, origen: "cota" }, { ubicacion: "interior 1", longitudM: 4, origen: "cota" }, { ubicacion: "interior 2", longitudM: 3.5, origen: "cota" },
  ],
  vanos: [{ tipo: "puerta", ubicacion: "principal", anchoM: 1, altoM: 2.1 }, { tipo: "ventana", ubicacion: "sala", anchoM: 1.5, altoM: 1.2 }],
  areas: [{ espacio: "SALA", m2: 19.8 }, { espacio: "ALCOBA", m2: 9.5 }, { espacio: "COCINA", m2: 6.2 }],
  alturaLibreM: 2.5,
})];
ok("la IA da 30 m² de muro y los tramos leídos dan 39.9 m × 2.5 − vanos = 95.85 m²", () => {
  const c = run([{ item: "Muros de ladrillo", cantidad: 30.25, unidad: "m²", dias: 3, materiales: [mat("MAT-011", 378, "unidad")] }], casa);
  assert.equal(c.conteo[0].cantidad, 95.85); assert.match(c.conteo[0].origen, /CORREGIDO/);
  assert.equal(c.conteo[0].materiales.find((m) => m.codigo === "MAT-011")!.cantidad, 1258.03); // el material sigue al área
});
ok("pañete y pintura de paredes caen en la misma área (95.85) y los días se escalan", () => {
  const c = run([{ item: "Pañete de muros", cantidad: 60, unidad: "m²", dias: 5 }, { item: "Pintura de paredes", cantidad: 60, unidad: "m²", dias: 2 }], casa);
  assert.equal(c.conteo[0].cantidad, 95.85); assert.equal(c.conteo[1].cantidad, 95.85); assert.ok(c.conteo[0].dias > 5);
});
ok("pintura de paredes Y techos = muro 95.85 + piso 35.5 = 131.35 m²", () => {
  assert.equal(run([{ item: "Estuco en paredes y techos", cantidad: 500, unidad: "m²", dias: 20 }], casa).conteo[0].cantidad, 131.35);
});
ok("enchape de pisos = cuadro de áreas 35.5 m² (la IA dio 10)", () => {
  assert.equal(run([{ item: "Enchape de pisos en porcelanato", cantidad: 10, unidad: "m²", dias: 1 }], casa).conteo[0].cantidad, 35.5);
});
ok("si la IA ya estaba cerca (±20%) no se toca", () => {
  const c = run([{ item: "Muros de ladrillo", cantidad: 93, unidad: "m²", dias: 9 }], casa);
  assert.equal(c.conteo[0].cantidad, 93); assert.doesNotMatch(c.conteo[0].origen, /CORREGIDO/);
});
ok("muros repartidos en 'perimetrales' + 'interiores' que suman bien (55 + 40) se respetan; no se duplican", () => {
  const c = run([{ item: "Muros perimetrales", cantidad: 55, unidad: "m²", dias: 5 }, { item: "Muros interiores", cantidad: 40, unidad: "m²", dias: 4 }], casa);
  assert.equal(c.conteo[0].cantidad, 55); assert.equal(c.conteo[1].cantidad, 40);
});
ok("la IA cerca del área (82.2 contra 95.85) se respeta", () => {
  assert.equal(run([{ item: "Pañete de muros", cantidad: 82.2, unidad: "m²", dias: 6 }], casa).conteo[0].cantidad, 82.2);
});
ok("sin tramos de muro en la lámina no se inventa área", () => {
  assert.equal(run([{ item: "Muros de ladrillo", cantidad: 30.25, unidad: "m²", dias: 3 }], [lectura({ areas: casa[0].areas })]).conteo[0].cantidad, 30.25);
});
ok("el enchape en pared no se cuenta como piso", () => {
  assert.equal(run([{ item: "Enchape de pared de baño", cantidad: 12, unidad: "m²", dias: 1 }], casa).conteo[0].cantidad, 12);
});

console.log("\nPRESUPUESTO APU · jornal por unidad");
const apu = (item: any): APUBudget => ({ titulo: "t", capitulos: [{ nombre: "Obra", items: [item] }], resumen: { costosDirectos: 0, valorAIU: 0, subtotalConAIU: 0, iva: 0, valorIVA: 0, total: 0 } } as unknown as APUBudget);
const pintor = () => ({ nombre: "Pintor", qty: 1, unit: "día", unitPrice: 85000, subtotal: 0 });
const itemApu = (item: any) => sanitizeApuBudget(apu(item)).capitulos[0].items[0];
ok("'und' pero es pintura de 40 m2 → unidad m² y el jornal 1 × 85000 se corrige a 1/30 de día por m²", () => {
  const it = itemApu({ descripcion: "Pintar 40 m2 de muro exterior", unidad: "und", cantidad: 40, costoDirecto: 0, aiu: { administracion: 0, imprevistos: 0, utilidad: 0 }, manoObra: [pintor()] });
  assert.equal(it.unidad, "m²"); assert.equal(it.manoObra![0].qty, 0.0333); assert.equal(it.costoDirecto, 2831); // por m²: 0.0333 día × 85.000 (antes 85.000 por cada m²)
});
ok("m² escrito 'm2' o 'M2' también se corrige", () => {
  for (const u of ["m2", "M2", "m²"]) {
    const it = itemApu({ descripcion: "Estuco en muros", unidad: u, cantidad: 50, costoDirecto: 0, manoObra: [{ nombre: "Pintor", qty: 1, unit: "día", unitPrice: 85000, subtotal: 0 }] });
    assert.equal(it.unidad, "m²", u); assert.equal(it.manoObra![0].qty, 0.0333, u);
  }
});
ok("jornal por m³ de concreto: 8 m³ con 1 día/m³ → 1/7 de día por m³", () => {
  const it = itemApu({ descripcion: "Concreto 3000 psi vaciado", unidad: "m3", cantidad: 8, costoDirecto: 0, manoObra: [{ nombre: "Oficial", qty: 1, unit: "jornal", unitPrice: 95000, subtotal: 0 }] });
  assert.equal(it.unidad, "m³"); assert.equal(it.manoObra![0].qty, 0.1429);
});
ok("una puerta (und real, 0.25 día por unidad) NO se toca", () => {
  assert.equal(itemApu({ descripcion: "Puerta de madera 0.90x2.10", unidad: "und", cantidad: 6, costoDirecto: 0, manoObra: [{ nombre: "Carpintero", qty: 0.25, unit: "día", unitPrice: 110000, subtotal: 0 }] }).manoObra![0].qty, 0.25);
});
ok("material y mano de obra dentro de banda no se alteran ; subtotales recalculados", () => {
  const it = itemApu({ descripcion: "Enchape 55 m²", unidad: "und", cantidad: 55, costoDirecto: 999, precioUnitarioTotal: 999, subtotal: 999, materiales: [{ name: "Porcelanato", qty: 55, unit: "m²", unitPrice: 78000, subtotal: 1 }], manoObra: [{ name: "Oficial", qty: 0.08, unit: "día", unitPrice: 95000, subtotal: 1 }] });
  // "55 m² de porcelanato" era el TOTAL del trabajo: se vuelve 1 m² por cada m² de enchape
  assert.equal(it.unidad, "m²"); assert.equal(it.materiales![0].qty, 1); assert.equal(it.costoDirecto, Math.round(1 * 78000 + 0.08 * 95000)); assert.equal(it.subtotal, it.costoDirecto * 55);
});

console.log("\nPRESUPUESTO APU · totales mezclados con consumos por unidad (el caso de los 140 millones)");
const L = (name: string, qty: number, unit: string, unitPrice: number) => ({ name, qty, unit, unitPrice });
ok("estuco de 50 m² puesto como 50 'm2' por m² → 1 por m²", () => assert.equal(fixLineQuantity("m²", 50, L("Estuco plástico (m2 aprox.)", 50, "m2", 5000)).qty, 1));
ok("pintura: 2 galones del trabajo → 0,04 gal/m²", () => assert.equal(fixLineQuantity("m²", 50, L("Pintura vinílica interior blanco (galón)", 2, "galón", 48000)).qty, 0.04));
ok("estuco 10 kg por m² → 0,2 kg/m²", () => assert.equal(fixLineQuantity("m²", 50, L("Estuco plástico (kg)", 10, "kg", 5500)).qty, 0.2));
ok("brochas, lijas y bandejas son para el trabajo: 1 brocha → 0,02 por m²", () => {
  assert.equal(fixLineQuantity("m²", 50, L("Brocha 3\"", 1, "unidad", 6500)).qty, 0.02);
  assert.equal(fixLineQuantity("m²", 50, L("Bandeja para pintura", 1, "unidad", 12000)).qty, 0.02);
});
ok("lo que ya viene por unidad no se toca (0,25 bulto de masilla, 3 galones para 50 m² = 0,06)", () => {
  assert.equal(fixLineQuantity("m²", 50, L("Masilla para pared (bulto 25kg)", 0.25, "bulto", 55000)).qty, 0.25);
  assert.equal(fixLineQuantity("m²", 50, L("Pintura vinílica (galón)", 3, "galón", 48000)).qty, 0.06);
});
ok("lo imposible hasta repartido se recorta al máximo: 40 kg de pintura por m² de 1 sola unidad", () => {
  const r = fixLineQuantity("m²", 1, L("Pintura vinílica", 40, "kg", 1000));
  assert.equal(r.qty, 30); assert.match(r.nota ?? "", /recorta/);
});
ok("partida en m³: 350 bultos de cemento en 50 m³ → 7 por m³ ; acero 6.000 kg en 20 m³ → 300 kg/m³", () => {
  assert.equal(fixLineQuantity("m³", 50, L("Cemento gris structural", 350, "bulto", 32500)).qty, 7);
  assert.equal(fixLineQuantity("m³", 20, L("Acero de refuerzo", 6000, "kg", 4900)).qty, 300);
});
ok("partida en unidades (50 puertas) no se reparte ni se recorta", () => {
  assert.equal(fixLineQuantity("und", 50, L("Pintor profesional", 2, "día", 85000)).qty, 2);
  assert.equal(fixLineQuantity("und", 50, L("Bisagra de hierro", 3, "par", 8500)).qty, 3);
});
const pintura50 = (lineas: Record<string, unknown>) => itemApu({ descripcion: "Pintura de muros interiores en vinílico blanco", unidad: "m²", cantidad: 50, costoDirecto: 0, aiu: { administracion: 13, imprevistos: 3, utilidad: 6 }, ...lineas });
ok("la corrida real #0 de la IA (estuco 50 m² + pintura 2 gal + 10 kg... como totales) baja a precio de pintura", () => {
  const it = pintura50({
    materiales: [L("Estuco plástico (kg)", 10, "kg", 5500), L("Pintura vinílica interior blanco (galón)", 2, "galón", 48000), L("Lija de agua grano 120 (unidad)", 1, "unidad", 1800)],
    manoObra: [L("Pintor profesional (día)", 0.5, "día", 85000), L("Ayudante de pintor (día)", 0.25, "día", 60000)],
  });
  // por m²: 1.100 + 1.920 + 1.800 + 2.831 + 1.998 = 9.649 → x1,22 → x50 = 588.600
  assert.equal(it.costoDirecto, 9649); assert.equal(it.subtotal, 588600);
  assert.ok(it.materiales!.slice(0, 2).every((m) => m.nota), "cada renglón corregido explica por qué");
});
ok("sin corrección esa misma respuesta daba 10,5 millones en costo directo (210.300 x 50)", () => {
  const bruto = (10 * 5500 + 2 * 48000 + 1800 + 0.5 * 85000 + 0.25 * 60000) * 50;
  assert.equal(Math.round(bruto), 10515000);
});
ok("aviso cuando el precio por unidad queda muy alto para ese tipo de partida", () => {
  // partida sin desglose cuyo costo directo por m² quedó disparado (así llegaba antes el caso de los 140 millones)
  const it = itemApu({ descripcion: "Pintura de muros", unidad: "m²", cantidad: 50, costoDirecto: 2800000, precioUnitarioTotal: 0, subtotal: 0 });
  assert.ok(it.alerta && /muy alto/.test(it.alerta));
  // con desglose, la guarda ya recorta: 60 galones por m² → 0,3 y no hace falta avisar
  const ok2 = itemApu({ descripcion: "Pintura de muros", unidad: "m²", cantidad: 50, costoDirecto: 0, precioUnitarioTotal: 0, subtotal: 0, materiales: [L("Pintura", 60, "galón", 48000)] });
  assert.equal(ok2.costoDirecto, 14400); assert.equal(ok2.alerta, undefined);
  assert.equal(unitCostAlert("m²", "Pintura de muros", 9000), null);
  assert.equal(unitCostAlert("m³", "Concreto 4000 psi", 900000), null);
});
ok("UNA sola fórmula de IVA: el PDF y la pantalla muestran el del presupuesto (IVA solo sobre la utilidad en Colombia)", () => {
  const b = sanitizeApuBudget(apu({ descripcion: "Pintura de muros", unidad: "m²", cantidad: 50, costoDirecto: 0, aiu: { administracion: 13, imprevistos: 3, utilidad: 6 }, materiales: [L("Pintura", 0.067, "galón", 48000)] }));
  const r = recalcTotals(b.capitulos);
  assert.equal(r.total, b.resumen.total);
  const utilidad = Math.round(r.costosDirectos * 0.06);
  assert.equal(r.valorIVA, Math.round(utilidad * 0.19)); // antes: 19 % sobre TODO el subtotal
  assert.equal(r.ivaBase, "utilidad"); assert.equal(b.resumen.ivaBase, "utilidad");
  assert.equal(r.total, r.costosDirectos + r.valorAIU + r.valorIVA);
  assert.ok(r.aiuTotal >= 21.9 && r.aiuTotal <= 22.1); // porcentaje, no pesos
});

console.log(`\n${n} pruebas OK\n`);
