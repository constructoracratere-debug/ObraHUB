/**
 * 🇨🇴 Importador de Precios Oficiales de Construcción — Colombia.
 *
 * 1. Conector real a Datos Abiertos Colombia (datos.gov.co, dataset ae7u-y7m2):
 *    Lista oficial de precios unitarios fijos de Obra Pública y consultoría.
 * 2. Importador CSV y Excel (.xlsx) para listados oficiales de IDU, Gobernaciones,
 *    Invías, Camacol/Construdata o cotizaciones de proveedores.
 */

import ExcelJS from "exceljs";

export type VerifiedPriceRow = {
  code: string;
  chapter: string;
  subchapter: string;
  description: string;
  unit: string;
  laborCop: number;
  totalCop: number;
  source: string;
  verified: true;
};

const DATOS_GOV_ENDPOINT = "https://www.datos.gov.co/resource/ae7u-y7m2.json";

function parseCop(v: unknown): number {
  if (typeof v === "number" && Number.isFinite(v)) return Math.round(v);
  const s = String(v ?? "").replace(/[^0-9.,-]/g, "").trim();
  if (!s) return 0;
  // Si tiene coma decimal estilo "7482,91" o punto decimal "7482.91"
  const norm = s.includes(",") && !s.includes(".")
    ? s.replace(",", ".")
    : s.includes(".") && s.includes(",")
      ? s.replace(/\./g, "").replace(",", ".")
      : s;
  const n = Number(norm);
  return Number.isFinite(n) ? Math.round(n) : 0;
}

/** Consulta real al dataset oficial ae7u-y7m2 en datos.gov.co (Socrata API). */
export async function fetchDatosGovPrices(query = "", limit = 25): Promise<VerifiedPriceRow[]> {
  const params = new URLSearchParams();
  params.set("$limit", String(Math.min(100, Math.max(1, limit))));
  if (query.trim()) params.set("$q", query.trim());
  const url = `${DATOS_GOV_ENDPOINT}?${params.toString()}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`datos.gov.co respondió ${res.status}`);
  const raw = (await res.json()) as Array<Record<string, unknown>>;
  return raw
    .map((r) => ({
      code: String(r.codigo_item ?? ""),
      chapter: String(r.capitulo ?? "OBRA PÚBLICA"),
      subchapter: String(r.subcapitulo ?? ""),
      description: String(r.item ?? "").trim(),
      unit: String(r.unidad ?? "und").trim(),
      laborCop: parseCop(r.valor_mano_obra),
      totalCop: parseCop(r.total),
      source: `datos.gov.co (ae7u-y7m2 · ítem ${String(r.codigo_item ?? "-")})`,
      verified: true as const,
    }))
    .filter((r) => r.description.length > 0 && r.totalCop > 0);
}

/** Parsea un CSV oficial (IDU, Gobernación, Construdata, proveedor) con separador `,` o `;`. */
export function parsePriceCsv(csvText: string, sourceLabel: string): VerifiedPriceRow[] {
  const lines = csvText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) return [];
  const sep = lines[0].includes(";") ? ";" : ",";
  const headers = lines[0].split(sep).map((h) => h.replace(/^"|"$/g, "").trim().toLowerCase());
  const col = (re: RegExp) => headers.findIndex((h) => re.test(h));
  const iCode = col(/cod|item.*id|ref/);
  const iDesc = col(/desc|item|nombre|actividad|concepto/);
  const iUnit = col(/unid|und|um/);
  const iPrice = col(/total|valor.*unit|precio|vr.*unit|cop/);
  const iChap = col(/cap|grupo|cat/);
  if (iDesc < 0 || iPrice < 0) return [];

  const out: VerifiedPriceRow[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cells = lines[i].split(sep).map((c) => c.replace(/^"|"$/g, "").trim());
    const desc = cells[iDesc] ?? "";
    const totalCop = parseCop(cells[iPrice]);
    if (!desc || totalCop <= 0) continue;
    out.push({
      code: iCode >= 0 ? (cells[iCode] || `IMP-${i}`) : `IMP-${i}`,
      chapter: iChap >= 0 ? (cells[iChap] || "IMPORTADO") : "IMPORTADO",
      subchapter: "",
      description: desc,
      unit: iUnit >= 0 ? (cells[iUnit] || "und") : "und",
      laborCop: 0,
      totalCop,
      source: sourceLabel || "Listado oficial importado (CSV)",
      verified: true,
    });
  }
  return out;
}

/** Parsea un Excel (.xlsx) oficial usando exceljs. */
export async function parsePriceXlsx(buffer: ArrayBuffer, sourceLabel: string): Promise<VerifiedPriceRow[]> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  const ws = wb.worksheets[0];
  if (!ws) return [];
  const rows: string[][] = [];
  ws.eachRow((row) => {
    const vals = (row.values as Array<unknown>).slice(1).map((v) => String(v ?? "").trim());
    if (vals.some(Boolean)) rows.push(vals);
  });
  if (rows.length < 2) return [];
  // Encuentra la fila de cabecera (primera fila con descripción + precio/valor)
  let hIdx = 0;
  for (let i = 0; i < Math.min(10, rows.length); i++) {
    const joined = rows[i].join(" ").toLowerCase();
    if (/(desc|item|actividad|concepto)/.test(joined) && /(precio|valor|total|cop|unit)/.test(joined)) {
      hIdx = i;
      break;
    }
  }
  const csv = rows.slice(hIdx).map((r) => r.map((c) => `"${c.replace(/"/g, "")}"`).join(";")).join("\n");
  return parsePriceCsv(csv, sourceLabel || "Listado oficial importado (XLSX)");
}
