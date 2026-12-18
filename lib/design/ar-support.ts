/**
 * MEDIR CON LA CÁMARA (realidad aumentada) — qué admite cada teléfono.
 *
 * Los navegadores NO dan acceso al LiDAR del iPhone: en Apple solo una app
 * nativa lo usa. En Android, Chrome sí da realidad aumentada con prueba de
 * impacto (apoyar un punto en el piso) en los teléfonos con ARCore, y usa la
 * profundidad cuando el equipo la tiene. Aquí se dice la verdad antes de
 * abrir la cámara, para que nadie vea un botón que no funciona.
 */

export type ArSupport =
  | { ok: true }
  | { ok: false; reason: "no_xr" | "no_session" | "ios" | "unknown" };

/** Solo mira el entorno (sin preguntar todavía al navegador): descarta iPhone/iPad de entrada. */
export function looksLikeApple(ua: string): boolean {
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && /Mobile/.test(ua));
}

export function hasWebXr(nav: { xr?: unknown }): boolean {
  return typeof nav !== "undefined" && nav.xr != null;
}

/** Mensaje para la pantalla según lo que admita el teléfono. */
export function arSupportMessage(s: ArSupport): string {
  if (s.ok) return "Listo para medir con la cámara.";
  switch (s.reason) {
    case "ios":
      return "El iPhone no deja que una página web use su sensor de profundidad: Apple lo reserva a las apps nativas. Mide el muro con flexómetro y anótalo, o usa un Android con Chrome.";
    case "no_xr":
      return "Este navegador no trae realidad aumentada. En Android usa Chrome y actualiza Servicios de Google Play para AR.";
    case "no_session":
      return "Este teléfono no admite realidad aumentada (necesita ARCore o no tiene los sensores). Mide el muro con flexómetro y anótalo.";
    default:
      return "No se pudo comprobar si este teléfono mide con la cámara. Cierra otras apps que usen la cámara e inténtalo otra vez.";
  }
}

/** Pregunta al navegador si puede abrir la cámara en realidad aumentada. */
export async function checkArSupport(nav: { userAgent: string; xr?: { isSessionSupported?: (mode: string) => Promise<boolean> } } = navigator as unknown as { userAgent: string }): Promise<ArSupport> {
  if (looksLikeApple(nav.userAgent)) return { ok: false, reason: "ios" };
  if (!hasWebXr(nav) || !nav.xr?.isSessionSupported) return { ok: false, reason: "no_xr" };
  try {
    return (await nav.xr.isSessionSupported("immersive-ar")) ? { ok: true } : { ok: false, reason: "no_session" };
  } catch {
    return { ok: false, reason: "unknown" };
  }
}

/** Distancia en línea recta entre dos puntos apoyados en el piso (m), redondeada al centímetro. */
export function distanceM(a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }): number {
  return Math.round(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) * 100) / 100;
}

/** ¿La medida de cámara es creíble para un muro? (descarta toques errados) */
export function isSaneWallLength(m: number): boolean {
  return Number.isFinite(m) && m >= 0.2 && m <= 40;
}

/** ¿Estamos dentro de la app de ObraHub (Android/iOS), y no en un navegador? Ahí la cámara y el LiDAR son nativos. */
export function isNativeApp(w: { Capacitor?: { isNativePlatform?: () => boolean } } = window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }): boolean {
  return typeof w !== "undefined" && w.Capacitor?.isNativePlatform?.() === true;
}
