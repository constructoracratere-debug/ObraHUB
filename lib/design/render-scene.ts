/**
 * 🎬 RENDER — la escena tipo Lumion del visor 3D (three.js, solo navegador).
 *
 * Cuatro cosas que el Realista no tenía: materiales CON textura y relieve
 * (los dibujos de tex-painters, medidos en metros por faceUvs), un cielo con
 * sol real que además ILUMINA el modelo (la luz del cielo entra como
 * entorno PBR), sombras suaves, y un entorno: césped, antepatio en adoquín
 * y árboles. La hora manda en todo (sunLightFor).
 */

import * as THREE from "three";
import type { Mat3D } from "./materials3d";
import { paintTexture, TEX_COLOR_GAIN } from "./tex-painters";
import { texKindFor, faceUvs, treeSpots, sunLightFor, TEX_TILE_M } from "./textures3d";

type Painted = "ladrillo" | "teja" | "madera" | "loseta" | "estuco" | "concreto" | "metal" | "porcelana" | "tela" | "cesped" | "adoquin";

/** Relieve de cada dibujo (cuánto marca la junta o el canalón). */
const BUMP: Record<Painted, number> = { ladrillo: 0.9, teja: 1.4, madera: 0.35, loseta: 0.35, estuco: 0.12, concreto: 0.2, metal: 0.05, porcelana: 0, tela: 0.15, cesped: 0.3, adoquin: 0.8 };

const texCache = new Map<string, { map: THREE.CanvasTexture; bump: THREE.CanvasTexture; canvas: HTMLCanvasElement }>();

/** El par de texturas (color + relieve) de un dibujo, repetido `repeat` veces. */
export function paintedTex(kind: Painted, repeat = 1, anisotropy = 8): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const key = `${kind}|${repeat}`;
  let t = texCache.get(key);
  if (!t) {
    const canvas = paintTexture(kind);
    const make = (color: boolean) => {
      const tx = new THREE.CanvasTexture(canvas);
      tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
      tx.repeat.set(repeat / TEX_TILE_M, repeat / TEX_TILE_M);
      tx.anisotropy = anisotropy;
      if (color) tx.colorSpace = THREE.SRGBColorSpace;
      return tx;
    };
    t = { canvas, map: make(true), bump: make(false) };
    texCache.set(key, t);
  }
  return t;
}

// Un modelo trae miles de mallas: las que se ven igual COMPARTEN material.
const matCache = new Map<string, THREE.Material>();

/** Material del modo Render a partir del material de la paleta y el nombre del elemento. */
export function renderMaterial(look: Mat3D, name: string, anisotropy = 8): THREE.Material {
  const kind = texKindFor(name) ?? texKindFor(look.label);
  const key = `${look.hex}|${look.roughness}|${look.metalness}|${look.opacity ?? ""}|${look.emissive ?? ""}|${kind ?? ""}`;
  const hit = matCache.get(key);
  if (hit) return hit;
  const m = makeRenderMaterial(look, kind, anisotropy);
  matCache.set(key, m);
  return m;
}

function makeRenderMaterial(look: Mat3D, kind: ReturnType<typeof texKindFor>, anisotropy: number): THREE.Material {
  // Vidrio: transparente con reflejo del cielo
  if (look.opacity != null) {
    return new THREE.MeshPhysicalMaterial({ color: 0xbfe0ee, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.3, envMapIntensity: 1.5, side: THREE.DoubleSide, depthWrite: false });
  }
  // Puntos de instalaciones: conservan su brillo propio
  if (look.emissive) {
    return new THREE.MeshStandardMaterial({ color: look.hex, emissive: look.emissive, emissiveIntensity: 0.6, roughness: 0.4, metalness: 0.1, side: THREE.DoubleSide });
  }
  const k: Painted = kind ?? "concreto";
  const { map, bump } = paintedTex(k, 1, anisotropy);
  return new THREE.MeshStandardMaterial({
    // el dibujo va en luminancia media 0,8: se aclara el color para que dé el tono de la paleta
    color: new THREE.Color(look.hex).multiplyScalar(TEX_COLOR_GAIN),
    map, bumpMap: bump, bumpScale: BUMP[k],
    roughness: Math.min(1, look.roughness + 0.05), metalness: look.metalness,
    envMapIntensity: 0.9, side: THREE.DoubleSide,
  });
}

/** Coordenadas de textura para una malla del IFC (que llega sin UV). */
export function withUvs(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  const pos = geometry.getAttribute("position") as THREE.BufferAttribute;
  const idx = geometry.getIndex();
  if (!pos || geometry.getAttribute("uv")) return geometry;
  const uv = faceUvs(pos.array as Float32Array, idx ? (idx.array as ArrayLike<number>) : [...Array(pos.count).keys()]);
  geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return geometry;
}

