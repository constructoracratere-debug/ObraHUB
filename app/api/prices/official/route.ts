import { NextResponse } from "next/server";
import { OFFICIAL_CATALOG, REGIONAL_INDEX, type ColombianCity } from "@/lib/prices/colombia";

/**
 * GET /api/prices/official?city=Bogotá
 *
 * Devuelve el catálogo de precios referenciales indicando explícitamente para
 * cada ítem si cuenta con fuente verificada (verified: true/false).
 */
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const rawCity = searchParams.get("city") ?? "Bogotá";
  const city: ColombianCity = rawCity in REGIONAL_INDEX ? (rawCity as ColombianCity) : "Bogotá";
  const reg = REGIONAL_INDEX[city];

  return NextResponse.json({
    city: reg.city,
    regionFactor: reg.factor,
    regionSource: reg.source,
    regionVerified: reg.verified,
    disclaimer: "Los valores con verified=false son estimaciones referenciales sin fuente oficial verificada.",
    items: OFFICIAL_CATALOG.map((p) => ({
      key: p.key,
      unit: p.unit,
      cop: Math.round(p.baseCop * reg.factor),
      source: p.source,
      updated: p.updated,
      verified: p.verified,
    })),
  });
}
