/**
 * 🗺️ CARTOGRAFÍA REAL DE CUNDINAMARCA & BOGOTÁ (Curadurías · IGAC · SINUPOT).
 *
 * Incluye:
 *  - Catálogo de municipios clave de Cundinamarca con código DANE oficial,
 *    coordenadas WGS84, amenaza sísmica NSR-10 (Aa, Av) y portal catastral.
 *  - Conversión exacta WGS84 (lat, lon) → MAGNA-SIRGAS Origen Nacional
 *    (EPSG:9377 / CTM12 — obligatorio en planos de Curaduría según IGAC
 *    Resolución 471 de 2020: meridiano central -73°, latitud origen 4°,
 *    Falso Este 5,000,000 m, Falso Norte 2,000,000 m, k0 = 0.9992).
 */

export type CundinamarcaMunicipio = {
  name: string;
  dane: string;
  lat: number;
  lng: number;
  seismicZone: "Alta" | "Intermedia";
  Aa: number;
  Av: number;
  altitudeM: number;
  potSource: string;
};

export const CUNDINAMARCA_MUNICIPIOS: CundinamarcaMunicipio[] = [
  { name: "Bogotá D.C.", dane: "11001", lat: 4.7110, lng: -74.0721, seismicZone: "Intermedia", Aa: 0.15, Av: 0.20, altitudeM: 2640, potSource: "SINUPOT Bogotá (SDP)" },
  { name: "Chía", dane: "25175", lat: 4.8616, lng: -74.0587, seismicZone: "Intermedia", Aa: 0.15, Av: 0.20, altitudeM: 2564, potSource: "POT Chía · IGAC" },
  { name: "Cajicá", dane: "25126", lat: 4.9186, lng: -74.0278, seismicZone: "Intermedia", Aa: 0.15, Av: 0.20, altitudeM: 2558, potSource: "PBOT Cajicá · IGAC" },
  { name: "Zipaquirá", dane: "25899", lat: 5.0221, lng: -74.0048, seismicZone: "Intermedia", Aa: 0.15, Av: 0.20, altitudeM: 2650, potSource: "POT Zipaquirá · IGAC" },
  { name: "Sopó", dane: "25758", lat: 4.9086, lng: -73.9436, seismicZone: "Intermedia", Aa: 0.15, Av: 0.20, altitudeM: 2580, potSource: "PBOT Sopó · IGAC" },
  { name: "Tabio", dane: "25785", lat: 4.9178, lng: -74.0953, seismicZone: "Intermedia", Aa: 0.15, Av: 0.20, altitudeM: 2569, potSource: "EOT Tabio · IGAC" },
  { name: "Tenjo", dane: "25799", lat: 4.8725, lng: -74.1444, seismicZone: "Intermedia", Aa: 0.15, Av: 0.20, altitudeM: 2587, potSource: "POT Tenjo · IGAC" },
  { name: "Cota", dane: "25214", lat: 4.8086, lng: -74.0997, seismicZone: "Intermedia", Aa: 0.15, Av: 0.20, altitudeM: 2566, potSource: "PBOT Cota · IGAC" },
  { name: "Funza", dane: "25286", lat: 4.7164, lng: -74.2119, seismicZone: "Intermedia", Aa: 0.15, Av: 0.20, altitudeM: 2548, potSource: "PBOT Funza · IGAC" },
  { name: "Mosquera", dane: "25473", lat: 4.7059, lng: -74.2302, seismicZone: "Intermedia", Aa: 0.15, Av: 0.20, altitudeM: 2516, potSource: "PBOT Mosquera · IGAC" },
  { name: "Madrid", dane: "25430", lat: 4.7325, lng: -74.2642, seismicZone: "Intermedia", Aa: 0.15, Av: 0.20, altitudeM: 2554, potSource: "PBOT Madrid · IGAC" },
  { name: "Facatativá", dane: "25269", lat: 4.8143, lng: -74.3545, seismicZone: "Intermedia", Aa: 0.15, Av: 0.20, altitudeM: 2586, potSource: "POT Facatativá · IGAC" },
  { name: "Soacha", dane: "25754", lat: 4.5794, lng: -74.2168, seismicZone: "Intermedia", Aa: 0.15, Av: 0.20, altitudeM: 2566, potSource: "POT Soacha · IGAC" },
  { name: "La Calera", dane: "25377", lat: 4.7208, lng: -73.9694, seismicZone: "Intermedia", Aa: 0.20, Av: 0.20, altitudeM: 2718, potSource: "PBOT La Calera · IGAC" },
  { name: "Tocancipá", dane: "25817", lat: 4.9656, lng: -73.9136, seismicZone: "Intermedia", Aa: 0.15, Av: 0.20, altitudeM: 2606, potSource: "POT Tocancipá · IGAC" },
  { name: "Gachancipá", dane: "25295", lat: 4.9917, lng: -73.8736, seismicZone: "Intermedia", Aa: 0.15, Av: 0.20, altitudeM: 2568, potSource: "EOT Gachancipá · IGAC" },
  { name: "Fusagasugá", dane: "25290", lat: 4.3365, lng: -74.3638, seismicZone: "Intermedia", Aa: 0.20, Av: 0.20, altitudeM: 1728, potSource: "POT Fusagasugá · IGAC" },
  { name: "Girardot", dane: "25307", lat: 4.3008, lng: -74.8075, seismicZone: "Intermedia", Aa: 0.20, Av: 0.20, altitudeM: 289, potSource: "POT Girardot · IGAC" },
  { name: "Villeta", dane: "25875", lat: 5.0128, lng: -74.4731, seismicZone: "Intermedia", Aa: 0.20, Av: 0.20, altitudeM: 800, potSource: "PBOT Villeta · IGAC" },
  { name: "La Vega", dane: "25402", lat: 4.9992, lng: -74.3397, seismicZone: "Intermedia", Aa: 0.20, Av: 0.20, altitudeM: 1230, potSource: "EOT La Vega · IGAC" },
  { name: "Anapoima", dane: "25035", lat: 4.5503, lng: -74.5361, seismicZone: "Intermedia", Aa: 0.20, Av: 0.20, altitudeM: 710, potSource: "EOT Anapoima · IGAC" },
  { name: "La Mesa", dane: "25386", lat: 4.6331, lng: -74.4628, seismicZone: "Intermedia", Aa: 0.20, Av: 0.20, altitudeM: 1200, potSource: "PBOT La Mesa · IGAC" },
  { name: "Ubaté", dane: "25843", lat: 5.3086, lng: -73.8147, seismicZone: "Intermedia", Aa: 0.15, Av: 0.20, altitudeM: 2556, potSource: "PBOT Ubaté · IGAC" },
  { name: "Guatavita", dane: "25326", lat: 4.9344, lng: -73.8347, seismicZone: "Intermedia", Aa: 0.20, Av: 0.20, altitudeM: 2680, potSource: "EOT Guatavita · IGAC" },
  { name: "Subachoque", dane: "25769", lat: 4.9286, lng: -74.1736, seismicZone: "Intermedia", Aa: 0.15, Av: 0.20, altitudeM: 2663, potSource: "EOT Subachoque · IGAC" },
  { name: "El Rosal", dane: "25260", lat: 4.8536, lng: -74.2603, seismicZone: "Intermedia", Aa: 0.15, Av: 0.20, altitudeM: 2685, potSource: "EOT El Rosal · IGAC" },
  { name: "Silvania", dane: "25743", lat: 4.4036, lng: -74.3881, seismicZone: "Intermedia", Aa: 0.20, Av: 0.20, altitudeM: 1470, potSource: "EOT Silvania · IGAC" },
];

