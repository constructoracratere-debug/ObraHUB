/**
 * Pruebas de VISTAS Y RENDER (lib/design/view-shots.ts) — cámara por vista y sol por hora.
 *   npx tsx scripts/test-view-shots.mts
 */
import assert from "node:assert/strict";
import { shotFor, sunDirection, hourLabel, shotFilename, boxRadius, SHOT_PRESETS, BACKGROUNDS } from "../lib/design/view-shots";

let n = 0;
const ok = (name: string, fn: () => void) => { fn(); n++; console.log(`  ✓ ${name}`); };

/** Una casa de 8 × 8 en planta, 6 m de alto (con zapatas hasta −1,5). Norte = +z. */
const box = { min: { x: -4, y: -1.5, z: -4 }, max: { x: 4, y: 4.5, z: 4 } };

console.log("\nVISTAS · la casa queda encuadrada completa");
ok("las siete vistas existen con su rótulo", () => { assert.equal(SHOT_PRESETS.length, 7); assert.ok(SHOT_PRESETS.every((p) => p.label && p.hint)); });
ok("la cámara siempre mira al centro del modelo", () => {
  const c = { x: 0, y: 1.5, z: 0 };
  for (const p of SHOT_PRESETS) { const s = shotFor(box, p.id); assert.ok(Math.abs(s.target.x - c.x) < 1e-9 && Math.abs(s.target.y - c.y) < 1e-9 && Math.abs(s.target.z - c.z) < 1e-9, p.id); }
});
ok("planta: la cámara queda exactamente arriba", () => { const s = shotFor(box, "planta"); assert.equal(s.pos.x, 0); assert.equal(s.pos.z, 0); assert.ok(s.pos.y > 4.5); });
ok("fachada sur: desde el sur (z negativo) y a la altura de la casa", () => { const s = shotFor(box, "sur"); assert.ok(s.pos.z < -4); assert.ok(Math.abs(s.pos.x) < 1e-9); assert.ok(s.pos.y > 1.5 && s.pos.y < 8); });
ok("fachada norte: desde el norte (z positivo)", () => { const s = shotFor(box, "norte"); assert.ok(s.pos.z > 4); });
ok("fachada este y oeste, cada una desde su lado", () => { assert.ok(shotFor(box, "este").pos.x > 4); assert.ok(shotFor(box, "oeste").pos.x < -4); });
ok("isométrica: sureste arriba; la otra, noroeste", () => { const a = shotFor(box, "iso"), b = shotFor(box, "iso2"); assert.ok(a.pos.x > 0 && a.pos.z < 0 && a.pos.y > 4.5); assert.ok(b.pos.x < 0 && b.pos.z > 0); });
ok("todo el modelo cabe en el encuadre (las 8 esquinas, vista isométrica y planta)", () => {
  for (const p of ["iso", "planta", "sur", "este"] as const) {
    for (const aspect of [16 / 9, 4 / 3, 9 / 16]) {
      const s = shotFor(box, p, aspect, 40);
      // cámara que mira al centro: "arriba" de la pantalla es +y (o −z en la vista de planta)
      const fwd = norm(sub(s.target, s.pos));
      const upRef = p === "planta" ? { x: 0, y: 0, z: -1 } : { x: 0, y: 1, z: 0 };
      const right = norm(cross(fwd, upRef)), up = cross(right, fwd);
      const halfV = Math.tan((40 * Math.PI) / 360);
      for (const x of [-4, 4]) for (const y of [-1.5, 4.5]) for (const z of [-4, 4]) {
        const d = sub({ x, y, z }, s.pos), depth = dot(d, fwd);
        assert.ok(depth > 0, `${p}: esquina detrás de la cámara`);
        const ty = Math.abs(dot(d, up) / depth) / halfV, tx = Math.abs(dot(d, right) / depth) / halfV / aspect;
        assert.ok(ty <= 1 && tx <= 1, `${p} ${aspect.toFixed(2)}: la esquina (${x},${y},${z}) se sale (${ty.toFixed(2)}, ${tx.toFixed(2)})`);
      }
    }
  }
});
ok("una pantalla vertical (móvil) aleja la cámara lo suficiente", () => { assert.ok(shotFor(box, "sur", 9 / 16).pos.z < shotFor(box, "sur", 16 / 9).pos.z); });
ok("un modelo chico o uno grande dan la misma foto", () => {
  const a = shotFor(box, "iso"), b = shotFor({ min: { x: -40, y: -15, z: -40 }, max: { x: 40, y: 45, z: 40 } }, "iso");
  assert.ok(Math.abs(a.pos.x / 10 - b.pos.x / 100) < 1e-9);
});
ok("un modelo de un punto no revienta", () => { const p = { min: { x: 0, y: 0, z: 0 }, max: { x: 0, y: 0, z: 0 } }; assert.equal(boxRadius(p), 1); assert.ok(Number.isFinite(shotFor(p, "iso").pos.x)); });

console.log("\nSOL · por la hora del día");
ok("de noche no hay sol", () => { assert.equal(sunDirection(5), null); assert.equal(sunDirection(19), null); });
ok("a las 6 sale por el este, rasante", () => { const s = sunDirection(6)!; assert.ok(s.x > 0.99 && Math.abs(s.y) < 0.02, JSON.stringify(s)); });
ok("a mediodía pasa alto, cargado al sur", () => { const s = sunDirection(12)!; assert.ok(s.y > 0.99, JSON.stringify(s)); assert.ok(s.z < 0); });
ok("a las 18 se mete por el oeste", () => { const s = sunDirection(18)!; assert.ok(s.x < -0.99 && Math.abs(s.y) < 0.02); });
ok("la mañana va del este al sur pasando por el sureste", () => { const s = sunDirection(9)!; assert.ok(s.x > 0.5 && s.z < 0 && s.y > 0.5, JSON.stringify(s)); });
ok("la tarde se mete por el suroeste", () => { const s = sunDirection(15)!; assert.ok(s.x < -0.5 && s.z < 0); });
ok("el sol siempre es un vector unitario", () => { for (let h = 6; h <= 18; h += 0.25) { const s = sunDirection(h)!; assert.ok(Math.abs(Math.hypot(s.x, s.y, s.z) - 1) < 1e-9); } });

console.log("\nRÓTULOS Y ARCHIVOS");
ok("hora bonita", () => { assert.equal(hourLabel(9.5), "09:30"); assert.equal(hourLabel(12), "12:00"); assert.equal(hourLabel(6.25), "06:15"); });
ok("nombre de archivo sin acentos ni espacios", () => { assert.equal(shotFilename("Dúplex Familiar 112 m²", "sur"), "vista-fachada-sur-duplex-familiar-112-m.png"); assert.equal(shotFilename("", "libre"), "vista-libre-modelo.png"); });
ok("cuatro fondos, y el primero deja el cielo original", () => { assert.equal(BACKGROUNDS.length, 4); assert.equal(BACKGROUNDS[0].id, "cielo"); assert.equal(BACKGROUNDS[0].color, null); });

console.log(`\n${n} pruebas OK`);

function sub(a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) { return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }; }
function dot(a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) { return a.x * b.x + a.y * b.y + a.z * b.z; }
function cross(a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) { return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x }; }
function norm(a: { x: number; y: number; z: number }) { const l = Math.hypot(a.x, a.y, a.z) || 1; return { x: a.x / l, y: a.y / l, z: a.z / l }; }