/** ── ENTORNO: césped, antepatio en adoquín y árboles alrededor del edificio. ── */
export function buildEnvironment(box: THREE.Box3, anisotropy = 8): THREE.Group {
  const g = new THREE.Group();
  g.name = "render-env";
  const size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
  // el piso termina donde empieza el primer piso del edificio (no en el fondo de la excavación)
  const gy = box.min.y > -0.3 ? box.min.y : 0;
  const G = 600; // el terreno se extiende hasta donde alcanza la vista

  const grass = new THREE.Mesh(
    new THREE.PlaneGeometry(G, G),
    new THREE.MeshStandardMaterial({ color: 0x86ad52, ...paintedTex("cesped", G, anisotropy), bumpScale: BUMP.cesped, roughness: 1, metalness: 0 }),
  );
  grass.rotation.x = -Math.PI / 2;
  grass.position.set(c.x, gy, c.z);
  grass.receiveShadow = true;
  g.add(grass);

  // Antepatio en adoquín por el sur (−z), del ancho de la fachada. Lleva
  // COPIAS de la textura porque su repetición es propia (no cuadrada).
  const aw = size.x + 6, ad = 4.5;
  const at = paintedTex("adoquin", 1, anisotropy);
  const amap = at.map.clone(), abump = at.bump.clone();
  amap.repeat.set(aw, ad); abump.repeat.set(aw, ad);
  const apron = new THREE.Mesh(
    new THREE.PlaneGeometry(aw, ad),
    new THREE.MeshStandardMaterial({ color: 0xb8b1a4, map: amap, bumpMap: abump, bumpScale: BUMP.adoquin, roughness: 0.9, metalness: 0 }),
  );
  apron.rotation.x = -Math.PI / 2;
  apron.position.set(c.x, gy + 0.012, box.min.z - ad / 2);
  apron.receiveShadow = true;
  g.add(apron);

  // Árboles: tronco + dos copas, instanciados (3 dibujos para todos)
  const foot = { min: box.min, max: box.max };
  const n = Math.min(90, Math.round(((size.x + size.z) / 5) * 2.6));
  const spots = treeSpots(foot, n);
  if (spots.length) {
    const trunkGeo = new THREE.CylinderGeometry(0.1, 0.2, 1, 6);
    const trunk = new THREE.InstancedMesh(trunkGeo, new THREE.MeshStandardMaterial({ color: 0x6b4b2e, roughness: 1 }), spots.length);
    const leafGeo = new THREE.IcosahedronGeometry(1, 1);
    const leaf = new THREE.InstancedMesh(leafGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true }), spots.length * 2);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), col = new THREE.Color();
    const put = (mesh: THREE.InstancedMesh, i: number, x: number, y: number, z: number, sx: number, sy: number, sz: number) => {
      m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx, sy, sz));
      mesh.setMatrixAt(i, m);
    };
    spots.forEach((s, i) => {
      put(trunk, i, s.x, gy + s.h / 2, s.z, 1.2, s.h, 1.2);
      const r = 1.5 + (s.h - 3.2) * 0.45;
      put(leaf, i * 2, s.x, gy + s.h + r * 0.5, s.z, r, r * 0.95, r);
      put(leaf, i * 2 + 1, s.x + r * 0.55, gy + s.h + r * 0.25, s.z + r * 0.35, r * 0.68, r * 0.6, r * 0.68);
      // verdes distintos por árbol (más amarillo en unos, más oscuro en otros)
      const k = ((i * 53) % 7) / 6;
      col.setHSL(0.23 + k * 0.05, 0.5 + k * 0.12, 0.15 + ((i * 31) % 5) * 0.014);
      leaf.setColorAt(i * 2, col); leaf.setColorAt(i * 2 + 1, col.clone().offsetHSL(0, 0, 0.025));
    });
    if (leaf.instanceColor) leaf.instanceColor.needsUpdate = true; // three lo lee del primer dibujo
    trunk.castShadow = true; leaf.castShadow = true; leaf.receiveShadow = true;
    g.add(trunk, leaf);
  }
  return g;
}

export type RenderSky = { sky: THREE.Mesh<THREE.BoxGeometry, THREE.ShaderMaterial>; env: THREE.WebGLRenderTarget; sunLight: ReturnType<typeof sunLightFor> };

/**
 * Cielo con sol a una hora y su luz. Devuelve lo que hay que soltar al
 * cambiar de hora o salir del modo (el cielo se agrega a la escena afuera).
 */
export async function makeSky(renderer: THREE.WebGLRenderer, hour: number): Promise<RenderSky | null> {
  const s = sunLightFor(hour);
  if (!s) return null;
  const { Sky } = await import("three/examples/jsm/objects/Sky.js");
  const sky = new Sky();
  sky.scale.setScalar(2000);
  const u = sky.material.uniforms;
  const up = Math.min(1, Math.max(0, s.dir.y / 0.55));
  // sol bajo: cielo turbio y rojizo; sol alto: azul limpio, sin bruma
  u.turbidity.value = 2.2 + (1 - up) * 8;
  u.rayleigh.value = 1.6 + (1 - up) * 1.8;
  u.mieCoefficient.value = 0.004 + (1 - up) * 0.012;
  u.mieDirectionalG.value = 0.8;
  u.sunPosition.value.set(s.dir.x * 100, s.dir.y * 100, s.dir.z * 100);
  // el cielo pasa a ser el entorno que ilumina el modelo (luz del cielo + reflejos)
  const pmrem = new THREE.PMREMGenerator(renderer);
  const only = new THREE.Scene();
  only.add(sky);
  const env = pmrem.fromScene(only);
  pmrem.dispose();
  only.remove(sky);
  return { sky, env, sunLight: s };
}

export function disposeSky(s: RenderSky | null) {
  if (!s) return;
  s.sky.geometry.dispose(); (s.sky.material as THREE.Material).dispose(); s.env.dispose();
}
