/**
 * Presupuesto medido de cada casa modelo de la biblioteca — tabla de control.
 *   npx tsx scripts/report-model-budgets.mts
 */
import { ARCHITECTURAL_LIBRARY } from "../lib/design/library";
import { takeoffToBudget } from "../lib/pipeline";
import { measurePlan } from "../lib/kit-measures";
const f = (n: number) => Math.round(n).toLocaleString("es-CO");
for (const t of ARCHITECTURAL_LIBRARY) {
  const plan = t.build();
  const b = takeoffToBudget(plan).budget;
  const m = measurePlan(plan);
  const area = m.builtM2;
  console.log(`\n=== ${t.name}${t.enclosure ? ` [cerramiento: ${t.enclosure}]` : ""} — ${area} m² · ${m.levels} nivel(es) · ${plan.roofType} · ${m.structure}`);
  for (const c of b.capitulos) for (const it of c.items) {
    console.log(`  ${it.codigo}  ${it.descripcion.slice(0, 58).padEnd(58)} ${String(it.cantidad).padStart(10)} ${it.unidad.padEnd(4)} x ${f(it.costoDirecto).padStart(11)} = ${f(it.subtotal).padStart(13)}  (${(it.subtotal / b.resumen.total * 100).toFixed(1).padStart(4)} %)  ${it.materiales[0]?.source ?? ""}`);
  }
  const r = b.resumen;
  if (b.fuentes!) console.log(`  Fuente: ${b.fuentes!.oficial} partidas oficiales, ${b.fuentes!.referencia} de referencia · ${b.fuentes!.catalogo} · ${b.fuentes!.indice} ${b.fuentes!.baseMes}→${b.fuentes!.actualMes} ×${b.fuentes!.factor}`);
  console.log(`  Directos ${f(r.costosDirectos)} | AIU ${f(r.valorAIU)} | IVA ${f(r.valorIVA)} | TOTAL ${f(r.total)} = ${f(r.total / area)} $/m² (directo ${f(r.costosDirectos / area)})`);
  if (b.sinPrecio?.length) console.log("  SIN PRECIO:", b.sinPrecio.map((s) => `${s.material} (${s.unit})`).join(", "));
}