/**
 * Conversión Transverse Mercator WGS84/GRS80 → MAGNA-SIRGAS Origen Nacional (EPSG:9377 / CTM12).
 * Parámetros oficiales IGAC Res. 471 de 2020:
 *   lat0 = 4° N, lon0 = -73° W, k0 = 0.9992, FE = 5,000,000 m, FN = 2,000,000 m.
 */
export function wgs84ToMagnaOrigenNacional(latDeg: number, lonDeg: number): { este: number; norte: number } {
  const a = 6378137.0;
  const f = 1 / 298.257222101; // GRS80
  const e2 = 2 * f - f * f;
  const ep2 = e2 / (1 - e2);
  const k0 = 0.9992;
  const lon0 = (-73 * Math.PI) / 180;
  const lat0 = (4 * Math.PI) / 180;
  const FE = 5000000.0;
  const FN = 2000000.0;

  const phi = (latDeg * Math.PI) / 180;
  const lam = (lonDeg * Math.PI) / 180;
  const sinP = Math.sin(phi);
  const cosP = Math.cos(phi);
  const tanP = Math.tan(phi);

  const N = a / Math.sqrt(1 - e2 * sinP * sinP);
  const T = tanP * tanP;
  const C = ep2 * cosP * cosP;
  const A = cosP * (lam - lon0);

  const meridional = (p: number) =>
    a * (
      (1 - e2 / 4 - (3 * e2 * e2) / 64 - (5 * e2 * e2 * e2) / 256) * p -
      ((3 * e2) / 8 + (3 * e2 * e2) / 32 + (45 * e2 * e2 * e2) / 1024) * Math.sin(2 * p) +
      ((15 * e2 * e2) / 256 + (45 * e2 * e2 * e2) / 1024) * Math.sin(4 * p) -
      ((35 * e2 * e2 * e2) / 3072) * Math.sin(6 * p)
    );

  const M = meridional(phi);
  const M0 = meridional(lat0);

  const este = FE + k0 * N * (
    A +
    ((1 - T + C) * Math.pow(A, 3)) / 6 +
    ((5 - 18 * T + T * T + 72 * C - 58 * ep2) * Math.pow(A, 5)) / 120
  );
  const norte = FN + k0 * (
    M - M0 + N * tanP * (
      (A * A) / 2 +
      ((5 - T + 9 * C + 4 * C * C) * Math.pow(A, 4)) / 24 +
      ((61 - 58 * T + T * T + 600 * C - 330 * ep2) * Math.pow(A, 6)) / 720
    )
  );

  return {
    este: Math.round(este * 100) / 100,
    norte: Math.round(norte * 100) / 100,
  };
}

