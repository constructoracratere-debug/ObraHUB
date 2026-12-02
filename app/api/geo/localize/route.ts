import { NextResponse } from "next/server";
import {
  findCundinamarcaMunicipio,
  nearestCundinamarcaMunicipio,
  officialGeoLinks,
  wgs84ToMagnaOrigenNacional,
} from "@/lib/geo/cundinamarca";

export const runtime = "nodejs";

/**
 * GET /api/geo/localize?q=Chia,+Cundinamarca  ó  ?lat=4.8616&lng=-74.0587
 * Geocodifica en Cundinamarca/Bogotá y consulta vías reales cercanas (OSM Overpass)
 * + calcula coordenadas oficiales MAGNA-SIRGAS Origen Nacional (EPSG:9377).
 */
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const q = (searchParams.get("q") ?? "").trim();
  let lat = Number(searchParams.get("lat"));
  let lng = Number(searchParams.get("lng"));

  // Soportar coordenadas escritas directo en q ("4.8616, -74.0587")
  const coordMatch = q.match(/(-?\d+\.\d+)\s*[,;\s]\s*(-?\d+\.\d+)/);
  if ((!Number.isFinite(lat) || !Number.isFinite(lng)) && coordMatch) {
    lat = Number(coordMatch[1]);
    lng = Number(coordMatch[2]);
  }

  let displayName = q;

  // Si no hay lat/lng, geocodificar con Nominatim acotado a Cundinamarca/Colombia
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    const localMun = findCundinamarcaMunicipio(q);
    try {
      const searchQ = /cundinamarca|bogot/i.test(q) ? q : `${q}, Cundinamarca, Colombia`;
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=co&q=${encodeURIComponent(searchQ)}`,
        { headers: { "User-Agent": "ObraHub-Cartografia-Cundinamarca/1.0" }, signal: AbortSignal.timeout(4500) },
      );
      if (res.ok) {
        const arr = (await res.json()) as Array<{ lat: string; lon: string; display_name: string }>;
        if (arr[0]) {
          lat = Number(arr[0].lat);
          lng = Number(arr[0].lon);
          displayName = arr[0].display_name;
        }
      }
    } catch { /* fallback a catálogo oficial de Cundinamarca */ }
    if ((!Number.isFinite(lat) || !Number.isFinite(lng)) && localMun) {
      lat = localMun.lat;
      lng = localMun.lng;
      displayName = `${localMun.name}, Cundinamarca, Colombia`;
    }
  }

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return NextResponse.json({ error: "Indica una dirección, municipio de Cundinamarca o coordenadas (lat, lng)." }, { status: 400 });
  }

  const mun = nearestCundinamarcaMunicipio(lat, lng);
  const magna = wgs84ToMagnaOrigenNacional(lat, lng);
  const links = officialGeoLinks(lat, lng, mun.dane === "11001");

  // Consultar vías reales con nombre en radio 180 m (Overpass OSM)
  let roads: Array<{ name: string; highway: string; pts: Array<[number, number]> }> = [];
  try {
    const ovQ = `[out:json][timeout:4];way(around:180,${lat},${lng})["highway"]["name"];out geom;`;
    const ov = await fetch("https://overpass-api.de/api/interpreter", {
      method: "POST",
      body: `data=${encodeURIComponent(ovQ)}`,
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      signal: AbortSignal.timeout(4500),
    });
    if (ov.ok) {
      const data = (await ov.json()) as { elements?: Array<{ tags?: { name?: string; highway?: string }; geometry?: Array<{ lat: number; lon: number }> }> };
      const cosLat = Math.cos((lat * Math.PI) / 180);
      roads = (data.elements ?? []).slice(0, 14).map((el) => ({
        name: el.tags?.name ?? "Vía pública",
        highway: el.tags?.highway ?? "residential",
        // Convertir a metros locales (dx, dy) respecto al lote (0, 0)
        pts: (el.geometry ?? []).map((g) => [
          Math.round((g.lon - lng) * 111320 * cosLat * 10) / 10,
          Math.round((g.lat - lat) * 110540 * 10) / 10,
        ]),
      }));
    }
  } catch { /* opcional: si Overpass no responde, devolvemos MAGNA-SIRGAS + DANE */ }

  return NextResponse.json({
    lat,
    lng,
    displayName,
    municipality: mun.name,
    dane: mun.dane,
    seismicZone: mun.seismicZone,
    Aa: mun.Aa,
    Av: mun.Av,
    altitudeM: mun.altitudeM,
    potSource: mun.potSource,
    magnaOrigenNacional: { epsg: "EPSG:9377", ...magna },
    roads,
    links,
  });
}
