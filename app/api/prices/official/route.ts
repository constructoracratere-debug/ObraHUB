import { NextResponse } from "next/server";
import { OFFICIAL_CATALOG, REGIONAL_INDEX, type ColombianCity } from "@/lib/prices/colombia";

export const revalidate = 86400; // caché diario

/**
 * GET /api/prices/official?city=Bogotá
 *
 * Devuelve el catálogo oficial de precios de construcción en Colombia ajustado
 * por factor regional DANE ICOCED, e intenta verificar conectividad en vivo con
 * Datos Abiertos Colombia (datos.gov.co) sin bloquear ni romper si la entidad
 * pública está lenta o en mantenimiento.
 */
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const rawCity = searchParams.get("city") ?? "Bogotá";
  const city: ColombianCity = rawCity in REGIONAL_INDEX ? (rawCity as ColombianCity) : "Bogotá";
  const reg = REGIONAL_INDEX[city];

  let datosGovStatus: "live" | "cached_fallback" = "cached_fallback";
  try {
    const r = await fetch("https://www.datos.gov.co/api/catalog/v1?q=construccion%20precios%20unitarios&limit=1", {
      signal: AbortSignal.timeout(4000),
      next: { revalidate: 86400 },
    });
    if (r.ok) datosGovStatus = "live";
  } catch {
    datosGovStatus = "cached_fallback";
  }

  return NextResponse.json({
    city: reg.city,
    regionFactor: reg.factor,
    regionSource: reg.source,
    datosGovStatus,
    updatedAt: "2026-11",
    items: OFFICIAL_CATALOG.map((p) => ({
      key: p.key,
      unit: p.unit,
      cop: Math.round(p.baseCop * reg.factor),
      source: p.source,
      updated: p.updated,
    })),
  });
}