/** Busca el municipio de Cundinamarca más cercano por nombre o coordenadas. */
export function findCundinamarcaMunicipio(query: string): CundinamarcaMunicipio | null {
  const norm = query.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  for (const m of CUNDINAMARCA_MUNICIPIOS) {
    const mn = m.name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    if (norm.includes(mn) || mn.includes(norm)) return m;
  }
  return null;
}

export function nearestCundinamarcaMunicipio(lat: number, lng: number): CundinamarcaMunicipio {
  let best = CUNDINAMARCA_MUNICIPIOS[0];
  let bestD = Infinity;
  for (const m of CUNDINAMARCA_MUNICIPIOS) {
    const d = Math.hypot(m.lat - lat, m.lng - lng);
    if (d < bestD) { bestD = d; best = m; }
  }
  return best;
}

/** Enlaces oficiales de consulta catastral y normativa (SINUPOT / IGAC / Catastro). */
export function officialGeoLinks(lat: number, lng: number, isBogota: boolean) {
  return {
    sinupotUrl: isBogota
      ? `https://sinupot.sdp.gov.co/`
      : `https://geoportal.igac.gov.co/contenido/consulta-catastral`,
    igacUrl: `https://www.colombiaenmapas.gov.co/?e=${(lng - 0.01).toFixed(4)},${(lat - 0.01).toFixed(4)},${(lng + 0.01).toFixed(4)},${(lat + 0.01).toFixed(4)},4686`,
    osmUrl: `https://www.openstreetmap.org/?mlat=${lat.toFixed(6)}&mlon=${lng.toFixed(6)}#map=18/${lat.toFixed(6)}/${lng.toFixed(6)}`,
  };
}
