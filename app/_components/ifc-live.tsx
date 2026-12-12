"use client";

import { useEffect, useRef, useState } from "react";
import { unitTransform, placeUnitPoint } from "@/lib/design/urban-place";
import { shotFor, sunDirection, boxCenter, boxRadius, hourLabel, shotFilename, SHOT_PRESETS, BACKGROUNDS, type ShotPreset } from "@/lib/design/view-shots";
import * as THREE from "three";
import { IfcAPI, IFCCOLUMN, IFCBEAM, IFCSLAB, IFCFOOTING, IFCWALLSTANDARDCASE, IFCWINDOW, IFCDOOR, IFCFURNISHINGELEMENT, IFCPLATE, IFCMEMBER, IFCDISCRETEACCESSORY, IFCBUILDINGELEMENTPART, IFCMECHANICALFASTENER, IFCREINFORCINGBAR, IFCCOVERING, IFCFLOWTERMINAL, IFCFLOWSEGMENT, IFCDISTRIBUTIONELEMENT, IFCSTAIRFLIGHT } from "web-ifc";
import type { FloorPlan } from "@/lib/design/schema";
import type { MiniUrbanizacion } from "@/lib/design/mass-housing";
import { buildPlumbingNetwork } from "@/lib/design/plumbing";
import { buildElectricalNetwork } from "@/lib/design/electrical";
import { planToIfc } from "@/lib/design/ifc";
import { mat3d, wallMatOf, roofMatOf, furnitureMatOf, type Mat3D } from "@/lib/design/materials3d";
import { STRUCTURE_LABELS } from "@/lib/design/schema";
import { MATERIALS, WALL_ASSEMBLIES } from "@/lib/design/materials";
import { LiveBuildStage } from "./live-build-stage";
import { renderMaterial, withUvs, buildEnvironment, makeSky, disposeSky, type RenderSky } from "@/lib/design/render-scene";
import { sunLightFor } from "@/lib/design/textures3d";

/** Categoría de pieza para AISLAR por disciplina (como Revit Isolate):
 *  estructura · arquitectura (muros/vanos/acabados) · mep. */
export type ParteCat = "estructura" | "arquitectura" | "mep" | "hidro" | "electrico" | "cerramiento" | "armadura";
type ViewMode = "render" | "realista" | "estructura" | "armadura" | "hidro" | "electrico" | "cerramiento" | "xray" | "ladrillo" | "bn" | "capas";

/** Clasifica una pieza por nombre/tipo — nuestros nombres son deterministas,
 *  así la categoría es exacta para TODOS los sistemas (E·C·F·madera). */
const RE_HIDRO = /sanitario|lavamanos|ducha|lavaplatos|lavadero|calentador|sif|tuber|hidr|agua\s*fr|agua\s*cal|desag|ventilaci|bajante|codo|tee|acople|pvc\s*san|pvc\s*pres|ras\b/i;
const RE_ELEC = /tablero|toma|interruptor|iluminaci|luminaria|bombill|cable|conduit|breaker|taco|diferencial|rcd|fase|neutro|tierra|electr|retie|cobre|circuito/i;
const catOf = (tId: number, name: string): ParteCat => {
  const n = name.toLowerCase();
  // ARMADURA: TODO el acero de refuerzo (barras, flejes, DAL, malla, ganchos)
  if (tId === IFCREINFORCINGBAR) return "armadura";
  if (/fleje|malla zap|dal ø|gancho/i.test(n)) return "armadura";
  // HIDRO: aparatos y tuberías sanitarias
  if (tId === IFCFLOWTERMINAL || tId === IFCFLOWSEGMENT) {
    return RE_HIDRO.test(n) ? "hidro" : "electrico";
  }
  if (RE_HIDRO.test(n)) return "hidro";
  if (RE_ELEC.test(n)) return "electrico";
  if (tId === IFCFURNISHINGELEMENT) return "arquitectura";
  // CERRAMIENTO: muros, pañetes, cubiertas y VANOS (ventanas y puertas).
  // La ventana es un vano del cerramiento: va aquí, no en arquitectura.
  if (tId === IFCWALLSTANDARDCASE || tId === IFCCOVERING || tId === IFCWINDOW || tId === IFCDOOR) return "cerramiento";
  if (/pañete|repello|mortero|estuco|pintura|estuc|marquesina|lucernario|tragaluz|voladizo|balc[oó]n|baranda/i.test(n)) return "cerramiento";
  // Por TIPO de entidad IFC — TODO lo estructural:
  if (tId === IFCCOLUMN || tId === IFCBEAM || tId === IFCFOOTING ||
      tId === IFCSTAIRFLIGHT || tId === IFCPLATE || tId === IFCMEMBER ||
      tId === IFCDISCRETEACCESSORY || tId === IFCBUILDINGELEMENTPART ||
      tId === IFCMECHANICALFASTENER) return "estructura";
  // MEP: tableros y cajas
  if (tId === IFCDISTRIBUTIONELEMENT) return "electrico";
  if (tId === IFCWALLSTANDARDCASE) return "cerramiento";
  // Fallback por nombre (nuestros propios IFC tienen nombres deterministas)
  if (/pletina|perno|anclaje|refuerzo|riostra|cumbrera|cercha|zapata|pedestal|excavaci/.test(n)) return "estructura";
  if (/columna|poste|montante|viga|solera|pedrestal/.test(n)) return "estructura";
  if (/el.ctrico|hidrosanitario|retie|ras\)/.test(n)) return "mep";
  if (/fald/.test(n)) return "cerramiento";
  if (/losa|placa de|contrapiso/.test(n)) return "estructura";
  if (/faldón|cubierta/.test(n)) return "cerramiento";
  return "arquitectura";
};

/**
 * 3D VIVO — el ambiente simultáneo 2D+3D: el IFC se regenera EN MEMORIA desde
 * el plano actual en cada edición (mover puerta/ventana/muro) y se renderiza
 * con web-ifc + three. Sin descargar nada: lo que ves es el modelo real.
 *
 * REALISMO Título E: cada malla se pinta por MATERIAL (ladrillo E.3, tierra/
 * madera E.4, concreto de confinamiento, vidrio, teja, porcelana…) con la
 * MISMA paleta del archivo IFC (materials3d, fuente única) + entorno PBR
 * (RoomEnvironment), tono ACES y sombras al piso. Modos: 🎨 Realista ·
 * 🩻 Rayos X (envolvente fantasma, estructura e instalaciones sólidas) ·
 * ⬛ Plot B/N.
 */
