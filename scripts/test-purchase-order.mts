/**
 * Pruebas de la ORDEN DE COMPRA lista para el proveedor (sin IA).
 *   npx tsx scripts/test-purchase-order.mts
 */
import assert from "node:assert/strict";
import type { APUBudget } from "../lib/budget";
import { buildPoMessage, buildPurchaseOrders, lineQuantity, purchasePack } from "../lib/procurement/purchase-order";
import { buildPoPdf } from "../lib/procurement/po-pdf";

let n = 0;
const ok = (name: string, fn: () => void) => { fn(); n++; console.log(`  ✓ ${name}`); };

console.log("\nORDEN DE COMPRA · empaques en que vende el proveedor");
ok("mortero en kg → bultos de 50 kg redondeados hacia arriba (672 kg = 13,44 → 14 bultos)", () => {
  assert.equal(purchasePack("Mortero premezclado", "kg", 672)?.aPedir, 14);
});
ok("ladrillo en unidades → millares con dos decimales (1.216 und = 1,22 millares)", () => {
  const p = purchasePack("Ladrillo tolete hueco", "und", 1216)!;
  assert.equal(p.aPedir, 1.22); assert.match(p.etiqueta, /1\.216 unidades/);
});
ok("pintura en litros → galones (30 L = 7,93 → 8 galones)", () => assert.equal(purchasePack("Pintura vinílica interior blanco", "l", 30)?.aPedir, 8));
ok("cable en metros no se empaca (se vende por metro): 132 m", () => {
  const p = purchasePack("Cable THW cal. 12 AWG", "m", 132)!;
  assert.equal(p.aPedir, 132); assert.match(lineQuantity({ key: "c", producto: "", cantidad: 132, unidad: "m", unitPrice: 1, subtotal: 1, pack: p, para: [], partidaKeys: [], especificacion: [] }), /132 metros/);
});
ok("el empaque del nombre manda: '(6m)' → tubos ; '(bulto 25kg)' → bultos de 25", () => {
  assert.equal(purchasePack("Tubo PVC conduit rígido ½\" (6m)", "m", 18)?.aPedir, 3);
  assert.equal(purchasePack("Adhesivo cerámico Sika (bulto 25kg)", "kg", 260)?.aPedir, 11);
});
ok("lo que ya viene en la unidad de venta no se convierte dos veces (3 galones siguen 3 galones)", () => assert.equal(purchasePack("Pintura vinílica (galón)", "galón", 3)?.aPedir, 3));

console.log("\nORDEN DE COMPRA · contenido de la orden");
const item = (codigo: string, descripcion: string, unidad: string, cantidad: number, materiales: Array<[string, string, number, number]>, cap: string) => ({
  codigo, descripcion, unidad, cantidad,
  materiales: materiales.map(([name, unit, qty, unitPrice]) => ({ name, unit, qty, unitPrice, subtotal: qty * unitPrice })),
  manoObra: [{ name: "Albañil", unit: "día", qty: 0.125, unitPrice: 90000, subtotal: 11250 }],
  equipos: [{ name: "Andamio", unit: "m²-mes", qty: 1, unitPrice: 15000, subtotal: 15000 }],
  costoDirecto: 0, aiu: { administracion: 0, imprevistos: 0, utilidad: 0 }, precioUnitarioTotal: 0, subtotal: 0,
});
const budget = {
  titulo: "Casa patio de montaña",
  capitulos: [
    { nombre: "Mampostería", items: [item("1.1", "Muro en ladrillo tolete", "m²", 82, [["Ladrillo tolete hueco", "und", 13.125, 950], ["Mortero premezclado (bulto 50kg)", "kg", 8, 760], ["Cemento gris structural (bulto 50kg)", "kg", 3, 650]], "Mampostería")] },
    { nombre: "Acabados", items: [
      item("2.1", "Pañete de muros", "m²", 82, [["Mortero premezclado (bulto 50kg)", "kg", 24, 760]], "Acabados"),
      item("2.2", "Pintura vinílica en paredes", "m²", 95, [["Pintura vinílica interior blanco (galón)", "galón", 0.0667, 48000], ["Masilla para pared (bulto 25kg)", "bulto", 0.0714, 55000]], "Acabados"),
    ] },
    { nombre: "Instalaciones", items: [item("3.1", "Puntos de iluminación", "und", 6, [["Cable THW cal. 12 AWG (m)", "m", 15, 3800], ["Tubo PVC conduit rígido ½\" (6m)", "tubo", 0.5, 18000]], "Instalaciones")] },
  ],
} as unknown as APUBudget;

