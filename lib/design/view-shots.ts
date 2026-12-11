/**
 * 📷 VISTAS Y RENDER — dónde va la cámara y por dónde entra el sol.
 *
 * Matemática pura (sin three.js) para el visor 3D de la D3: cada vista
 * clásica (isométrica, planta, fachadas) sale del recuadro real del modelo,
 * así la casa queda encuadrada completa en cualquier pantalla. El sol se
 * mueve con la hora del día para sombras de mañana, mediodía o tarde.
 *
 * Ejes de la escena: x = este, y = arriba, z = NORTE (el plano se dibuja con
 * z = −y y el norte arriba del papel).
 */

export type Box3Like = { min: { x: number; y: number; z: number }; max: { x: number; y: number; z: number } };
export type Vec3 = { x: number; y: number; z: number };
export type ShotPreset = "iso" | "iso2" | "planta" | "norte" | "sur" | "este" | "oeste";
export type Shot = { pos: Vec3; target: Vec3; fov: number };

export const SHOT_PRESETS: Array<{ id: ShotPreset; label: string; hint: string }> = [
  { id: "iso", label: "🌉 Isométrica", hint: "Vista de esquina sureste: la clásica para presentar" },
  { id: "iso2", label: "🌉 Isométrica NO", hint: "Desde la esquina noroeste" },
  { id: "planta", label: "🔝 Planta 3D", hint: "Desde arriba, como plano" },
  { id: "sur", label: "🏠 Fachada sur", hint: "De frente, desde el sur" },
  { id: "norte", label: "🏠 Fachada norte", hint: "De frente, desde el norte" },
  { id: "este", label: "🏠 Fachada este", hint: "De frente, desde el este" },
  { id: "oeste", label: "🏠 Fachada oeste", hint: "De frente, desde el oeste" },
];

const v = (x: number, y: number, z: number): Vec3 => ({ x, y, z });

/** Recuadro del modelo → centro y "radio" (la mitad de la diagonal). */
export function boxCenter(b: Box3Like): Vec3 {
  return v((b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, (b.min.z + b.max.z) / 2);
}
export function boxRadius(b: Box3Like): number {
  return Math.hypot(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z) / 2 || 1;
}

/**
 * Cámara para una vista: se aparta lo justo para que quepa todo el recuadro
 * en el ancho y en el alto de la pantalla (con 12 % de aire).
 */
export function shotFor(b: Box3Like, preset: ShotPreset, aspect = 16 / 9, fovDeg = 40): Shot {
  const c = boxCenter(b), r = boxRadius(b);
  // dirección desde donde se mira (unitaria)
  const dir: Record<ShotPreset, Vec3> = {
    iso: norm(v(1, 0.82, -1)), // sureste, elevación ≈30°
    iso2: norm(v(-1, 0.82, 1)), // noroeste
    planta: v(0, 1, 0),
    sur: v(0, 0.1, -1), norte: v(0, 0.1, 1), este: v(1, 0.1, 0), oeste: v(-1, 0.1, 0),
  };
  const d = dir[preset];
  // en vertical entra por el campo de visión; en horizontal por el campo × aspecto
  const halfV = (fovDeg * Math.PI) / 360;
  const halfH = Math.atan(Math.tan(halfV) * aspect);
  const reach = r / Math.sin(Math.min(halfV, halfH)) * 1.12;
  return { pos: v(c.x + d.x * reach, c.y + d.y * reach, c.z + d.z * reach), target: c, fov: fovDeg };
}

/**
 * Dirección del sol (hacia el sol) para una hora solar en una latitud.
 * Sale por el este, pasa alto al mediodía cargado al norte o al sur según la
 * latitud y se mete por el oeste. Devuelve null de noche (hour < 6 o > 18).
 */
export function sunDirection(hour: number, latitudeDeg = 4.6): Vec3 | null {
  if (hour < 6 || hour > 18) return null;
  const t = (hour - 6) / 12; // 0 = amanecer · 0.5 = mediodía · 1 = anochecer
  const decl = 0; // equinoccio: el sol sale por el este exacto y a mediodía pasa por el sur
  const lat = (latitudeDeg * Math.PI) / 180;
  const hAng = Math.PI * (t - 0.5); // ángulo horario
  // altura solar: sin(a) = sin(lat)·sin(decl) + cos(lat)·cos(decl)·cos(h)
  const sinA = Math.sin(lat) * Math.sin(decl) + Math.cos(lat) * Math.cos(decl) * Math.cos(hAng);
  const alt = Math.asin(Math.max(-1, Math.min(1, sinA)));
  // azimut desde el norte, en sentido horario (este = 90°)
  const cosAz = (Math.sin(decl) - Math.sin(lat) * sinA) / Math.max(Math.cos(lat) * Math.cos(alt), 1e-6);
  let azim = Math.acos(Math.max(-1, Math.min(1, cosAz)));
  if (hAng > 0) azim = 2 * Math.PI - azim; // tarde: al otro lado
  // azimut se mide desde el norte (+z) hacia el este (+x)
  return v(Math.sin(azim) * Math.cos(alt), Math.sin(alt), Math.cos(azim) * Math.cos(alt));
}

/** La hora bonita para rotular: "10:30". */
export function hourLabel(hour: number): string {
  const h = Math.floor(hour), m = Math.round((hour - h) * 60);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function norm(a: Vec3): Vec3 {
  const l = Math.hypot(a.x, a.y, a.z) || 1;
  return v(a.x / l, a.y / l, a.z / l);
}

/** Fondos de render. `cielo` deja el que trae la escena. */
export const BACKGROUNDS: Array<{ id: string; label: string; color: string | null; fog: string | null }> = [
  { id: "cielo", label: "🌌 Cielo", color: null, fog: null },
  { id: "atardecer", label: "🌇 Atardecer", color: "#f3b98a", fog: "#f0c9a4" },
  { id: "estudio", label: "🏙 Estudio", color: "#e9ebee", fog: "#e9ebee" },
  { id: "blanco", color: "#ffffff", fog: null, label: "⬜ Blanco" },
];

/** Nombre de archivo para una vista sacada. */
export function shotFilename(name: string, preset: ShotPreset | "libre", ext = "png"): string {
  const clean = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-+|-+$/g, "").toLowerCase();
  const labels: Record<string, string> = { iso: "isometrica", iso2: "isometrica-no", planta: "planta", sur: "fachada-sur", norte: "fachada-norte", este: "fachada-este", oeste: "fachada-oeste", libre: "libre" };
  return `vista-${labels[preset] || "vista"}-${clean(name || "modelo")}.${ext}`;
}
