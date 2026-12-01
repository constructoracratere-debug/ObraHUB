import { NextResponse } from "next/server";
import { fetchDatosGovPrices, parsePriceCsv, parsePriceXlsx } from "@/lib/prices/official-import";

/**
 * GET /api/prices/official?q=concreto&limit=25
 * Consulta real al dataset oficial ae7u-y7m2 en Datos Abiertos Colombia (datos.gov.co).
 */
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q") ?? "";
  const limit = Number(searchParams.get("limit") ?? "25") || 25;
  try {
    const items = await fetchDatosGovPrices(q, limit);
    return NextResponse.json({
      source: "Datos Abiertos Colombia — dataset ae7u-y7m2 (Lista oficial de precios unitarios de Obra Pública)",
      verified: true,
      count: items.length,
      items,
    });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "No se pudo consultar datos.gov.co", verified: false, items: [] },
      { status: 502 },
    );
  }
}

/**
 * POST /api/prices/official
 * Importa un archivo CSV o Excel (.xlsx) oficial (IDU, Gobernación, Camacol/Construdata, proveedor).
 */
export async function POST(req: Request) {
  try {
    const form = await req.formData();
    const file = form.get("file");
    const sourceLabel = String(form.get("sourceLabel") ?? "").trim();
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Adjunta un archivo .csv o .xlsx" }, { status: 400 });
    }
    const label = sourceLabel || file.name;
    const isXlsx = file.name.toLowerCase().endsWith(".xlsx");
    const items = isXlsx
      ? await parsePriceXlsx(await file.arrayBuffer(), label)
      : parsePriceCsv(await file.text(), label);
    if (items.length === 0) {
      return NextResponse.json({ error: "No se encontraron filas válidas (se requieren columnas de descripción y precio/valor)." }, { status: 422 });
    }
    return NextResponse.json({ source: label, verified: true, count: items.length, items });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Error importando archivo" }, { status: 500 });
  }
}