export function IfcLive({
  plan,
  mode = "all",
  urbanization = null,
}: {
  plan: FloorPlan;
  mode?: "all" | "structural";
  urbanization?: MiniUrbanizacion | null;
}) {
  const [showUrban, setShowUrban] = useState(true);
  const [nightMode, setNightMode] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const [status, setStatus] = useState<"init" | "loading" | "ok" | "error">("init");
  const [view, setView] = useState<ViewMode>(mode === "structural" ? "estructura" : "realista");
  const [ready2, setReady2] = useState(false); // dispara reintento manual
  const apiRef = useRef<IfcAPI | null>(null);
  const modelRef = useRef(-1);
  const revRef = useRef("");
  const viewRef = useRef<ViewMode>(view);
  viewRef.current = view;
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  // Material 3D de una malla: tipo + nombre + sistema. Los tipos de
  // Revit/CivilCAD (DiscreteAccessory, BuildingElementPart, etc.) se pintan
  // por NOMBRE (contienen 'Guadua', 'Acero', 'Esterilla', etc.).
  const lookOf = (tId: number, name: string): Mat3D => {
    const levels = Math.max(1, plan.levels ?? 1);
    const system = plan.structure?.system ?? "concreto";
    // Muros: mampostería confinada contemporánea colombiana = pañete estucado blanco cálido
    // con acentos arquitectónicos en ladrillo a la vista (porche/tímpano/antepecho), nunca "granja roja".
    if (tId === IFCWALLSTANDARDCASE) {
      if (system === "mamposteria_confinada" || system === "concreto") {
        if (/interior|divisi/i.test(name)) return { label: "Estuco interior blanco marfil", hex: 0xf4f1ea, roughness: 0.92, metalness: 0.0 };
        if (/t[ií]mpano|porche|acento|lateral|antepecho/i.test(name)) return mat3d(wallMatOf(system, "ext"));
        return { label: "Pañete estucado blanco cálido", hex: 0xeae6de, roughness: 0.88, metalness: 0.0 }; // contemporáneo
      }
      return mat3d(wallMatOf(system, /interior|divisi/i.test(name) ? "int" : "ext"));
    }
    // Cerchas y cumbrera metálicas de cubierta = ACERO
    if (tId === IFCBEAM && /cercha|cumbrera|par|metálic/i.test(name)) return mat3d(MATERIALS.acero);
    // Columnas/vigas/zapatas/escaleras de CONFINAMIENTO o pórtico = CONCRETO
    if (tId === IFCCOLUMN || tId === IFCBEAM || tId === IFCFOOTING || tId === IFCSTAIRFLIGHT) return mat3d(MATERIALS.concreto);
    // Acero estructural: pletinas, riostras, pernos, refuerzo
    if (tId === IFCPLATE || tId === IFCMEMBER || tId === IFCMECHANICALFASTENER || tId === IFCREINFORCINGBAR) return mat3d(MATERIALS.acero);
    // Ventanas = vidrio
    if (tId === IFCWINDOW) return mat3d(MATERIALS.vidrio);
    // Mobiliario
    if (tId === IFCFURNISHINGELEMENT) return mat3d(furnitureMatOf(name));
    // Cubierta
    if (tId === IFCSLAB && new RegExp(`Losa N${levels} `).test(name)) return mat3d(roofMatOf(system));
    // DiscreteAccessory / BuildingElementPart / FlowTerminal / Covering:
    // pintar por NOMBRE (Revit asigna materiales descriptivos como
    // 'Guadua angustifolia', 'Acero', 'Esterilla', 'Grout', etc.)
    if (tId === IFCDISCRETEACCESSORY || tId === IFCBUILDINGELEMENTPART || tId === IFCFLOWTERMINAL || tId === IFCCOVERING || tId === IFCFLOWSEGMENT || tId === IFCDISTRIBUTIONELEMENT) {
      return mat3d(name); // mat3d busca keywords: guadua→guadua, acero→acero, esterilla→tierra...
    }
    // Aparatos MEP a la vista: porcelana y metal antes que el color de red.
    if (/Inodoro|Lavamanos|Ducha|Lavaplatos/.test(name)) return mat3d("Porcelana sanitaria");
    if (/Calentador|Lavadero/.test(name)) return mat3d("Metal electrodoméstico");
    return mat3d(name); // keywords: concreto/madera/vidrio/guadua/acero/eléctrico/hidro/porcelana…
  };

  /** Material three según MODO — realista usa la paleta completa.
   *  Se CACHEA por caso: antes se creaba un material por malla en cada cambio
   *  de vista (miles de objetos vivos que el GPU nunca soltaba). */
  const modeMatCache = useRef(new Map<string, THREE.MeshStandardMaterial>());
  const materialFor = (look: Mat3D, ghost: boolean, modo: ViewMode, cat?: ParteCat): THREE.MeshStandardMaterial => {
    const key = `${modo}|${ghost ? 1 : 0}|${cat ?? ""}|${look.hex}|${look.roughness}|${look.metalness}|${look.opacity ?? ""}|${look.emissive ?? ""}`;
    let m = modeMatCache.current.get(key);
    if (!m) { m = materialForRaw(look, ghost, modo, cat); modeMatCache.current.set(key, m); }
    return m;
  };
  const materialForRaw = (look: Mat3D, ghost: boolean, modo: ViewMode, cat?: ParteCat): THREE.MeshStandardMaterial => {
    // ladrillo/capas usan la paleta realista (la magia la pone el efecto)
    const m = modo === "ladrillo" || modo === "capas" ? "realista" : modo;
    // AISLAR por disciplina: la que manda va a COLOR COMPLETO, el resto
    // queda en fantasma mínimo (se apaga el que no toca).
    if (m === "estructura" || m === "armadura" || m === "hidro" || m === "electrico" || m === "cerramiento") {
      const manda =
        m === "estructura" ? cat === "estructura"
        : m === "armadura" ? cat === "armadura"
        : m === "hidro" ? cat === "hidro" || cat === "mep"
        : m === "electrico" ? cat === "electrico" || cat === "mep"
        : cat === "cerramiento";
      if (manda) {
        const isRebar = m === "armadura";
        const isMep = m === "hidro" || m === "electrico";
        return new THREE.MeshStandardMaterial({
          color: isRebar ? 0xff8c2b : look.hex,
          roughness: isRebar ? 0.35 : look.roughness,
          metalness: isRebar ? 0.65 : look.metalness,
          // Acero y MEP brillan para leerse nítidos a escala de edificio
          emissive: isRebar ? 0xcc5500 : look.emissive ?? (isMep ? look.hex : 0x000000),
          emissiveIntensity: isRebar ? 0.55 : isMep ? 1.0 : 0,
          side: THREE.DoubleSide,
        });
      }
      return new THREE.MeshStandardMaterial({ color: 0x9db8cc, transparent: true, opacity: m === "armadura" ? 0.05 : 0.06, roughness: 1, metalness: 0, side: THREE.DoubleSide, depthWrite: false });
    }
    if (m === "xray" && ghost) {
      // Rayos X: envolvente translúcida — estructura, MEP y vidrio sólidos.
      return new THREE.MeshStandardMaterial({ color: 0x8fb7d8, transparent: true, opacity: 0.07, roughness: 1, metalness: 0, side: THREE.DoubleSide, depthWrite: false });
    }
    if (m === "bn") {
      // Plot B/N: la lámina en 3D — blancos/grises por masa, vidrio tenue.
      const v = look.opacity != null ? 200 : look.metalness > 0.5 ? 120 : 165;
      return new THREE.MeshStandardMaterial({ color: new THREE.Color(v / 255, v / 255, v / 255), roughness: 0.9, metalness: 0, transparent: look.opacity != null, opacity: look.opacity != null ? 0.35 : 1, side: THREE.DoubleSide });
    }
    return new THREE.MeshStandardMaterial({
      color: look.hex,
      roughness: look.roughness,
      metalness: look.metalness,
      transparent: look.opacity != null,
      opacity: look.opacity ?? 1,
      emissive: look.emissive ?? 0x000000,
      side: THREE.DoubleSide,
    });
  };

  // ── 🧱 MAQUETA ESTRUCTURAL POR CAPAS (modo "capas") ────────────────────
  // Muestra de muro EXPLOTADA del sistema del plan (WALL_ASSEMBLIES, fuente
  // única): cada capa con SU material y espesor real rotulado, más la pieza
  // estructural característica — mampostería E.3: columna de confinamiento
  // con ACERO (4Ø + estribos) y viga cadena · bahareque E.4: encementado
  // cemento, embutido (esterilla+arcilla) y tabique de GUADUA. Determinista.
  // ── 🔍 LADRILLO x LADRILLO (LOD 400, modo "ladrillo") ────────────────────
  // Cada muro de mampostería se descompone en UNIDADES H-10 individuales
  // (0.30×0.10 cara, junta 1cm, tila corrida con traba) vía InstancedMesh:
  // 5.000+ ladrillos en UN draw call. Los muros ya llegan partidos por
  // tramo/antepecho/dintel → los vanos quedan EXACTOS. Determinista desde
  // el IFC en memoria; el archivo queda limpio (las UNIDADES exactas ya
  // viajan en el takeoff del pasaporte).
  const [ladrilloN, setLadrilloN] = useState(0);
  /**
   * 🧱 CERRAMIENTO LOD 400 — cada muro de mampostería se descompone en
   * UNIDADES H-10 individuales (0.30×0.10 cara, junta 1 cm, tila corrida con
   * traba) vía InstancedMesh: miles de ladrillos en UN draw call. Los muros
   * llegan partidos por tramo/antepecho/dintel → los vanos quedan EXACTOS.
   * La JUNTA DE MORTERO 1:4 se ve como el fondo gris claro entre piezas.
   * Determinista desde el IFC en memoria (el archivo queda limpio).
   */
  const buildLadrillos = (): THREE.Group | null => {
    const system = plan.structure?.system ?? "concreto";
    if (!["mamposteria_confinada", "concreto", "mixto"].includes(system)) return null;
    const store = (sceneRef as any)?.meshes as Array<{ mesh: THREE.Mesh; cat?: ParteCat; tId?: number; scaled?: boolean }> | undefined;
    if (!store?.length) return null;
    const boxes: Array<THREE.Box3> = [];
    for (const it of store) {
      if (it.tId !== IFCWALLSTANDARDCASE) continue;
      // Excluir tímpanos triangulares: su Box3 es un rectángulo y taparía el corte a 30%
      if (/t[ií]mpano/i.test((it as any).name ?? "")) continue;
      const b = new THREE.Box3().setFromObject(it.mesh, true);
      if (b.isEmpty()) continue;
      const sx = b.max.x - b.min.x, sy = b.max.y - b.min.y, sz = b.max.z - b.min.z;
      // Muro = caja delgada (≤0.35) y con altura real (≥0.25: admite antepecho
      // y dintel de vano). Los tímpanos triangulares se excluyen (no son caja).
      if (Math.min(sx, sz) <= 0.35 && sy >= 0.25 && it.cat === "cerramiento") boxes.push(b);
    }
    if (!boxes.length) return null;
    const L = 0.30, H = 0.10, J = 0.012; // unidad H-10 + junta de pega 1:4
    const tmp = new THREE.Object3D();
    const base = new THREE.Color(0xb04a26);
    let seed = 1;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647); // determinista
    // Un InstancedMesh por ESPESOR de muro distinto (el ladrillo de 10 cm
    // interior no hereda el espesor del de 15 cm exterior).
    const groups = new Map<number, { mats: THREE.Matrix4[]; colors: THREE.Color[] }>();
    let total = 0;
    for (const b of boxes) {
      const sx = b.max.x - b.min.x, sy = b.max.y - b.min.y, sz = b.max.z - b.min.z;
      const depth = Math.max(Math.min(sx, sz), 0.10);
      const alongX = sx >= sz;
      const run = alongX ? sx : sz;
      const rows = Math.floor((sy + 0.001) / H);
      const grp = groups.get(depth) ?? { mats: [], colors: [] };
      for (let r = 0; r < rows; r++) {
        const y = b.min.y + r * H + H / 2;
        const offset = (r % 2) * (L / 2); // traba media pie
        let p = -offset;
        while (p + L <= run + 0.001) {
          if (p >= -0.001) {
            const cx = alongX ? b.min.x + p + L / 2 : b.min.x + sx / 2;
            const cz = alongX ? b.min.z + sz / 2 : b.min.z + p + L / 2;
            tmp.position.set(cx, y, cz);
            tmp.rotation.set(0, alongX ? 0 : Math.PI / 2, 0);
            tmp.scale.set(1, 1, 1);
            tmp.updateMatrix();
            grp.mats.push(tmp.matrix.clone());
            grp.colors.push(base.clone().offsetHSL(0, 0, (rnd() - 0.5) * 0.06)); // cocción
            total++;
          }
          p += L + J;
        }
      }
      groups.set(depth, grp);
    }
    if (total === 0) return null;
    const g = new THREE.Group();
    // 1) MASA DE MORTERO REHUNDIDA: 2.4 cm más delgada que el muro para que
    //    los ladrillos sobresalgan por ambas caras y el mortero SOLO se vea en
    //    las juntas de 1 cm (antes era más gruesa y enterraba los ladrillos).
    const mortarMat = new THREE.MeshStandardMaterial({ color: 0xc9c2b4, roughness: 1, metalness: 0 });
    for (const mb of boxes) {
      const sx = mb.max.x - mb.min.x, sy = mb.max.y - mb.min.y, sz = mb.max.z - mb.min.z;
      const alongX = sx >= sz;
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(alongX ? sx : Math.max(0.04, sx - 0.024), sy, alongX ? Math.max(0.04, sz - 0.024) : sz),
        mortarMat,
      );
      m.position.set((mb.min.x + mb.max.x) / 2, (mb.min.y + mb.max.y) / 2, (mb.min.z + mb.max.z) / 2);
      g.add(m);
    }
    // 2) LADRILLOS: un InstancedMesh por espesor (sobresalen 6 mm sobre la junta de mortero).
    for (const [depth, grp] of groups) {
      if (!grp.mats.length) continue;
      const geo = new THREE.BoxGeometry(L - J, H - J, Math.max(0.06, depth - 0.008));
      const im = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0.02 }), grp.mats.length);
      grp.mats.forEach((m, i) => { im.setMatrixAt(i, m); im.setColorAt(i, grp.colors[i]); });
      im.castShadow = true; im.receiveShadow = true;
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      g.add(im);
    }
    setLadrilloN(total);
    return g;
  };

  const etiqueta = (texto: string): THREE.Sprite => {
    const cv = document.createElement("canvas");
    cv.width = 640; cv.height = 140;
    const ctx = cv.getContext("2d")!;
    ctx.fillStyle = "rgba(7,13,26,0.88)";
    ctx.fillRect(0, 0, 640, 140);
    ctx.strokeStyle = "rgba(120,180,140,0.5)"; ctx.strokeRect(2, 2, 636, 136);
    ctx.font = "bold 56px Arial";
    ctx.fillStyle = "#d7ffe4";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(texto, 320, 72, 610);
    const tex = new THREE.CanvasTexture(cv);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true }));
    sp.scale.set(2.6, 0.57, 1);
    return sp;
  };

  const buildCapas = (): THREE.Group => {
    const g = new THREE.Group();
    const system = plan.structure?.system ?? "concreto";
    const asm = WALL_ASSEMBLIES[system as keyof typeof WALL_ASSEMBLIES] ?? WALL_ASSEMBLIES.concreto;
    const HL = 2.6; // largo de la muestra de muro
    // Capas explotadas a lo largo de X: espesor VISUAL mínimo 0.09, real en
    // la etiqueta (cm). Orden: exterior → interior.
    const capas = [...asm.ext.layers];
    const conPintura = ["mamposteria_confinada", "bahareque_encamisado"].includes(system);
    if (conPintura) capas.unshift({ name: "Pintura exterior (vinílica)", thickness: 0.004 });
    let x = 0;
    const centros: Array<{ x: number; w: number }> = [];
    for (const l of capas) {
      const w = Math.max(l.thickness, 0.09);
      const look = mat3d(l.name) ?? mat3d("genérico");
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(w, 1.15, HL),
        new THREE.MeshStandardMaterial({ color: look.hex, roughness: look.roughness, metalness: look.metalness }),
      );
      mesh.position.set(x + w / 2, 1.0, 0);
      mesh.castShadow = true; mesh.receiveShadow = true;
      g.add(mesh);
      const cm = Math.round(l.thickness * 100);
      const tag = etiqueta(`${l.name.replace(/ ?e=[0-9.]+ ?(cm|mm)? ?/i, "")} · ${cm === 0 ? "0.4" : cm} cm`);
      tag.position.set(x + w / 2, 0.28, HL / 2 + 0.05);
      g.add(tag);
      centros.push({ x: x + w / 2, w });
      x += w + 0.42;
    }
    if (conPintura) {
      const w = 0.06;
      const pint = new THREE.Mesh(new THREE.BoxGeometry(w, 1.15, HL),
        new THREE.MeshStandardMaterial({ color: 0xf2f4f0, roughness: 0.35 }));
      pint.position.set(x + w / 2, 1.0, 0); pint.castShadow = true;
      g.add(pint);
      const t = etiqueta("Pintura interior (vinílica) · 0.4 cm");
      t.position.set(x + w / 2, 0.28, HL / 2 + 0.05);
      g.add(t);
      x += w + 0.42;
    }
    // TÍTULO: el sistema a la vista (arriba de todo).
    const sysLabel = etiqueta(`SISTEMA: ${(STRUCTURE_LABELS[system as keyof typeof STRUCTURE_LABELS] ?? system).toUpperCase()}`);
    sysLabel.position.set(x / 2, 2.05, 0);
    sysLabel.scale.set(4.4, 0.75, 1);
    g.add(sysLabel);
    // PIEZA ESTRUCTURAL característica, a la derecha de las capas.
    const bx = x + 0.9;
    const steel = new THREE.MeshStandardMaterial({ color: 0xb9c3cc, roughness: 0.32, metalness: 0.85 });
    const concretoM = new THREE.MeshStandardMaterial({ color: 0xb6b3a8, roughness: 0.88 });
    const maderaM = new THREE.MeshStandardMaterial({ color: 0x9a6a3f, roughness: 0.72 });
    const guaduaM3 = new THREE.MeshStandardMaterial({ color: 0xc8a44a, roughness: 0.6, metalness: 0.05 });
    if (system === "mamposteria_confinada") {
      // COLUMNA de confinamiento 0.30×0.30 con ACERO: 4Ø verticales + estribos
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.46, 1.5, 0.46), concretoM);
      col.position.set(bx, 0.95, 0.6); col.castShadow = true; g.add(col);
      const colMat = new THREE.MeshStandardMaterial({ color: 0xb6b3a8, transparent: true, opacity: 0.42, roughness: 0.88 });
      col.material = colMat;
      for (const [dx, dz] of [[-0.13, -0.13], [0.13, -0.13], [-0.13, 0.13], [0.13, 0.13]]) {
        const rebar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.5, 10), steel);
        rebar.position.set(bx + dx, 0.95, 0.6 + dz);
        g.add(rebar);
      }
      for (const yE of [0.45, 0.95, 1.45]) {
        const est = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.018, 8, 4), steel);
        est.rotation.x = Math.PI / 2; est.rotation.z = Math.PI / 4;
        est.position.set(bx, yE, 0.6);
        g.add(est);
      }
      const tc = etiqueta("Columna confinamiento 30×30 · 4Ø3/8\" + estribos Ø1/4\"@0.15 (E.3)");
      tc.position.set(bx, 0.12, 0.6); tc.scale.set(3.4, 0.75, 1); g.add(tc);
      // VIGA CADENA con 4Ø
      const vig = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.34, 0.4),
        new THREE.MeshStandardMaterial({ color: 0xb6b3a8, transparent: true, opacity: 0.42, roughness: 0.88 }));
      vig.position.set(bx + 0.4, 0.36, -1.0); vig.castShadow = true; g.add(vig);
      for (const dz of [-0.12, 0.12]) for (const dy of [-0.09, 0.09]) {
        const rb = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 2.2, 8), steel);
        rb.rotation.z = Math.PI / 2;
        rb.position.set(bx + 0.4, 0.36 + dy, -1.0 + dz);
        g.add(rb);
      }
      const tv = etiqueta("Viga cadena (amarre) 30×25 · concreto + 4Ø — recibe CERCHA");
      tv.position.set(bx + 0.4, -0.28, -1.0); tv.scale.set(3.2, 0.7, 1); g.add(tv);
    } else if (system === "acero_estructural") {
      // TÍTULO F: columna PERFIL I + placa base + anclajes + PLETINA con
      // PERNOS y una RIOSTRA L — la unión articulada de la norma (F.4).
      const perfilI = new THREE.Shape();
      const bf = 0.16, dI = 0.16, tf2 = 0.012, tw = 0.008;
      perfilI.moveTo(-bf / 2, dI / 2); perfilI.lineTo(bf / 2, dI / 2);
      perfilI.lineTo(bf / 2, dI / 2 - tf2); perfilI.lineTo(tw / 2, dI / 2 - tf2);
      perfilI.lineTo(tw / 2, -dI / 2 + tf2); perfilI.lineTo(bf / 2, -dI / 2 + tf2);
      perfilI.lineTo(bf / 2, -dI / 2); perfilI.lineTo(-bf / 2, -dI / 2);
      perfilI.lineTo(-bf / 2, -dI / 2 + tf2); perfilI.lineTo(-tw / 2, -dI / 2 + tf2);
      perfilI.lineTo(-tw / 2, dI / 2 - tf2); perfilI.lineTo(-bf / 2, dI / 2 - tf2);
      perfilI.closePath();
      const colI = new THREE.Mesh(
        new THREE.ExtrudeGeometry(perfilI, { depth: 1.5, bevelEnabled: false }),
        steel,
      );
      colI.rotation.x = -Math.PI / 2;
      colI.position.set(bx, 0.02, 1.35);
      colI.castShadow = true; g.add(colI);
      const tc = etiqueta("Columna I A36 160×160 · perfil laminado (Título F)");
      tc.position.set(bx, 1.85, 1.35); tc.scale.set(3.8, 0.75, 1); g.add(tc);
      // placa base + anclajes
      const pb = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.012, 0.24), steel);
      pb.position.set(bx, 0.006, 1.35); pb.castShadow = true; g.add(pb);
      for (const dz of [-0.06, 0.06]) {
        const an = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.34, 10), steel);
        an.position.set(bx, -0.15, 1.35 + dz); g.add(an);
      }
      const tp = etiqueta("Placa base e=12 + anclajes A325 Ø5/8 (2)");
      tp.position.set(bx, 0.35, 1.35); tp.scale.set(3.2, 0.6, 1); g.add(tp);
      // pletina con pernos + riostra L
      const pl = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.30, 0.30), steel);
      pl.position.set(bx + 0.10, 0.95, 0.35); g.add(pl);
      for (const dy of [0.08, -0.05]) for (const dz of [0.08, -0.06]) {
        const pe = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.06, 10), steel);
        pe.rotation.z = Math.PI / 2;
        pe.position.set(bx + 0.11, 0.95 + dy, 0.35 + dz); g.add(pe);
      }
      const rio = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.05, 0.05), steel);
      rio.position.set(bx + 0.45, 1.25, 0.35);
      rio.rotation.z = Math.PI / 5; g.add(rio);
      const tu = etiqueta("Pletina 300×300 e=8 + 4 PERNOS A325 + Riostra L (F.4)");
      tu.position.set(bx + 0.45, 0.55, 0.35); tu.scale.set(3.6, 0.7, 1); g.add(tu);
    } else if (system === "madera") {
      // TIMBER: nudo empernado — poste + viga + pletinas + pernos.
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.15, 1.5, 0.15), maderaM);
      post.position.set(bx, 0.8, 0.6); post.castShadow = true; g.add(post);
      const vig = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.18, 0.15), maderaM);
      vig.position.set(bx + 0.55, 1.45, 0.6); g.add(vig);
      const plm = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.16, 0.16), steel);
      plm.position.set(bx + 0.09, 1.45, 0.6); g.add(plm);
      for (const dz of [-0.045, 0.045]) {
        const pe = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.14, 10), steel);
        pe.rotation.z = Math.PI / 2;
        pe.position.set(bx + 0.09, 1.45, 0.6 + dz); g.add(pe);
      }
      const tn = etiqueta("Nudo timber: pletina + 2 pernos Ø5/8 (unión empernada)");
      tn.position.set(bx + 0.55, 0.35, 0.6); tn.scale.set(3.8, 0.7, 1); g.add(tn);
    } else {
      // BAHAREQUE / otros: TABIQUE de guadua (montantes) como pieza viva
      const tab = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.5, 1.6), maderaM);
      tab.position.set(bx, 0.95, 0.2); tab.castShadow = true; g.add(tab);
      for (let i = 0; i < 4; i++) {
        const m = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.5, 12), guaduaM3);
        m.position.set(bx, 0.95, -0.45 + i * 0.42);
        g.add(m);
      }
      const tt = etiqueta("TABIQUE: montantes de guadua G.12 + esterilla (diafragma E.4)");
      tt.position.set(bx, 0.12, 0.2); tt.scale.set(3.6, 0.75, 1); g.add(tt);
      const emb = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.1, 1.2),
        new THREE.MeshStandardMaterial({ color: 0x8d6a40, roughness: 0.95 }));
      emb.position.set(bx + 0.55, 0.9, 0.2); g.add(emb);
      const te = etiqueta("EMBUTIDO: esterilla + arcilla");
      te.position.set(bx + 0.55, 0.12, 0.2); te.scale.set(2.4, 0.55, 1); g.add(te);
    }
    return g;
  };

  /** Código de colores de Armadura: longitudinales (naranja), flejes cerrados
   *  (cyan), traslapos 6m (amarillo), alambre #18 (plata), ganchos 135° (rojo). */
  const barShade = (name: string): { key: string; hex: number; em: number } => {
    const nm = name.toLowerCase();
    if (/alambre|amarre/i.test(nm)) return { key: "amarre", hex: 0xf1f5f9, em: 0x64748b };
    if (/gancho/i.test(nm)) return { key: "gancho", hex: 0xef4444, em: 0x991b1b };
    if (/\[t[2-9]|traslapo/i.test(nm)) return { key: "traslapo", hex: 0xfacc15, em: 0x854d0e };
    if (/fleje|estribo/i.test(nm)) return { key: "fleje", hex: 0x38bdf8, em: 0x0369a1 };
    return { key: "barra", hex: 0xf97316, em: 0x9a3412 };
  };

  /**
   * 🔩 ARMADURA LIVIANA: cada barra es una malla propia (2.000+ por casa), y
   * dibujarlas una a una — con todo lo demás de fantasma transparente —
   * trababa el visor. Aquí las barras se FUNDEN en 5 mallas (una por color) y
   * el contexto en 2: columnas, vigas y zapatas por un lado y las LOSAS
   * (contrapiso, entrepiso, cubierta) por otro, translúcidas para ver la
   * malla dentro. 7 dibujos en total, sin objetos transparentes de más.
   */
  const ensureArmadura = async (
    scene: any,
    store: Array<{ mesh: THREE.Mesh; cat?: ParteCat; tId?: number; name?: string }>,
  ): Promise<THREE.Group | null> => {
    const key = `${store.length}:${store[store.length - 1]?.mesh.uuid ?? ""}`;
    if (scene.armadura?.userData?.key === key) return scene.armadura;
    if (scene.armadura) { scene.remove(scene.armadura); scene.armadura.traverse((o: THREE.Mesh) => o.geometry?.dispose?.()); }
    const { mergeGeometries } = await import("three/examples/jsm/utils/BufferGeometryUtils.js");
    scene.root?.updateMatrixWorld?.(true);
    const bars = new Map<string, THREE.BufferGeometry[]>();
    const hosts: THREE.BufferGeometry[] = [];
    const slabs: THREE.BufferGeometry[] = [];
    for (const it of store) {
      const name = it.name ?? it.mesh.name ?? "";
      let bucket: THREE.BufferGeometry[] | null = null;
      if (it.cat === "armadura") {
        const k = barShade(name).key;
        bucket = bars.get(k) ?? [];
        bars.set(k, bucket);
      } else if (it.tId === IFCSLAB && !/balc[oó]n/i.test(name)) bucket = slabs;
      else if (it.cat === "estructura" && !/excavaci|relleno|pis[oó]n/i.test(name)) bucket = hosts;
      if (!bucket) continue;
      const src = it.mesh.geometry;
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", src.getAttribute("position").clone());
      g.setAttribute("normal", src.getAttribute("normal").clone());
      const idx = src.getIndex();
      if (idx) g.setIndex(idx.clone());
      g.applyMatrix4(it.mesh.matrixWorld);
      bucket.push(g);
    }
    const g = new THREE.Group();
    g.name = "armadura-fundida";
    const add = (list: THREE.BufferGeometry[], mat: THREE.Material, order: number) => {
      if (!list.length) return;
      const geo = mergeGeometries(list, false);
      list.forEach((x) => x.dispose());
      if (!geo) return;
      const m = new THREE.Mesh(geo, mat);
      m.renderOrder = order;
      g.add(m);
    };
    for (const [k, list] of bars) {
      const s = barShade(k === "amarre" ? "alambre" : k === "gancho" ? "gancho" : k === "traslapo" ? "traslapo" : k === "fleje" ? "fleje" : "");
      add(list, new THREE.MeshStandardMaterial({ color: s.hex, emissive: s.em, emissiveIntensity: 0.45, roughness: 0.3, metalness: 0.65 }), 0);
    }
    add(hosts, new THREE.MeshStandardMaterial({ color: 0x9fb3c8, transparent: true, opacity: 0.10, roughness: 1, metalness: 0, depthWrite: false, side: THREE.DoubleSide }), 1);
    add(slabs, new THREE.MeshStandardMaterial({ color: 0x8fb7d8, transparent: true, opacity: 0.30, roughness: 0.9, metalness: 0, depthWrite: false, side: THREE.DoubleSide }), 2);
    g.userData.key = key;
    g.userData.bars = [...bars.values()].reduce((n, l) => n + l.length, 0);
    scene.armadura = g;
    scene.add(g);
    return g;
  };

  // Aplicar modo a las mallas ya generadas (sin regenerar el IFC).
  useEffect(() => {
    const scene = sceneRef.current as any;
    const store = (sceneRef as any)?.meshes as Array<{ mesh: THREE.Mesh; look: Mat3D; ghost: boolean; cat?: ParteCat; edges?: THREE.LineSegments; tId?: number; scaled?: boolean }> | undefined;
    const root: THREE.Group | undefined = scene?.root;
    // 🧱 CAPAS: maqueta explotada del sistema — el modelo se oculta.
    if (view === "capas") {
      if (!scene) return;
      const rev = JSON.stringify([plan.structure, plan.levels]).slice(0, 600);
      if (scene.capasRev !== rev || !scene.capas) {
        if (scene.capas) { scene.remove(scene.capas); }
        try { scene.capas = buildCapas(); } catch { scene.capas = new THREE.Group(); }
        scene.capasRev = rev;
        scene.add(scene.capas);
      }
      scene.capas.visible = true;
      if (root) root.visible = false;
      const grid: THREE.GridHelper | undefined = scene.grid;
      const capas: THREE.Group = scene.capas;
      capas.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(capas, true);
      const center = box.getCenter(new THREE.Vector3());
      const size = box.getSize(new THREE.Vector3()).length() || 8;
      if (grid) grid.position.set(center.x, box.min.y, center.z);
      const gnd: THREE.Mesh | undefined = scene.ground;
      if (gnd) gnd.position.set(center.x, box.min.y + 0.01, center.z);
      const sun: THREE.DirectionalLight | undefined = scene.sun;
      if (sun) { sun.castShadow = true; sun.position.set(center.x + size, box.max.y + size, center.z + size * 0.6); sun.target.position.copy(center); scene.add(sun.target); }
      const cam: THREE.PerspectiveCamera = scene.cam;
      const ctl = scene.ctl;
      if (cam && ctl) {
        ctl.target.copy(center);
        const dir = new THREE.Vector3(0.55, 0.5, 0.85).normalize();
        cam.position.copy(center.clone().add(dir.multiplyScalar(size * 1.25)));
        cam.near = size / 200; cam.far = size * 30; cam.updateProjectionMatrix();
        ctl.update();
      }
      const ren: THREE.WebGLRenderer | undefined = scene.ren;
      if (ren) ren.shadowMap.enabled = true;
      return;
    }
    if (scene?.capas) scene.capas.visible = false;
    // 🧱 CERRAMIENTO (LOD 400): los muros sólidos se OCULTAN y en su lugar se
    // instancian las unidades H-10 1 a 1 con su junta de mortero (cacheado por
    // revisión del plan). Ventanas y puertas quedan SÓLIDAS y con marco para
    // que los vanos se lean claramente delimitados.
    if (view === "cerramiento") {
      if (!scene) return;
      const rev = JSON.stringify([plan.structure, plan.rooms, plan.doors, plan.windows, plan.levels]).slice(0, 600);
      if (scene.ladrilloRev !== rev || !scene.ladrillo) {
        if (scene.ladrillo) { scene.remove(scene.ladrillo); setLadrilloN(0); }
        scene.ladrillo = buildLadrillos();
        scene.ladrilloRev = rev;
        if (scene.ladrillo) scene.add(scene.ladrillo);
      }
      if (scene.ladrillo) scene.ladrillo.visible = true;
      for (const it of store ?? []) {
        const isWall = it.tId === IFCWALLSTANDARDCASE;
        const isGable = /t[ií]mpano/i.test((it as any).name ?? "");
        // Armadura oculta (liviano). Muro rectangular sólido: oculto si hay
        // ladrillos instanciados; el tímpano triangular SIEMPRE queda visible.
        it.mesh.visible = it.cat !== "armadura" && !(isWall && !isGable && !!scene.ladrillo && it.cat === "cerramiento");
        if (it.cat === "armadura") continue;
        const name = (it as any).name as string | undefined;
        if (it.tId === IFCWINDOW) {
          // VENTANA: vidrio celeste sólido + brillo — el vano se delimita.
          it.mesh.material = new THREE.MeshStandardMaterial({ color: 0x7fc4e8, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.85, emissive: 0x2b6f95, emissiveIntensity: 0.5, side: THREE.DoubleSide });
        } else if (it.tId === IFCDOOR) {
          // PUERTA: madera sólida, opaca.
          it.mesh.material = new THREE.MeshStandardMaterial({ color: 0x8b5a2b, roughness: 0.7, metalness: 0.05, side: THREE.DoubleSide });
        } else if (isWall || it.cat === "cerramiento") {
          // Pañetes/estucos/pintura: translúcidos para no tapar el ladrillo.
          it.mesh.material = new THREE.MeshStandardMaterial({ color: 0xd9d2c5, transparent: true, opacity: 0.12, roughness: 1, metalness: 0, side: THREE.DoubleSide, depthWrite: false });
        } else {
          it.mesh.material = new THREE.MeshStandardMaterial({ color: 0x9db8cc, transparent: true, opacity: 0.06, roughness: 1, metalness: 0, side: THREE.DoubleSide, depthWrite: false });
        }
        it.mesh.castShadow = it.tId === IFCWINDOW || it.tId === IFCDOOR;
        it.mesh.receiveShadow = false;
      }
      const focus = scene.ladrillo ?? root;
      if (focus) {
        const box = new THREE.Box3().setFromObject(focus, true);
        if (!box.isEmpty()) {
          const center = box.getCenter(new THREE.Vector3());
          const size = box.getSize(new THREE.Vector3()).length() || 10;
          const grid: THREE.GridHelper | undefined = scene.grid;
          if (grid) grid.position.set(center.x, box.min.y, center.z);
          const gnd: THREE.Mesh | undefined = scene.ground;
          if (gnd) gnd.position.set(center.x, box.min.y + 0.01, center.z);
          const sun: THREE.DirectionalLight | undefined = scene.sun;
          if (sun) { sun.castShadow = true; sun.position.set(center.x + size, box.max.y + size, center.z + size * 0.6); sun.target.position.copy(center); scene.add(sun.target); }
          const cam: THREE.PerspectiveCamera = scene.cam, ctl = scene.ctl;
          if (cam && ctl) {
            ctl.target.copy(center);
            const dir = new THREE.Vector3(0.6, 0.45, 0.8).normalize();
            cam.position.copy(center.clone().add(dir.multiplyScalar(size * 1.15)));
            cam.near = size / 200; cam.far = size * 30; cam.updateProjectionMatrix();
            ctl.update();
          }
        }
      }
      const ren: THREE.WebGLRenderer | undefined = scene.ren;
      if (ren) ren.shadowMap.enabled = true;
      return;
    }
    // salir del modo: ocultar ladrillos instanciados — PERO ocultar armadura
    // fuera de su vista (1,500+ barras invisibles mantienen el 3D liviano).
    if (scene?.ladrillo) { scene.ladrillo.visible = false; }
    for (const it of store ?? []) it.mesh.visible = it.cat !== "armadura" || view === "armadura";
    if (root) root.visible = true;
    // 🔩 ARMADURA: nada de la escena normal se dibuja; entra el grupo fundido.
    if ((view as ViewMode) === "armadura") {
      for (const it of store ?? []) it.mesh.visible = false;
      if (scene?.armadura) scene.armadura.visible = false;
      let cancelled = false;
      (async () => {
        const g = store?.length ? await ensureArmadura(scene, store) : null;
        if (cancelled || !g) return;
        g.visible = true;
        const box = new THREE.Box3().setFromObject(g, true);
        if (!box.isEmpty()) {
          const center = box.getCenter(new THREE.Vector3());
          const size = box.getSize(new THREE.Vector3()).length() || 10;
          scene.grid?.position.set(center.x, box.min.y, center.z);
          scene.ground?.position.set(center.x, box.min.y + 0.01, center.z);
          const cam: THREE.PerspectiveCamera = scene.cam, ctl = scene.ctl;
          if (cam && ctl) {
            ctl.target.copy(center);
            const dir = new THREE.Vector3(0.6, 0.45, 0.8).normalize();
            cam.position.copy(center.clone().add(dir.multiplyScalar(size * 1.15)));
            cam.near = size / 200; cam.far = size * 30; cam.updateProjectionMatrix();
            ctl.update();
          }
        }
      })();
      const ren0: THREE.WebGLRenderer | undefined = scene?.ren;
      if (ren0) ren0.shadowMap.enabled = false; // acero emisivo: sin sombras, el modo más barato
      const gnd0: THREE.Mesh | undefined = scene?.ground;
      if (gnd0) gnd0.visible = true;
      const sun0: THREE.DirectionalLight | undefined = scene?.sun;
      if (sun0) sun0.castShadow = false;
      return () => { cancelled = true; };
    }
    if (scene?.armadura) scene.armadura.visible = false;
    if (!store) return;
    for (const it of store) {
      it.mesh.material = materialFor(it.look, it.ghost, view, it.cat);
      // Holograma: aristas luminosas SOLO en la estructura (EdgesGeometry
      // cacheada por pieza — se agrega/quito al entrar/salir del modo).
      const edgesOn = view === "xray" && it.cat === "estructura";
      // en xray las aristas son blancas; en holo, cian brillante
      if (edgesOn && !it.edges) {
        it.edges = new THREE.LineSegments(
          new THREE.EdgesGeometry(it.mesh.geometry, 28),
          new THREE.LineBasicMaterial({ color: 0xe8f4ff, transparent: true, opacity: 0.55 }),
        );
        it.edges.matrixAutoUpdate = false;
        it.edges.matrix.copy(it.mesh.matrix);
        it.mesh.add(it.edges);
      } else if (!edgesOn && it.edges) {
        it.mesh.remove(it.edges);
        it.edges.geometry.dispose();
        it.edges = undefined;
      }
      // MODO HIDRO/ELÉCTRICO: código de colores normativo colombiano (RAS + RETIE)
      // con brillo emisivo para máxima legibilidad en 3D.
      const mepView = view === "hidro" || view === "electrico";
      const mepMatch = (view === "hidro" && it.cat === "hidro") || (view === "electrico" && it.cat === "electrico");
      if (mepMatch) {
        const nm = (it.mesh.name ?? "").toLowerCase();
        let hex = 0x38bdf8, em = 0x0284c7, op = 1.0;
        if (view === "hidro") {
          if (/desag|sanitar|ventilaci|bajante|sif/i.test(nm)) { hex = 0xf97316; em = 0xc2410c; } // Sanitaria = NARANJA
          else if (/caliente|calentador/i.test(nm)) { hex = 0xef4444; em = 0xb91c1c; }             // Agua caliente = ROJO
          else if (/lavamanos|ducha|lavaplatos|lavadero|inodoro/i.test(nm)) { hex = 0xf8fafc; em = 0x334155; } // Aparatos = BLANCO
          else { hex = 0x0ea5e9; em = 0x0284c7; }                                                  // Agua fría = AZUL
        } else {
          if (/fase|l1|l2/i.test(nm)) { hex = 0xef4444; em = 0xdc2626; }                           // Fase = ROJO (RETIE)
          else if (/neutro/i.test(nm)) { hex = 0xffffff; em = 0x94a3b8; }                          // Neutro = BLANCO (RETIE)
          else if (/tierra|polo/i.test(nm)) { hex = 0x22c55e; em = 0x16a34a; }                     // Polo a tierra = VERDE (RETIE)
          else if (/iluminaci|luminaria|bombill/i.test(nm)) { hex = 0xfef08a; em = 0xfacc15; }     // Bombillos = AMARILLO BRILLANTE
          else if (/conduit/i.test(nm)) { hex = 0x94a3b8; em = 0x1e293b; op = 0.35; }              // Conduit = gris translúcido
          else { hex = 0xf59e0b; em = 0xb45309; }                                                  // Tablero / Breakers / Tomas = ÁMBAR
        }
        it.mesh.material = new THREE.MeshStandardMaterial({
          color: hex, emissive: em, emissiveIntensity: 0.45, roughness: 0.35, metalness: 0.15,
          transparent: op < 1, opacity: op,
        });
      } else if (view === "armadura" && it.cat === "armadura") {
        // Código de colores de detalle en Armadura (ver barShade)
        it.mesh.material = new THREE.MeshStandardMaterial({ color: barShade(it.mesh.name ?? "").hex, emissive: barShade(it.mesh.name ?? "").em, emissiveIntensity: 0.4, roughness: 0.3, metalness: 0.65 });
      }
      const aislado = ["estructura", "armadura", "hidro", "electrico", "cerramiento"].includes(view) ? it.cat === view : true;
      it.mesh.castShadow = (view === "realista" && !it.ghost) || (["estructura", "armadura", "hidro", "electrico", "cerramiento"].includes(view) && aislado);
      it.mesh.receiveShadow = view === "realista";
    }
    const ren: THREE.WebGLRenderer | undefined = (sceneRef as any)?.ren;
    if (ren) ren.shadowMap.enabled = view === "realista" || view === "estructura" || view === "hidro" || view === "electrico"; // holo no: brilla solo
    const ground: THREE.Mesh | undefined = (sceneRef as any)?.ground;
    if (ground) ground.visible = view === "realista" || view === "estructura" || view === "hidro" || view === "electrico";
    const sun: THREE.DirectionalLight | undefined = (sceneRef as any)?.sun;
    if (sun) sun.castShadow = view === "realista"; // capas configura su sol y retorna antes
  }, [view]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        if (!apiRef.current) {
          const api = new IfcAPI();
          await api.Init((filename: string) => `/wasm/${filename}`); // mismo localizador que el visor de Documentos
          apiRef.current = api;
        }
        const api = apiRef.current;
        // Escena única por montaje.
        if (!sceneRef.current && containerRef.current && canvasRef.current) {
          const scene = new THREE.Scene();
          scene.background = new THREE.Color(0x0a1120);
          scene.add(new THREE.HemisphereLight(0xffffff, 0x222233, 0.5));
          const d1 = new THREE.DirectionalLight(0xffffff, 1.4); d1.position.set(50, 80, 30); scene.add(d1);
          const d2 = new THREE.DirectionalLight(0x99bbff, 0.4); d2.position.set(-40, 20, -30); scene.add(d2);
          // Entorno PBR (RoomEnvironment): los metales y el vidrio reflejan de
          // verdad — el salto de "cajas grises" a modelo con materiales.
          try {
            const { RoomEnvironment } = await import("three/examples/jsm/environments/RoomEnvironment.js");
            const ren0 = new THREE.WebGLRenderer({ canvas: canvasRef.current });
            const pmrem = new THREE.PMREMGenerator(ren0);
            scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
            pmrem.dispose();
          } catch { /* entorno opcional */ }
          // SIN espejo: web-ifc ya mapea IFC (x, y, z) → Three (x, z, -y), así
          // la fachada Sur (y=0, acceso) mira al frente (+Z) con x=0 a la
          // izquierda y x=W a la derecha — 100% idéntico al plano 2D.
          const root = new THREE.Group();
          scene.add(root);
          const grid = new THREE.GridHelper(60, 60, 0x1e3a5f, 0x11203a);
          scene.add(grid);
          (sceneRef as any).grid = grid;
          scene.add(new THREE.AmbientLight(0x334455, 0.35));
          (sceneRef as any).root = root;
          sceneRef.current = scene;
          const w = Math.max(containerRef.current.clientWidth, 1);
          const h = Math.max(containerRef.current.clientHeight, 1);
          const camera = new THREE.PerspectiveCamera(45, w / h, 0.1, 5000);
          camera.position.set(18, 16, 18);
          const renderer = new THREE.WebGLRenderer({ canvas: canvasRef.current, antialias: true });
          renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
          renderer.setSize(w, h);
          renderer.toneMapping = THREE.ACESFilmicToneMapping;
          renderer.toneMappingExposure = 1.05;
          renderer.shadowMap.type = THREE.PCFSoftShadowMap;
          (sceneRef as any).cam = camera;
          (sceneRef as any).ren = renderer;
          // Sombra al piso: plano receptor bajo el edificio (sólo realista).
          const ground = new THREE.Mesh(
            new THREE.PlaneGeometry(120, 120),
            new THREE.ShadowMaterial({ opacity: 0.28 }),
          );
          ground.rotation.x = -Math.PI / 2;
          ground.receiveShadow = true;
          scene.add(ground);
          (sceneRef as any).ground = ground;
          (sceneRef as any).sun = d1;
          const { OrbitControls } = await import("three/examples/jsm/controls/OrbitControls.js");
          const controls = new OrbitControls(camera, renderer.domElement);
          controls.enableDamping = true;
          controls.maxPolarAngle = Math.PI * 0.495;
          (sceneRef as any).ctl = controls;
          const ro = new ResizeObserver(() => {
            if (!containerRef.current) return;
            const rw = Math.max(containerRef.current.clientWidth, 1);
            const rh = Math.max(containerRef.current.clientHeight, 1);
            camera.aspect = rw / rh;
            camera.updateProjectionMatrix();
            renderer.setSize(rw, rh);
          });
          ro.observe(containerRef.current);
          const tick = () => {
            if (!mountedRef.current) return;
            controls.update();
            renderer.render(scene, camera);
            requestAnimationFrame(tick);
          };
          tick();
        }
        // Regenerar solo si el plano cambió (rev = JSON corto, incluye roofType).
        const rev = JSON.stringify([plan.rooms, plan.doors, plan.windows, plan.levels, plan.outline, plan.structure, plan.roofType]).slice(0, 4000);
        if (rev === revRef.current) return;
        revRef.current = rev;
        setStatus("loading");
        // Limpiar mallas previas.
        const scene = sceneRef.current!;
        const root: THREE.Group = (sceneRef as any).root;
        for (const c of [...root.children]) { root.remove(c); ((c as THREE.Mesh).geometry as THREE.BufferGeometry)?.dispose?.(); ((c as THREE.Mesh).material as THREE.Material)?.dispose?.(); }
        // Con CIMENTACIÓN y EXCAVACIÓN (Df=1.50 NSR-10 E.3.3): el usuario
        // debe VER el desplante — la rejilla se apoya en el fondo de excavación.
        const ifcText = planToIfc(plan, { includeFoundations: true });
        const bytes = new TextEncoder().encode(ifcText);
        if (modelRef.current >= 0) { try { api.CloseModel(modelRef.current); } catch { /* */ } }
        // COORDINATE_TO_ORIGIN: false — nuestro IFC vive en 0,0,0 por diseño;
        // el recenter de web-ifc nos hundía el edificio BAJO tierra (y<0).
        const mid = api.OpenModel(bytes, { COORDINATE_TO_ORIGIN: false });
        if (mid < 0) throw new Error("IFC inválido");
        modelRef.current = mid;
        const store: Array<{ mesh: THREE.Mesh; look: Mat3D; ghost: boolean; cat?: ParteCat; edges?: THREE.LineSegments; tId?: number; scaled?: boolean }> = [];
        (sceneRef as any).meshes = store;
        api.StreamAllMeshes(mid, (mesh: any) => {
          if (cancelled) return;
          const g0 = mesh.geometries.get(0);
          const geom = api.GetGeometry(mid, g0.geometryExpressID);
          const verts = (api as any).GetVertexArray(geom.GetVertexData(), geom.GetVertexDataSize());
          const indices = (api as any).GetIndexArray(geom.GetIndexData(), geom.GetIndexDataSize());
          const pos = new Float32Array((verts.length / 6) * 3);
          const nor = new Float32Array((verts.length / 6) * 3);
          for (let k = 0, j2 = 0; k < verts.length; k += 6, j2 += 3) {
            pos[j2] = verts[k]; pos[j2 + 1] = verts[k + 1]; pos[j2 + 2] = verts[k + 2];
            nor[j2] = verts[k + 3]; nor[j2 + 1] = verts[k + 4]; nor[j2 + 2] = verts[k + 5];
          }
          const bg = new THREE.BufferGeometry();
          bg.setAttribute("position", new THREE.BufferAttribute(pos, 3));
          bg.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
          bg.setIndex(new THREE.BufferAttribute(indices, 1));
          withUvs(bg); // coordenadas de textura en metros (las usa el modo Render)
          let tId = 0;
          try { tId = api.GetLineType(mid, mesh.expressID); } catch { tId = 0; }
          // Nombre del elemento → material Título E (misma paleta del archivo).
          let name = "";
          // el nombre llega como { value } (IFCLABEL): se lee igual que en el visor de Documentos
          try { const raw = (api as any).GetLine(mid, mesh.expressID, false)?.Name; name = typeof raw === "string" ? raw : typeof raw?.value === "string" ? raw.value : ""; } catch { /* */ }
          const look = lookOf(tId, name);
          const cat = catOf(tId, name);
          const isStruct = tId === IFCCOLUMN || tId === IFCBEAM || tId === IFCFOOTING || tId === IFCSTAIRFLIGHT || /excavaci/i.test(name);
          const ghost = !isStruct && tId !== IFCWINDOW; // rayos X: envolvente fantasma, estructura+MEP+vidrio sólidos
          const m3 = new THREE.Mesh(bg, materialFor(look, ghost, viewRef.current === "capas" ? "realista" : viewRef.current, cat));
          m3.visible = cat !== "armadura" || viewRef.current === "armadura";
          m3.castShadow = viewRef.current === "realista" && !ghost;
          m3.receiveShadow = viewRef.current === "realista";
          m3.matrixAutoUpdate = false;
          m3.matrix.fromArray(g0.flatTransformation); // mundo Y-up directo (sin giro extra)
          root.add(m3);
          store.push({ mesh: m3, look, ghost, cat, tId, name } as any);
        });
        // Encuadre automático al tamaño del modelo (el espejo z no afecta el bbox).
        // ANTI-EDIFICIO-EN EL-AIRE: las mallas usan matrixAutoUpdate=false —
        // su matrixWorld es IDENTIDAD hasta el primer render. Medir el bbox
        // sin propagar ponía la REJILLA y la cámara en coordenadas basura
        // (min.y llegó a leer −4 m con el modelo en −1.4) y el edificio
        // quedaba flotando sobre el piso, según timing del dispositivo.
        // Fuerza la propagación ANTES de medir: determinista a la primera.
        root.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(root, true);
        const center = box.getCenter(new THREE.Vector3());
        const size = box.getSize(new THREE.Vector3()).length() || 10;
        // Rejilla y piso de sombras apoyados en la base del edificio.
        const grid: THREE.GridHelper | undefined = (sceneRef as any).grid;
        if (grid) { grid.position.set(center.x, box.min.y, center.z); }
        const ground: THREE.Mesh | undefined = (sceneRef as any).ground;
        if (ground) ground.position.set(center.x, box.min.y + 0.01, center.z);
        // Sol con sombras ajustadas al edificio (cámara de sombra del tamaño
        // del modelo — sin esto las sombras salen a parches).
        const sun: THREE.DirectionalLight | undefined = (sceneRef as any).sun;
        if (sun) {
          sun.castShadow = viewRef.current === "realista";
          const r = box.getSize(new THREE.Vector3()).length() / 2 || 12;
          sun.shadow.camera.left = -r; sun.shadow.camera.right = r;
          sun.shadow.camera.top = r; sun.shadow.camera.bottom = -r;
          sun.shadow.camera.near = 1; sun.shadow.camera.far = r * 6;
          sun.shadow.mapSize.set(2048, 2048);
          sun.shadow.bias = -0.0004;
          sun.position.set(center.x + r, box.max.y + r * 1.4, center.z + r * 0.6);
          sun.target.position.copy(center);
          scene.add(sun.target);
        }
        const cam: THREE.PerspectiveCamera = (sceneRef as any).cam;
        const ctl: any = (sceneRef as any).ctl;
        if (cam && ctl) {
          ctl.target.copy(center);
          const dir = new THREE.Vector3(0.7, 0.55, 0.7).normalize();
          cam.position.copy(center.clone().add(dir.multiplyScalar(size * 1.15)));
          cam.near = size / 200; cam.far = size * 20; cam.updateProjectionMatrix();
          ctl.update();
        }
        setStatus("ok");
      } catch { if (!cancelled) setStatus("error"); }
    })();
    return () => { cancelled = true; };
  }, [plan, mode, ready2]);

  // 🏙️ Skill 2 — Renderizado 3D de la MINI-URBANIZACIÓN completa (clones GPU + vías + parque)
  useEffect(() => {
    const scene = sceneRef.current;
    const root: THREE.Group | undefined = (sceneRef as any).root;
    if (!scene || !root || status !== "ok") return;

    const prev: THREE.Group | undefined = (sceneRef as any).urbanGroup;
    if (prev) {
      scene.remove(prev);
      (sceneRef as any).urbanGroup = undefined;
    }

    const frameTarget = (targetObj: THREE.Object3D, distFactor = 1.15) => {
      targetObj.updateMatrixWorld(true);
      const b = new THREE.Box3().setFromObject(targetObj, true);
      if (b.isEmpty()) return;
      const c = b.getCenter(new THREE.Vector3());
      const sz = b.getSize(new THREE.Vector3()).length() || 10;
      const grid: THREE.GridHelper | undefined = (sceneRef as any).grid;
      if (grid) grid.position.set(c.x, b.min.y, c.z);
      const cam: THREE.PerspectiveCamera = (sceneRef as any).cam;
      const ctl: any = (sceneRef as any).ctl;
      if (cam && ctl) {
        ctl.target.copy(c);
        const dir = new THREE.Vector3(0.65, 0.7, 0.65).normalize();
        cam.position.copy(c.clone().add(dir.multiplyScalar(sz * distFactor)));
        cam.near = Math.max(0.1, sz / 300);
        cam.far = Math.max(500, sz * 25);
        cam.updateProjectionMatrix();
        ctl.update();
      }
    };

    // En modo Urbanización se soportan TODAS las 6 vistas (Realista, Estructura,
    // Armadura, Hidrosanitarias, Eléctricas, Cerramiento) de forma ultraliviana (60 FPS).
    if (!urbanization || !showUrban || urbanization.units.length <= 1) {
      root.visible = true;
      const grid: THREE.GridHelper | undefined = (sceneRef as any).grid;
      if (grid) grid.visible = true;
      frameTarget(root, 1.15);
      return;
    }

    const urbanGroup = new THREE.Group();
    const { siteW, siteD, layout, units, porteria, kioskoPad, clusters } = urbanization;
    const grid: THREE.GridHelper | undefined = (sceneRef as any).grid;
    if (grid) grid.visible = false; // el terreno del lote reemplaza la grilla de 60×60 m

    // 1. Terreno base del lote de la mini-urbanización (contiene 100% del proyecto)
    const land = new THREE.Mesh(
      new THREE.PlaneGeometry(siteW + 10, siteD + 10),
      new THREE.MeshStandardMaterial({ color: 0x162920, roughness: 0.95, metalness: 0.02 }),
    );
    land.rotation.x = -Math.PI / 2;
    land.position.set(siteW / 2, -0.04, -siteD / 2);
    urbanGroup.add(land);

    // 2. Vías, plazoletas vecinales (círculos pequeños) y acceso sur desde Portería
    if (layout === "rotonda_circular" && clusters?.length) {
      const roadMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.9, side: THREE.DoubleSide });
      const parkMat = new THREE.MeshStandardMaterial({ color: 0x22663a, roughness: 0.92 });
      // Avenida central vehicular + andenes peatonales a ambos lados + ramales a cada plazoleta
      const aveLen = Math.max(10, siteD - 18);
      const ave = new THREE.Mesh(new THREE.PlaneGeometry(6.0, aveLen), roadMat);
      ave.rotation.x = -Math.PI / 2;
      ave.position.set(siteW / 2, -0.012, -(16 + aveLen / 2));
      urbanGroup.add(ave);
      const walkMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.92 });
      for (const sx of [-3.75, 3.75]) {
        const sw = new THREE.Mesh(new THREE.PlaneGeometry(1.4, aveLen), walkMat);
        sw.rotation.x = -Math.PI / 2;
        sw.position.set(siteW / 2 + sx, -0.004, -(16 + aveLen / 2));
        urbanGroup.add(sw);
      }
      // Sendero peatonal del Parque Social Comunal (Norte)
      const parkWalk = new THREE.Mesh(new THREE.PlaneGeometry(24, 12), parkMat);
      parkWalk.rotation.x = -Math.PI / 2;
      parkWalk.position.set(siteW / 2, -0.005, -9.0);
      urbanGroup.add(parkWalk);
      for (const cl of clusters) {
        // Ramal vehicular conectando la avenida central con la plazoleta circular
        const connLen = Math.abs(cl.cx - siteW / 2);
        if (connLen > 1) {
          const conn = new THREE.Mesh(new THREE.PlaneGeometry(connLen, 4.8), roadMat);
          conn.rotation.x = -Math.PI / 2;
          conn.position.set((cl.cx + siteW / 2) / 2, -0.011, -cl.cy);
          urbanGroup.add(conn);
        }
        const ring = new THREE.Mesh(new THREE.RingGeometry(cl.plazaR, cl.roadR, 48), roadMat);
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(cl.cx, -0.008, -cl.cy);
        urbanGroup.add(ring);
        const pk = new THREE.Mesh(new THREE.CircleGeometry(cl.plazaR - 0.25, 36), parkMat);
        pk.rotation.x = -Math.PI / 2;
        pk.position.set(cl.cx, 0.01, -cl.cy);
        urbanGroup.add(pk);
      }
    } else {
      const roadMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.9 });
      const roadList = urbanization.roads?.length
        ? urbanization.roads
        : [{ x: 0, y: siteD / 2 - 3.25, w: siteW + 4, d: 6.5 }];
      for (const rd of roadList) {
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(rd.w, rd.d), roadMat);
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.set(rd.x + rd.w / 2, -0.01, -(rd.y + rd.d / 2));
        urbanGroup.add(mesh);
      }
    }

    // 2b. Kiosko en Guadua real en el Parque Social Norte (plataforma + 8 columnas + cubierta cónica)
    const kioskoMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(kioskoPad.r, kioskoPad.r, 0.16, 8),
      new THREE.MeshStandardMaterial({ color: 0xd6cfc2, roughness: 0.85 }),
    );
    kioskoMesh.position.set(kioskoPad.cx, 0.08, -kioskoPad.cy);
    urbanGroup.add(kioskoMesh);
    const guaduaMat = new THREE.MeshStandardMaterial({ color: 0xb0894c, roughness: 0.75 });
    const colKGeo = new THREE.CylinderGeometry(0.08, 0.09, 2.8, 8);
    for (let k = 0; k < 8; k++) {
      const ang = (k * Math.PI) / 4;
      const kc = new THREE.Mesh(colKGeo, guaduaMat);
      kc.position.set(kioskoPad.cx + Math.cos(ang) * (kioskoPad.r - 0.5), 1.48, -(kioskoPad.cy + Math.sin(ang) * (kioskoPad.r - 0.5)));
      urbanGroup.add(kc);
    }
    const kioskoRoof = new THREE.Mesh(
      new THREE.ConeGeometry(kioskoPad.r + 0.6, 2.2, 8),
      new THREE.MeshStandardMaterial({ color: 0x8b5a2b, roughness: 0.88 }),
    );
    kioskoRoof.position.set(kioskoPad.cx, 3.95, -kioskoPad.cy);
    urbanGroup.add(kioskoRoof);

    // 2c. Portería MODERNISTA (acceso vehicular + peatonal cubierto):
    //     caseta en concreto arquitectónico + ventanal panorámico + gran cubierta
    //     voladiza (11.5 m) sobre pórtico metálico + celosía de madera + talanquera.
    const px = porteria.x + porteria.w / 2;
    const pz = -(porteria.y + porteria.d / 2);
    const pConcMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.72 });
    const pGlassMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.12, metalness: 0.2, transparent: true, opacity: 0.55 });
    const pSteelMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4, metalness: 0.65 });
    const pWoodMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.65 });
    const pBrickMat = new THREE.MeshStandardMaterial({ color: 0x9e3b24, roughness: 0.85 });
    // Base + caseta en concreto + ventanal panorámico dentro de portGroup (rota 1:1 con porteria.rotDeg)
    const portGroup = new THREE.Group();
    portGroup.position.set(px, 0, pz);
    portGroup.rotation.y = ((porteria.rotDeg ?? 0) * Math.PI) / 180; // mismo sentido que U-01
    const portBody = new THREE.Mesh(new THREE.BoxGeometry(porteria.w, 2.9, porteria.d), pConcMat);
    portBody.position.set(0, 1.45, 0);
    const portGlass = new THREE.Mesh(new THREE.BoxGeometry(porteria.w + 0.08, 1.45, porteria.d * 0.72), pGlassMat);
    portGlass.position.set(0, 1.75, 0);
    // Gran losa/cubierta voladiza modernista cubriendo caseta + vía vehicular + paso peatonal
    const portRoof = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.34, porteria.d + 1.8), pSteelMat);
    portRoof.position.set(3.4, 3.25, 0);
    // Pórtico metálico opuesto + columna escultural
    const portColFar = new THREE.Mesh(new THREE.BoxGeometry(0.42, 3.25, 0.42), pSteelMat);
    portColFar.position.set(8.8, 1.62, 0);
    // Muro de identificación en ladrillo a la vista + listones de madera cálida
    const signWall = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.1, 0.28), pBrickMat);
    signWall.position.set(-3.6, 1.05, 0.6);
    const pergola = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.14, porteria.d + 0.6), pWoodMat);
    pergola.position.set(5.2, 3.02, 0);
    // Talanquera vehicular
    const barrier = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.10, 0.10), new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.4 }));
    barrier.position.set(4.8, 1.05, 0);
    portGroup.add(portBody, portGlass, portRoof, portColFar, signWall, pergola, barrier);
    urbanGroup.add(portGroup);

    // 2d. Paisajismo urbano (Landscaping colombiano: árboles nativos + Guayacanes amarillos
    //     + farolas LED + bancas de parque — visible en Realista, 60 FPS con InstancedMesh).
    if (view === "realista") {
      const treeSpots: Array<{ x: number; z: number; scale: number; guayacan: boolean }> = [];
      // Doble hilera arbolada sobre la avenida central
      for (let y = 8; y < siteD - 8; y += 9.5) {
        treeSpots.push({ x: siteW / 2 - 4.2, z: -y, scale: 0.95 + ((y * 7) % 3) * 0.12, guayacan: Math.round(y) % 2 === 0 });
        treeSpots.push({ x: siteW / 2 + 4.2, z: -y, scale: 0.95 + ((y * 5) % 3) * 0.12, guayacan: Math.round(y) % 3 === 0 });
      }
      // Árboles en cada plazoleta circular vecinal
      if (clusters?.length) {
        for (const cl of clusters) {
          for (let a = 0; a < 4; a++) {
            const ang = (a * Math.PI) / 2 + 0.4;
            const rr = Math.max(1.8, cl.plazaR - 1.4);
            treeSpots.push({ x: cl.cx + Math.cos(ang) * rr, z: -(cl.cy + Math.sin(ang) * rr), scale: 0.9, guayacan: a === 0 });
          }
        }
      }
      // Árboles flanqueando la Portería y el Kiosko en Guadua
      treeSpots.push({ x: px - 5.8, z: pz + 0.8, scale: 1.15, guayacan: true });
      treeSpots.push({ x: px + 10.2, z: pz + 0.8, scale: 1.1, guayacan: false });

      // Filtro anti-colisión: ningún árbol puede quedar a menos de 2.4 m de una casa o del Kiosko
      const safeTreeSpots = treeSpots.filter((t) => {
        const ty = -t.z;
        if (Math.hypot(t.x - kioskoPad.cx, ty - kioskoPad.cy) < kioskoPad.r + 2.2) return false;
        for (const u of units) {
          const ux = u.x + u.w / 2, uy = u.y + u.d / 2;
          const minR = Math.hypot(u.w, u.d) / 2 + 2.4;
          if (Math.hypot(t.x - ux, ty - uy) < minR) return false;
        }
        return true;
      });

      if (safeTreeSpots.length > 0) {
        // Árboles arquitectónicos sutiles: tronco estilizado + copa orgánica de 2 capas en paleta botánica sobria
        const trunkGeo = new THREE.CylinderGeometry(0.08, 0.14, 2.4, 8);
        const crownMainGeo = new THREE.IcosahedronGeometry(1.15, 2);
        const crownSubGeo = new THREE.IcosahedronGeometry(0.78, 2);
        const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a3b32, roughness: 0.95 });
        const sageMat = new THREE.MeshStandardMaterial({ color: 0x3a6b4c, roughness: 0.9, metalness: 0.0 });
        const guayMat = new THREE.MeshStandardMaterial({ color: 0xc99a45, roughness: 0.88, metalness: 0.0 });

        const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, safeTreeSpots.length);
        const greenSpots = safeTreeSpots.filter((t) => !t.guayacan);
        const guaySpots = safeTreeSpots.filter((t) => t.guayacan);
        const greensA = new THREE.InstancedMesh(crownMainGeo, sageMat, Math.max(1, greenSpots.length));
        const greensB = new THREE.InstancedMesh(crownSubGeo, sageMat, Math.max(1, greenSpots.length));
        const guaysA = new THREE.InstancedMesh(crownMainGeo, guayMat, Math.max(1, guaySpots.length));
        const dummy = new THREE.Object3D();

        safeTreeSpots.forEach((t, i) => {
          dummy.position.set(t.x, 1.2 * t.scale, t.z);
          dummy.scale.setScalar(t.scale);
          dummy.updateMatrix();
          trunks.setMatrixAt(i, dummy.matrix);
        });
        greenSpots.forEach((t, i) => {
          dummy.position.set(t.x, 2.75 * t.scale, t.z);
          dummy.scale.set(t.scale * 1.05, t.scale * 0.68, t.scale * 1.05);
          dummy.updateMatrix();
          greensA.setMatrixAt(i, dummy.matrix);
          dummy.position.set(t.x + 0.45 * t.scale, 3.15 * t.scale, t.z - 0.3 * t.scale);
          dummy.scale.set(t.scale * 0.85, t.scale * 0.62, t.scale * 0.85);
          dummy.updateMatrix();
          greensB.setMatrixAt(i, dummy.matrix);
        });
        guaySpots.forEach((t, i) => {
          dummy.position.set(t.x, 2.8 * t.scale, t.z);
          dummy.scale.set(t.scale * 1.1, t.scale * 0.65, t.scale * 1.1);
          dummy.updateMatrix();
          guaysA.setMatrixAt(i, dummy.matrix);
        });
        trunks.instanceMatrix.needsUpdate = true;
        greensA.instanceMatrix.needsUpdate = true;
        greensB.instanceMatrix.needsUpdate = true;
        guaysA.instanceMatrix.needsUpdate = true;
        urbanGroup.add(trunks);
        if (greenSpots.length) urbanGroup.add(greensA, greensB);
        if (guaySpots.length) urbanGroup.add(guaysA);
      }

      // Bolardos LED solares Dark-Sky (0.80 m, luz cálida 2700K dirigida al piso — cero contaminación lumínica)
      const bollardBodyGeo = new THREE.CylinderGeometry(0.055, 0.065, 0.78, 8);
      const bollardLensGeo = new THREE.CylinderGeometry(0.052, 0.052, 0.10, 8);
      const bollardCapGeo = new THREE.CylinderGeometry(0.075, 0.075, 0.04, 8);
      const warmLedMat = new THREE.MeshStandardMaterial({
        color: 0xffe4b5,
        emissive: 0xffb84d,
        emissiveIntensity: nightMode ? 1.4 : 0.25,
        roughness: 0.25,
      });
      const addBollard = (bx: number, bz: number) => {
        const body = new THREE.Mesh(bollardBodyGeo, pSteelMat);
        body.position.set(bx, 0.39, bz);
        const lens = new THREE.Mesh(bollardLensGeo, warmLedMat);
        lens.position.set(bx, 0.72, bz);
        const cap = new THREE.Mesh(bollardCapGeo, pSteelMat);
        cap.position.set(bx, 0.80, bz);
        urbanGroup.add(body, lens, cap);
      };
      for (let y = 10; y < siteD - 6; y += 12) {
        addBollard(siteW / 2 - 3.3, -y);
        addBollard(siteW / 2 + 3.3, -y);
      }
      // Luminarias LED discretas en CADA vivienda (entrada principal + bolardo solar en patio)
      const sconceGeo = new THREE.BoxGeometry(0.28, 0.07, 0.08);
      for (const u of units) {
        // la entrada de la casa es su muro SUR y el patio el NORTE (como en la lámina)
        const front = placeUnitPoint(u, u.w / 2, -0.08); // 8 cm al sur del muro de entrada
        const sconce = new THREE.Mesh(sconceGeo, warmLedMat);
        sconce.position.set(front.x, 2.35, -front.y);
        sconce.rotation.y = unitTransform(u).rotY;
        urbanGroup.add(sconce);
        // Bolardo LED solar en patio posterior
        const back = placeUnitPoint(u, u.w / 2, u.d + 1.1);
        addBollard(back.x, -back.y);
      }

      // Bancas de parque en madera alrededor del Kiosko en Guadua
      const benchGeo = new THREE.BoxGeometry(1.8, 0.45, 0.55);
      for (let b = 0; b < 4; b++) {
        const ang = (b * Math.PI) / 2 + Math.PI / 4;
        const bench = new THREE.Mesh(benchGeo, pWoodMat);
        bench.position.set(kioskoPad.cx + Math.cos(ang) * (kioskoPad.r + 1.4), 0.23, -(kioskoPad.cy + Math.sin(ang) * (kioskoPad.r + 1.4)));
        bench.rotation.y = -ang + Math.PI / 2;
        urbanGroup.add(bench);
      }

      // Parque Infantil (Playground) junto al Kiosko en Guadua: piso de caucho, columpios, torre+tobogán y balancín
      const pgX = kioskoPad.cx + kioskoPad.r + 4.8;
      const pgZ = -kioskoPad.cy;
      const pgMatPad = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.9 });
      const pgRed = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.45 });
      const pgYellow = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4 });
      const pgPad = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.08, 4.8), pgMatPad);
      pgPad.position.set(pgX, 0.04, pgZ);
      // Pórtico de columpios
      const swL = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.3, 6), pgRed);
      swL.position.set(pgX - 2.2, 1.15, pgZ - 1.0);
      const swR = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.3, 6), pgRed);
      swR.position.set(pgX - 0.2, 1.15, pgZ - 1.0);
      const swTop = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.2, 6), pgRed);
      swTop.rotation.z = Math.PI / 2;
      swTop.position.set(pgX - 1.2, 2.28, pgZ - 1.0);
      const seat1 = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.06, 0.22), pgYellow);
      seat1.position.set(pgX - 1.6, 0.65, pgZ - 1.0);
      const seat2 = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.06, 0.22), pgYellow);
      seat2.position.set(pgX - 0.8, 0.65, pgZ - 1.0);
      // Torre de juegos en madera + techo + tobogán amarillo
      const tower = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.5, 1.4), pWoodMat);
      tower.position.set(pgX + 1.5, 0.8, pgZ + 0.4);
      const tRoof = new THREE.Mesh(new THREE.ConeGeometry(1.25, 0.9, 4), pgRed);
      tRoof.position.set(pgX + 1.5, 2.35, pgZ + 0.4);
      tRoof.rotation.y = Math.PI / 4;
      const slide = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.08, 2.2), pgYellow);
      slide.position.set(pgX + 1.5, 0.85, pgZ + 1.9);
      slide.rotation.x = 0.55;
      // Sube y baja (balancín)
      const seesawBase = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.2, 0.55, 6), pgRed);
      seesawBase.position.set(pgX - 1.2, 0.28, pgZ + 1.3);
      const seesawBar = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.08, 0.25), pgYellow);
      seesawBar.position.set(pgX - 1.2, 0.58, pgZ + 1.3);
      seesawBar.rotation.z = 0.16;
      urbanGroup.add(pgPad, swL, swR, swTop, seat1, seat2, tower, tRoof, slide, seesawBase, seesawBar);
      // Luces nocturnas cálidas (PointLight 2700K) en Portería, Kiosko y avenida cuando nightMode=true
      if (nightMode) {
        const portLight = new THREE.PointLight(0xffcf77, 18, 22, 1.5);
        portLight.position.set(px + 3.4, 2.85, pz);
        const kioskoLight = new THREE.PointLight(0xffd27d, 22, 26, 1.5);
        kioskoLight.position.set(kioskoPad.cx, 3.2, -kioskoPad.cy);
        urbanGroup.add(portLight, kioskoLight);
        for (let y = 14; y < siteD - 10; y += 22) {
          const aveLight = new THREE.PointLight(0xffd27d, 12, 18, 1.6);
          aveLight.position.set(siteW / 2, 3.6, -y);
          urbanGroup.add(aveLight);
        }
      }
    }

    // 3. REAL DEAL a 60 FPS con THREE.InstancedMesh + RAMIFICACIÓN TOTAL DE REDES URBANAS:
    const waterMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.3, emissive: 0x0284c7, emissiveIntensity: 0.45 });
    const sewerMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.35, emissive: 0xc2410c, emissiveIntensity: 0.45 });
    const phaseMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.3, emissive: 0xdc2626, emissiveIntensity: 0.5 });
    const neutralMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3, emissive: 0x94a3b8, emissiveIntensity: 0.4 });
    const groundMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.3, emissive: 0x16a34a, emissiveIntensity: 0.5 });
    const boxMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.5, metalness: 0.3 });

    const addPipeRun = (x1: number, z1: number, x2: number, z2: number, y: number, r: number, mat: THREE.Material) => {
      const dx = x2 - x1, dz = z2 - z1;
      const len = Math.hypot(dx, dz);
      if (len < 0.05) return;
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 8), mat);
      cyl.position.set((x1 + x2) / 2, y, (z1 + z2) / 2);
      cyl.rotation.z = Math.PI / 2;
      cyl.rotation.y = -Math.atan2(dz, dx);
      urbanGroup.add(cyl);
    };

    if (view === "hidro") {
      // Redes matrices sobre avenida central (Acueducto azul + Alcantarillado naranja)
      addPipeRun(siteW / 2 - 1.1, -3, siteW / 2 - 1.1, -(siteD - 3), 0.28, 0.14, waterMat);
      addPipeRun(siteW / 2 + 1.1, -3, siteW / 2 + 1.1, -(siteD - 3), 0.22, 0.18, sewerMat);
      // Anillos + pozos de inspección en cada plazoleta circular
      if (clusters?.length) {
        for (const cl of clusters) {
          const rW = new THREE.Mesh(new THREE.TorusGeometry(cl.roadR - 1.2, 0.11, 8, 40), waterMat);
          rW.rotation.x = Math.PI / 2; rW.position.set(cl.cx, 0.28, -cl.cy);
          const rS = new THREE.Mesh(new THREE.TorusGeometry(cl.roadR - 0.5, 0.14, 8, 40), sewerMat);
          rS.rotation.x = Math.PI / 2; rS.position.set(cl.cx, 0.22, -cl.cy);
          // Empalme de avenida al anillo + pozo de inspección
          addPipeRun(siteW / 2 - 1.1, -cl.cy, cl.cx, -cl.cy, 0.28, 0.12, waterMat);
          addPipeRun(siteW / 2 + 1.1, -cl.cy, cl.cx, -cl.cy, 0.22, 0.15, sewerMat);
          const manhole = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.45, 12), boxMat);
          manhole.position.set(siteW / 2 + 1.1, 0.22, -cl.cy);
          urbanGroup.add(rW, rS, manhole);
        }
      }
      // Acometidas individuales + tee/acople de derivación a CADA casa
      for (const u of units) {
        const ux = u.x + u.w / 2, uz = -(u.y + u.d / 2);
        const nearCl = clusters?.reduce((best, c) =>
          Math.hypot(c.cx - ux, -c.cy - uz) < Math.hypot(best.cx - ux, -best.cy - uz) ? c : best
        , clusters[0]);
        const tx = nearCl ? nearCl.cx : siteW / 2;
        const tz = nearCl ? -nearCl.cy : uz;
        addPipeRun(tx, tz, ux - 0.35, uz, 0.26, 0.08, waterMat);
        addPipeRun(tx, tz, ux + 0.35, uz, 0.20, 0.10, sewerMat);
        // Caja de registro / acople en el frente de cada casa
        const tee = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.32, 0.45), boxMat);
        tee.position.set(ux, 0.16, uz);
        urbanGroup.add(tee);
      }
    } else if (view === "electrico") {
      // Red trifilar RETIE sobre avenida central: Fase (rojo) + Neutro (blanco) + Tierra (verde)
      addPipeRun(siteW / 2 - 0.45, -3, siteW / 2 - 0.45, -(siteD - 3), 0.34, 0.09, phaseMat);
      addPipeRun(siteW / 2, -3, siteW / 2, -(siteD - 3), 0.34, 0.09, neutralMat);
      addPipeRun(siteW / 2 + 0.45, -3, siteW / 2 + 0.45, -(siteD - 3), 0.34, 0.09, groundMat);
      // Anillos eléctricos + cajas de distribución en cada plazoleta
      if (clusters?.length) {
        for (const cl of clusters) {
          const rP = new THREE.Mesh(new THREE.TorusGeometry(cl.roadR - 0.9, 0.08, 8, 40), phaseMat);
          rP.rotation.x = Math.PI / 2; rP.position.set(cl.cx, 0.36, -cl.cy);
          const rN = new THREE.Mesh(new THREE.TorusGeometry(cl.roadR - 0.6, 0.08, 8, 40), neutralMat);
          rN.rotation.x = Math.PI / 2; rN.position.set(cl.cx, 0.36, -cl.cy);
          const rG = new THREE.Mesh(new THREE.TorusGeometry(cl.roadR - 0.3, 0.08, 8, 40), groundMat);
          rG.rotation.x = Math.PI / 2; rG.position.set(cl.cx, 0.36, -cl.cy);
          addPipeRun(siteW / 2, -cl.cy, cl.cx, -cl.cy, 0.36, 0.09, phaseMat);
          const distBox = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.65, 0.75), boxMat);
          distBox.position.set(siteW / 2, 0.33, -cl.cy);
          urbanGroup.add(rP, rN, rG, distBox);
        }
      }
      // Acometidas individuales (Fase rojo + Neutro blanco + Tierra verde) a CADA casa
      for (const u of units) {
        const ux = u.x + u.w / 2, uz = -(u.y + u.d / 2);
        const nearCl = clusters?.reduce((best, c) =>
          Math.hypot(c.cx - ux, -c.cy - uz) < Math.hypot(best.cx - ux, -best.cy - uz) ? c : best
        , clusters[0]);
        const tx = nearCl ? nearCl.cx : siteW / 2;
        const tz = nearCl ? -nearCl.cy : uz;
        addPipeRun(tx, tz, ux - 0.25, uz, 0.34, 0.06, phaseMat);
        addPipeRun(tx, tz, ux, uz, 0.34, 0.06, neutralMat);
        addPipeRun(tx, tz, ux + 0.25, uz, 0.34, 0.06, groundMat);
      }
    }

    // Precalcular matrices de transformación de cada casa (pivot en centro de casa)
    root.visible = true;
    root.updateMatrixWorld(true);
    const unitMatrices: THREE.Matrix4[] = units.map((u) => {
      // la MISMA transformación que la lámina U-01 (lib/design/urban-place.ts);
      // el visor usa z = −y. Con el giro al revés, la urbanización se ve a espejo.
      const t = unitTransform(u);
      const pivot = new THREE.Object3D();
      pivot.position.set(t.cx, 0, -t.cy);
      pivot.rotation.y = t.rotY;
      pivot.updateMatrix();
      const offset = new THREE.Matrix4().makeTranslation(-u.w / 2, 0, u.d / 2);
      return pivot.matrix.clone().multiply(offset);
    });

    const tmpMat = new THREE.Matrix4();
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh || !mesh.visible || !mesh.geometry) return;
      // Respetar visibilidad de ancestros
      let p: THREE.Object3D | null = mesh.parent;
      while (p && p !== root) {
        if (!p.visible) return;
        p = p.parent;
      }
      const inst = new THREE.InstancedMesh(mesh.geometry, mesh.material, units.length);
      for (let i = 0; i < units.length; i++) {
        tmpMat.multiplyMatrices(unitMatrices[i], mesh.matrixWorld);
        inst.setMatrixAt(i, tmpMat);
      }
      inst.instanceMatrix.needsUpdate = true;
      urbanGroup.add(inst);
    });

    root.visible = false;
    scene.add(urbanGroup);
    (sceneRef as any).urbanGroup = urbanGroup;
    frameTarget(urbanGroup, 0.92);
  }, [urbanization, showUrban, status, view, nightMode]);

  // 💧⚡ Overlay 3D directo de redes MEP (RAS + RETIE) en Casa Tipo 1:1 —
  // garantiza visibilidad 100% nítida de tuberías, codos, tees, cables (fase rojo,
  // neutro blanco, tierra verde), tablero y luminarias/bombillos.
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || status !== "ok") return;
    const prevMep: THREE.Group | undefined = (sceneRef as any).mepGroup;
    if (prevMep) {
      scene.remove(prevMep);
      (sceneRef as any).mepGroup = undefined;
    }
    const isUrbanMode = !!(urbanization && showUrban && urbanization.units.length > 1);
    if (isUrbanMode || (view !== "hidro" && view !== "electrico")) return;

    const g = new THREE.Group();
    const levels = Math.max(1, plan.levels ?? 1);
    const fft = plan.floorToFloor || 2.8;

    const addSeg = (a: [number, number, number], b: [number, number, number], zOff: number, r: number, mat: THREE.Material) => {
      // la red ya trae la altura ABSOLUTA (piso 2 empieza en floorToFloor):
      // sumarle zOff otra vez la lanzaba por encima del techo
      const p1 = new THREE.Vector3(a[0], a[2], -a[1]);
      const p2 = new THREE.Vector3(b[0], b[2], -b[1]);
      const dir = p2.clone().sub(p1);
      const len = dir.length();
      if (len < 0.01) return;
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 8), mat);
      cyl.position.copy(p1).add(p2).multiplyScalar(0.5);
      cyl.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      g.add(cyl);
    };

    if (view === "hidro") {
      const mCold = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, emissive: 0x0284c7, emissiveIntensity: 0.45, roughness: 0.3 });
      const mHot = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xb91c1c, emissiveIntensity: 0.45, roughness: 0.3 });
      const mDrain = new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xc2410c, emissiveIntensity: 0.45, roughness: 0.35 });
      const mFit = new THREE.MeshStandardMaterial({ color: 0xf8fafc, emissive: 0x475569, emissiveIntensity: 0.3, roughness: 0.4 });
      for (let lvl = 0; lvl < levels; lvl++) {
        const net = buildPlumbingNetwork(plan, lvl);
        const zOff = lvl * fft;
        for (const p of net.pipes) {
          const mat = p.kind === "alimentacion" ? mCold : mDrain;
          addSeg(p.from, p.to, zOff, Math.max(0.028, p.dia * 0.75), mat);
        }
        for (const ft of net.fittings) {
          const sp = new THREE.Mesh(new THREE.SphereGeometry(Math.max(0.045, ft.dia * 0.9), 8, 8), mFit);
          sp.position.set(ft.at[0], ft.at[2], -ft.at[1]);
          g.add(sp);
        }
        // Equipos sanitarios y de cocina reconocibles en cerámica blanca (sanitario, lavamanos, ducha, lavaplatos, lavadero)
        const mCer = new THREE.MeshStandardMaterial({ color: 0xf8fafc, emissive: 0x334155, emissiveIntensity: 0.25, roughness: 0.22 });
        const mSteelFx = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.3, metalness: 0.75 });
        for (const pt of (plan.hydro?.points ?? []).filter((p) => p.level === lvl)) {
          const fx = pt.x, fz = -pt.y;
          if (pt.kind === "sanitario") {
            const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.15, 0.40, 12), mCer);
            bowl.position.set(fx, zOff + 0.20, fz);
            const tank = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.42, 0.18), mCer);
            tank.position.set(fx, zOff + 0.52, fz - 0.16);
            g.add(bowl, tank);
          } else if (pt.kind === "lavamanos") {
            const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.10, 0.78, 10), mCer);
            ped.position.set(fx, zOff + 0.39, fz);
            const basin = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.14, 0.42), mCer);
            basin.position.set(fx, zOff + 0.82, fz);
            g.add(ped, basin);
          } else if (pt.kind === "ducha") {
            const tray = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.08, 0.85), mCer);
            tray.position.set(fx, zOff + 0.04, fz);
            const head = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.04, 0.08, 10), mSteelFx);
            head.position.set(fx, zOff + 2.05, fz);
            g.add(tray, head);
          } else {
            // Lavaplatos / Lavadero
            const counter = new THREE.Mesh(new THREE.BoxGeometry(0.80, 0.85, 0.55), mCer);
            counter.position.set(fx, zOff + 0.425, fz);
            const sink = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.06, 0.40), mSteelFx);
            sink.position.set(fx, zOff + 0.86, fz);
            g.add(counter, sink);
          }
        }
      }
    } else if (view === "electrico") {
      const mPhase = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xdc2626, emissiveIntensity: 0.55, roughness: 0.3 });
      const mNeut = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x94a3b8, emissiveIntensity: 0.45, roughness: 0.3 });
      const mGnd = new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x16a34a, emissiveIntensity: 0.55, roughness: 0.3 });
      const mCond = new THREE.MeshStandardMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.25, roughness: 0.5 });
      const mPanel = new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xb45309, emissiveIntensity: 0.4, roughness: 0.4 });
      const mBulb = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfacc15, emissiveIntensity: 0.9, roughness: 0.2 });

      for (let lvl = 0; lvl < levels; lvl++) {
        const net = buildElectricalNetwork(plan, lvl);
        const zOff = lvl * fft;
        // Tablero de distribución
        const pb = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.52, 0.16), mPanel);
        pb.position.set(net.panel.at[0], net.panel.at[2], -net.panel.at[1]);
        g.add(pb);
        // Electrodo + conductor de polo a tierra (verde)
        addSeg(net.ground.electrode, net.ground.conductorTo, zOff, 0.026, mGnd);
        // Conduits translúcidos
        for (const cd of net.conduits) {
          addSeg(cd.from, cd.to, zOff, Math.max(0.032, cd.dia * 1.1), mCond);
        }
        // Conductores RETIE (Fase rojo, Neutro blanco, Tierra verde)
        for (const cb of net.cables) {
          const mat = cb.conductor === "fase" ? mPhase : cb.conductor === "neutro" ? mNeut : mGnd;
          const off = cb.conductor === "fase" ? -0.018 : cb.conductor === "tierra" ? 0.018 : 0;
          addSeg(
            [cb.from[0] + off, cb.from[1] + off, cb.from[2]],
            [cb.to[0] + off, cb.to[1] + off, cb.to[2]],
            zOff, 0.016, mat,
          );
        }
        // Bombillos / Luminarias en techo
        for (const pt of (plan.electrical?.points ?? []).filter((p) => p.level === lvl && p.kind === "iluminacion")) {
          const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), mBulb);
          bulb.position.set(pt.x, zOff + fft - 0.14, -pt.y);
          g.add(bulb);
        }
      }
    }

    scene.add(g);
    (sceneRef as any).mepGroup = g;
  }, [plan, view, status, urbanization, showUrban]);

  // 🌙 Modo Noche / ☀️ Modo Día: ajusta cielo, luz solar/luna y apliques cálidos en Casa Tipo 1:1
  useEffect(() => {
    const scene = sceneRef.current;
    const sun: THREE.DirectionalLight | undefined = (sceneRef as any).sun;
    if (!scene || status !== "ok") return;
    if (view === "render") return; // el Render trae su propio cielo y su propia luz

    const prevNight: THREE.Group | undefined = (sceneRef as any).nightLights;
    if (prevNight) {
      scene.remove(prevNight);
      (sceneRef as any).nightLights = undefined;
    }

    if (nightMode) {
      scene.background = new THREE.Color(0x040712);
      if (sun) { sun.color.setHex(0x64748b); sun.intensity = 0.25; }
      const ng = new THREE.Group();
      const W = plan.outline.width;
      const D = plan.outline.depth;
      const fft = plan.floorToFloor || 2.8;
      // Luz interior cálida + aplique LED en entrada principal + luz solar en patio posterior
      const indoor = new THREE.PointLight(0xffcc77, 12, 14, 1.5);
      indoor.position.set(W / 2, fft * 0.65, -D / 2);
      const canopyLed = new THREE.PointLight(0xffe0a3, 9, 9, 1.6);
      canopyLed.position.set(W / 2, fft - 0.3, 0.35);
      const patioLed = new THREE.PointLight(0xffd28a, 7, 8, 1.7);
      patioLed.position.set(W / 2, 0.95, -(D + 0.85));
      ng.add(indoor, canopyLed, patioLed);
      scene.add(ng);
      (sceneRef as any).nightLights = ng;
    } else {
      scene.background = new THREE.Color(0x09101f);
      if (sun) { sun.color.setHex(0xffffff); sun.intensity = 1.4; }
    }
  }, [nightMode, status, plan, view]);

  // ── 📷 VISTAS Y RENDER: vistas clásicas, sol por hora, fondo y foto en alta resolución ──
  const [shotsOpen, setShotsOpen] = useState(false);
  const [sunHour, setSunHour] = useState<number>(10);
  const [sunOn, setSunOn] = useState(false);
  const [bgId, setBgId] = useState("cielo");
  const [shotMsg, setShotMsg] = useState<string | null>(null);
  // cámara, controles, renderizador y grupo raíz viven en el objeto ref (como en el resto del visor), no en la escena
  const S = (sceneRef.current ? sceneRef : null) as unknown as { root?: THREE.Group; cam?: THREE.PerspectiveCamera; ctl?: { target: THREE.Vector3; update: () => void }; ren?: THREE.WebGLRenderer; sun?: THREE.DirectionalLight } | null;
  const modelBox = () => {
    const root = S?.root;
    if (!root) return null;
    root.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(root, true);
    return b.isEmpty() ? null : b;
  };
  const applyShot = (p: ShotPreset) => {
    if (!S?.cam || !S?.ctl || !S?.ren) { setShotMsg("El visor 3D todavía está arrancando: espera a que cargue el modelo."); return; }
    const b = modelBox();
    if (!b) { setShotMsg("Todavía no hay modelo que encuadrar."); return; }
    const el = S.ren!.domElement;
    const cam = S.cam, ctl = S.ctl;
    const s = shotFor(b, p, el.clientWidth / Math.max(el.clientHeight, 1));
    cam.fov = s.fov;
    // el alcance de la cámara va con el tamaño del modelo, como al cargarlo
    const reach = Math.hypot(s.pos.x - s.target.x, s.pos.y - s.target.y, s.pos.z - s.target.z);
    cam.near = Math.min(cam.near, reach / 500);
    cam.far = Math.max(cam.far, reach * 4);
    cam.position.set(s.pos.x, s.pos.y, s.pos.z);
    cam.updateProjectionMatrix();
    ctl.target.set(s.target.x, s.target.y, s.target.z);
    ctl.update();
    setShotMsg(`Vista: ${SHOT_PRESETS.find((x) => x.id === p)?.label.replace(/^\S+\s/, "")}`);
  };
  const shoot = (scale: number) => {
    const cam = S?.cam, ren = S?.ren, scene = sceneRef.current;
    if (!cam || !ren || !scene) return;
    const el = ren.domElement, w = el.clientWidth, h = el.clientHeight, pr = ren.getPixelRatio();
    // se agranda solo el búfer de dibujo (no lo que se ve en pantalla) y se vuelve a dejar como estaba
    const k = Math.min(scale, 3200 / Math.max(w, h));
    ren.setPixelRatio(1);
    ren.setSize(Math.round(w * k * pr), Math.round(h * k * pr), false);
    ren.render(scene, cam);
    const url = el.toDataURL("image/png");
    ren.setPixelRatio(pr);
    ren.setSize(w, h, false);
    ren.render(scene, cam);
    const a = document.createElement("a");
    a.href = url;
    a.download = shotFilename(plan.name, shotPreset);
    a.click();
    setShotMsg(`📷 Foto sacada: ${Math.round(w * k * pr)} × ${Math.round(h * k * pr)} px`);
  };
  const [shotPreset, setShotPreset] = useState<ShotPreset | "libre">("iso");
  // el sol se coloca con la hora elegida; al regenerar el modelo el visor lo vuelve a poner, así que se reaplica
  useEffect(() => {
    if (view === "render") return; // el Render pone su propio sol con la hora
    if (!sunOn) return;
    const b = modelBox(), sun = S?.sun;
    if (!b || !sun) return;
    const c = boxCenter(b), r = boxRadius(b), d = sunDirection(sunHour) ?? { x: 0.3, y: 0.3, z: -0.3 };
    const l = Math.hypot(d.x, d.y, d.z) || 1;
    sun.position.set(c.x + (d.x / l) * r * 3, Math.max(c.y + (d.y / l) * r * 3, b.max.y + r * 0.5), c.z + (d.z / l) * r * 3);
    sun.target.position.set(c.x, c.y, c.z);
    sun.target.updateMatrixWorld();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sunOn, sunHour, status]);
  // el fondo elegido manda sobre el de día/noche (este efecto se declara después y corre después)
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || view === "render") return; // el Render trae su propio cielo
    const bg = BACKGROUNDS.find((x) => x.id === bgId);
    if (bg?.color) scene.background = new THREE.Color(bg.color);
    else if (status === "ok") scene.background = new THREE.Color(nightMode ? 0x040712 : 0x09101f);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bgId, nightMode, status, view]);
  // 🎬 RENDER (tipo Lumion): materiales con textura, cielo con sol a la hora
  // elegida que ilumina el modelo, sombras suaves y entorno con césped,
  // antepatio y árboles. Se declara al final: corre después del efecto de
  // vista y manda mientras el modo está activo; al salir lo devuelve todo.
  // Materiales: al ENTRAR al modo (y al cargar un modelo con el modo activo).
  useEffect(() => {
    if (view !== "render" || status !== "ok") return;
    // el renderizador vive en el objeto contenedor, no en la escena (como en Vistas)
    const S = (sceneRef as any) as { ren?: THREE.WebGLRenderer; meshes?: Array<{ mesh: THREE.Mesh; look: Mat3D; ghost: boolean; name?: string }> };
    const ren = S.ren, store = S.meshes;
    if (!ren || !store) return;
    const aniso = Math.min(8, ren.capabilities.getMaxAnisotropy());
    for (const it of store) {
      it.mesh.material = renderMaterial(it.look, `${it.name ?? ""} ${it.look.label ?? ""}`, aniso);
      it.mesh.castShadow = !it.ghost;
      it.mesh.receiveShadow = true;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, status]);
  // Luz, cielo y entorno: al entrar y cada vez que cambia la hora.
  useEffect(() => {
    if (view !== "render" || status !== "ok") return;
    // cámara, renderizador, modelo, sol, piso y rejilla viven en el OBJETO
    // contenedor; en la escena están las luces y lo que se ve
    const S = (sceneRef as any) as { root?: THREE.Group; ren?: THREE.WebGLRenderer; cam?: THREE.PerspectiveCamera; ctl?: { target: THREE.Vector3; update: () => void }; sun?: THREE.DirectionalLight; ground?: THREE.Mesh; grid?: THREE.GridHelper; env?: THREE.Group; envRev?: string; renderFramed?: string };
    const scene = sceneRef.current as any;
    const { ren, cam, sun, ground, grid } = S;
    if (!scene || !S.root || !ren) return;
    let disposed = false;
    let sky: RenderSky | null = null;
    // lo que había antes del Render
    const hemi = scene.children.find((o: any) => o.isHemisphereLight) as THREE.HemisphereLight | undefined;
    const amb = scene.children.find((o: any) => o.isAmbientLight) as THREE.AmbientLight | undefined;
    const fill = scene.children.find((o: any) => o.isDirectionalLight && o !== sun) as THREE.DirectionalLight | undefined;
    const prev = {
      bg: scene.background, env: scene.environment, exposure: ren.toneMappingExposure,
      ground: ground?.visible, grid: grid?.visible, far: cam?.far,
      envI: (scene as any).environmentIntensity as number | undefined,
      sunColor: sun?.color.getHex(), sunIntensity: sun?.intensity, hemiI: hemi?.intensity, hemiC: hemi?.color.getHex(), hemiG: hemi?.groundColor.getHex(),
      ambI: amb?.intensity, fillI: fill?.intensity,
    };
    const aniso = Math.min(8, ren.capabilities.getMaxAnisotropy());
    // 2) entorno: se reconstruye solo si el modelo cambió de tamaño o de sitio
    const box = modelBox();
    if (!box) return;
    const boxRev = JSON.stringify([box.min.x, box.min.y, box.min.z, box.max.x, box.max.y, box.max.z]);
    if (S.envRev !== boxRev) {
      if (S.env) { scene.remove(S.env); S.env.traverse((o: any) => { o.geometry?.dispose?.(); o.material?.dispose?.(); }); }
      S.env = buildEnvironment(box, aniso);
      S.envRev = boxRev;
      scene.add(S.env);
    }
    if (S.env) S.env.visible = true;
    if (ground) ground.visible = false;
    if (grid) grid.visible = false;
    // al ENTRAR al Render (una vez por modelo) la cámara baja a la altura de
    // una persona, en escuadre de esquina: así entra el cielo en la foto
    if (cam && S.renderFramed !== boxRev) {
      S.renderFramed = boxRev;
      const c = boxCenter(box), r = boxRadius(box);
      const halfV = (cam.fov * Math.PI) / 360, halfH = Math.atan(Math.tan(halfV) * cam.aspect);
      const reach = (r / Math.sin(Math.min(halfV, halfH))) * 1.12;
      const d = new THREE.Vector3(1, 0.34, -1).normalize();
      cam.position.set(c.x + d.x * reach, Math.max(c.y + d.y * reach, box.max.y + r * 0.12), c.z + d.z * reach);
      S.ctl?.target.set(c.x, c.y, c.z);
      S.ctl?.update();
    }
    // 3) sol y luz ambiente según la hora
    const applyLight = () => {
      const s = sunLightFor(sunHour);
      if (!s || !sun) return;
      const c = boxCenter(box), r = boxRadius(box);
      sun.color.setHex(s.color); sun.intensity = s.intensity;
      sun.position.set(c.x + s.dir.x * r * 2.2, Math.max(c.y + s.dir.y * r * 2.2, box.max.y + r * 0.25), c.z + s.dir.z * r * 2.2);
      sun.target.position.set(c.x, c.y, c.z); sun.target.updateMatrixWorld();
      sun.castShadow = true;
      sun.shadow.mapSize.set(4096, 4096);
      sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.04;
      if (sun.shadow.map) { sun.shadow.map.dispose(); (sun.shadow as any).map = null; } // nuevo tamaño
      if (hemi) { hemi.intensity = 0.35; hemi.color.setHex(0xcfe3ff); hemi.groundColor.setHex(0x7a8a5a); }
      if (amb) amb.intensity = 0.04;
      if (fill) fill.intensity = 0.1;
      ren.toneMappingExposure = s.exposure;
      ren.shadowMap.enabled = true;
      scene.background = null;
    };
    // 4) cielo (es async: carga el shader) y su luz como entorno
    const applySky = () => {
      makeSky(ren, sunHour).then((k) => {
        if (disposed || !k) { disposeSky(k); return; }
        if (sky) { scene.remove(sky.sky); disposeSky(sky); }
        sky = k;
        scene.add(k.sky);
        scene.environment = k.env.texture;
        // la luz del cielo entra más suave que el sol: sin esto el modelo se lava
        (scene as any).environmentIntensity = 0.45;
      }).catch(() => { /* sin cielo: queda el fondo y la luz del sol */ });
    };
    // el cielo se dibuja lejos: la cámara tiene que alcanzarlo
    if (cam) { cam.far = Math.max(cam.far, 6000); cam.updateProjectionMatrix(); }
    applyLight();
    applySky();
    return () => {
      disposed = true;
      if (sky) { scene.remove(sky.sky); disposeSky(sky); }
      scene.background = prev.bg; scene.environment = prev.env; ren.toneMappingExposure = prev.exposure;
      if (ground && prev.ground != null) ground.visible = prev.ground;
      (scene as any).environmentIntensity = prev.envI ?? 1;
      if (grid && prev.grid != null) grid.visible = prev.grid;
      // el entorno (césped, antepatio, árboles) solo existe en el Render
      if (S.env) S.env.visible = false;
      if (cam && prev.far) { cam.far = prev.far; cam.updateProjectionMatrix(); }
      if (sun) { sun.color.setHex(prev.sunColor ?? 0xffffff); sun.intensity = prev.sunIntensity ?? 1.4; }
      if (hemi) { hemi.intensity = prev.hemiI ?? 0.5; hemi.color.setHex(prev.hemiC ?? 0xffffff); hemi.groundColor.setHex(prev.hemiG ?? 0x222233); }
      if (amb) amb.intensity = prev.ambI ?? 0.35;
      if (fill) fill.intensity = prev.fillI ?? 0.4;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, sunHour, status]);

  return (
    <div ref={containerRef} className="absolute inset-0" onDoubleClick={() => { revRef.current = ""; setStatus("loading"); setTimeout(() => setReady2(r => !r), 50); }}>
      <canvas ref={canvasRef} className="h-full w-full" />
      <div className="absolute left-3 top-14 z-30 flex items-center gap-1 rounded-xl bg-[#070d1a]/90 p-1 ring-1 ring-emerald-500/35 backdrop-blur">
        {urbanization && urbanization.units.length > 1 && (
          <>
            <button
              type="button"
              onClick={() => setShowUrban(true)}
              className={`rounded-lg px-2.5 py-1 text-[10px] font-semibold transition ${showUrban ? "bg-emerald-500/25 text-emerald-200 ring-1 ring-emerald-400/50" : "text-slate-400 hover:text-white"}`}
            >
              🏘️ Urbanización ({urbanization.units.length} casas)
            </button>
            <button
              type="button"
              onClick={() => setShowUrban(false)}
              className={`rounded-lg px-2.5 py-1 text-[10px] font-semibold transition ${!showUrban ? "bg-sky-500/25 text-sky-200 ring-1 ring-sky-400/50" : "text-slate-400 hover:text-white"}`}
            >
              🏠 Casa Tipo (1:1)
            </button>
            <span className="mx-0.5 h-3 w-px bg-white/15" />
          </>
        )}
        <button
          type="button"
          onClick={() => setNightMode((n) => !n)}
          title="Alternar iluminación arquitectónica Día / Noche (farolas LED, voladizo y luz interior cálida)"
          className={`rounded-lg px-2 py-1 text-[10px] font-semibold transition ${nightMode ? "bg-amber-400/25 text-amber-200 ring-1 ring-amber-400/50" : "text-slate-300 hover:text-white"}`}
        >
          {nightMode ? "🌙 Noche" : "☀️ Día"}
        </button>
        <button
          type="button"
          onClick={() => setShotsOpen((s) => !s)}
          title="Vistas y render: vistas clásicas, sol por hora, fondo y foto en alta resolución"
          className={`rounded-lg px-2 py-1 text-[10px] font-semibold transition ${shotsOpen ? "bg-sky-500/25 text-sky-200 ring-1 ring-sky-400/50" : "text-slate-300 hover:text-white"}`}
        >
          📷 Vistas
        </button>
      </div>
      {shotsOpen && (
        <div className="absolute left-3 top-[3.35rem] z-30 w-[17.5rem] rounded-xl bg-[#070d1a]/95 p-3 text-[11px] text-slate-200 ring-1 ring-white/10 backdrop-blur">
          <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Vista de cámara</p>
          <div className="grid grid-cols-2 gap-1">
            {SHOT_PRESETS.map((p) => (
              <button key={p.id} type="button" title={p.hint} onClick={() => { applyShot(p.id); setShotPreset(p.id); }}
                className={`rounded-lg px-2 py-1.5 text-left transition ${shotPreset === p.id ? "bg-sky-500/25 text-sky-200 ring-1 ring-sky-400/40" : "bg-white/[0.04] hover:bg-white/[0.1]"}`}>
                {p.label}
              </button>
            ))}
          </div>
          <p className="mb-1 mt-3 text-[10px] font-semibold uppercase tracking-wider text-slate-500">{view === "render" ? "Hora del render" : "Sol y sombras"}</p>
          {view === "render" ? (
            // en el Render el sol y el cielo SIEMPRE van con la hora: no hay que activar nada
            <p className="mb-1 flex items-center justify-between text-[11px] text-slate-300"><span>Sol y cielo</span><span className="tabular-nums text-amber-300">{hourLabel(sunHour)}</span></p>
          ) : (
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={sunOn} onChange={(e) => setSunOn(e.target.checked)} className="accent-amber-400" />
              <span>Sol según la hora</span>
              <span className="ml-auto tabular-nums text-amber-300">{hourLabel(sunHour)}</span>
            </label>
          )}
          <input type="range" min={6.5} max={17.5} step={0.25} value={sunHour} disabled={!sunOn && view !== "render"} onChange={(e) => setSunHour(Number(e.target.value))} className="mt-1 w-full accent-amber-400 disabled:opacity-40" aria-label="Hora del sol" />
          <div className="flex justify-between text-[9.5px] text-slate-500"><span>🌅 6:30</span><span>☀️ 12:00</span><span>🌇 17:30</span></div>
          {view !== "render" && (<>
          <p className="mb-1 mt-3 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Fondo</p>
          <div className="grid grid-cols-2 gap-1">
            {BACKGROUNDS.map((b) => (
              <button key={b.id} type="button" onClick={() => setBgId(b.id)}
                className={`flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-left transition ${bgId === b.id ? "bg-sky-500/25 text-sky-200 ring-1 ring-sky-400/40" : "bg-white/[0.04] hover:bg-white/[0.1]"}`}>
                <span className="h-2.5 w-2.5 shrink-0 rounded-sm border border-white/25" style={{ backgroundColor: b.color ?? "#1c2b4a" }} />
                {b.label}
              </button>
            ))}
          </div>
          </>)}
          <p className="mb-1 mt-3 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Sacar vista</p>
          <div className="flex gap-1">
            {[1, 2, 3].map((k) => (
              <button key={k} type="button" onClick={() => shoot(k)} title={`Foto PNG de lo que se ve, a ${k}× la resolución de la pantalla`}
                className="flex-1 rounded-lg bg-sky-500/20 px-2 py-1.5 font-semibold text-sky-200 ring-1 ring-sky-400/40 transition hover:bg-sky-500/35">
                📸 {k}×
              </button>
            ))}
          </div>
          <p className="mt-2 text-[10px] leading-snug text-slate-500">La foto sale tal como se ve (vista, modo, sol y fondo) y se descarga como PNG con el nombre del modelo.</p>
          {shotMsg && <p className="mt-2 rounded-lg bg-emerald-500/10 px-2 py-1 text-[10px] font-semibold text-emerald-300 ring-1 ring-emerald-400/30">{shotMsg}</p>}
        </div>
      )}
      {status !== "ok" && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#060c18]/75 p-4">
          {status === "error" ? (
            <p className="rounded-lg bg-[#070d1a]/95 px-3 py-2 text-[11px] text-amber-300 ring-1 ring-amber-400/30">
              ⚠️ Modelo no disponible (revive con doble clic o regenera el plano)
            </p>
          ) : (
            <LiveBuildStage mode="ifc" title="Construyendo modelo 3D BIM IFC4 en vivo" />
          )}
        </div>
      )}
      {/* Selector de VISTAS — icono + NOMBRE visible (chips envueltos en dos
          filas máx): abajo-derecha; arriba-derecha están ⚙️/📋 (z-40). */}
      <div className="absolute bottom-2 right-2 z-30 flex max-w-[92%] flex-wrap justify-end gap-1 rounded-xl bg-[#070d1a]/90 p-1.5 ring-1 ring-white/10 backdrop-blur">
        {([["render", "🎬", "0 · RENDER — tipo Lumion: texturas, cielo y sol por hora, césped y árboles"],
           ["realista", "🎨", "1 · REALISTA — materiales PBR completos"],
           ["estructura", "🏗️", "2 · ESTRUCTURA — vigas, zapatas, columnas, cerchas, losas"],
           ["armadura", "🔩", "3 · ARMADURA — TODO el acero: canastas de zapatas, flejes, DAL, ganchos"],
           ["hidro", "💧", "4 · INST. HIDROSANITARIAS — holograma con aparatos y tuberías RAS"],
           ["electrico", "⚡", "5 · INST. ELÉCTRICAS — holograma con tomas, cables, tablero RETIE"],
           ["cerramiento", "🧱", "6 · CERRAMIENTO — muros, drywall, pañete, cubiertas"]] as const).map(([m, icon, title]) => (
          <button
            key={m} type="button" onClick={() => setView(m)} title={title}
            className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[10.5px] font-semibold leading-none transition ${view === m ? "bg-emerald-500/25 text-emerald-200 ring-1 ring-emerald-400/40" : "bg-white/[0.04] text-slate-300 ring-1 ring-white/[0.06] hover:bg-white/[0.1]"}`}
          >
            <span className="text-[13px] leading-none">{icon}</span>
            <span className="hidden sm:inline">{({ render: "Render", realista: "Realista", estructura: "Estructura", armadura: "Armadura", hidro: "Hidrosanitarias", electrico: "Eléctricas", cerramiento: "Cerramiento" } as const)[m]}</span>
          </button>
        ))}
      </div>
      {view === "ladrillo" && ladrilloN > 0 && (
        <p className="pointer-events-none absolute bottom-2 left-2 rounded-lg bg-[#0a1c10]/90 px-2.5 py-1.5 text-[10px] font-semibold text-emerald-200 ring-1 ring-emerald-400/30 backdrop-blur">
          🧱 {ladrilloN.toLocaleString("es-CO")} unidades H-10 instanciadas — LOD 400 (cantidades exactas en el 🌱 Pasaporte)
        </p>
      )}
      <p className="pointer-events-none absolute bottom-2 left-2 rounded-lg bg-[#070d1a]/85 px-2.5 py-1.5 text-[10px] text-slate-500 backdrop-blur">
        🧱 3D vivo con MATERIALES NSR-10 Título E — ladrillo · concreto · tierra · madera · vidrio · teja · rueda=zoom, arrastra=orbitar
      </p>
    </div>
  );
}