const orders = buildPurchaseOrders(budget);
ok("una orden por proveedor, sin mano de obra ni equipos", () => {
  assert.equal(orders.length, 4);
  assert.deepEqual(orders.map((o) => o.supplier.id).sort(), ["argos-co", "centelsa-retie", "ladrillera-santafe", "pintuco-co"]);
  assert.equal(orders.flatMap((o) => o.lines).some((l) => /albañil|andamio/i.test(l.producto)), false);
});
ok("mismo producto de varias partidas se une en una línea con la suma (656 + 1.968 kg de mortero = 2.624 kg → 53 bultos)", () => {
  const argos = orders.find((o) => o.supplier.id === "argos-co")!;
  const m = argos.lines.find((l) => /mortero/i.test(l.producto))!;
  assert.equal(m.cantidad, 2624); assert.equal(m.pack?.aPedir, 53); assert.equal(m.para.length, 2);
  assert.ok(argos.lines.some((l) => /cemento/i.test(l.producto)), "el cemento del muro lo vende la cementera, no la ladrillera");
});
ok("ladrillo: 82 m² × 13,125 = 1.076,25 und → 1,08 millares", () => {
  const l = orders.find((o) => o.supplier.id === "ladrillera-santafe")!.lines[0];
  assert.equal(l.cantidad, 1076.25); assert.equal(l.pack?.aPedir, 1.08);
});
ok("pintura: 95 m² → 6,34 galones → 7 ; masilla 6,79 bultos → 7", () => {
  const pint = orders.find((o) => o.supplier.id === "pintuco-co")!.lines;
  assert.equal(pint.find((l) => /pintura/i.test(l.producto))!.pack?.aPedir, 7);
  assert.equal(pint.find((l) => /masilla/i.test(l.producto))!.pack?.aPedir, 7);
});
ok("conduit: 6 puntos × 0,5 tubo = 3 tubos ; cable 90 m", () => {
  const c = orders.find((o) => o.supplier.id === "centelsa-retie")!.lines;
  assert.equal(c.find((l) => /conduit/i.test(l.producto))!.pack?.aPedir, 3);
  assert.equal(c.find((l) => /cable/i.test(l.producto))!.pack?.aPedir, 90);
});
ok("fase: solo 'Acabados' no incluye el ladrillo", () => {
  const f = buildPurchaseOrders(budget, "Acabados");
  assert.equal(f.some((o) => o.supplier.id === "ladrillera-santafe"), false);
  assert.equal(f.reduce((s, o) => s + o.lines.length, 0), 3);
});
ok("cada orden tiene número propio y totales con IVA", () => {
  assert.equal(new Set(orders.map((o) => o.number)).size, orders.length);
  for (const o of orders) { assert.equal(o.iva, Math.round(o.subtotal * 0.19)); assert.equal(o.total, o.subtotal + o.iva); }
});
ok("la especificación se repite para el vendedor (calibre, formato)", () => {
  const c = orders.find((o) => o.supplier.id === "centelsa-retie")!.lines.find((l) => /cable/i.test(l.producto))!;
  assert.ok(c.especificacion.some((e) => /12 AWG/i.test(e)));
});
ok("mensaje para el vendedor: productos con empaque, entrega, pago, factura", () => {
  const o = orders[0];
  const msg = buildPoMessage(o, budget, { company: "Constructora ABC", nit: "900.000.000-0", phone: "300 000 0000", city: "Chía" }, { address: "Cra 1 # 2-3", date: "2026-12-06", window: "7:00 a.m. a 3:00 p.m.", payment: "Pago contra entrega", invoiceTo: "Constructora ABC" });
  for (const t of ["Constructora ABC", "NIT 900.000.000-0", "Cra 1 # 2-3", "Pago contra entrega", "bultos", "COP $"]) assert.ok(msg.includes(t), t);
});

console.log("\nORDEN DE COMPRA · PDF");
{
  const bytes = buildPoPdf(orders.find((o) => o.supplier.id === "argos-co")!, budget, { company: "Constructora ABC", nit: "900.000.000-0", phone: "300 000 0000", city: "Chía" }, { address: "Calle 4 # 5-06, barrio Centro, Chía, Cundinamarca", date: "2026-12-06", window: "7:00 a.m. a 3:00 p.m.", payment: "Pago contra entrega", invoiceTo: "Constructora ABC · NIT 900.000.000-0" }, "3 de diciembre de 2026");
  ok("PDF válido (encabezado, catálogo y fin de archivo)", () => {
    const s = Buffer.from(bytes).toString("latin1");
    assert.ok(s.startsWith("%PDF-1.4")); assert.ok(s.includes("/Type/Catalog")); assert.ok(s.trimEnd().endsWith("%%EOF"));
  });
  if (process.argv[2]) console.log(`  → PDF de ejemplo: ${Buffer.from(bytes).toString("base64").slice(0, 0)}${process.argv[2]}`), (await import("node:fs")).writeFileSync(process.argv[2], bytes);
}

console.log(`\n${n} pruebas OK\n`);
