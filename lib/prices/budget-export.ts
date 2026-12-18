/**
 * 📄 Exportador de Presupuesto Oficial de Obra — formato limpio para clientes.
 *
 * Genera un libro Excel (.xlsx) profesional con 2 hojas:
 *  1. Resumen Ejecutivo (portada, capítulos, Directo, AIU 10/3/10, IVA 19% s/U, Gran Total)
 *  2. Presupuesto Detallado (código, capítulo, ítem, unidad, cantidad, vr. unitario, subtotal, fuente, estado)
 */

import ExcelJS from "exceljs";
import { calcularAiuIva } from "./aiu-iva";

export type BudgetExportRow = {
  code?: string;
  category: string;
  item: string;
  unit: string;
  qty: number;
  unitCop: number;
  source: string;
  verified: boolean;
};

export type BudgetExportInput = {
  projectName: string;
  city: string;
  clientName?: string;
  normNotes?: string[];
  rows: BudgetExportRow[];
  /** de dónde salen los precios cuando el presupuesto es el medido del plano (APU oficiales) */
  fuentes?: import("./official-apu").PriceFuentes & { noIncluye?: string[] };
};

const COP_FMT = '"$"#,##0';

export async function buildOfficialBudgetXlsx(input: BudgetExportInput): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "ObraHub — Cratere S.A.S.";
  wb.created = new Date();

  const rows = input.rows.map((r, i) => ({
    ...r,
    code: r.code || `IT-${String(i + 1).padStart(3, "0")}`,
    subtotalCop: Math.round(r.qty * r.unitCop),
  }));

  const directCop = rows.reduce((s, r) => s + r.subtotalCop, 0);
  // Única fórmula del producto (IVA 19 % sólo sobre utilidad)
  const { valorAdministracion: adminCop, valorImprevistos: imprevCop, valorUtilidad: utilCop, valorIVA: ivaUtilCop, total: totalCop } = calcularAiuIva(directCop);
  const verifiedCount = rows.filter((r) => r.verified).length;

  // ── Hoja 1: Resumen Ejecutivo ──────────────────────────────────────────
  const ws1 = wb.addWorksheet("Resumen Ejecutivo");
  ws1.columns = [
    { width: 38 },
    { width: 22 },
    { width: 28 },
  ];
  ws1.addRow(["OBRAHUB — PRESUPUESTO DE OBRA (5D BIM)"]).font = { bold: true, size: 14, color: { argb: "FF0F172A" } };
  ws1.addRow(["Proyecto:", input.projectName]);
  ws1.addRow(["Ciudad:", input.city]);
  if (input.clientName) ws1.addRow(["Cliente:", input.clientName]);
  ws1.addRow(["Fecha:", new Date().toISOString().slice(0, 10)]);
  ws1.addRow(["Trazabilidad de precios:", `${verifiedCount}/${rows.length} ítems con fuente oficial verificada`]);
  if (input.fuentes) {
    const f = input.fuentes;
    ws1.addRow(["Precios oficiales:", `${f.oficial} partidas con APU oficial · ${f.referencia} de referencia ObraHub`]);
    ws1.addRow(["Catálogo de precios:", f.catalogo]);
    ws1.addRow(["Fecha del catálogo:", f.fecha]);
    ws1.addRow(["Datos abiertos:", f.url]);
    ws1.addRow(["Actualización:", `${f.indice}: ${f.baseMes} → ${f.actualMes} (× ${f.factor.toLocaleString("es-CO", { minimumFractionDigits: 4 })})`]);
    ws1.addRow(["Boletín del índice:", f.boletin]);
    if (f.noIncluye?.length) ws1.addRow(["No incluye:", f.noIncluye.join("; ")]);
  }
  ws1.addRow([]);

  const hChap = ws1.addRow(["CAPÍTULO", "SUBTOTAL (COP)", "PARTICIPACIÓN"]);
  hChap.font = { bold: true, color: { argb: "FFFFFFFF" } };
  hChap.eachCell((c) => { c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F172A" } }; });

  const byChap = new Map<string, number>();
  for (const r of rows) byChap.set(r.category, (byChap.get(r.category) ?? 0) + r.subtotalCop);
  for (const [chap, sub] of byChap.entries()) {
    const row = ws1.addRow([chap.toUpperCase(), sub, directCop > 0 ? `${((sub / directCop) * 100).toFixed(1)}%` : "0%"]);
    row.getCell(2).numFmt = COP_FMT;
  }

  ws1.addRow([]);
  const totals: Array<[string, number, boolean]> = [
    ["COSTO DIRECTO", directCop, true],
    ["Administración (10%)", adminCop, false],
    ["Imprevistos (3%)", imprevCop, false],
    ["Utilidad (10%)", utilCop, false],
    ["IVA 19% sobre Utilidad (Ley 1607)", ivaUtilCop, false],
    ["GRAN TOTAL PRESUPUESTO (COP)", totalCop, true],
  ];
  for (const [label, val, bold] of totals) {
    const row = ws1.addRow([label, val]);
    row.font = { bold };
    row.getCell(2).numFmt = COP_FMT;
  }

  if (input.normNotes?.length) {
    ws1.addRow([]);
    ws1.addRow(["CRUCE NORMATIVO (NSR-10 / RETIE / RAS)"]).font = { bold: true };
    for (const note of input.normNotes) ws1.addRow([note]);
  }

  // ── Hoja 2: Presupuesto Detallado ──────────────────────────────────────
  const ws2 = wb.addWorksheet("Presupuesto Detallado");
  ws2.columns = [
    { header: "Código", key: "code", width: 12 },
    { header: "Capítulo", key: "category", width: 16 },
    { header: "Descripción", key: "item", width: 42 },
    { header: "Unidad", key: "unit", width: 10 },
    { header: "Cantidad", key: "qty", width: 12 },
    { header: "Vr. Unitario (COP)", key: "unitCop", width: 18 },
    { header: "Subtotal (COP)", key: "subtotalCop", width: 18 },
    { header: "Fuente del Precio", key: "source", width: 34 },
    { header: "Estado", key: "status", width: 14 },
  ];
  ws2.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  ws2.getRow(1).eachCell((c) => { c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F172A" } }; });

  for (const r of rows) {
    const row = ws2.addRow({
      code: r.code,
      category: r.category,
      item: r.item,
      unit: r.unit,
      qty: r.qty,
      unitCop: r.unitCop,
      subtotalCop: r.subtotalCop,
      source: r.source,
      status: r.verified ? "VERIFICADO" : "ESTIMADO",
    });
    row.getCell(6).numFmt = COP_FMT;
    row.getCell(7).numFmt = COP_FMT;
  }

  const out = await wb.xlsx.writeBuffer();
  return Buffer.from(out);
}
