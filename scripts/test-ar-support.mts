/**
 * Pruebas de MEDIR CON LA CÁMARA (lib/design/ar-support.ts).
 *   npx tsx scripts/test-ar-support.mts
 */
import assert from "node:assert/strict";
import { looksLikeApple, hasWebXr, arSupportMessage, checkArSupport, distanceM, isSaneWallLength, isNativeApp } from "../lib/design/ar-support";

let n = 0;
const ok = (name: string, fn: () => void | Promise<void>) => { void Promise.resolve(fn()).then(() => { n++; console.log(`  ✓ ${name}`); if (n === TOTAL) process.stdout.write("") && console.log(`\n${n} pruebas OK`); }); };

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1";
const IPAD = "Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148";
const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36";
const DESKTOP = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0 Safari/537.36";
const yes = { isSessionSupported: async () => true };
const no = { isSessionSupported: async () => false };

ok("iPhone, iPad y Mac con tecla móvil se reconocen como Apple", () => {
  assert.equal(looksLikeApple(IPHONE), true);
  assert.equal(looksLikeApple(IPAD), true);
  assert.equal(looksLikeApple(ANDROID), false);
  assert.equal(looksLikeApple(DESKTOP), false);
});
ok("sin WebXR no hay realidad aumentada", () => {
  assert.equal(hasWebXr({}), false);
  assert.equal(hasWebXr({ xr: {} }), true);
});
ok("iPhone: se dice la verdad sin preguntarle al navegador (aunque tuviera xr)", async () => {
  const s = await checkArSupport({ userAgent: IPHONE, xr: yes });
  assert.deepEqual(s, { ok: false, reason: "ios" });
  assert.match(arSupportMessage(s), /iPhone/);
});
ok("Android con ARCore puede medir", async () => {
  assert.deepEqual(await checkArSupport({ userAgent: ANDROID, xr: yes }), { ok: true });
});
ok("Android sin ARCore: mensaje con qué hacer", async () => {
  const s = await checkArSupport({ userAgent: ANDROID, xr: no });
  assert.deepEqual(s, { ok: false, reason: "no_session" });
  assert.match(arSupportMessage(s), /flexómetro/);
});
ok("navegador sin WebXR (Firefox, un navegador interno)", async () => {
  const s = await checkArSupport({ userAgent: ANDROID });
  assert.deepEqual(s, { ok: false, reason: "no_xr" });
  assert.match(arSupportMessage(s), /Chrome/);
});
ok("si el navegador falla al preguntar no se traba", async () => {
  const s = await checkArSupport({ userAgent: ANDROID, xr: { isSessionSupported: async () => { throw new Error("x"); } } });
  assert.deepEqual(s, { ok: false, reason: "unknown" });
});
ok("todo mensaje de rechazo dice qué hacer y ninguno está vacío", () => {
  for (const reason of ["no_xr", "no_session", "ios", "unknown"] as const) {
    const m = arSupportMessage({ ok: false, reason });
    assert.ok(m.length > 40, reason);
  }
  assert.equal(arSupportMessage({ ok: true }), "Listo para medir con la cámara.");
});
ok("distancia entre dos puntos al centímetro, en el plano que sea", () => {
  assert.equal(distanceM({ x: 0, y: 0, z: 0 }, { x: 2.4, y: 0, z: 0 }), 2.4);
  assert.equal(distanceM({ x: 1, y: 0, z: 1 }, { x: 4, y: 0, z: 5 }), 5);
  assert.equal(distanceM({ x: 0, y: 0, z: 0 }, { x: 0, y: 2.6, z: 0 }), 2.6);
});
ok("una medida absurda (toque errado) no se acepta como muro", () => {
  assert.equal(isSaneWallLength(2.4), true);
  assert.equal(isSaneWallLength(0.03), false);
  assert.equal(isSaneWallLength(120), false);
  assert.equal(isSaneWallLength(NaN), false);
});

ok("la web sabe si corre dentro de la app (ahí la cámara y el LiDAR son nativos)", () => {
  assert.equal(isNativeApp({ Capacitor: { isNativePlatform: () => true } }), true);
  assert.equal(isNativeApp({ Capacitor: undefined }), false);
  assert.equal(isNativeApp({ Capacitor: {} }), false);
});

const TOTAL = 11;
