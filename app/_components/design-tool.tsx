"use client";

/**
 * ✏️ Diseño IA — Estudio de diseño multi-agente.
 *
 * Wizard de 8 etapas (0..7 — la 7 es la REVISIÓN FINAL que declara el
 *  0 Sitio → 1 Boceto arquitecto → 2 Desarrollo constructor → 3 Acabados
 *  → 4 Estructura (NSR-10) → 5 Retorno arquitectónico → 6 Instalaciones (∥)
 *  → expediente + DXF por capas. El PRIMER paquete (A-00…A-07) es
 *  puramente arquitectónico; la estructura abre el paquete S.
 * borrador oficial tras verificar cantidades, precios, IFC y láminas).
 * Cada etapa pasa por puertas de verificación determinísticas (validate.ts).
 * El plano se dibuja en SVG (viewBox pan/zoom, patrón dwg-preview).
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  type FloorPlan,
  roomArea,
  totalArea,
  sanitizeFloorPlan,
  ROOM_COLORS,
  STRUCTURE_LABELS,
} from "@/lib/design/schema";
import type { Gate } from "@/lib/design/validate";
import { gateFails, allGates } from "@/lib/design/validate";
import { penWidth, plotMm, scaleBarMm, ANNOT, HATCH, PEN_BY_LAYER } from "@/lib/design/knowledge";
import { planToDxfComplete, planToDxf, planToDxfSheets, planToDxfStructural, planToDxfInstalaciones } from "@/lib/design/dxf";
import { planToPdfSet, pdfBytes } from "@/lib/design/plot";
import { planToIfc } from "@/lib/design/ifc";
import { structureOf } from "@/lib/design/geometry";
import { FreestyleTool } from "./freestyle-tool";
import { buildLicenseExpediente } from "@/lib/design/expediente";
import { sectionPrimitives, facadePrimitives, sheetPrimitives, primsBounds, fitSheetScale, plantaPrimitives, areaTablePrimitives, type Prim } from "@/lib/design/views";
import { buildSheets, sheetContents } from "@/lib/design/sheets";
import { furnishRoom, labelSpot } from "@/lib/design/symbols";
import { IfcLive } from "./ifc-live";
import { buildMiniUrbanizacion, type UrbanLayoutKind, type MiniUrbanizacion } from "@/lib/design/mass-housing";
import { ARCHITECTURAL_LIBRARY, LIBRARY_CATEGORIES, type LibraryCategory } from "@/lib/design/library";
import { takeoff } from "@/lib/passport/takeoff";
import type { ConstructionDetail, DetailCategory } from "@/lib/design/knowledge-base";
import { CATEGORY_LABELS, DETAIL_CATEGORIES, knowledgeForPrompt } from "@/lib/design/knowledge-base";
import { valueTakeoff, recommendations } from "@/lib/passport/value";
import { buildEnvironmentalReport } from "@/lib/passport/report";
import type { RevisionLog } from "@/lib/design/schema";

type SiteMemo = {
  city?: string;
  department?: string;
  climate?: string;
  wind?: string;
  potNotes?: string;
  localMaterials?: string[];
  localMethods?: string[];
  risks?: string[];
  designDirectives?: string[];
};

type ConstructorMemo = {
  materials?: Array<{ element: string; suggestion: string; reason: string; source?: string }>;
  methods?: Array<{ stage: string; suggestion: string; reason: string; source?: string }>;
  logisticsNotes?: string;
  costSignals?: string[];
};

type CivilMemo = {
  system?: string;
  justification?: string;
  axes?: Array<{ id: string; orientation: string; at: number }>;
  spanWarnings?: string[];
  foundation?: string;
  notesForArchitect?: string[];
};

type Equipment = Array<{ item: string; room?: string; note?: string }>;

type Stage = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;

// FLUJO DE LICENCIA (secuencia de curaduría): el PRIMER paquete es
// puramente ARQUITECTÓNICO (plantas, cortes por la escalera, fachadas,
// cubiertas, acabados y sus detalles — láminas A-*). SÓLO entonces el
// ingeniero diseña la ESTRUCTURA (paquete S-*), el arquitecto RETORNA y
// adecúa el paquete A a la retícula, y por último las instalaciones.
const STAGES: Array<{ n: Stage; title: string; agent: string; icon: string }> = [
  { n: 0, title: "Sitio", agent: "Urbanista — POT y contexto", icon: "📍" },
  { n: 1, title: "Boceto", agent: "Arquitecto", icon: "🏛️" },
  { n: 2, title: "Desarrollo Arq.", agent: "Constructor — materiales y métodos", icon: "👷" },
  { n: 3, title: "Acabados y Detalles", agent: "Interiores — cierra el paquete A", icon: "🎨" },
  { n: 4, title: "Estructura", agent: "Ing. Civil — NSR-10, retícula y cimentación", icon: "🏗️" },
  { n: 5, title: "Retorno Arq.", agent: "Arquitecto adecúa a la estructura (curaduría)", icon: "📐" },
  { n: 6, title: "Instalaciones", agent: "Eléctrico ∥ Hidrosanitario", icon: "⚡" },
  { n: 7, title: "Revisión Final", agent: "Mesa — verificación y BORRADOR OFICIAL", icon: "📋" },
];

/** Ejemplos de encargo — 100% mampostería confinada NSR-10 Título E
 *  (Skill 1): sólo 1 o 2 pisos, con programas ricos y realistas para que
 *  el arquitecto arranque con el MÁXIMO detalle desde el primer clic. */
const EXAMPLES_SKILL1 = [
  // ── 1 PISO ──
  "Casa rural 1 piso en mampostería confinada: sala-comedor 4×3.5 con ventana de piso a techo al norte, cocina abierta 3×2.5 con barra, 3 alcobas (principal 3.5×3 con baño privado), baño social, patio de ropas, lote 12×15",
  "Vivienda VIS 1 piso 60 m² en mampostería confinada: sala-comedor integrado con cocina, 2 alcobas, 1 baño, ventilación cruzada en sala, lote 8×10, teja de barro",
  "Casa de campo 1 piso en mampostería confinada con porchada: sala 4×4 con doble altura, comedor separado, cocina con despensa, 2 alcobas amplias, baño, terraza cubierta al oriente, lote 15×18",
  // ── 2 PISOS ──
  "Casa familiar 2 pisos en mampostería confinada: N1 sala-comedor 4×3.5 con ventanal norte, cocina abierta, baño social y garaje; N2 3 alcobas (principal con baño y walk-in), baño compartido, escalera recta de 14 gradas, lote 10×12",
  "Vivienda 2 pisos en mampostería confinada para zona cafetera: N1 sala con chimenea, cocina-comedor abierto con patio de aire central, baño; N2 3 alcobas, baño principal con ducha, balcon hacia occidente, lote 12×14",
  "Casa 2 pisos en mampostería confinada con locales comerciales: N1 local 4×6 con baño + acceso independiente + escalera interna; N2 apartamento 2 alcobas con cocina y baño, lote 8×12 esquina",
];

// SHA del build (inyectado en build-time). Visible en el stepper: con una
// captura sabemos de inmediato si un dispositivo corre un build viejo.
const BUILD_SHA = (process.env.NEXT_PUBLIC_BUILD_SHA ?? "dev").slice(0, 7);

/** Convierte cualquier crash de render en un mensaje visible — jamás pantalla en blanco. */
class DesignErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (this.state.error) {
      return (
        <div className="flex h-full items-center justify-center p-6">
          <div className="max-w-md rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-200">
            <p className="font-semibold">El estudio tuvo un error interno.</p>
            <p className="mt-1 break-words font-mono text-[11px] text-red-300/80">
              {String(this.state.error?.message ?? this.state.error)}
            </p>
            <button
              type="button"
              onClick={() => this.setState({ error: null })}
              className="mt-3 rounded-lg bg-red-500/20 px-3 py-1.5 text-xs font-semibold ring-1 ring-red-400/40 hover:bg-red-500/30"
            >
              Reintentar
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

// ── PERSISTENCIA DE LA SESIÓN DE DISEÑO (pedido del operador) ────────────────
// El dibujo NO se pierde al salir de la herramienta ni al recargar: sesión
// COMPLETA por proyecto en localStorage (instantánea, mismo dispositivo) +
// fallback al plan publicado en el kit del proyecto (servidor, cruza
// dispositivos). Sólo se borra con el botón "Nuevo dibujo" (explícito).
type DesignSession = {
  plan: FloorPlan;
  stage: Stage;
  siteMemo: SiteMemo | null;
  constructorMemo: ConstructorMemo | null;
  civilMemo: CivilMemo | null;
  equipment: Equipment;
  revisions: RevisionLog[];
  savedAt: string;
};
const sessionKey = (slug?: string) => `obrahub-design-${slug ? slug.replace(/[^a-z0-9-]+/gi, "-") : "sin-proyecto"}`;
/** Validación de fondo de UNA sesión (local o de la nube): plano vivo v2 con
 *  espacios reales; etapa fuera de rango → edición libre (5). */
function validSession(raw: unknown): DesignSession | null {
  const s = raw as DesignSession | null;
  if (!s?.plan || s.plan.version !== 2 || !Array.isArray(s.plan.rooms) || s.plan.rooms.length === 0) return null;
  if (typeof s.stage !== "number" || s.stage < 0 || s.stage > 7) s.stage = 7;
  return s;
}
function loadSession(slug?: string): DesignSession | null {
  try {
    const raw = localStorage.getItem(sessionKey(slug));
    if (!raw) return null;
    return validSession(JSON.parse(raw));
  } catch { return null; }
}
/** Etapa razonable al restaurar SOLO el plan (sin sesión local): la más
 *  avanzada COMPLETA del flujo de licencia (acabados→estructura→retorno→MEP). */
function stageForPlan(p: FloorPlan): Stage {
  if (p.electrical || p.hydro) return 6;
  if (p.structure) return 5;
  if (p.finishes) return 4;
  return 2;
}

function DesignToolInner({ projectSlug, initialPrompt }: { projectSlug?: string; initialPrompt?: string }) {
  const [prompt, setPrompt] = useState(initialPrompt ?? "");
  // 🖼️ Referencia visual del cliente para el boceto (data URL ≤1024px).
  // Referencias visuales del cliente (hasta 10): planos, fotos de lo que
  // imagina, imágenes de la mente del constructor — el arquitecto las estudia
  // TODAS y sintetiza el patrón común (pedido explícito del operador).
  const [referenceImages, setReferenceImages] = useState<string[]>([]);
  // Revision del MODELO PARAMETRICO (comportamiento Revit): cada edicion en
  // planta (arrastrar vano/muro) bump la revision — el IFC/3D, cotas, cortes,
  // takeoff y pasaporte se regeneran deterministamente desde el mismo plan.
  const [modelRev, setModelRev] = useState(1);
  // UNDO (Ctrl+Z): pila de estados del modelo. applyPlan centraliza TODA
  // mutacion del plano para que el historial sea completo.
  const undoRef = useRef<FloorPlan[]>([]);
  const applyPlan = (np: FloorPlan) => {
    setPlan((prev) => { if (prev) undoRef.current = [...undoRef.current.slice(-19), prev]; return np; });
    setModelRev((r) => r + 1);
  };
  const undo = () => {
    const prev = undoRef.current.pop();
    if (prev) { setPlan(prev); setModelRev((r) => r + 1); }
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); undo(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const [location, setLocation] = useState("");
  // Restauración (lectura ÚNICA al montar): la sesión local manda; si no hay
  // y hay proyecto, el plan del kit llega async más abajo.
  const [restored, setRestored] = useState<DesignSession | null>(() => loadSession(projectSlug));
  const [stage, setStage] = useState<Stage>(restored?.stage ?? 0);
  const [busy, setBusy] = useState<Stage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [providerInfo, setProviderInfo] = useState<string | null>(null);

  const [siteMemo, setSiteMemo] = useState<SiteMemo | null>(restored?.siteMemo ?? null);
  // el plano guardado vuelve por el sanitizador: los planos viejos se reparan al cargar (p. ej. la puerta del balcón)
  const [plan, setPlan] = useState<FloorPlan | null>(restored ? sanitizeFloorPlan(restored.plan) : null);
  const [gates, setGates] = useState<Gate[] | null>(restored ? allGates(restored.plan) : null);
  const [constructorMemo, setConstructorMemo] = useState<ConstructorMemo | null>(restored?.constructorMemo ?? null);
  const [civilMemo, setCivilMemo] = useState<CivilMemo | null>(restored?.civilMemo ?? null);
  const [equipment, setEquipment] = useState<Equipment>(restored?.equipment ?? []);
  const [saving, setSaving] = useState<"idle" | "saving" | "saved" | "error">("idle");
  // ☁️ Estado del autoguardado EN LA NUBE (off = sin proyecto: sólo local).
  const [cloudSave, setCloudSave] = useState<"off" | "saving" | "saved" | "error">("off");
  // Bucle de revisión con el profesional + paquete de licencia.
  const [feedback, setFeedback] = useState("");
  const [promptOpen, setPromptOpen] = useState(true); // barra ámbar minimizable
  const [revisions, setRevisions] = useState<RevisionLog[]>(restored?.revisions ?? []);
  const [revBusy, setRevBusy] = useState(false);
  // Vista del centro: planta, corte, fachadas o LÁMINA completa.
  const [skill, setSkill] = useState<1 | 2 | 3>(1);
  const [freestyleOpen, setFreestyleOpen] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [libCat, setLibCat] = useState<LibraryCategory>("vivienda_titulo_e");
  const [urbanLayout, setUrbanLayout] = useState<UrbanLayoutKind>("rotonda_circular");
  const [showUrban2D, setShowUrban2D] = useState(true);
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);
  const [urbanOverridesByLayout, setUrbanOverridesByLayout] = useState<
    Partial<Record<UrbanLayoutKind, {
      porteria?: { x?: number; y?: number; rotDeg?: number };
      kiosko?: { cx: number; cy: number };
      units?: Record<string, { x?: number; y?: number; rotDeg?: number }>;
      hiddenIds?: string[];
    }>>
  >({});
  const [urbanHistory, setUrbanHistory] = useState<Array<typeof urbanOverridesByLayout>>([]);
  const patchUrban = (fn: (cur: { porteria?: { x?: number; y?: number; rotDeg?: number }; kiosko?: { cx: number; cy: number }; units?: Record<string, { x?: number; y?: number; rotDeg?: number }>; hiddenIds?: string[] }) => { porteria?: { x?: number; y?: number; rotDeg?: number }; kiosko?: { cx: number; cy: number }; units?: Record<string, { x?: number; y?: number; rotDeg?: number }>; hiddenIds?: string[] }) => {
    setUrbanOverridesByLayout((all) => {
      setUrbanHistory((h) => [...h.slice(-19), all]);
      return { ...all, [urbanLayout]: fn(all[urbanLayout] ?? {}) };
    });
  };
  const undoUrban = () => {
    setUrbanHistory((h) => {
      if (h.length === 0) return h;
      const prev = h[h.length - 1];
      setUrbanOverridesByLayout(prev);
      return h.slice(0, -1);
    });
  };

  // Persistir skill elegido por proyecto
  useEffect(() => {
    if (!projectSlug) return;
    try {
      const saved = localStorage.getItem(`obrahub-skill-${projectSlug}`);
      if (saved === "0") setFreestyleOpen(true);
      else if (saved === "2") { setFreestyleOpen(false); setSkill(2); }
      else if (saved === "3") { setFreestyleOpen(false); setSkill(3); }
      else if (saved === "1") { setFreestyleOpen(false); setSkill(1); }
    } catch { /* ignore */ }
  }, [projectSlug]);

  const onChangeSkill = (val: "0" | "1" | "2" | "3") => {
    if (plan && ((val === "0" && !freestyleOpen) || (val !== "0" && freestyleOpen))) {
      if (!window.confirm("Ya tienes un diseño en curso en este proyecto. ¿Seguro que quieres cambiar de Skill?")) return;
    }
    if (projectSlug) { try { localStorage.setItem(`obrahub-skill-${projectSlug}`, val); } catch { /* ignore */ } }
    if (val === "0") { setFreestyleOpen(true); }
    else { setFreestyleOpen(false); setSkill(val === "3" ? 3 : val === "2" ? 2 : 1); }
  };
  const [view, setView] = useState<"planta" | "corte" | "fachadas" | "lamina" | "pasaporte" | "split" | "three" | "conocimiento">("split");
  // 🖨️ Vista previa de IMPRESIÓN B/N: curaduría imprime en láser blanco y
  // negro — así se ve si el plano sobrevive la fotocopiadora.
  const [printMode, setPrintMode] = useState(false);
  // Piso por piso (2D y 3D): null = todos (apilados); 0/1 = nivel aislado.
  const [levelView, setLevelView] = useState<number | null>(null);
  // 📄 Láminas A-01/A-02/A-03 en A2 apaisado, monocromas — Ctrl+P → PDF vectorial.
  const [sheetsOpen, setSheetsOpen] = useState(false);
  // El PLANO es el protagonista: paneles como drawers overlay (estilo Figma).
  // Sin plan aún, el estudio (form) ocupa el centro.
  // El estudio arranca ABIERTO: antes, al aparecer el plan el panel se
  // ocultaba solo y el flujo parecía "morirse". Ahora solo el usuario lo cierra.
  const [drawer, setDrawer] = useState<"estudio" | "expediente" | null>("estudio");

  // Consola en vivo: líneas {agent, kind, text} — deltas coalescidos.
  const [consoleLines, setConsoleLines] = useState<Array<{ agent: string | null; kind: "say" | "delta" | "provider" | "status" | "fallback" | "error"; text: string }>>([]);

  useEffect(() => { if (initialPrompt) setPrompt(initialPrompt); }, [initialPrompt]);
  // 💾 AUTOGUARDADO de la sesión (el dibujo SE QUEDA hasta "Nuevo dibujo"):
  // sesión completa por proyecto + clave global para Pasaporte/Estructural
  // + COPIA EN LA NUBE cuando hay proyecto (cruza dispositivos).
  // Hasta terminar de comparar (nube / este navegador / kit) no se autoguarda:
  // re-guardar la copia vieja del navegador le pondría fecha de hoy y taparía
  // un kit más reciente (así se perdía lo que publicaban los otros equipos).
  const syncedRef = useRef(false);
  useEffect(() => {
    if (!plan) return;
    const t = setTimeout(() => {
      if (!syncedRef.current) return;
      const session: DesignSession = { plan, stage, siteMemo, constructorMemo, civilMemo, equipment, revisions, savedAt: new Date().toISOString() };
      try {
        localStorage.setItem(sessionKey(projectSlug), JSON.stringify(session));
        localStorage.setItem("obrahub-last-plan", JSON.stringify(plan));
      } catch { /* cuota llena: la nube sigue recibiendo la sesión */ }
      // ☁️ PUT idempotente (una sesión activa por proyecto); el debounce de
      // 400 ms coalesce las ráfagas de edición. Fire-and-forget con estado.
      if (projectSlug) {
        setCloudSave("saving");
        void fetch(`/api/projects/${encodeURIComponent(projectSlug)}/design-session`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(session),
        })
          .then((r) => setCloudSave(r.ok ? "saved" : "error"))
          .catch(() => setCloudSave("error"));
      }
    }, 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan, stage, siteMemo, constructorMemo, civilMemo, equipment, revisions, projectSlug]);
  // 🌐 SINCRONÍA CON LA NUBE (pedido del operador: el dibujo lo SIGUE a
  // cualquier dispositivo): al montar se comparan TRES copias — la sesión de
  // la nube, la de este navegador y el plano publicado en el KIT — y gana la
  // MÁS RECIENTE, sea de donde sea. El kit compite porque los demás equipos
  // (Estructural) publican allí: una sesión vieja del navegador nunca tapa
  // un kit más nuevo.
  useEffect(() => {
    if (!projectSlug) { syncedRef.current = true; return; }
    let cancelled = false;
    void (async () => {
      try {
        let remote: DesignSession | null = null;
        let kitPlan: FloorPlan | null = null;
        let kitAt = 0;
        try {
          const res = await fetch(`/api/projects/${encodeURIComponent(projectSlug)}/design-session`);
          if (res.ok) {
            const raw = (await res.json()).session as DesignSession & { savedAt?: unknown } | null;
            if (raw && typeof raw.savedAt === "string") remote = validSession(raw as DesignSession);
          }
        } catch { /* sin red: mandan las copias locales */ }
        try {
          const res = await fetch(`/api/projects/${encodeURIComponent(projectSlug)}/kit`);
          if (res.ok) {
            const kit = (await res.json()) as { kit?: { updatedAt?: string; plan?: FloorPlan } } | null;
            const kp = kit?.kit?.plan;
            if (kp && kp.version === 2 && Array.isArray(kp.rooms) && kp.rooms.length > 0) {
              kitPlan = kp;
              kitAt = kit?.kit?.updatedAt ? new Date(kit.kit.updatedAt).getTime() : 0;
            }
          }
        } catch { /* sin kit: mandan las sesiones */ }
        if (cancelled) return;

        const localAt = restored ? new Date(restored.savedAt).getTime() : 0;
        const remoteAt = remote ? new Date(remote.savedAt).getTime() : 0;
        const session = remote && (!restored || remoteAt >= localAt) ? remote : restored;

        // 1) El kit es el más reciente (o no hay sesión): se carga el plano publicado.
        if (kitPlan && (!session || kitAt > new Date(session.savedAt).getTime())) {
          const kp = sanitizeFloorPlan(kitPlan);
          setPlan(kp);
          setGates(allGates(kp));
          setStage(stageForPlan(kitPlan));
          pushLine({ agent: null, kind: "status", text: `📦 Plano del KIT cargado — es la versión más reciente (${kp.rooms.length} espacios, publicado ${new Date(kitAt).toLocaleString()}); es el que usan presupuesto, estructura y cronograma.` });
          return;
        }
        // 2) Gana una sesión: se restaura completa (memos, equipos, revisión, etapa).
        if (session && session === remote) {
          // un plano guardado vuelve a pasar por el sanitizador: los viejos se reparan al cargar (p. ej. la puerta del balcón)
          const rp = sanitizeFloorPlan(session.plan);
          setPlan(rp);
          setGates(allGates(rp));
          setStage(session.stage);
          setSiteMemo(session.siteMemo ?? null);
          setConstructorMemo(session.constructorMemo ?? null);
          setCivilMemo(session.civilMemo ?? null);
          setEquipment(session.equipment ?? []);
          setRevisions(session.revisions ?? []);
          pushLine({ agent: null, kind: "status", text: `☁️ Sesión MÁS RECIENTE restaurada desde la nube (${rp.rooms.length} espacios, guardada ${new Date(session.savedAt).toLocaleString()}) — el dibujo te siguió desde el otro dispositivo. Sigue editando: todo vuelve a autoguardarse.` });
          return;
        }
        if (session || kitPlan || restored) return; // la sesión local ya está en pantalla
        // 3) Nada guardado en ningún lado: queda disponible el formulario de estudio.
      } finally {
        syncedRef.current = true;
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectSlug]);

  // Aviso de sesión restaurada (una vez).
  useEffect(() => {
    if (restored) {
      pushLine({ agent: null, kind: "status", text: `🔄 Sesión restaurada (autoguardada ${new Date(restored.savedAt).toLocaleString()}) — el dibujo se conserva hasta que pulses "Nuevo dibujo".` });
      setRestored(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pushLine = useCallback((line: { agent: string | null; kind: "say" | "delta" | "provider" | "status" | "fallback" | "error"; text: string }) => {
    setConsoleLines((prev) => {
      const next = [...prev, line];
      // Coalesce: un delta consecutivo del mismo agente se acumula en 1 línea.
      const last = next[next.length - 2];
      if (line.kind === "delta" && last && last.kind === "delta" && last.agent === line.agent) {
        const merged = (last.text + line.text).slice(-220);
        next.splice(next.length - 2, 2, { agent: last.agent, kind: "delta", text: merged });
      }
      return next.slice(-140);
    });
  }, []);

  const call = useCallback(async (body: Record<string, unknown>, attempt = 0): Promise<Record<string, unknown>> => {
    if (attempt === 0) setConsoleLines([]);
    const res = await fetch("/api/design/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok || !res.body) {
      let data: Record<string, unknown> = {};
      try { data = await res.json(); } catch { /* 504 etc. */ }
      const e = data.error;
      const msg =
        typeof e === "string" ? e
        : typeof (e as { message?: string })?.message === "string" ? (e as { message: string }).message
        : res.status === 504
          ? "La etapa tardó demasiado (proveedores IA saturados). Reintenta — la 2ª vez suele ser más rápida."
          : `Error ${res.status}`;
      throw new Error(msg);
    }
    // NDJSON en streaming: cada línea es un evento de la consola.
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let done: Record<string, unknown> | null = null;
    for (;;) {
      const { value, done: eof } = await reader.read();
      if (value) buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        if (!line.trim()) continue;
        let ev: Record<string, unknown>;
        try { ev = JSON.parse(line); } catch { continue; }
        if (ev.type === "say") {
          pushLine({ agent: (ev.agent as string) ?? null, kind: "say", text: ev.text as string });
        } else if (ev.type === "json") {
          const e = ev.e as { type?: string; text?: string };
          const kind = e.type === "delta" || e.type === "provider" || e.type === "fallback" || e.type === "status" ? e.type : "status";
          pushLine({ agent: (ev.agent as string) ?? null, kind, text: e.text ?? "" });
        } else if (ev.type === "error") {
          throw new Error(ev.error as string);
        } else if (ev.type === "done") {
          done = ev;
        }
      }
      if (eof) break;
    }
    if (!done) {
      // Corte de conexión (p. ej. límite de 60 s con proveedor lento): reintento
      // automático — la consola lo narra y la siguiente va más rápida.
      if (attempt < 2) {
        pushLine({ agent: "mesa", kind: "fallback", text: `🔁 Conexión cortada por tiempo — reintentando automáticamente (${attempt + 2}/3)…` });
        return call(body, attempt + 1);
      }
      throw new Error("La etapa no devolvió resultado tras 3 intentos. Vuelve a lanzarla en un momento.");
    }
    return done;
  }, [pushLine]);

  /** Envuelve una etapa: reintentos automáticos con narrativa ante errores de
   *  proveedores saturados — el usuario no debe apretar "intentar de nuevo". */
  // ── ETAPA 7 · REVISIÓN FINAL — determinista, sin LLM: lo que el motor puede
  // garantizar se verifica aquí (láminas, IFC, cantidades/precios, gates) y la
  // mesa declara el BORRADOR OFICIAL V1 cuando todo cierra.
  const [official, setOfficial] = useState<string | null>(null);
  const review = useMemo(() => {
    if (!plan) return null;
    const sheets = sheetContents(plan);
    const pkgA = sheets.filter((x) => x.pkg !== "S" && x.pkg !== "I");
    const pkgS = sheets.filter((x) => x.pkg === "S");
    const pkgI = sheets.filter((x) => x.pkg === "I");
    const ifc = planToIfc(plan);
    const to = takeoff(plan);
    const val = valueTakeoff(to);
    const checks = gates ?? [];
    const failed = checks.flatMap((g) => g.checks.filter((c) => !c.pass));
    return {
      a: pkgA.map((x) => x.code), s: pkgS.map((x) => x.code), i: pkgI.map((x) => x.code),
      muros: (ifc.match(/IFCWALLSTANDARDCASE/g) ?? []).length,
      vanos: (ifc.match(/IFCOPENINGELEMENT/g) ?? []).length,
      styled: (ifc.match(/IFCSTYLEDITEM/g) ?? []).length,
      ifcKB: Math.round(ifc.length / 1024),
      partidas: to.length,
      copM: val.totalCOP / 1e6,
      co2t: val.co2eTotal / 1000,
      top: [...to].sort((a, b) => b.qty - a.qty).slice(0, 4),
      failed, gatesN: checks.reduce((n, g) => n + g.checks.length, 0),
    };
  }, [plan, gates]);

  const declareOfficial = () => {
    if (!plan || official) return;
    setOfficial(new Date().toISOString().slice(0, 10));
    setRevisions((prev) => [...prev, {
      feedback: "BORRADOR OFICIAL V1 declarado en la Revisión Final",
      changes: [], at: new Date().toISOString(),
    }]);
  };

  const callWithRetries = useCallback(async (body: Record<string, unknown>): Promise<Record<string, unknown>> => {
    for (let attempt = 1; ; attempt++) {
      try {
        return await call(body);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        const retryable = /falló en la etapa|saturad|timed out|no devolvió resultado|Error 5\d\d|vacía/i.test(msg);
        if (attempt >= 2 || !retryable) throw err; // 2 intentos, no 3 (el usuario ya no repite como loco)
        pushLine({ agent: "mesa", kind: "fallback", text: `⚠️ ${msg.slice(0, 90)} — reintentando (${attempt + 1}/2)…` });
        await new Promise((r) => setTimeout(r, 1500)); // 1.5s de respiro entre intentos
      }
    }
  }, [call, pushLine]);

  const runSite = async () => {
    setBusy(0); setError(null);
    try {
      const data = await callWithRetries({ stage: "site", location, prompt });
      setSiteMemo(data.siteMemo as SiteMemo);
      setProviderInfo(`📍 ${String(data.provider)} · ${((data.latencyMs as number) / 1000).toFixed(1)}s`);
      setStage(1);
    } catch (e) { setError(e instanceof Error ? e.message : "Error"); }
    setBusy(null);
  };

  const runDraft = async () => {
    setBusy(1); setError(null);
    try {
      const data = await callWithRetries({ stage: "draft", prompt, siteMemo, skill, ...(referenceImages.length ? { referenceImages } : {}) });
      setPlan(data.plan as FloorPlan); setGates(data.gates as Gate[]);
      setProviderInfo(`🏛️ ${String(data.provider)} · ${((data.latencyMs as number) / 1000).toFixed(1)}s`);
      setStage(2);
    } catch (e) { setError(e instanceof Error ? e.message : "Error"); }
    setBusy(null);
  };

  const runExperts = async () => {
    if (!plan) return;
    setBusy(2); setError(null);
    try {
      const data = await callWithRetries({ stage: "experts", previousPlan: plan, siteMemo });
      setConstructorMemo(data.constructorMemo as ConstructorMemo);
      setProviderInfo(`👷 ${String((data.providers as any).constructor)} · ${((data.latencyMs as number) / 1000).toFixed(1)}s`);
      setStage(3);
    } catch (e) { setError(e instanceof Error ? e.message : "Error"); }
    setBusy(null);
  };

  const runStructure = async () => {
    if (!plan) return;
    setBusy(4); setError(null);
    try {
      // El ENCARGO ORIGINAL viaja al civil: si pidió un sistema (bahareque,
      // mampostería confinada…) el motor lo impone (anti-alucinación).
      // La BIBLIOTECA CONSTRUCTIVA viaja con el encargo: el civil recibe las
      // fotos analizadas y diseña con el conocimiento de obra real.
      const kb = (() => { try { return JSON.parse(localStorage.getItem("obrahub-construction-knowledge") ?? "[]"); } catch { return []; } })();
      const data = await callWithRetries({ stage: "structure", previousPlan: plan, siteMemo, constructorMemo, prompt, constructionDetails: kb, skill });
      setPlan(data.plan as FloorPlan); setGates(data.gates as Gate[]);
      setCivilMemo(data.civilMemo as CivilMemo);
      setProviderInfo(`🏗️ ${String(data.provider)} · ${((data.latencyMs as number) / 1000).toFixed(1)}s`);
      setStage(5);
    } catch (e) { setError(e instanceof Error ? e.message : "Error"); }
    setBusy(null);
  };

  const runAdapt = async () => {
    if (!plan || !civilMemo) return;
    setBusy(5); setError(null);
    try {
      const data = await callWithRetries({ stage: "adapt", previousPlan: plan, constructorMemo, civilMemo });
      setPlan(data.plan as FloorPlan); setGates(data.gates as Gate[]);
      setProviderInfo(`📐 ${String(data.provider)} · ${((data.latencyMs as number) / 1000).toFixed(1)}s`);
      setStage(6);
    } catch (e) { setError(e instanceof Error ? e.message : "Error"); }
    setBusy(null);
  };

  const runInstallations = async () => {
    if (!plan) return;
    setBusy(6); setError(null);
    try {
      const data = await callWithRetries({ stage: "installations", previousPlan: plan });
      setPlan(data.plan as FloorPlan); setGates(data.gates as Gate[]);
      setProviderInfo(`⚡ ${String((data.providers as any).electrical)} + ${String((data.providers as any).hydro)} · ${((data.latencyMs as number) / 1000).toFixed(1)}s`);
      setStage(7); // la secuencia CIERRA: revisión final + borrador oficial
    } catch (e) { setError(e instanceof Error ? e.message : "Error"); }
    setBusy(null);
  };

  const runFinishes = async () => {
    if (!plan) return;
    setBusy(3); setError(null);
    try {
      const data = await callWithRetries({ stage: "finishes", previousPlan: plan, constructorMemo });
      setPlan(data.plan as FloorPlan); setEquipment((data.equipment as Equipment) ?? []); setGates(data.gates as Gate[]);
      setProviderInfo(`🎨 ${String(data.provider)} · ${((data.latencyMs as number) / 1000).toFixed(1)}s`);
      setStage(4);
    } catch (e) { setError(e instanceof Error ? e.message : "Error"); }
    setBusy(null);
  };

  const runStage = (s: Stage) =>
    ({ 0: runSite, 1: runDraft, 2: runExperts, 3: runFinishes, 4: runStructure, 5: runAdapt, 6: runInstallations, 7: () => {} })[s]!();

  // ── DXF (client-side, instantáneo) ────────────────────────────────────────
  // La fecha de producción la pasa la UI: planToDxf es 100% determinista.
  const dxfGeneratedAt = useRef(new Date().toISOString().slice(0, 10));
  const dxfBlob = useMemo(() => {
    if (!plan) return null;
    return new Blob([planToDxfComplete(plan)], { type: "application/dxf" });
  }, [plan]);

  // Modelo BIM 3D: obra gris por capas + instalaciones (IFC4).
  const ifcBlob = useMemo(() => {
    if (!plan) return null;
    return new Blob([planToIfc(plan)], { type: "application/x-step" });
  }, [plan]);

  // ── 🗑️ NUEVO DIBUJO: la ÚNICA forma de perder el plano (explícita) ──────
  const nuevoDibujo = () => {
    if (!confirm("¿Empezar un DIBUJO NUEVO?\n\nEl plano actual y su sesión se BORRAN de este navegador Y de la nube (todos tus dispositivos). Descarga DXF/IFC antes si los necesitas. (El plan publicado en el Kit del proyecto NO se toca).")) return;
    try {
      localStorage.removeItem(sessionKey(projectSlug));
      localStorage.removeItem("obrahub-last-plan");
    } catch { /* */ }
    // La nube también olvida: lo descartado no resucita en otro dispositivo.
    if (projectSlug) {
      void fetch(`/api/projects/${encodeURIComponent(projectSlug)}/design-session`, { method: "DELETE" }).catch(() => {});
      setCloudSave("off");
    }
    undoRef.current = [];
    setPlan(null); setGates(null); setStage(0); setSiteMemo(null);
    setConstructorMemo(null); setCivilMemo(null); setEquipment([]);
    setRevisions([]); setView("split"); setPrompt(""); setRestored(null);
    pushLine({ agent: null, kind: "status", text: "🗑️ Sesión borrada — lienzo limpio para un dibujo nuevo." });
  };

  // ── Publicar el modelo al Kit (fuente única de la cadena de obra) ──────
  // Cada cambio de plan (generar, revisar, arrastrar) se publica con debounce
  // al kit del proyecto: desde ahí salen presupuesto, cronograma y bitácora.
  useEffect(() => {
    if (!plan || !projectSlug) return;
    const t = setTimeout(() => {
      void fetch(`/api/projects/${encodeURIComponent(projectSlug)}/kit`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan }),
      }).catch(() => { /* silencioso: la cadena se reintenta al siguiente cambio */ });
    }, 1500);
    return () => clearTimeout(t);
    // plan completo serializado como dependencia (drag = nuevo objeto)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan, projectSlug]);

  // ── Revisión del profesional: feedback → redibujo ─────────────────────
  const runRevise = async () => {
    if (!plan || !feedback.trim()) return;
    setRevBusy(true); setError(null);
    try {
      const data = await callWithRetries({ stage: "revise", previousPlan: plan, feedback, gates: gates ?? undefined });
      const rev = data.revision as RevisionLog | undefined;
      setPlan(data.plan as FloorPlan);
      setGates(data.gates as Gate[]);
      if (rev) setRevisions((prev) => [...prev, rev]);
      setProviderInfo(`📝 ${String(data.provider)} · ${(data.latencyMs as number) / 1000 | 0}s — ${rev?.changes.length ?? 0} cambio(s)`);
      setFeedback("");
    } catch (e) { setError(e instanceof Error ? e.message : "Error en la revisión"); }
    setRevBusy(false);
  };

  // ── Expediente de licencia (documento completo) ────────────────────────
  const expedienteText = () => plan ? buildLicenseExpediente({ plan, constructorMemo, civilMemo, gates, revisions }) : "";
  const downloadExpediente = () => {
    if (!plan) return;
    const blob = new Blob([expedienteText()], { type: "text/plain;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `expediente-licencia-${slugify(plan.name)}.txt`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const downloadIfc = () => {
    if (!ifcBlob || !plan) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(ifcBlob);
    a.download = `${slugify(plan.name)}.ifc`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const downloadDxf = () => {
    if (!dxfBlob || !plan) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(dxfBlob);
    a.download = `${slugify(plan.name)}.dxf`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  /** 📄 PDF VECTORIAL del set (A-00…A-06) a escala real: mismas láminas,
   *  misma escala y plumilla que el DXF — del MISMO motor (plot.ts). Imprime
   *  directo o comparte con el cliente sin pasar por CAD. */
  const downloadPdf = () => {
    if (!plan) return;
    const bytes = pdfBytes(planToPdfSet(plan, { fecha: dxfGeneratedAt.current, urbanization }));
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([bytes.buffer as ArrayBuffer], { type: "application/pdf" }));
    a.download = `${slugify(plan.name)}-set-laminas.pdf`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  // Un DXF POR LÁMINA (700×500 en origen): abrir/imprimir una lámina sola
  // sin que el CAD reduzca el set completo a una hoja.
  const downloadDxfSheets = () => {
    if (!plan) return;
    for (const s of planToDxfSheets(plan, { fecha: dxfGeneratedAt.current })) {
      const blob = new Blob([s.dxf], { type: "application/dxf" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `${slugify(plan.name)}-${slugify(s.code)}.dxf`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    }
  };

  /** 🏗️ PAQUETE ESTRUCTURAL (S-00…S-05): memoria, cimentación, estructura,
   *  corte, detalles y despieces — sólo cuando el ingeniero fijó su
   *  retícula. Archivo PROPIO: el arquitectónico puro no se contamina. */
  const downloadDxfStructural = () => {
    if (!plan) return;
    const dxf = planToDxfStructural(plan, { fecha: dxfGeneratedAt.current });
    if (!dxf) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([dxf], { type: "application/dxf" }));
    a.download = `${slugify(plan.name)}-paquete-estructural.dxf`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  /** 📟 PAQUETE DE INSTALACIONES (I-01/I-02): circuitos + cuadro de cargas
   *  RETIE y redes AC/ACS/desagüe + cuadro RAS — sólo cuando los expertos
   *  dejaron puntos. Archivo PROPIO: el paquete A viaja puro. */
  const downloadDxfInstalaciones = () => {
    if (!plan) return;
    const dxf = planToDxfInstalaciones(plan, { fecha: dxfGeneratedAt.current });
    if (!dxf) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([dxf], { type: "application/dxf" }));
    a.download = `${slugify(plan.name)}-paquete-instalaciones.dxf`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const saveToDocs = async () => {
    if (!dxfBlob || !plan || !projectSlug) return;
    setSaving("saving");
    try {
      // 1) Asegura carpeta "Diseño IA" del proyecto (path string "A/B", no array).
      const f = await fetch(`/api/projects/${projectSlug}/folders/ensure`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path: "Diseño IA" }),
      });
      const fd = await f.json();
      if (!f.ok) throw new Error(fd.error ?? "No se pudo crear la carpeta");
      // 2) Sube el DXF por la ruta multipart estándar (≤4 MB).
      const file = new File([dxfBlob], `${slugify(plan.name)}.dxf`, { type: "application/dxf" });
      const form = new FormData();
      form.append("files", file);
      const u = await fetch(`/api/folders/${fd.folderId}/files`, { method: "POST", body: form });
      const ud = await u.json();
      if (!u.ok) throw new Error(ud.error ?? "No se pudo subir el DXF");
      setSaving("saved");
    } catch {
      setSaving("error");
    }
  };

  const canDownload = !!plan;
  const urbanization: MiniUrbanizacion | null = useMemo(() => {
    if (skill !== 2 || !plan) return null;
    const base = buildMiniUrbanizacion(plan, urbanLayout, 1900);
    const ov = urbanOverridesByLayout[urbanLayout];
    if (!ov) return base;
    const hidden = new Set(ov.hiddenIds ?? []);
    const activeUnits = base.units
      .filter((u) => !hidden.has(u.id))
      .map((u) => (ov.units?.[u.id] ? { ...u, ...ov.units[u.id] } : u));
    const totalBuiltM2 = Math.round(activeUnits.length * base.unitAreaM2 * 100) / 100;
    return {
      ...base,
      porteria: ov.porteria ? { ...base.porteria, ...ov.porteria } : base.porteria,
      kioskoPad: ov.kiosko ? { ...base.kioskoPad, ...ov.kiosko } : base.kioskoPad,
      units: activeUnits,
      totalBuiltM2,
      exemptFromSTI: totalBuiltM2 < 2000,
    };
  }, [skill, plan, urbanLayout, urbanOverridesByLayout]);

  return (
    <div className="flex h-full flex-col overflow-hidden">
      {/* ALCANCE DEL SKILL ACTIVO — declarado desde el inicio */}
      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-emerald-400/15 bg-emerald-500/[0.05] px-3 py-1.5">
        <p className="truncate text-[10px] font-semibold tracking-wide text-emerald-300">
          {freestyleOpen
                ? "🌿 SKILL 0.0 · FREESTYLE ESTRUCTURAL — GUADUA (G.12) · TIMBERFRAME (G) · STEELFRAME (F) · UMBRALES, PARADEROS, KIOSKOS, GRADAS"
                : skill === 1
                  ? "🎯 SKILL 1 · CASAS DE 1–2 PISOS · NSR-10 TÍTULO E — MAMPOSTERÍA CONFINADA (E.3) · BAHAREQUE ENCEMENTADO (E.4)"
                  : skill === 3
                    ? "⬛ SKILL 3 · CASA MODERNA EN ACERO 1–3 PISOS · NSR-10 TÍTULO F — PÓRTICO I + RIOSTRAS · LOSA SOBRE DECK · CERRAMIENTO BLOQUELÓN O DRYWALL"
                  : "🏘️ SKILL 2 · MAMPOSTERÍA CONFINADA EN MASA (≤ 1,900 m² · SIN STI) · NSR-10 TÍTULO E — 9 FASES NATURALES"}
        </p>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => setLibraryOpen(true)}
            title="Biblioteca escalable de tipologías (Casas Título E, y próximamente edificios, hospitales, puentes)"
            className="rounded-lg border border-amber-400/35 bg-amber-500/15 px-2.5 py-1 text-[10.5px] font-bold text-amber-200 transition hover:bg-amber-500/25"
          >
            📚 Biblioteca
          </button>
          {plan?.structure?.system === "acero_estructural" && plan.structure && (
            <label className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-400">
              <span>Cerramiento:</span>
              <select
                value={plan.structure.enclosure ?? "drywall"}
                onChange={(e) => {
                  const enclosure = e.target.value === "bloquelon" ? "bloquelon" : "drywall";
                  // cambia muros, 3D, IFC y presupuesto a la vez
                  applyPlan(sanitizeFloorPlan({ ...plan, structure: { ...plan.structure, enclosure } }));
                }}
                className="rounded-lg border border-white/15 bg-[#0a1224] px-2.5 py-1 text-[10.5px] font-bold text-emerald-200 outline-none focus:border-emerald-400/50"
              >
                <option value="bloquelon">Bloquelón</option>
                <option value="drywall">Drywall + steel framing</option>
              </select>
            </label>
          )}
          <label className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-400">
            <span>Skill:</span>
            <select
              value={freestyleOpen ? "0" : String(skill)}
              onChange={(e) => onChangeSkill(e.target.value as "0" | "1" | "2" | "3")}
              className="rounded-lg border border-white/15 bg-[#0a1224] px-2.5 py-1 text-[10.5px] font-bold text-emerald-200 outline-none focus:border-emerald-400/50"
            >
              <option value="1">🎯 Skill 1 · Casa individual 1–2 pisos (NSR-10 Título E)</option>
              <option value="2">🏘️ Skill 2 · Conjunto en Masa ≤ 1,900 m² (Mampostería Confinada · Sin STI)</option>
              <option value="3">⬛ Skill 3 · Casa moderna en acero 1–3 pisos (NSR-10 Título F)</option>
              <option value="0">🌿 Skill 0.0 · Freestyle (Guadua · Timber · Steel)</option>
            </select>
          </label>
        </div>
      </div>
      {freestyleOpen ? (
        <div className="min-h-0 flex-1">
          <FreestyleTool />
        </div>
      ) : (
      <>
      {/* Stepper de etapas */}
      <div className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-white/[0.06] bg-[#070d1a] px-3 py-2">
        {STAGES.map((s, i) => {
          const done = stage > s.n || (s.n === 6 && (equipment.length > 0 || !!(plan?.electrical || plan?.hydro)));
          const active = stage === s.n;
          return (
            <div key={s.n} className="flex items-center">
              <button
                type="button"
                onClick={() => setStage(s.n)}
                className={`flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition ${
                  active ? "bg-blue-500/20 text-blue-100 ring-1 ring-blue-400/40"
                  : done ? "text-emerald-300 hover:bg-white/[0.05]"
                  : "text-slate-500 hover:bg-white/[0.04]"
                }`}
                title={s.agent}
              >
                <span>{done ? "✓" : s.icon}</span>
                <span className="hidden sm:inline">{s.title}</span>
              </button>
              {i < STAGES.length - 1 && <span className="text-slate-700">·</span>}
            </div>
          );
        })}
        <span
          className="ml-auto shrink-0 self-center px-1 text-[9px] font-mono text-slate-700"
          title={`Build ${process.env.NEXT_PUBLIC_BUILD_SHA ?? "dev"} — si esto no coincide con el último deploy, tu navegador tiene caché vieja (Ctrl+Shift+R)`}
        >
          v{BUILD_SHA}
        </span>
      </div>

      <div className="relative flex min-h-0 flex-1">
        {/* Backdrop móvil/tablet cuando un drawer está abierto */}
        {drawer && (
          <button
            type="button" aria-label="Cerrar panel"
            onClick={() => setDrawer(null)}
            className="absolute inset-0 z-20 bg-black/50 lg:hidden"
          />
        )}
        {/* Drawer ESTUDIO (etapa + acciones) — overlay. EL PLANO ES EL
            PROTAGONISTA: se puede cerrar SIEMPRE (con o sin plan) desde ⚙️
            Estudio; sin plan, el centro ofrece un CTA para reabrirlo. */}
        {drawer === "estudio" && (
        <div className="absolute inset-y-0 left-0 z-30 flex w-[88%] max-w-sm flex-col gap-3 overflow-y-auto border-r border-white/[0.1] bg-[#070d1a]/95 p-3 backdrop-blur-xl lg:w-80">
          <StagePanel
            skill={skill}
            stage={stage}
            prompt={prompt} setPrompt={setPrompt}
            location={location} setLocation={setLocation}
            siteMemo={siteMemo} plan={plan} constructorMemo={constructorMemo}
            civilMemo={civilMemo} equipment={equipment}
            busy={busy} onRun={() => runStage(stage)}
            referenceImages={referenceImages} setReferenceImages={setReferenceImages}
            review={review} official={official} onOfficial={declareOfficial}
          />
          {providerInfo && <p className="text-[10px] text-slate-500">⚡ {providerInfo}</p>}
          {error && (
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-2.5 text-xs text-red-200">{error}</div>
          )}

          {/* Paquete de licencia de construcción */}
          {plan && (
            <div className="rounded-xl border border-indigo-500/25 bg-indigo-500/[0.05] p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-indigo-300">
                🏛️ Paquete de licencia
              </p>
              <div className="mt-2 space-y-1 text-[10px] text-slate-300">
                <p>✅ Modelo BIM IFC (muros por capas, estructura, MEP)</p>
                <p>✅ Memoria de diseño {plan.designReport ? "" : "(pendiente — regenera)"}</p>
                <p>✅ Cuadro de áreas ({plan.rooms.length} espacios)</p>
                <p>✅ Memoria estructural {plan.structure ? "" : "(falta etapa expertos)"}</p>
                <p>✅ Instalaciones {(plan.electrical || plan.hydro) ? "" : "(falta etapa instalaciones)"}</p>
                <p>✅ Registro de revisiones ({revisions.length})</p>
                <p className="text-slate-500">⬜ F.U.N. · CTL · suelos · firmas (checklist dentro)</p>
              </div>
              <button
                type="button" onClick={downloadExpediente}
                className="mt-2 w-full rounded-lg bg-indigo-500/20 px-3 py-2 text-xs font-semibold text-indigo-100 ring-1 ring-indigo-400/40 transition hover:bg-indigo-500/30"
              >
                📄 Descargar expediente completo
              </button>
            </div>
          )}

          {/* Acciones de salida — SOLO 3 entregables profesionales */}
          {canDownload && (
            <div className="mt-1 space-y-2 rounded-xl border border-emerald-500/20 bg-emerald-500/[0.06] p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-emerald-300">Entregables del Proyecto (BIM · PDF · CAD)</p>
              <button
                type="button" onClick={downloadIfc}
                title="Modelo BIM 3D IFC4 completo con familias, grupos, Psets, cantidades (Qto), estructura, armadura y redes MEP — listo para Revit, ArchiCAD, Navisworks o BIMvision"
                className="w-full rounded-lg bg-sky-500/20 px-3 py-2 text-xs font-semibold text-sky-100 ring-1 ring-sky-400/35 transition hover:bg-sky-500/30"
              >
                🧱 Descargar IFC 3D (BIM + Cantidades)
              </button>
              <button
                type="button" onClick={downloadPdf}
                title="Paquete total de planos (Arquitectura A + Estructura/Despieces S + Instalaciones I) en PDF vectorial 700×500 mm con jerarquía de grosores calibrada"
                className="w-full rounded-lg bg-rose-500/15 px-3 py-2 text-xs font-semibold text-rose-100 ring-1 ring-rose-400/35 transition hover:bg-rose-500/25"
              >
                📄 Descargar PDF (Paquete Total)
              </button>
              <button
                type="button" onClick={downloadDxf}
                title="Modelo 1:1 en metros para editar en CAD (AutoCAD / BricsCAD / LibreCAD): plantas, cortes, fachadas, estructura e instalaciones por capas; muros con poché, cotas editables, puertas con arco"
                className="w-full rounded-lg bg-emerald-500/20 px-3 py-2 text-xs font-semibold text-emerald-100 ring-1 ring-emerald-400/35 transition hover:bg-emerald-500/30"
              >
                📐 Descargar DXF Completo (por capas)
              </button>
              {projectSlug && (
                <button
                  type="button" onClick={saveToDocs} disabled={saving === "saving"}
                  className="w-full rounded-lg bg-white/[0.05] px-3 py-1.5 text-[11px] font-medium text-slate-300 ring-1 ring-white/10 transition hover:bg-white/[0.1] disabled:opacity-50"
                >
                  {saving === "saving" ? "Guardando…" : saving === "saved" ? "✓ Guardado en Documentos" : "💾 Guardar en Documentos"}
                </button>
              )}
              {projectSlug && (
                <p
                  className="text-[10px] font-medium"
                  title="La sesión completa se autoguarda en la nube del proyecto: el dibujo te sigue a cualquier dispositivo. Gana siempre la copia más reciente."
                >
                  {cloudSave === "saving" && <span className="text-amber-300">☁️ Guardando en la nube…</span>}
                  {cloudSave === "saved" && <span className="text-emerald-300">☁️ Autoguardado en la nube — te sigue a cualquier dispositivo</span>}
                  {cloudSave === "error" && <span className="text-red-300">☁️ Nube no disponible — la copia local de este navegador sigue intacta</span>}
                </p>
              )}
              <button
                type="button" onClick={nuevoDibujo}
                title="Borra la sesión de este navegador Y de la nube, y empieza de cero (el Kit del proyecto conserva lo publicado)"
                className="w-full rounded-lg bg-red-500/10 px-3 py-2 text-xs font-medium text-red-200 ring-1 ring-red-400/25 transition hover:bg-red-500/20"
              >
                🗑️ Nuevo dibujo (borra esta sesión)
              </button>
              <p className="text-[9px] leading-relaxed text-slate-500">
                💾 El plano se autoguarda en este navegador al salir o recargar — vuelve y sigue editando. Sólo "Nuevo dibujo" lo borra.
              </p>
              <p className="text-[9px] leading-relaxed text-slate-500">
                Esquema conceptual generado por IA. Debe ser revisado y firmado por profesionales matriculados.
              </p>
            </div>
          )}
        </div>
        )}

        {/* ✏️ Modificar cualquier detalle con prompt — siempre accesible;
            minimizable a un botón para dejar el plano protagonista. */}
        {plan && !revBusy && !promptOpen && (
          <button
            type="button" onClick={() => setPromptOpen(true)}
            title="Modificar cualquier detalle del plano"
            className="absolute bottom-3 left-1/2 z-10 -translate-x-1/2 rounded-full border border-amber-500/40 bg-[#070d1a]/92 px-4 py-2 text-xs font-semibold text-amber-200 shadow-lg backdrop-blur-xl transition hover:bg-amber-500/20"
          >
            ✏️ Modificar
          </button>
        )}
        {plan && !revBusy && promptOpen && (
          <div className="absolute bottom-2 left-1/2 z-10 w-[94%] max-w-2xl -translate-x-1/2">
            <div className="flex items-center gap-1.5 rounded-xl border border-amber-500/30 bg-[#070d1a]/92 p-1.5 backdrop-blur-xl">
              <span className="pl-2 text-sm">✏️</span>
              <input
                value={feedback}
                onChange={(e) => setFeedback(e.target.value)}
                placeholder="Modifica cualquier detalle: «agrupa baño con lavandería», «agranda la sala a 4×3.5», «más ventanas al norte»…"
                className="min-w-0 flex-1 bg-transparent px-1 text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none"
              />
              <button
                type="button" onClick={runRevise} disabled={!feedback.trim()}
                className="shrink-0 rounded-lg bg-amber-500/25 px-3 py-1.5 text-[11px] font-semibold text-amber-100 ring-1 ring-amber-400/40 transition hover:bg-amber-500/40 disabled:opacity-40"
              >
                Redibujar
              </button>
              <button
                type="button" onClick={() => setPromptOpen(false)}
                title="Minimizar — más espacio para el plano"
                aria-label="Minimizar barra de modificación"
                className="shrink-0 rounded-lg px-2 py-1.5 text-[11px] text-slate-500 transition hover:bg-white/[0.06] hover:text-slate-300"
              >
                ▾
              </button>
            </div>
          </div>
        )}
        {revBusy && (
          <div className="absolute bottom-2 left-1/2 z-10 -translate-x-1/2 animate-pulse rounded-xl border border-amber-400/40 bg-[#070d1a]/92 px-4 py-2 text-xs font-semibold text-amber-200 backdrop-blur-xl">
            ✏️ Arquitecto redibujando con tus cambios… (mira la consola)
          </div>
        )}

        {/* Botones flotantes para abrir drawers — el plano manda.
            ⚙️ Estudio SIEMPRE visible: el usuario decide cuándo ver textos. */}
        <div className="absolute right-2 top-2 z-40 flex gap-1.5">
          <button type="button" onClick={() => setDrawer(drawer === "estudio" ? null : "estudio")}
            className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold backdrop-blur transition ${drawer === "estudio" ? "border-blue-400/50 bg-blue-500/25 text-blue-100" : "border-white/[0.08] bg-[#0a1120]/85 text-slate-300 hover:bg-white/[0.08]"}`}>
            ⚙️ Estudio
          </button>
          {plan && (
            <button type="button" onClick={() => setDrawer(drawer === "expediente" ? null : "expediente")}
              className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold backdrop-blur transition ${drawer === "expediente" ? "border-blue-400/50 bg-blue-500/25 text-blue-100" : "border-white/[0.08] bg-[#0a1120]/85 text-slate-300 hover:bg-white/[0.08]"}`}>
              📋 Expediente
            </button>
          )}
        </div>

        {/* Centro: plano SVG + consola de agentes en vivo */}
        <div className={`absolute inset-0 ${printMode ? "bg-white" : "bg-[#0a1120]"}`} style={printMode ? { filter: "invert(1) hue-rotate(180deg)" } : undefined}>
          {plan && (
            <div className="absolute left-2 top-2 z-10 flex items-center gap-0.5 rounded-lg border border-white/[0.08] bg-[#0a1120]/85 p-0.5 backdrop-blur">
              {([
                ["planta", "📐 Planta"], ["corte", "✂️ Corte"], ["fachadas", "🏞️ Fachadas"],
                ["lamina", "🗂️ Lámina"], ["pasaporte", "🌱 Pasaporte"],
                // El 3D sólo tras Estructura: antes alucina cerramientos en
                // voladizos (muros donde no hay columna).
                ...(plan?.structure ? ([["split", "🧩 2D+3D"], ["three", "🌐 3D"]] as Array<["split" | "three", string]>) : []),
              ] as const).map(([id, label]) => (
                <button key={id} type="button" onClick={() => setView(id)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${view === id ? "bg-blue-500/20 text-blue-200 ring-1 ring-blue-400/30" : "text-slate-400 hover:bg-white/[0.06]"}`}>
                  {label}
                </button>
              ))}
              <button
                type="button" onClick={() => setPrintMode((v) => !v)}
                title="Vista previa de impresión B/N — como la ve curaduría"
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${printMode ? "bg-zinc-400/30 text-zinc-100 ring-1 ring-zinc-300/40" : "text-slate-400 hover:bg-white/[0.06]"}`}>
                {plan.levels > 1 && (
                  <span className="ml-1 flex items-center gap-1 rounded-lg border border-white/[0.08] bg-[#0a1120]/85 p-0.5">
                    {Array.from({ length: plan.levels }, (_, i) => (
                      <button key={i} type="button" onClick={() => setLevelView(levelView === i ? null : i)}
                        title={levelView === i ? "Ver todos los pisos" : `Aislar piso ${i + 1}`}
                        className={`rounded-md px-2 py-1 text-[10px] font-semibold transition ${levelView === i ? "bg-sky-500/25 text-sky-100 ring-1 ring-sky-400/40" : "text-slate-400 hover:bg-white/[0.06]"}`}>
                        P{i + 1}
                      </button>
                    ))}
                  </span>
                )}
                <button type="button" onClick={undo} title="Deshacer (Ctrl+Z) — hasta 20 pasos" className="ml-1 rounded-full border border-white/[0.1] bg-white/[0.04] px-2 py-1 text-[9.5px] font-semibold text-slate-300 transition hover:bg-white/[0.1]">↩️ Ctrl+Z</button>
<span className="ml-1 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2 py-1 text-[9.5px] font-semibold text-emerald-300" title="Modelo paramétrico único: cada edición en planta regenera IFC 3D, cortes, cotas, takeoff y pasaporte (como Revit)">
                  🔄 3D sync · r{modelRev}
                </span>
                🖨️ B/N
              </button>
              <button
                type="button"
                onClick={() => applyPlan({ ...plan, roofType: plan.roofType === "terraza_plana" ? "dos_aguas" : "terraza_plana" })}
                title="Cambiar cubierta en vivo: Dos aguas (inclinada 30%) o Terraza plana modernista (losa plana + antepecho 1.0 m)"
                className={`rounded-md px-2 py-1 text-[11px] font-medium transition ${plan.roofType === "terraza_plana" ? "bg-sky-500/20 text-sky-200 ring-1 ring-sky-400/40" : "text-slate-400 hover:bg-white/[0.06]"}`}
              >
                {plan.roofType === "terraza_plana" ? "🟦 Terraza plana" : "🏠 Dos aguas"}
              </button>
              <button
                type="button" onClick={() => setSheetsOpen(true)}
                title="Láminas A-01/A-02/A-03 en A2 — imprimir o guardar como PDF"
                className="rounded-md px-2.5 py-1 text-[11px] font-medium text-slate-400 transition hover:bg-white/[0.06]">
                📄 PDF
              </button>
            </div>
          )}
          {plan ? (
            view === "conocimiento" ? <KnowledgePanel /> :
            view === "three" ? (
              /** 🌐 3D a PANTALLA COMPLETA — el modelo vivo EN MEMORIA (mismo
               *  IFC que genera el estudio): Realista · Rayos X · AISLAR
               *  Estructura/Instalaciones · HOLOGRAMA · B/N · Capas. Nada que
               *  descargar; respeta el filtro de piso P1/P2. */
              <div className="absolute inset-0">
                <IfcLive
                  plan={levelView == null ? plan : { ...plan, levels: 1, rooms: plan.rooms.filter((r) => r.level === levelView), doors: plan.doors.filter((d) => d.level === levelView), windows: plan.windows.filter((w) => w.level === levelView) }}
                  urbanization={urbanization}
                />
              </div>
            ) : view === "split" ? (
              <div className="absolute inset-0 flex flex-col lg:flex-row">
                <div className="relative min-h-[45%] flex-1 border-b border-white/[0.07] lg:min-h-0 lg:border-b-0 lg:border-r">
                  {urbanization && (
                    <div className="absolute left-3 top-14 z-20 flex flex-wrap items-center gap-1 rounded-xl bg-[#070d1a]/90 p-1 ring-1 ring-emerald-500/35 backdrop-blur">
                      <button type="button" onClick={() => setShowUrban2D(true)} className={`rounded-lg px-2 py-0.5 text-[10px] font-semibold ${showUrban2D ? "bg-emerald-500/25 text-emerald-200 ring-1 ring-emerald-400/50" : "text-slate-400 hover:text-white"}`}>
                        🏘️ Urbanización ({urbanization.units.length})
                      </button>
                      <button type="button" onClick={() => setShowUrban2D(false)} className={`rounded-lg px-2 py-0.5 text-[10px] font-semibold ${!showUrban2D ? "bg-sky-500/25 text-sky-200 ring-1 ring-sky-400/50" : "text-slate-400 hover:text-white"}`}>
                        🏠 Casa Tipo
                      </button>
                      {showUrban2D && (
                        <>
                          <span className="mx-0.5 h-3 w-px bg-white/15" />
                          {([["rotonda_circular", "⭕ Circular"], ["calle_central", "🛣️ Calle"], ["cluster_plaza", "🌳 Clúster"], ["pareadas", "🏘️ Pareadas"]] as const).map(([k, lbl]) => (
                            <button key={k} type="button" onClick={() => setUrbanLayout(k)} className={`rounded-md px-1.5 py-0.5 text-[9.5px] font-medium ${urbanLayout === k ? "bg-amber-400/20 text-amber-200 ring-1 ring-amber-400/40" : "text-slate-400 hover:text-white"}`}>
                              {lbl}
                            </button>
                          ))}
                        </>
                      )}
                    </div>
                  )}
                  {urbanization && showUrban2D ? (
                    <UrbanSiteSvg
                      urb={urbanization}
                      onMovePorteria={(x, y) => patchUrban((o) => ({ ...o, porteria: { ...(o.porteria ?? {}), x, y } }))}
                      onRotatePorteria={() => patchUrban((o) => ({ ...o, porteria: { ...(o.porteria ?? {}), rotDeg: (((o.porteria?.rotDeg ?? urbanization.porteria.rotDeg ?? 0) + 45) % 360) } }))}
                      onMoveKiosko={(cx, cy) => patchUrban((o) => ({ ...o, kiosko: { cx, cy } }))}
                      onMoveUnit={(id, x, y) => patchUrban((o) => ({ ...o, units: { ...(o.units ?? {}), [id]: { ...(o.units?.[id] ?? {}), x, y } } }))}
                      onRotateUnit={(id, curRot) => patchUrban((o) => ({ ...o, units: { ...(o.units ?? {}), [id]: { ...(o.units?.[id] ?? {}), rotDeg: (curRot + 45) % 360 } } }))}
                      onDeleteUnit={(id) => patchUrban((o) => ({ ...o, hiddenIds: Array.from(new Set([...(o.hiddenIds ?? []), id])) }))}
                      onRestoreOne={() => patchUrban((o) => ({ ...o, hiddenIds: (o.hiddenIds ?? []).slice(0, -1) }))}
                      onUndo={urbanHistory.length > 0 ? undoUrban : undefined}
                      onReset={() => setUrbanOverridesByLayout((all) => ({ ...all, [urbanLayout]: {} }))}
                    />
                  ) : (
                    <PlanSvg plan={plan} onlyLevel={levelView} onEdit={applyPlan} />
                  )}
                </div>
                <div className="relative min-h-[45%] flex-1">
                  {plan.structure ? (
                    <IfcLive
                      plan={levelView == null ? plan : { ...plan, levels: 1, rooms: plan.rooms.filter((r) => r.level === levelView), doors: plan.doors.filter((d) => d.level === levelView), windows: plan.windows.filter((w) => w.level === levelView) }}
                      urbanization={urbanization}
                    />
                  ) : (
                    <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center">
                      <span className="text-3xl">🏗️</span>
                      <p className="text-sm font-semibold text-slate-300">El 3D llega con la Estructura</p>
                      <p className="max-w-xs text-[11px] leading-relaxed text-slate-500">Antes de fijar la retícula del ingeniero, el 3D genera cerramientos donde habrá voladizos y columnas mal ubicadas. Pasa la etapa 🏗️ Estructura y el modelo real aparece aquí.</p>
                    </div>
                  )}
                </div>
              </div>
            ) : view === "planta" ? (
              <div className="relative h-full w-full">
                {urbanization && (
                  <div className="absolute left-3 top-14 z-20 flex flex-wrap items-center gap-1 rounded-xl bg-[#070d1a]/90 p-1 ring-1 ring-emerald-500/35 backdrop-blur">
                    <button type="button" onClick={() => setShowUrban2D(true)} className={`rounded-lg px-2 py-0.5 text-[10px] font-semibold ${showUrban2D ? "bg-emerald-500/25 text-emerald-200 ring-1 ring-emerald-400/50" : "text-slate-400 hover:text-white"}`}>
                      🏘️ Urbanización ({urbanization.units.length})
                    </button>
                    <button type="button" onClick={() => setShowUrban2D(false)} className={`rounded-lg px-2 py-0.5 text-[10px] font-semibold ${!showUrban2D ? "bg-sky-500/25 text-sky-200 ring-1 ring-sky-400/50" : "text-slate-400 hover:text-white"}`}>
                      🏠 Casa Tipo
                    </button>
                    {showUrban2D && (
                      <>
                        <span className="mx-0.5 h-3 w-px bg-white/15" />
                        {([["rotonda_circular", "⭕ Circular"], ["calle_central", "🛣️ Calle"], ["cluster_plaza", "🌳 Clúster"], ["pareadas", "🏘️ Pareadas"]] as const).map(([k, lbl]) => (
                          <button key={k} type="button" onClick={() => setUrbanLayout(k)} className={`rounded-md px-1.5 py-0.5 text-[9.5px] font-medium ${urbanLayout === k ? "bg-amber-400/20 text-amber-200 ring-1 ring-amber-400/40" : "text-slate-400 hover:text-white"}`}>
                            {lbl}
                          </button>
                        ))}
                      </>
                    )}
                  </div>
                )}
                {urbanization && showUrban2D ? (
                  <UrbanSiteSvg
                    urb={urbanization}
                    onMovePorteria={(x, y) => patchUrban((o) => ({ ...o, porteria: { ...(o.porteria ?? {}), x, y } }))}
                    onRotatePorteria={() => patchUrban((o) => ({ ...o, porteria: { ...(o.porteria ?? {}), rotDeg: (((o.porteria?.rotDeg ?? urbanization.porteria.rotDeg ?? 0) + 45) % 360) } }))}
                    onMoveKiosko={(cx, cy) => patchUrban((o) => ({ ...o, kiosko: { cx, cy } }))}
                    onMoveUnit={(id, x, y) => patchUrban((o) => ({ ...o, units: { ...(o.units ?? {}), [id]: { ...(o.units?.[id] ?? {}), x, y } } }))}
                    onRotateUnit={(id, curRot) => patchUrban((o) => ({ ...o, units: { ...(o.units ?? {}), [id]: { ...(o.units?.[id] ?? {}), rotDeg: (curRot + 45) % 360 } } }))}
                    onDeleteUnit={(id) => patchUrban((o) => ({ ...o, hiddenIds: Array.from(new Set([...(o.hiddenIds ?? []), id])) }))}
                    onRestoreOne={() => patchUrban((o) => ({ ...o, hiddenIds: (o.hiddenIds ?? []).slice(0, -1) }))}
                    onUndo={urbanHistory.length > 0 ? undoUrban : undefined}
                    onReset={() => setUrbanOverridesByLayout((all) => ({ ...all, [urbanLayout]: {} }))}
                  />
                ) : <PlanSvg plan={plan} onlyLevel={levelView} onEdit={applyPlan} />}
              </div>
            )
            : view === "corte" ? (() => {
                const shift = (ps: Prim[], dx: number, dy: number): Prim[] => ps.map((p) =>
                  p.t === "L" ? { ...p, x1: p.x1 + dx, y1: p.y1 + dy, x2: p.x2 + dx, y2: p.y2 + dy }
                  : { ...p, x: p.x + dx, y: p.y + dy }
                );
                const dy = -(plan.levels * plan.floorToFloor + 4.8);
                return <PrimsSvg prims={[...sectionPrimitives(plan), ...shift(sectionPrimitives(plan, { transverse: true }), 0, dy)]} title="Cortes A-A' y B-B'" />;
              })()
            : view === "fachadas" ? (() => {
                const shift = (ps: Prim[], dx: number, dy: number): Prim[] => ps.map((p) =>
                  p.t === "L" ? { ...p, x1: p.x1 + dx, y1: p.y1 + dy, x2: p.x2 + dx, y2: p.y2 + dy }
                  : { ...p, x: p.x + dx, y: p.y + dy }
                );
                const dx = Math.max(plan.outline.width, plan.outline.depth) + 4.5;
                const dy = -(plan.levels * plan.floorToFloor + 4.8);
                return (
                  <PrimsSvg
                    prims={[
                      ...facadePrimitives(plan, "sur"),
                      ...shift(facadePrimitives(plan, "norte"), dx, 0),
                      ...shift(facadePrimitives(plan, "oeste"), 0, dy),
                      ...shift(facadePrimitives(plan, "este"), dx, dy),
                    ]}
                    title="4 Fachadas (Sur · Norte · Oeste · Este)"
                  />
                );
              })()
            : view === "pasaporte" ? <PassportPanel plan={plan} />
            : view === "lamina" ? (() => {
              const allSheets = buildSheets(plan, { urbanization });
              const idx = Math.max(0, Math.min(activeSheetIdx, allSheets.length - 1));
              const cur = allSheets[idx];
              return (
                <div className="absolute inset-0 flex flex-col bg-[#070d1a] pt-14">
                  {/* Barra táctil de navegación entre láminas (100% usable en móvil y desktop) */}
                  <div className="z-20 flex shrink-0 items-center gap-1.5 border-b border-white/10 bg-[#080f1e]/95 px-2.5 py-2">
                    <button
                      type="button"
                      onClick={() => setActiveSheetIdx((i) => Math.max(0, i - 1))}
                      disabled={idx <= 0}
                      className="shrink-0 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-bold text-white disabled:opacity-30"
                    >
                      ◀
                    </button>
                    <div className="flex flex-1 items-center gap-1 overflow-x-auto py-0.5">
                      {allSheets.map((sh, si) => (
                        <button
                          key={sh.code}
                          type="button"
                          onClick={() => setActiveSheetIdx(si)}
                          className={`shrink-0 rounded-md px-2 py-1 text-[10.5px] font-bold transition ${
                            si === idx
                              ? "bg-emerald-500/25 text-emerald-200 ring-1 ring-emerald-400/50"
                              : "bg-white/[0.04] text-slate-400 hover:text-white"
                          }`}
                        >
                          {sh.code}
                        </button>
                      ))}
                    </div>
                    <span className="shrink-0 font-mono text-[10px] text-slate-400">{idx + 1}/{allSheets.length}</span>
                    <button
                      type="button"
                      onClick={() => setActiveSheetIdx((i) => Math.min(allSheets.length - 1, i + 1))}
                      disabled={idx >= allSheets.length - 1}
                      className="shrink-0 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-bold text-white disabled:opacity-30"
                    >
                      ▶
                    </button>
                  </div>
                  <div className="relative flex-1 overflow-hidden p-2">
                    {cur && <PrimsSvg prims={cur.prims} title={`${cur.code} · ${cur.title}`} fitSmall />}
                  </div>
                </div>
              );
            })() : <PrimsSvg prims={sheetPrimitives(plan)} title="Lámina de curaduría" fitSmall />
          ) : (
            <div className="flex h-full items-center justify-center p-6 text-center">
              <div>
                <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-500/10 text-3xl">✏️</div>
                <p className="text-sm text-slate-400">El plano aparece aquí cuando el arquitecto termine el boceto.</p>
                <p className="mt-1 text-xs text-slate-600">Empieza por la ficha de sitio (etapa 0).</p>
                {drawer !== "estudio" && (
                  <button
                    type="button"
                    onClick={() => setDrawer("estudio")}
                    className="mt-4 rounded-lg bg-blue-500/20 px-4 py-2 text-xs font-semibold text-blue-100 ring-1 ring-blue-400/40 transition hover:bg-blue-500/30"
                  >
                    📍 Abrir el estudio de sitio
                  </button>
                )}
              </div>
            </div>
          )}
          {/* Consola EN VIVO — el estudio narrando su trabajo (como un agente) */}
          {(busy !== null || consoleLines.length > 0) && (
            <AgentConsole lines={consoleLines} working={busy !== null} />
          )}
        </div>

        {libraryOpen && (
          <div className="fixed inset-0 z-[92] flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm">
            <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#080f1e] shadow-2xl">
              <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
                <div>
                  <h3 className="text-sm font-bold text-white">📚 Biblioteca de Tipologías Arquitectónicas ObraHub</h3>
                  <p className="text-[11px] text-slate-400">Carga una casa tipo verificada en 1 clic: mampostería confinada (NSR-10 Título E) para Skill 1 y 2, o moderna en acero (Título F) para la Skill 3.</p>
                </div>
                <button type="button" onClick={() => setLibraryOpen(false)} className="rounded-lg bg-white/10 px-2.5 py-1 text-xs text-slate-300 hover:bg-white/20">✕</button>
              </div>
              <div className="flex flex-wrap gap-1.5 border-b border-white/10 bg-[#060b16] px-5 py-2.5">
                {LIBRARY_CATEGORIES.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setLibCat(c.id)}
                    className={`rounded-lg px-3 py-1.5 text-[11px] font-semibold transition ${
                      libCat === c.id
                        ? "bg-emerald-500/25 text-emerald-200 ring-1 ring-emerald-400/50"
                        : "bg-white/[0.04] text-slate-400 hover:text-white"
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
              <div className="flex-1 overflow-y-auto p-5">
                {libCat !== "vivienda_titulo_e" && libCat !== "vivienda_acero" ? (
                  <div className="rounded-2xl border border-dashed border-white/15 bg-white/[0.02] p-10 text-center">
                    <p className="text-sm font-semibold text-white">Categoría en hoja de ruta ObraHub</p>
                    <p className="mx-auto mt-1 max-w-md text-xs text-slate-400">
                      La arquitectura de la biblioteca ya soporta esta categoría para escalar a edificios en acero (Título F), hospitales, universidades, puentes y aeropuertos.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {ARCHITECTURAL_LIBRARY.filter((t) => t.category === libCat).map((tpl) => {
                      const sample = tpl.build();
                      const pw = sample.outline.width, pd = sample.outline.depth;
                      const isFlat = tpl.roofType === "terraza_plana";
                      const is2 = tpl.levels === 2;
                      // Skill 3: la casa en acero lee blanco y negro (fachada negra, vidrio, losa clara)
                      const acero = tpl.category === "vivienda_acero";
                      const cFront = acero ? "#1b1b1d" : "#e2e8f0", cFrontSt = acero ? "#3a3a3f" : "#94a3b8";
                      const cSide = acero ? "#2b2b30" : "#94a3b8", cSideSt = acero ? "#4b4b52" : "#64748b";
                      const cDoor = acero ? "#f8fafc" : "#7c2d12";
                      return (
                      <div key={tpl.id} className="flex flex-col justify-between rounded-xl border border-white/10 bg-white/[0.03] p-4 transition hover:border-emerald-400/40">
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">{tpl.badge}</span>
                            <span className="font-mono text-[11px] font-bold text-amber-200">{tpl.areaM2} m²</span>
                          </div>
                          {/* Vista previa 3D isométrica arquitectónica */}
                          <div className="mt-2.5 rounded-lg border border-white/[0.08] bg-gradient-to-b from-[#0b1528] to-[#050b14] p-2">
                            <svg viewBox="0 0 180 110" className="h-28 w-full">
                              {/* Sombra proyectada en el terreno */}
                              <polygon points="90,98 158,76 92,56 26,76" fill="#020617" fillOpacity="0.7" />
                              {/* Fachada frontal izquierda (iluminada) */}
                              <polygon
                                points={is2 ? "36,74 92,92 92,46 36,28" : "36,76 92,92 92,62 36,46"}
                                fill={cFront} stroke={cFrontSt} strokeWidth="0.8"
                              />
                              {/* Fachada lateral derecha (en sombra) */}
                              <polygon
                                points={is2 ? "92,92 146,74 146,28 92,46" : "92,92 146,76 146,46 92,62"}
                                fill={cSide} stroke={cSideSt} strokeWidth="0.8"
                              />
                              {/* Ventanales + puerta en fachada frontal */}
                              <polygon points="44,76 55,80 55,62 44,58" fill={cDoor} />
                              <polygon points={acero ? "60,80 88,88 88,58 60,50" : "62,78 84,85 84,68 62,61"} fill="#38bdf8" fillOpacity="0.65" stroke="#0284c7" strokeWidth="0.7" />
                              {/* Ventanal + balcón voladizo vidrio en P2 */}
                              {is2 && (
                                <>
                                  <polygon points="56,52 86,61 86,47 56,38" fill="#38bdf8" fillOpacity="0.55" stroke="#38bdf8" strokeWidth="0.8" />
                                  <polygon points="54,54 88,64 92,62 58,52" fill="#cbd5e1" />
                                </>
                              )}
                              {/* Cubierta 3D: Terraza plana modernista con baranda de vidrio vs Dos aguas 30% */}
                              {isFlat ? (
                                <>
                                  <polygon
                                    points={is2 ? "28,27 92,48 154,27 90,9" : "28,45 92,64 154,45 90,27"}
                                    fill="#cbd5e1" stroke="#f8fafc" strokeWidth="0.9"
                                  />
                                  <polygon
                                    points={is2 ? "34,26 92,45 92,37 34,18" : "34,44 92,61 92,53 34,36"}
                                    fill="#38bdf8" fillOpacity="0.32" stroke="#7dd3fc" strokeWidth="0.8"
                                  />
                                </>
                              ) : (
                                <>
                                  {/* Faldón frontal (terracota) */}
                                  <polygon
                                    points={is2 ? "28,29 92,49 120,24 58,6" : "28,47 92,65 120,40 58,22"}
                                    fill="#b45309" stroke="#f59e0b" strokeWidth="0.8"
                                  />
                                  {/* Tímpano + faldón derecho */}
                                  <polygon
                                    points={is2 ? "92,49 152,29 120,24" : "92,65 152,47 120,40"}
                                    fill="#78350f" stroke="#92400e" strokeWidth="0.8"
                                  />
                                  {/* Tragaluz en vidrio */}
                                  <polygon
                                    points={is2 ? "66,24 84,30 92,22 74,16" : "66,42 84,48 92,40 74,34"}
                                    fill="#7dd3fc" fillOpacity="0.85" stroke="#e0f2fe" strokeWidth="0.7"
                                  />
                                </>
                              )}
                              <text x="90" y="106" textAnchor="middle" fill="#94a3b8" fontSize="8" fontWeight="600">
                                {pw.toFixed(1)} × {pd.toFixed(1)} m · {is2 ? "2 pisos" : "1 piso"} · {isFlat ? "Terraza plana" : "Dos aguas"}
                              </text>
                            </svg>
                          </div>
                          <h4 className="mt-2.5 text-sm font-bold text-white">{tpl.name}</h4>
                          <p className="mt-1 text-[11px] leading-relaxed text-slate-400">{tpl.subtitle}</p>
                          {acero ? (
                            <p className="mt-2 text-[10.5px] text-slate-300">⬛ Skill 3 · Título F: pórtico de acero + losa sobre deck · cerramiento en {tpl.enclosure === "bloquelon" ? "bloquelón" : "drywall"}</p>
                          ) : (
                            <p className="mt-2 text-[10.5px] text-sky-300">🏘️ En Skill 2: hasta {tpl.maxUnits1900} casas (≤ 1,900 m² sin STI)</p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const built = tpl.build();
                            // una casa en acero activa la Skill 3 en este proyecto (sin pedir confirmación: es deliberado)
                            if (tpl.category === "vivienda_acero") {
                              setFreestyleOpen(false);
                              setSkill(3);
                              try { if (projectSlug) localStorage.setItem(`obrahub-skill-${projectSlug}`, "3"); } catch { /* ignore */ }
                            }
                            applyPlan(built);
                            setLocation(`${built.site?.city ?? "Chía"}, ${built.site?.department ?? "Cundinamarca"}`);
                            setPrompt(`${tpl.name} — ${tpl.subtitle}`);
                            setStage(7);
                            setLibraryOpen(false);
                          }}
                          className="mt-4 w-full rounded-lg bg-emerald-500/20 px-3 py-2 text-xs font-bold text-emerald-100 ring-1 ring-emerald-400/40 transition hover:bg-emerald-500/35"
                        >
                          Cargar en el estudio →
                        </button>
                      </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {sheetsOpen && plan && (
          <PrintSheets plan={plan} onClose={() => setSheetsOpen(false)} />
        )}

        {/* Drawer EXPEDIENTE (gates + memos + memoria + revisiones) */}
        {drawer === "expediente" && (
        <div className="absolute inset-y-0 right-0 z-30 w-[88%] max-w-sm overflow-y-auto border-l border-white/[0.1] bg-[#070d1a]/95 p-3 backdrop-blur-xl lg:w-80">
          <Dossier
            gates={gates} plan={plan}
            constructorMemo={constructorMemo} civilMemo={civilMemo}
            equipment={equipment} revisions={revisions}
          />
        </div>
        )}
      </div>
      </>
      )}
    </div>
  );
}

// ── 📚 BIBLIOTECA CONSTRUCTIVA — aprende de fotos de obra real ───────────────
function KnowledgePanel() {
  const [details, setDetails] = useState<ConstructionDetail[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<DetailCategory | "todas">("todas");
  const fileRef = useRef<HTMLInputElement>(null);
  const KEY = "obrahub-construction-knowledge";

  useEffect(() => {
    try { const raw = localStorage.getItem(KEY); if (raw) setDetails(JSON.parse(raw)); } catch { }
  }, []);

  const persist = (list: ConstructionDetail[]) => {
    setDetails(list);
    try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { }
  };

  const handleFiles = async (files: FileList | null) => {
    if (!files?.length || busy) return;
    setBusy(true); setError(null);
    try {
      const nuevos: ConstructionDetail[] = [];
      for (const file of Array.from(files).slice(0, 5)) {
        if (!file.type.startsWith("image/")) continue;
        const dataUrl = await new Promise<string>((resolve) => {
          const img = new Image();
          const rd = new FileReader();
          rd.onload = () => { img.src = String(rd.result); };
          img.onload = () => {
            const cv = document.createElement("canvas");
            const sc = Math.min(1, 1024 / Math.max(img.width, img.height));
            cv.width = img.width * sc; cv.height = img.height * sc;
            cv.getContext("2d")!.drawImage(img, 0, 0, cv.width, cv.height);
            resolve(cv.toDataURL("image/jpeg", 0.82));
          };
          rd.readAsDataURL(file);
        });
        const r = await fetch("/api/design/analyze-detail", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ image: dataUrl }),
        });
        const json = await r.json();
        if (!r.ok) throw new Error(json.error ?? "Error analizando");
        const t = (json.analysis?.titulo ?? "") + " " + (json.analysis?.keywords ?? []).join(" ");
        nuevos.push({
          id: String(Date.now()) + Math.random().toString(36).slice(2, 8),
          image: dataUrl,
          category: (/guadua/i.test(t) ? "union_guadua" : /bahareque/i.test(t) ? "detalle_bahareque" : /mamposter|ladrillo|confin/i.test(t) ? "detalle_mamposteria" : /zapata|ciment/i.test(t) ? "cimentacion" : /cubiert|teja|cercha/i.test(t) ? "cubierta" : /material|muestra/i.test(t) ? "material" : /da[oñ]o|error|patolog/i.test(t) ? "daño" : "otro") as DetailCategory,
          analysis: json.analysis,
          createdAt: new Date().toISOString(),
          projectId: null,
        });
      }
      persist([...nuevos, ...details]);
    } catch (e) { setError(e instanceof Error ? e.message : "Error"); }
    setBusy(false);
  };

  const visibles = filter === "todas" ? details : details.filter((d) => d.category === filter);

  return (
    <div className="absolute inset-0 overflow-y-auto bg-[#070d1a] p-4">
      <div className="mx-auto max-w-6xl">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-emerald-200">📚 Biblioteca Constructiva</h2>
            <p className="mt-1 text-xs text-slate-400">
              Sube fotos de detalles REALES de obra — uniones de guadua, mampostería, materiales → el vision AI las
              analiza → el conocimiento alimenta los prompts del civil y arquitecto →{" "}
              <span className="font-semibold text-emerald-300">los planos y modelos mejoran con cada imagen</span>.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-bold text-emerald-200 ring-1 ring-emerald-400/30">
              {details.length} detalles
            </span>
            <button type="button" onClick={() => fileRef.current?.click()} disabled={busy}
              className="rounded-lg bg-blue-500/20 px-4 py-2 text-sm font-bold text-blue-100 ring-1 ring-blue-400/40 transition hover:bg-blue-500/30 disabled:opacity-50">
              {busy ? "🔄 Analizando…" : "📷 Subir fotos de obra"}
            </button>
            <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => handleFiles(e.target.files)} />
          </div>
        </div>
        {error && <div className="mt-3 rounded-lg border border-red-500/30 bg-red-500/10 p-2.5 text-xs text-red-200">{error}</div>}
        <div className="mt-4 flex flex-wrap gap-1.5">
          {(["todas", ...DETAIL_CATEGORIES] as const).map((cat) => (
            <button key={cat} type="button" onClick={() => setFilter(cat as DetailCategory | "todas")}
              className={`rounded-full px-2.5 py-1 text-[10.5px] font-semibold transition ${filter === cat ? "bg-emerald-500/25 text-emerald-200 ring-1 ring-emerald-400/40" : "bg-white/[0.04] text-slate-400 ring-1 ring-white/[0.06] hover:bg-white/[0.1]"}`}>
              {cat === "todas" ? "Todas" : CATEGORY_LABELS[cat as DetailCategory]}
              {cat !== "todas" && <span className="ml-1 text-slate-500">{details.filter((d) => d.category === cat).length}</span>}
            </button>
          ))}
        </div>
        {visibles.length === 0 ? (
          <div className="mt-8 rounded-xl border border-white/[0.07] bg-white/[0.02] p-8 text-center">
            <p className="text-sm text-slate-400">{details.length === 0
              ? "Sin detalles aún — sube la primera foto de una unión de guadua, un detalle de mampostería, o cualquier construcción real que quieras que el sistema aprenda."
              : "Nada en esta categoría."}</p>
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {visibles.map((d) => (
              <div key={d.id} className="overflow-hidden rounded-xl border border-white/[0.08] bg-white/[0.03]">
                <img src={d.image} alt={d.analysis.titulo} className="h-40 w-full object-cover" />
                <div className="p-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[9px] font-bold text-emerald-300">{CATEGORY_LABELS[d.category]}</span>
                    {d.analysis.nsrRef && <span className="rounded-full bg-blue-500/15 px-2 py-0.5 text-[9px] font-bold text-blue-300">NSR {d.analysis.nsrRef}</span>}
                  </div>
                  <p className="mt-1.5 text-xs font-bold text-slate-100">{d.analysis.titulo}</p>
                  <p className="mt-1 text-[10.5px] leading-snug text-slate-400">{d.analysis.descripcion.slice(0, 160)}</p>
                  {d.analysis.materiales.length > 0 && (
                    <p className="mt-1.5 text-[10px] text-slate-500"><span className="font-semibold text-slate-400">Materiales:</span> {d.analysis.materiales.slice(0, 4).join(" · ")}</p>
                  )}
                  <p className="mt-1.5 text-[10px] leading-snug text-amber-200/80"><span className="font-semibold">💡</span> {d.analysis.leccion.slice(0, 140)}</p>
                  <button type="button" onClick={() => persist(details.filter((x) => x.id !== d.id))} className="mt-2 text-[10px] text-red-300/60 hover:text-red-300">Eliminar</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/** Export blindado: cualquier crash de render se muestra, nunca pantalla vacía. */
/** 🏙️ Plano 2D interactivo de implantación urbana de la Mini-Urbanización (Skill 2).
 *  Soporta arrastrar y soltar en vivo: Portería, Kiosko en Guadua y cualquier casa C-01..C-N. */
function UrbanSiteSvg({
  urb,
  onMovePorteria,
  onRotatePorteria,
  onMoveKiosko,
  onMoveUnit,
  onRotateUnit,
  onDeleteUnit,
  onRestoreOne,
  onUndo,
  onReset,
}: {
  urb: MiniUrbanizacion;
  onMovePorteria?: (x: number, y: number) => void;
  onRotatePorteria?: () => void;
  onMoveKiosko?: (cx: number, cy: number) => void;
  onMoveUnit?: (id: string, x: number, y: number) => void;
  onRotateUnit?: (id: string, curRot: number) => void;
  onDeleteUnit?: (id: string) => void;
  onRestoreOne?: () => void;
  onUndo?: () => void;
  onReset?: () => void;
}) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [drag, setDrag] = useState<null | { kind: "porteria" | "kiosko" | "unit"; id?: string; w?: number; d?: number }>(null);
  const pad = 4;
  const vbW = urb.siteW + pad * 2;
  const vbH = urb.siteD + pad * 2;
  const cx = urb.siteW / 2;
  const cy = urb.siteD / 2;

  const toWorld = (e: React.PointerEvent<SVGSVGElement>): [number, number] | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    const rx = (e.clientX - rect.left) / Math.max(1, rect.width);
    const ry = (e.clientY - rect.top) / Math.max(1, rect.height);
    return [
      Math.round((-pad + rx * vbW) * 10) / 10,
      Math.round((-pad + ry * vbH) * 10) / 10,
    ];
  };

  const handleMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!drag) return;
    const pt = toWorld(e);
    if (!pt) return;
    const [wx, wy] = pt;
    const clampX = Math.max(0, Math.min(urb.siteW, wx));
    const clampY = Math.max(0, Math.min(urb.siteD, wy));
    if (drag.kind === "porteria") onMovePorteria?.(clampX - urb.porteria.w / 2, clampY - urb.porteria.d / 2);
    else if (drag.kind === "kiosko") onMoveKiosko?.(clampX, clampY);
    else if (drag.kind === "unit" && drag.id) onMoveUnit?.(drag.id, clampX - (drag.w ?? 6) / 2, clampY - (drag.d ?? 8) / 2);
  };

  return (
    <div className="relative flex h-full w-full flex-col items-center justify-center bg-[#060b16] p-3 pt-12">
      <svg
        ref={svgRef}
        viewBox={`${-pad} ${-pad} ${vbW} ${vbH}`}
        onPointerMove={handleMove}
        onPointerUp={() => setDrag(null)}
        onPointerLeave={() => setDrag(null)}
        className="h-full max-h-full w-full max-w-full select-none touch-none"
      >
        {/* Lote general */}
        <rect x={0} y={0} width={urb.siteW} height={urb.siteD} rx={2} fill="#0e1e18" stroke="#1e3a2f" strokeWidth={0.35} />
        {/* Vías, plazoletas vecinales (círculos pequeños) y acceso sur */}
        {urb.layout === "rotonda_circular" && urb.clusters?.length ? (
          <>
            <rect x={cx - 3.0} y={4} width={6.0} height={urb.siteD - 4} fill="#1e293b" />
            {urb.clusters.map((cl, idx) => (
              <g key={idx}>
                <circle cx={cl.cx} cy={cl.cy} r={cl.roadR} fill="#1e293b" stroke="#475569" strokeWidth={0.3} />
                <circle cx={cl.cx} cy={cl.cy} r={cl.plazaR} fill="#16502d" stroke="#34d399" strokeWidth={0.25} />
              </g>
            ))}
          </>
        ) : (
          <>
            <rect x={0} y={cy - 3.25} width={urb.siteW} height={6.5} fill="#1e293b" stroke="#475569" strokeWidth={0.25} />
            {urb.layout === "cluster_plaza" && (
              <rect x={cx - 7} y={cy - 6} width={14} height={12} rx={1.2} fill="#16502d" stroke="#34d399" strokeWidth={0.25} />
            )}
          </>
        )}
        {/* Espacio reservado para Kiosko en Guadua (arrastrable en vivo) */}
        <g
          className="cursor-grab active:cursor-grabbing"
          onPointerDown={(e) => { e.stopPropagation(); setDrag({ kind: "kiosko" }); }}
        >
          <circle cx={urb.kioskoPad.cx} cy={urb.kioskoPad.cy} r={urb.kioskoPad.r} fill="#92400e" fillOpacity={0.65} stroke="#fbbf24" strokeWidth={0.45} strokeDasharray="1.2 0.7" />
          <text x={urb.kioskoPad.cx} y={urb.kioskoPad.cy - 0.4} textAnchor="middle" fill="#fde68a" fontSize={Math.max(1.2, urb.siteW * 0.017)} fontWeight={700}>
            KIOSKO GUADUA
          </text>
          <text x={urb.kioskoPad.cx} y={urb.kioskoPad.cy + 1.3} textAnchor="middle" fill="#a7f3d0" fontSize={Math.max(0.95, urb.siteW * 0.012)}>
            ✋ Arrastra para mover
          </text>
        </g>
        {/* Portería / Acceso vehicular y peatonal (arrastrable + doble clic rota 45°) */}
        <g
          transform={`translate(${urb.porteria.x + urb.porteria.w / 2}, ${urb.porteria.y + urb.porteria.d / 2}) rotate(${urb.porteria.rotDeg ?? 0})`}
          className="cursor-grab active:cursor-grabbing"
          onPointerDown={(e) => { e.stopPropagation(); setDrag({ kind: "porteria" }); }}
          onDoubleClick={(e) => { e.stopPropagation(); onRotatePorteria?.(); }}
        >
          <rect x={-urb.porteria.w / 2} y={-urb.porteria.d / 2} width={urb.porteria.w} height={urb.porteria.d} rx={0.3} fill="#e2e8f0" stroke="#38bdf8" strokeWidth={0.45} />
          <text x={0} y={0.45} textAnchor="middle" fill="#0f172a" fontSize={Math.max(0.95, urb.siteW * 0.012)} fontWeight={800}>
            PORTERÍA
          </text>
        </g>
        {/* Casas independientes (arrastrables + doble clic rota 45°) */}
        {urb.units.map((u) => {
          const ux = u.x + u.w / 2;
          const uy = u.y + u.d / 2;
          return (
            <g
              key={u.id}
              transform={`translate(${ux}, ${uy}) rotate(${u.rotDeg})`}
              className="cursor-grab active:cursor-grabbing"
              onPointerDown={(e) => { e.stopPropagation(); setDrag({ kind: "unit", id: u.id, w: u.w, d: u.d }); }}
              onDoubleClick={(e) => { e.stopPropagation(); onRotateUnit?.(u.id, u.rotDeg); }}
              onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); onDeleteUnit?.(u.id); }}
            >
              <rect x={-u.w / 2} y={-u.d / 2} width={u.w} height={u.d} rx={0.25} fill="#1d3557" stroke="#f59e0b" strokeWidth={0.28} />
              <line x1={-u.w / 2 + 0.4} y1={-u.d / 2} x2={u.w / 2 - 0.4} y2={-u.d / 2} stroke="#34d399" strokeWidth={0.55} />
              <text x={0} y={0.5} textAnchor="middle" fill="#fef3c7" fontSize={Math.max(1.1, Math.min(u.w, u.d) * 0.22)} fontWeight={700}>
                {u.id}
              </text>
            </g>
          );
        })}
      </svg>
      <div className="absolute bottom-2 left-2 right-2 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#070d1a]/95 px-2.5 py-1.5 text-[10px] text-slate-300 ring-1 ring-white/10">
        <span className="font-semibold text-emerald-300">
          🏠 {urb.units.length} casas × {urb.unitAreaM2} m² = <strong className="text-white">{urb.totalBuiltM2} m²</strong> / 2,000 m² {urb.exemptFromSTI ? "(Sin STI ✓)" : "(Requiere STI)"}
        </span>
        <div className="flex flex-wrap items-center gap-1.5">
          {onDeleteUnit && urb.units.length > 1 && (
            <button type="button" onClick={() => onDeleteUnit(urb.units[urb.units.length - 1].id)} title="Quitar 1 casa (o clic derecho sobre cualquier casa)" className="rounded bg-rose-500/20 px-2 py-0.5 font-semibold text-rose-200 hover:bg-rose-500/30">
              −1 casa
            </button>
          )}
          {onRestoreOne && (
            <button type="button" onClick={onRestoreOne} title="Devolver la última casa quitada" className="rounded bg-emerald-500/20 px-2 py-0.5 font-semibold text-emerald-200 hover:bg-emerald-500/30">
              +1 casa
            </button>
          )}
          {onUndo && (
            <button type="button" onClick={onUndo} title="Deshacer último cambio en la urbanización" className="rounded bg-sky-500/20 px-2 py-0.5 font-semibold text-sky-200 hover:bg-sky-500/30">
              ↩ Deshacer
            </button>
          )}
          {onReset && (
            <button type="button" onClick={onReset} className="rounded bg-white/10 px-2 py-0.5 font-semibold text-white hover:bg-white/20">
              ↺ Reset
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function DesignTool(props: { projectSlug?: string; initialPrompt?: string }) {
  return (
    <DesignErrorBoundary>
      <DesignToolInner {...props} />
    </DesignErrorBoundary>
  );
}

// ── Panel de la etapa activa ─────────────────────────────────────────────────
/** Resumen determinista de la Revisión Final (calculado en el padre). */
type Review = {
  a: string[]; s: string[]; i: string[];
  muros: number; vanos: number; styled: number; ifcKB: number;
  partidas: number; copM: number; co2t: number;
  top: Array<{ material: string; unit: string; qty: number }>;
  failed: Array<{ label: string; detail: string }>; gatesN: number;
} | null;

function StagePanel(props: {
  skill: 1 | 2 | 3;
  stage: Stage; prompt: string; setPrompt: (v: string) => void;
  location: string; setLocation: (v: string) => void;
  siteMemo: SiteMemo | null; plan: FloorPlan | null;
  constructorMemo: ConstructorMemo | null; civilMemo: CivilMemo | null;
  equipment: Equipment; busy: Stage | null; onRun: () => void;
  referenceImages: string[]; setReferenceImages: (v: string[]) => void;
  review: Review; official: string | null; onOfficial: () => void;
}) {
  const { stage, busy, onRun } = props;
  const running = busy === stage;
  const s = STAGES[stage];

  return (
    <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-blue-300">
        {s.icon} Etapa {stage + 1}/{STAGES.length} · {s.agent}
      </p>

      {stage === 0 && (
        <>
          <label className="mt-2 block text-xs font-medium text-slate-300">Ubicación del proyecto</label>
          <input
            value={props.location}
            onChange={(e) => props.setLocation(e.target.value)}
            placeholder="Ej: Pereira, Risaralda — o coordenadas"
            className="mt-1 w-full rounded-lg border border-white/10 bg-[#0a1120] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-600 focus:border-blue-500/50 focus:outline-none"
          />
          <label className="mt-3 block text-xs font-medium text-slate-300">Encargo (programa)</label>
          <textarea
            value={props.prompt}
            onChange={(e) => props.setPrompt(e.target.value)}
            rows={4}
            placeholder={
              props.skill === 2
                ? "Describe la casa tipo de tu conjunto en masa (≤ 1,900 m² totales, sin STI, NSR-10 Título E): área por casa, 1 o 2 pisos, altura libre 2.80 m sin dinteles innecesarios…"
                : "Describe tu casa en mampostería confinada (NSR-10 Título E): 1 o 2 pisos, alcobas, baños, espacios sociales…"
            }
            className="mt-1 w-full resize-none rounded-lg border border-white/10 bg-[#0a1120] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-600 focus:border-blue-500/50 focus:outline-none"
          />
          <div className="mt-2 flex flex-wrap gap-1.5">
            {(props.skill === 2 ? [
              "Conjunto en masa 1,872 m² (24 casas tipo 78 m² · 2 pisos · sin STI): mampostería confinada NSR-10 Título E, altura libre 2.80 m sin dinteles innecesarios, sala-comedor, cocina, 3 alcobas, 2 baños, patio",
              "Conjunto en masa 1,824 m² (19 casas tipo 96 m² · 2 pisos · sin STI): mampostería confinada H-10, altura libre 2.80 m, garaje, sala-comedor amplio, cocina abierta, 3 alcobas, estudio, 2 baños",
              "Conjunto VIS en serie 1,860 m² (30 casas tipo 62 m² · 1 piso · sin STI): mampostería confinada NSR-10 Título E, altura 2.75 m sin dientes innecesarios, 2 alcobas, baño, cocina-ropas, fácil ampliación",
              "Conjunto campestre 1,840 m² (16 casas tipo 115 m² · 2 pisos · sin STI): mampostería confinada, altura libre 2.85 m, terraza, 3 alcobas con baño principal, cocina abierta, lavandería",
              "Etapa 1 urbanización 1,890 m² (21 casas tipo 90 m² · 2 pisos · sin STI): módulo repetitivo económico en mampostería confinada Título E, vanos limpios hasta viga de amarre, 3 alcobas, 2 baños",
            ] : EXAMPLES_SKILL1).map((ex) => (
              <button key={ex} type="button" onClick={() => props.setPrompt(ex)}
                title={ex}
                className="rounded-full bg-white/[0.05] px-2.5 py-1 text-[10px] text-slate-400 transition hover:bg-emerald-500/15 hover:text-emerald-200">
                {ex.length > 52 ? ex.slice(0, 52) + "…" : ex}
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-[9px] text-slate-600">
            {props.skill === 2
              ? "Ejemplos optimizados para conjuntos en masa ≤ 1,900 m² (mampostería confinada NSR-10 Título E, exentos de STI, alturas ≥ 2.75 m)."
              : "Todos los ejemplos son mampostería confinada NSR-10 Título E (1 o 2 pisos) — cambia la distribución de espacios a tu gusto."}
          </p>
          <RunButton onClick={onRun} running={running} label="Investigar sitio (POT, clima, materiales)" />
        </>
      )}

      {stage === 1 && (
        <>
          <textarea
            value={props.prompt}
            onChange={(e) => props.setPrompt(e.target.value)}
            rows={5}
            placeholder="Apartamento 2 alcobas de 58 m² en Bogotá…"
            className="w-full resize-none rounded-lg border border-white/10 bg-[#0a1120] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-600 focus:border-blue-500/50 focus:outline-none"
          />
          {/* 🖼️ Referencias visuales del cliente (hasta 10) — planos, fotos,
              "la mente del constructor": el arquitecto las estudia TODAS y
              sintetiza el patrón común (distribución, proporciones, estilo). */}
          <div className="mt-2">
            {props.referenceImages.length > 0 && (
              <div className="mb-2 grid grid-cols-5 gap-1.5">
                {props.referenceImages.map((img, i) => (
                  <div key={i} className="relative overflow-hidden rounded-lg border border-violet-500/30">
                    <img src={img} alt={`Referencia ${i + 1}`} className="h-16 w-full object-cover" />
                    <button
                      type="button" onClick={() => props.setReferenceImages(props.referenceImages.filter((_, j) => j !== i))}
                      className="absolute right-1 top-1 rounded bg-black/70 px-1 text-[9px] font-semibold text-white/90 hover:bg-red-600/80"
                    >
                      ✕
                    </button>
                    <span className="absolute bottom-0.5 left-1 rounded bg-black/60 px-1 text-[8px] text-white/70">{i + 1}</span>
                  </div>
                ))}
              </div>
            )}
            <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-violet-500/30 bg-violet-500/[0.05] px-3 py-2.5 text-[11px] text-violet-200 transition hover:border-violet-400/50 hover:bg-violet-500/10">
              🖼️ Subir referencias ({props.referenceImages.length}/10) — planos o fotos de lo que imaginas
              <input
                type="file" accept="image/*" multiple className="hidden"
                onChange={async (e) => {
                  const files = [...(e.target.files ?? [])].filter((f) => f.type.startsWith("image/"));
                  e.currentTarget.value = "";
                  if (files.length === 0) return;
                  const room = 10 - props.referenceImages.length;
                  if (room <= 0) { alert("Máximo 10 referencias — quita alguna para subir más."); return; }
                  if (files.length > room) alert(`Solo caben ${room} más (máx. 10): se tomarán las primeras ${room}.`);
                  // Redimensiona + comprime EN EL CLIENTE (≤1024px JPEG, con
                  // re-compresión adaptativa): 10 imágenes viajan livianas y
                  // el cuerpo total no rompe el límite del despliegue (~4 MB).
                  const encode = (img: HTMLImageElement, maxPx: number, q: number) => {
                    const k = Math.min(1, maxPx / Math.max(img.width, img.height));
                    const c = document.createElement("canvas");
                    c.width = Math.max(1, Math.round(img.width * k));
                    c.height = Math.max(1, Math.round(img.height * k));
                    c.getContext("2d")?.drawImage(img, 0, 0, c.width, c.height);
                    return c.toDataURL("image/jpeg", q);
                  };
                  const loaded = await Promise.all(files.slice(0, room).map((f) => new Promise<string | null>((res) => {
                    const img = new Image();
                    img.onload = () => {
                      let url = encode(img, 1024, 0.72);
                      if (url.length > 260_000) url = encode(img, 832, 0.66); // misma img en memoria
                      if (url.length > 320_000) url = encode(img, 704, 0.62);
                      res(url);
                    };
                    img.onerror = () => res(null);
                    img.src = URL.createObjectURL(f);
                  })));
                  props.setReferenceImages([...props.referenceImages, ...loaded.filter((x): x is string => !!x)]);
                }}
              />
            </label>
            {props.referenceImages.length > 0 && (
              <p className="mt-1.5 rounded-lg bg-violet-500/15 px-2 py-1 text-[10px] text-violet-200">
                🖼️ El arquitecto estudiará las {props.referenceImages.length} referencia{props.referenceImages.length > 1 ? "s" : ""} y sintetizará el patrón común (distribución, proporciones, estilo)
              </p>
            )}
          </div>
          {props.siteMemo && (
            <div className="mt-2 overflow-hidden rounded-xl border border-blue-500/25 bg-blue-500/[0.04]">
              <p className="bg-blue-500/[0.08] px-3 py-2 text-[10px] font-bold uppercase tracking-wide text-blue-200">
                🧭 Ficha de sitio — TODO lo que el urbanista encontró
              </p>
              <div className="space-y-1.5 px-3 py-2.5 text-[10.5px] leading-relaxed">
                <div className="flex gap-2">
                  <span className="min-w-14 shrink-0 text-slate-500">Ciudad:</span>
                  <span className="text-slate-200">{props.siteMemo.city ?? "—"}{props.siteMemo.department ? ` (${props.siteMemo.department})` : ""}</span>
                </div>
                <div className="flex gap-2">
                  <span className="min-w-14 shrink-0 text-slate-500">Clima:</span>
                  <span className="text-slate-200">{props.siteMemo.climate ?? "—"}</span>
                </div>
                <div className="flex gap-2">
                  <span className="min-w-14 shrink-0 text-slate-500">Vientos:</span>
                  <span className="font-semibold text-blue-200">{props.siteMemo.wind ?? "—"}</span>
                </div>
                {props.siteMemo.potNotes ? (
                <div className="flex gap-2">
                  <span className="min-w-14 shrink-0 text-slate-500">POT:</span>
                  <span className="text-slate-300">{props.siteMemo.potNotes}</span>
                </div>
                ) : null}
                {props.siteMemo.risks?.length ? (
                <div className="flex gap-2">
                  <span className="min-w-14 shrink-0 text-slate-500">Amenazas:</span>
                  <span className="text-amber-200">{props.siteMemo.risks.join(" · ")}</span>
                </div>
                ) : null}
                {props.siteMemo.localMaterials?.length ? (
                <div className="flex gap-2">
                  <span className="min-w-14 shrink-0 text-slate-500">Materiales:</span>
                  <span className="text-emerald-200/80">{props.siteMemo.localMaterials.join(" · ")}</span>
                </div>
                ) : null}
                {props.siteMemo.localMethods?.length ? (
                <div className="flex gap-2">
                  <span className="min-w-14 shrink-0 text-slate-500">Métodos:</span>
                  <span className="text-emerald-200/80">{props.siteMemo.localMethods.join(" · ")}</span>
                </div>
                ) : null}
                {props.siteMemo.designDirectives?.length ? (
                <div className="border-t border-blue-500/15 pt-1.5">
                  <span className="text-slate-500">Directrices para el arquitecto:</span>
                  <ul className="mt-0.5 space-y-0.5">
                    {props.siteMemo.designDirectives.map((d, i) => (
                      <li key={i} className="text-emerald-200">· {d}</li>
                    ))}
                  </ul>
                </div>
                ) : null}
              </div>
            </div>
          )}
          <RunButton onClick={onRun} running={running} label="Bocetar planta arquitectónica" />
        </>
      )}

      {stage === 2 && (
        <>
          <p className="mt-2 text-xs leading-relaxed text-slate-400">
            El constructor desarrolla el proyecto ARQUITECTÓNICO: materiales y
            métodos locales. El plano sigue siendo puramente arquitectónico —
            sólo la sugerencia gráfica de los ejes (paquete A).
          </p>
          <RunButton onClick={onRun} running={running} label="Desarrollar con el constructor" />
        </>
      )}

      {stage === 3 && (
        <>
          <p className="mt-2 text-xs leading-relaxed text-slate-400">
            Acabados por espacio, equipos sugeridos y DETALLES de acabados
            (lámina A-07) — coherentes con los materiales del constructor.
            Con esto el PRIMER PAQUETE (A-00…A-07) queda completo.
          </p>
          <RunButton onClick={onRun} running={running} label="Proponer acabados y equipos" doneLabel={props.equipment.length > 0 ? "✓ Paquete arquitectónico completo" : undefined} />
        </>
      )}

      {stage === 4 && (
        <>
          <p className="mt-2 text-xs leading-relaxed text-slate-400">
            Con el paquete arquitectónico aprobado, el ingeniero civil diseña
            la ESTRUCTURA (NSR-10): sistema, retícula y cimentación — la
            retícula pasa directa al plano y nace el paquete S.
          </p>
          <RunButton onClick={onRun} running={running} label="Diseñar estructura (retícula y cimentación)" />
        </>
      )}

      {stage === 5 && (
        <>
          <p className="mt-2 text-xs leading-relaxed text-slate-400">
            RETORNO: el arquitecto adecúa el paquete A a los ejes del ingeniero
            (alinea muros a la retícula, respeta luces) — la versión que va a
            curaduría junto al paquete estructural.
          </p>
          {props.civilMemo?.system && (
            <p className="mt-2 rounded-lg bg-amber-500/[0.08] p-2 text-[10px] text-amber-200">
              🏗️ Sistema propuesto: {STRUCTURE_LABELS[props.civilMemo.system as keyof typeof STRUCTURE_LABELS] ?? props.civilMemo.system}
            </p>
          )}
          <RunButton onClick={onRun} running={running} label="Adecuar planta a la estructura" />
        </>
      )}

      {stage === 6 && (
        <>
          <p className="mt-2 text-xs leading-relaxed text-slate-400">
            El experto eléctrico (RETIE) y el hidrosanitario (RAS) diseñan sus
            capas sobre la planta final, en paralelo. Al cerrar, el estudio pasa
            a la <span className="font-semibold text-emerald-300">Revisión Final</span>.
          </p>
          <RunButton onClick={onRun} running={running} label="Diseñar instalaciones" doneLabel="⚡ Instalaciones — ir a Revisión Final" />
        </>
      )}

      {stage === 7 && props.review && (
        <>
          <p className="mt-2 text-xs leading-relaxed text-slate-400">
            Verificación determinista del paquete completo — sin LLM: lo que el
            motor garantiza, se comprueba. Cantidades, precios, IFC, láminas y
            puertas de verificación antes de declarar el borrador.
          </p>
          {(() => {
            const r = props.review!;
            const pend = [
              !props.plan?.structure && "Paquete S (etapa Estructura)",
              !props.plan?.electrical && !props.plan?.hydro ? "Paquete I (etapa Instalaciones)" : null,
            ].filter(Boolean) as string[];
            const fila = (ok: boolean, neutral: boolean, label: string, detail: string) => (
              <li className="flex items-start gap-2">
                <span className={neutral ? "text-slate-500" : ok ? "text-emerald-400" : "text-amber-400"}>
                  {neutral ? "○" : ok ? "✓" : "△"}
                </span>
                <span className="flex-1 text-[11px] leading-snug text-slate-300">
                  {label} <span className="text-slate-500">· {detail}</span>
                </span>
              </li>
            );
            return (
              <>
                <ul className="mt-2 space-y-1.5 rounded-lg border border-white/[0.07] bg-white/[0.02] p-2.5">
                  {fila(r.a.length >= 8, false, "Paquete ARQUITECTÓNICO completo", `${r.a.length} láminas (${r.a.join(" · ")})`)}
                  {fila(r.s.length > 0, r.s.length === 0, "Paquete ESTRUCTURAL (S)", r.s.length ? `${r.s.length} láminas (${r.s.join(" · ")})` : "pendiente etapa Estructura")}
                  {fila(r.i.length > 0, r.i.length === 0, "Paquete INSTALACIONES (I)", r.i.length ? `${r.i.length} láminas (${r.i.join(" · ")})` : "pendiente etapa Instalaciones")}
                  {fila(r.styled >= 40 && r.muros > 0, false, "Modelo IFC4 BIM con materiales", `${r.muros} muros · ${r.vanos} vanos · ${r.styled} estilos de material · ${r.ifcKB} KB`)}
                  {fila(r.partidas > 0 && r.copM > 0, false, "Cantidades y precios (pasaporte)", `${r.partidas} partidas · $${r.copM.toFixed(1)}M · ${r.co2t.toFixed(1)} t CO₂e`)}
                  {fila(r.failed.length === 0, r.gatesN === 0, "Puertas de verificación", r.gatesN ? `${r.gatesN - r.failed.length}/${r.gatesN} pasan${r.failed.length ? ` — ${r.failed[0].label}` : ""}` : "corre una etapa para activarlas")}
                </ul>
                <p className="mt-1.5 text-[9.5px] text-slate-500">
                  Mayores partidas: {r.top.map((t) => `${t.material.split("(")[0].trim()} ${t.qty.toFixed(t.qty < 10 ? 1 : 0)} ${t.unit}`).join(" · ")}
                </p>
                {props.official ? (
                  <div className="mt-2.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-center">
                    <p className="text-sm font-bold tracking-wide text-emerald-200">📋 BORRADOR OFICIAL V1</p>
                    <p className="mt-0.5 text-[10px] text-emerald-300/80">
                      {props.plan?.name} · {props.official} · registrado en el expediente
                      {r.failed.length ? ` · ⚠ ${r.failed.length} observación(es) de verificación abierta(s)` : " · verificación completa ✓"}
                    </p>
                    <p className="mt-1 text-[9.5px] text-slate-400">
                      Pendiente: revisión y firma de profesionales matriculados (curaduría).
                    </p>
                  </div>
                ) : (
                  <button
                    type="button" onClick={props.onOfficial} disabled={pend.length > 0}
                    title={pend.length ? `Completa primero: ${pend.join(", ")}` : r.failed.length ? `Declara con ${r.failed.length} observación(es) abierta(s) — quedan registradas en el borrador` : "Declara esta versión como el borrador oficial del proyecto"}
                    className="mt-2.5 w-full rounded-lg bg-emerald-500/25 px-3 py-2.5 text-sm font-bold text-emerald-100 ring-1 ring-emerald-400/50 transition hover:bg-emerald-500/35 disabled:opacity-40"
                  >
                    📋 Declarar BORRADOR OFICIAL (V1)
                  </button>
                )}
              </>
            );
          })()}
        </>
      )}
    </div>
  );
}

function RunButton({ onClick, running, label, doneLabel }: { onClick: () => void; running: boolean; label: string; doneLabel?: string }) {
  return (
    <button
      type="button" onClick={onClick} disabled={running}
      className="mt-3 w-full rounded-lg bg-blue-500/20 px-3 py-2.5 text-sm font-semibold text-blue-100 ring-1 ring-blue-400/40 transition hover:bg-blue-500/30 disabled:opacity-60"
    >
      {running ? "…" : doneLabel ?? `⚡ ${label}`}
    </button>
  );
}

// ── SVG genérico de primitivas (corte/fachadas — vistas.ts) ─────────────────
const PRIM_COLORS: Record<string, string> = {
  CORTE: "#e2e8f0",
  "FACHADA-NORTE": "#38bdf8", "FACHADA-SUR": "#38bdf8",
  "FACHADA-ESTE": "#38bdf8", "FACHADA-OESTE": "#38bdf8",
  EJES: "#f87171", COTAS: "#a78bfa", TEXTOS: "#cbd5e1",
  MOBILIARIO: "#d4b483", SANITARIOS: "#7dd3fc", MUROS: "#e2e8f0",
};

// Grosor de línea NORMATIVO: plumas ISO 128 a ESC 1:75 desde la KB
// (knowledge.ts PENS + penWidth) — corte 0.70 mm, perfil 0.35, textura
// 0.25, auxiliar 0.13. La jerarquía 2:1 hace que el plano se lea por
// pesos, como enseña Ching §2. Nada de números mágicos aquí.

/** Grosor en PÍXELES constante (non-scaling-stroke) para cortes/fachadas:
 *  en pantalla el viewBox se ajusta a ~14 m y las plumas a escala de modelo
 *  quedaban 2-3× más gruesas que en papel. Con grosor fijo en px la
 *  jerarquía se conserva y el zoom no engorda las líneas (como el
 *  "lineweight display" de CAD). Clases = filas de la tabla CPNAA §4.3. */
const PEN_PX: Record<string, number> = { cut: 2.1, achu: 0.9, cubt: 1.25, profile: 1.25, elec: 0.9, hid: 0.9, ejes: 0.7, text: 0.7 };
function penPx(layer: string, thin = false): number {
  const base = PEN_PX[PEN_BY_LAYER[layer] ?? "profile"];
  return thin ? base * 0.72 : base; // ×0.72 unificado en pantalla/PDF/DXF
}

/** Patrón de discontinuidad por capa (guía §2.6 — EJES es punto-raya):
 *  el MISMO mapa semántico que el DXF (CENTER para ejes, DASHED para
 *  proyecciones/cuerdas), expresado en unidades del viewBox. */
function dashOf(layer: string, small = false): string {
  if (small) return "0.18 0.1"; // mobiliario/sanitarios en planta (UI)
  return layer === "EJES" ? "0.85 0.22 0.08 0.22" : "0.4 0.25";
}

export function PrimsSvg({ prims, title, fitSmall }: { prims: Prim[]; title: string; fitSmall?: boolean }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const dragRef = useRef<{ px: number; py: number; vx: number; vy: number } | null>(null);

  const b = primsBounds(prims);
  const pad = fitSmall ? 0.8 : 1.2;
  // sy() mapea CAD→SVG invirtiendo Y: el contenido vive en [minY-pad, maxY+pad].
  const full = { x: b.minX - pad, y: b.minY - pad, w: b.maxX - b.minX + pad * 2, h: b.maxY - b.minY + pad * 2 };
  const vb = view ?? full;

  useEffect(() => { setView(null); }, [prims]);

  // Pan/zoom IDÉNTICO al de la planta (misma experiencia en cortes/fachadas).
  const onWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const k = e.deltaY > 0 ? 1.12 : 0.89;
    setView((v) => {
      const base = v ?? full;
      const cx = base.x + base.w / 2;
      const cy = base.y + base.h / 2;
      const w = Math.min(base.w * k, full.w * 4);
      const h = w * (base.h / base.w);
      return { x: cx - w / 2, y: cy - h / 2, w, h };
    });
  };

  const pinchRef = useRef<{ dist: number; vb: { x: number; y: number; w: number; h: number } } | null>(null);
  const onTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      dragRef.current = null;
      const dist = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
      pinchRef.current = { dist: Math.max(dist, 1), vb };
    }
  };
  const onTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && pinchRef.current) {
      const dist = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
      const k = pinchRef.current.dist / Math.max(dist, 1);
      const base = pinchRef.current.vb;
      const cx = base.x + base.w / 2, cy = base.y + base.h / 2;
      const w = Math.max(full.w * 0.15, Math.min(base.w * k, full.w * 4));
      const h = w * (base.h / base.w);
      setView({ x: cx - w / 2, y: cy - h / 2, w, h });
    }
  };
  const onTouchEnd = (e: React.TouchEvent) => { if (e.touches.length < 2) pinchRef.current = null; };

  // SVG Y invertida respecto a CAD.
  const sy = (y: number) => b.maxY + pad - (y - (b.minY - pad));

  return (
    <div
      ref={hostRef}
      className="absolute inset-0 overflow-hidden"
      onWheel={onWheel}
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      onPointerDown={(e) => { dragRef.current = { px: e.clientX, py: e.clientY, vx: vb.x, vy: vb.y }; (e.target as HTMLElement).setPointerCapture?.(e.pointerId); }}
      onPointerMove={(e) => {
        const d = dragRef.current;
        if (!d) return;
        const rect = hostRef.current?.getBoundingClientRect();
        if (!rect) return;
        const scale = vb.w / rect.width;
        setView({ ...vb, x: d.vx - (e.clientX - d.px) * scale, y: d.vy - (e.clientY - d.py) * scale });
      }}
      onPointerUp={() => { dragRef.current = null; }}
      onDoubleClick={() => setView(null)}
      style={{ cursor: dragRef.current ? "grabbing" : "grab", touchAction: "none" }}
    >
      <svg className="h-full w-full" viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`} preserveAspectRatio="xMidYMid meet">
        <defs>
          {/* Sombra proyectada 45° (Ching §shades): profundidad inmediata,
              unidades de MODELO para escalar con el zoom. */}
          <filter id="plan-shadow" x="-20%" y="-20%" width="140%" height="140%">
            <feDropShadow dx="0.09" dy="-0.09" stdDeviation="0.035" floodOpacity="0.38" />
          </filter>
        </defs>
        <rect x={vb.x} y={vb.y} width={vb.w} height={vb.h} fill="#0a1120" />
        {prims.map((p, i) => {
          if (p.t === "F") {
            // Poché: TONO, no barra — opacidad moderada para que la mancha
            // lea como material cortado sin tapar el dibujo (Ching).
            return (
              <rect key={`f${i}`} x={p.x} y={sy(p.y + p.h)} width={p.w} height={p.h}
                fill={PRIM_COLORS[p.l] ?? "#94a3b8"} fillOpacity={0.45} />
            );
          }
          if (p.t === "H") {
            return (
              <rect key={`h${i}`} x={p.x} y={sy(p.y + p.h)} width={p.w} height={p.h}
                fill="none" stroke={PRIM_COLORS[p.l] ?? "#94a3b8"} strokeWidth={penPx(p.l)} vectorEffect="non-scaling-stroke" />
            );
          }
          if (p.t === "L") {
            return (
              <line key={`l${i}`} x1={p.x1} y1={sy(p.y1)} x2={p.x2} y2={sy(p.y2)}
                stroke={PRIM_COLORS[p.l] ?? "#94a3b8"}
                strokeWidth={penPx(p.l, p.thin)} vectorEffect="non-scaling-stroke"
                strokeDasharray={p.dash ? dashOf(p.l) : undefined} />
            );
          }
          if (p.t === "C") {
            return (
              <circle key={`c${i}`} cx={p.x} cy={sy(p.y)} r={p.r}
                fill="none" stroke={PRIM_COLORS[p.l] ?? "#f87171"} strokeWidth={penPx(p.l)} vectorEffect="non-scaling-stroke" />
            );
          }
          return (
            <text key={`t${i}`} x={p.x} y={sy(p.y)} fontSize={p.h} fill={PRIM_COLORS[p.l] ?? "#cbd5e1"}
              transform={p.r ? `rotate(${180 - p.r} ${p.x} ${sy(p.y)})` : undefined}>
              {p.s}
            </text>
          );
        })}
      </svg>
      <div className="pointer-events-none absolute right-2 bottom-16 rounded-lg bg-[#070d1a]/85 px-2.5 py-1.5 backdrop-blur sm:bottom-2">
        <p className="text-xs font-semibold text-slate-200">{title}</p>
        <p className="text-[10px] text-slate-500">arrastra para mover · rueda para zoom · doble clic reencuadra</p>
      </div>
    </div>
  );
}

// ── Consola de agentes en vivo ───────────────────────────────────────────────
// El estudio narrando su trabajo en tiempo real: pasos de cada persona,
// proveedores IA pensando, tokens escribiéndose, failovers y reparaciones.
const AGENT_META: Record<string, { icon: string; color: string }> = {
  urbanista: { icon: "📍", color: "text-cyan-300" },
  arquitecto: { icon: "🏛️", color: "text-blue-300" },
  constructor: { icon: "👷", color: "text-amber-300" },
  civil: { icon: "🏗️", color: "text-orange-300" },
  electrico: { icon: "⚡", color: "text-yellow-300" },
  hidro: { icon: "💧", color: "text-sky-300" },
  interiores: { icon: "🎨", color: "text-fuchsia-300" },
  mesa: { icon: "🛠️", color: "text-emerald-300" },
};

function AgentConsole({ lines, working }: {
  lines: Array<{ agent: string | null; kind: string; text: string }>;
  working: boolean;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [elapsed, setElapsed] = useState(0);
  // Minimizable: el usuario manda sobre el espacio — pero cuando el estudio
  // trabaja, la consola se expande sola para narrar.
  const [minimized, setMinimized] = useState(false);
  useEffect(() => {
    if (!working) return;
    setMinimized(false); // auto-expandir al arrancar una etapa
    setElapsed(0);
    const t = setInterval(() => setElapsed((e) => e + 1), 1000);
    return () => clearInterval(t);
  }, [working]);
  useEffect(() => {
    boxRef.current?.scrollTo({ top: boxRef.current.scrollHeight });
  }, [lines]);

  const kindClass: Record<string, string> = {
    say: "text-slate-200",
    delta: "text-emerald-300/80 font-mono",
    provider: "text-blue-300",
    status: "text-slate-400",
    fallback: "text-amber-300",
    error: "text-red-300",
  };
  const activeAgents = [...new Set(lines.map((l) => l.agent).filter(Boolean))];

  return (
    <div className="absolute inset-x-2 bottom-2 z-20 overflow-hidden rounded-xl border border-white/[0.08] bg-[#050b14]/95 shadow-2xl backdrop-blur-xl sm:inset-x-auto sm:right-2 sm:w-[420px]">
      <div className="flex items-center justify-between gap-2 border-b border-white/[0.06] px-3 py-1.5">
        <p className="truncate text-[10px] font-semibold uppercase tracking-wide text-slate-300">
          {working ? (
            <span className="animate-pulse">
              {activeAgents.slice(0, 3).map((a) => AGENT_META[a ?? ""]?.icon).join(" ")} trabajando…
              <span className="ml-1 font-mono text-emerald-300">⏱ {elapsed}s</span>
            </span>
          ) : (
            <span className="text-slate-500">Consola del estudio</span>
          )}
        </p>
        <div className="flex shrink-0 items-center gap-1.5">
          <span className={`h-2 w-2 rounded-full ${working ? "animate-pulse bg-emerald-400" : "bg-slate-600"}`} />
          <button
            type="button" onClick={() => setMinimized((m) => !m)}
            title={minimized ? "Expandir consola" : "Minimizar consola — más plano"}
            aria-label={minimized ? "Expandir consola" : "Minimizar consola"}
            className="rounded px-1.5 text-[11px] text-slate-500 transition hover:bg-white/[0.06] hover:text-slate-200"
          >
            {minimized ? "▴" : "▾"}
          </button>
        </div>
      </div>
      {!minimized && (
        <div ref={boxRef} className="max-h-[30vh] space-y-0.5 overflow-y-auto px-3 py-2">
          {lines.map((l, i) => {
            const meta = l.agent ? AGENT_META[l.agent] : null;
            return (
              <p key={i} className={`text-[10.5px] leading-relaxed ${kindClass[l.kind] ?? "text-slate-300"}`}>
                {meta && l.kind !== "delta" && <span className={meta.color}>{meta.icon} </span>}
                {l.kind === "delta" && <span className="text-emerald-500/70">▎</span>}
                {l.text}
                {l.kind === "delta" && i === lines.length - 1 && <span className="animate-pulse text-emerald-300">▊</span>}
              </p>
            );
          })}
          {lines.length === 0 && <p className="text-[10.5px] text-slate-500">Iniciando…</p>}
        </div>
      )}
    </div>
  );
}

// ── Plano SVG con pan/zoom ───────────────────────────────────────────────────
function PlanSvg({ plan, onEdit, onlyLevel }: { plan: FloorPlan; onEdit: (next: FloorPlan) => void; onlyLevel?: number | null }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const dragRef = useRef<{ px: number; py: number; vx: number; vy: number } | null>(null);

  const { width: W, depth: D } = plan.outline;
  const pad = 2.2;
  const full = { x: -pad, y: -pad, w: W + pad * 2, h: D + pad * 2 };
  const vb = view ?? full;

  useEffect(() => { setView(null); }, [W, D]);

  const onWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const k = e.deltaY > 0 ? 1.12 : 0.89;
    setView((v) => {
      const base = v ?? full;
      const cx = base.x + base.w / 2;
      const cy = base.y + base.h / 2;
      const w = Math.min(base.w * k, full.w * 3);
      const h = w * (base.h / base.w);
      return { x: cx - w / 2, y: cy - h / 2, w, h };
    });
  };

  const svgY = (m: number) => D - m; // SVG y invertida → CAD y arriba

  const roomsByLevel = useMemo(() => {
    const map = new Map<number, typeof plan.rooms>();
    if (onlyLevel != null) { map.set(onlyLevel, plan.rooms.filter((r) => r.level === onlyLevel)); return [...map.entries()].sort((a, b) => a[0] - b[0]); }
    for (const r of plan.rooms) {
      const arr = map.get(r.level) ?? [];
      arr.push(r);
      map.set(r.level, arr);
    }
    return [...map.entries()].sort((a, b) => a[0] - b[0]);
  }, [plan.rooms]);

  // Mobiliario simbólico (Neufert/Panero) por nivel con el SOLVER
  // anti-amontonamiento (puertas + colisiones) + spots de etiqueta libres.
  const layoutByLevel = useMemo(() => {
    const fur = new Map<number, Prim[]>();
    const spots = new Map<string, { x: number; y: number }>();
    for (const [level, rooms] of roomsByLevel) {
      const out: Prim[] = [];
      const doors = plan.doors.filter((d) => d.level === level);
      for (const r of rooms) {
        const placed = furnishRoom(out, r, doors, r.name.toLowerCase().includes("principal"));
        // labelSpot puede no hallar hueco (null): la pantalla usa el centro.
        spots.set(`${level}:${r.name}`, labelSpot(r, placed) ?? { x: r.x + r.width / 2, y: r.y + r.depth / 2 });
      }
      fur.set(level, out);
    }
    return { fur, spots };
  }, [roomsByLevel, plan.doors]);

  // EDICION DIRECTA: arrastrar vanos y muros (Ching: el plano se corrige en
  // el plano). Screen->modelo respetando viewBox "meet", snap 5 cm, y el
  // sanitizador re-deriva bisagras/giros/mobiliario/cotas al soltar.
  const svgRef = useRef<SVGSVGElement>(null);
  const lastPt = useRef<{ x: number; y: number } | null>(null);
  const editDrag = useRef<{ kind: "door" | "window" | "wall"; i: number; axis: "x" | "y"; at: number; moved: boolean } | null>(null);
  const toModel = (e: React.PointerEvent) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return null;
    const scale = Math.min(rect.width / vb.w, rect.height / vb.h);
    const ox = (rect.width - vb.w * scale) / 2;
    const oy = (rect.height - vb.h * scale) / 2;
    const mx = vb.x + (e.clientX - rect.left - ox) / scale;
    const my = vb.y + (e.clientY - rect.top - oy) / scale;
    return { x: mx, y: D - my };
  };
  const snap5 = (n: number) => Math.round(n * 20) / 20;
  const keyName = (s: string) => s.toLowerCase().split(" ").join("");
  const useful = (axis: "x" | "y", at: number, w: number) => {
    const rs = plan.rooms.filter((r) => r.level === 0 && (axis === "x"
      ? Math.abs(r.y + r.depth - at) < 0.06 || Math.abs(r.y - at) < 0.06
      : Math.abs(r.x + r.width - at) < 0.06 || Math.abs(r.x - at) < 0.06));
    if (rs.length === 0) return null;
    const lo = axis === "x" ? Math.max(...rs.map((r) => r.x)) : Math.max(...rs.map((r) => r.y));
    const hi = axis === "x" ? Math.min(...rs.map((r) => r.x + r.width)) : Math.min(...rs.map((r) => r.y + r.depth));
    if (hi - lo < w + 0.25) return null;
    return { lo: lo + 0.1 + w / 2, hi: hi - 0.1 - w / 2 };
  };
  const applyEdit = () => {
    const dg = editDrag.current;
    if (!dg) return;
    if (dg.kind === "door" && !dg.moved) {
      const doors = plan.doors.map((d, idx) => idx === dg.i ? { ...d, hinge: d.hinge === "left" ? "right" : "left" } : d);
      onEdit(sanitizeFloorPlan({ ...plan, doors }));
      return;
    }
    const pt = lastPt.current;
    if (!pt) return;
    if (dg.kind === "door") {
      const d = plan.doors[dg.i];
      const seg = useful(d.axis === "y" ? "y" : "x", d.axis === "y" ? d.x : d.y, d.width);
      if (!seg) return;
      const along = Math.min(seg.hi, Math.max(seg.lo, snap5(d.axis === "y" ? pt.y : pt.x)));
      const doors = plan.doors.map((dd, idx) => idx === dg.i ? { ...dd, along } : dd);
      onEdit(sanitizeFloorPlan({ ...plan, doors }));
    } else if (dg.kind === "window") {
      const w = plan.windows[dg.i];
      const room = plan.rooms.find((r) => r.level === w.level && keyName(r.name) === keyName(w.room));
      if (!room) return;
      const horiz = w.wall === "norte" || w.wall === "sur";
      const lo = (horiz ? room.x : room.y) + 0.1 + w.width / 2;
      const hi = (horiz ? room.x + room.width : room.y + room.depth) - 0.1 - w.width / 2;
      if (hi < lo) return;
      const x = Math.min(hi, Math.max(lo, snap5(horiz ? pt.x : pt.y)));
      const windows = plan.windows.map((ww, idx) => idx === dg.i ? { ...ww, x } : ww);
      onEdit(sanitizeFloorPlan({ ...plan, windows }));
    } else if (dg.kind === "wall") {
      const at = snap5(dg.axis === "x" ? pt.y : pt.x);
      const delta = at - dg.at;
      if (Math.abs(delta) < 0.01) return;
      const rooms = plan.rooms.map((r) => {
        if (r.level !== 0) return r;
        if (dg.axis === "x") {
          if (Math.abs(r.y + r.depth - dg.at) < 0.06) { const nd = r.depth + delta; return nd >= 1.2 ? { ...r, depth: nd } : r; }
          if (Math.abs(r.y - dg.at) < 0.06) { const nd = r.depth - delta; return nd >= 1.2 ? { ...r, y: at, depth: nd } : r; }
        } else {
          if (Math.abs(r.x + r.width - dg.at) < 0.06) { const nw = r.width + delta; return nw >= 1.2 ? { ...r, width: nw } : r; }
          if (Math.abs(r.x - dg.at) < 0.06) { const nw = r.width - delta; return nw >= 1.2 ? { ...r, x: at, width: nw } : r; }
        }
        return r;
      });
      onEdit(sanitizeFloorPlan({ ...plan, rooms }));
    }
  };
  const onEditPointerDown = (e: React.PointerEvent, kind: "door" | "window" | "wall", i: number, axis: "x" | "y", at: number) => {
    e.stopPropagation();
    (e.target as Element).setPointerCapture?.(e.pointerId);
    editDrag.current = { kind, i, axis, at, moved: false };
    lastPt.current = toModel(e);
  };
  const onEditPointerMove = (e: React.PointerEvent) => {
    if (!editDrag.current) return;
    e.stopPropagation();
    const pt = toModel(e);
    if (!pt) return;
    lastPt.current = pt;
    editDrag.current.moved = true;
  };
  const onEditPointerUp = () => {
    if (!editDrag.current) return;
    applyEdit();
    editDrag.current = null;
  };
  const pinchRef2 = useRef<{ dist: number; vb: { x: number; y: number; w: number; h: number } } | null>(null);
  const onTouchStart2 = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      dragRef.current = null;
      const dist = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
      pinchRef2.current = { dist: Math.max(dist, 1), vb };
    }
  };
  const onTouchMove2 = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && pinchRef2.current) {
      const dist = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
      const k = pinchRef2.current.dist / Math.max(dist, 1);
      const base = pinchRef2.current.vb;
      const cx = base.x + base.w / 2, cy = base.y + base.h / 2;
      const w = Math.max(full.w * 0.15, Math.min(base.w * k, full.w * 4));
      const h = w * (base.h / base.w);
      setView({ x: cx - w / 2, y: cy - h / 2, w, h });
    }
  };
  const onTouchEnd2 = (e: React.TouchEvent) => { if (e.touches.length < 2) pinchRef2.current = null; };

  return (
    <div
      ref={hostRef}
      className="absolute inset-0 overflow-hidden"
      onWheel={onWheel}
      onTouchStart={onTouchStart2}
      onTouchMove={onTouchMove2}
      onTouchEnd={onTouchEnd2}
      onPointerDown={(e) => { dragRef.current = { px: e.clientX, py: e.clientY, vx: vb.x, vy: vb.y }; (e.target as HTMLElement).setPointerCapture?.(e.pointerId); }}
      onPointerMove={(e) => {
        const d = dragRef.current;
        if (!d) return;
        const rect = hostRef.current?.getBoundingClientRect();
        if (!rect) return;
        const scale = vb.w / rect.width;
        setView({ ...vb, x: d.vx - (e.clientX - d.px) * scale, y: d.vy - (e.clientY - d.py) * scale });
      }}
      onPointerUp={() => { dragRef.current = null; }}
      onDoubleClick={() => setView(null)}
      style={{ cursor: dragRef.current ? "grabbing" : "grab", touchAction: "none" }}
    >
      <svg ref={svgRef} className="h-full w-full" viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`} preserveAspectRatio="xMidYMid meet">
        <defs>
          {/* Sombra proyectada 45° (Ching §shades): profundidad inmediata,
              unidades de MODELO para escalar con el zoom. */}
          <filter id="plan-shadow" x="-20%" y="-20%" width="140%" height="140%">
            <feDropShadow dx="0.09" dy="-0.09" stdDeviation="0.035" floodOpacity="0.38" />
          </filter>
        </defs>
        <rect x={vb.x} y={vb.y} width={vb.w} height={vb.h} fill="#0a1120" />
        {roomsByLevel.map(([level, rooms]) => (
          <g key={level} transform={plan.levels > 1 ? `translate(${(W + pad * 2) * level + pad * level}, 0)` : undefined}>
            {/* Envuelvente */}
            <rect x={0} y={svgY(D)} width={W} height={D} fill="none" stroke="#e2e8f0" filter="url(#plan-shadow)" strokeWidth={penWidth("MUROS")} />
            {/* Espacios — etiqueta en hueco libre (anti-tapado por muebles) */}
            {rooms.map((r) => {
              const c = ROOM_COLORS[r.type];
              const spot = layoutByLevel.spots.get(`${level}:${r.name}`) ?? { x: r.x + r.width / 2, y: r.y + r.depth / 2 };
              return (
                <g key={`${r.name}-${level}`}>
                  <rect
                    x={r.x} y={svgY(r.y + r.depth)} width={r.width} height={r.depth}
                    fill={c} fillOpacity={0.16} stroke={c} strokeOpacity={0.85} strokeWidth={penWidth("MUROS")}
                  />
                  <text x={spot.x} y={svgY(spot.y) + 0.06} textAnchor="middle" fontSize={0.24} fill="#e2e8f0">
                    {r.name}
                  </text>
                  <text x={spot.x} y={svgY(spot.y) - 0.28} textAnchor="middle" fontSize={0.19} fill="#94a3b8">
                    {roomArea(r).toFixed(1)} m²
                  </text>
                </g>
              );
            })}
            {/* Puertas: geometría DERIVADA (axis + swingDir del sanitizador) —
                vano sobre su muro, hoja perpendicular al interior y cuerda
                de giro discontinua (Ching). */}
            {plan.doors.filter((d) => d.level === level).map((d, i) => {
              const isY = d.axis === "y";
              const sd = d.swingDir ?? 1;
              const half = d.width / 2;
              const [o1x, o1y] = isY ? [d.x, d.y - half] : [d.x - half, d.y];
              const [o2x, o2y] = isY ? [d.x, d.y + half] : [d.x + half, d.y];
              const [hgx, hgy] = d.hinge === "left"
                ? (isY ? [d.x, d.y - half] : [d.x - half, d.y])
                : (isY ? [d.x, d.y + half] : [d.x + half, d.y]);
              const [tipx, tipy] = isY ? [hgx + d.width * sd, hgy] : [hgx, hgy + d.width * sd];
              return (
                <g key={`door-${i}`}>
                  {/* vano */}
                  <line x1={o1x} y1={svgY(o1y)} x2={o2x} y2={svgY(o2y)} stroke="#34d399" strokeWidth={penWidth("PUERTAS")} />
                  {/* hoja */}
                  <line x1={hgx} y1={svgY(hgy)} x2={tipx} y2={svgY(tipy)} stroke="#34d399" strokeWidth={penWidth("PUERTAS")} />
                  {/* cuerda de giro */}
                  <line x1={tipx} y1={svgY(tipy)} x2={o2x} y2={svgY(o2y)} stroke="#34d399" strokeWidth={penWidth("PUERTAS", true)} strokeDasharray="0.15 0.1" />
                </g>
              );
            })}
            {/* Ventanas */}
            {plan.windows.filter((w) => w.level === level).map((w, i) => {
              const r = rooms.find((rr) => rr.name.replace(/\s+/g, "").toLowerCase() === w.room.replace(/\s+/g, "").toLowerCase());
              if (!r) return null;
              const y2 = r.y + r.depth, x2 = r.x + r.width;
              if (w.wall === "norte" || w.wall === "sur") {
                const yy = w.wall === "norte" ? y2 : r.y;
                return <line key={`win-${i}`} x1={w.x - w.width / 2} y1={svgY(yy)} x2={w.x + w.width / 2} y2={svgY(yy)} stroke="#38bdf8" strokeWidth={penWidth("VENTANAS")} />;
              }
              const xx = w.wall === "este" ? x2 : r.x;
              return <line key={`win-${i}`} x1={xx} y1={svgY(w.x - w.width / 2)} x2={xx} y2={svgY(w.x + w.width / 2)} stroke="#38bdf8" strokeWidth={penWidth("VENTANAS")} />;
            })}
            {/* Mobiliario simbólico — Neufert/Panero (Ching §symbol conventions) */}
            {(layoutByLevel.fur.get(level) ?? []).length > 0 && (
              <g filter="url(#plan-shadow)">
              {(layoutByLevel.fur.get(level) ?? []).map((p, i) =>
              p.t === "L" ? (
                <line key={`fur-${i}`} x1={p.x1} y1={svgY(p.y1)} x2={p.x2} y2={svgY(p.y2)}
                  stroke={p.l === "SANITARIOS" ? "#7dd3fc" : "#d4b483"} strokeWidth={penWidth(p.l, p.thin)} strokeDasharray={p.dash ? dashOf(p.l, true) : undefined} />
              ) : p.t === "H" ? (
                <rect key={`fur-${i}`} x={p.x} y={svgY(p.y + p.h)} width={p.w} height={p.h}
                  fill="none" stroke={p.l === "SANITARIOS" ? "#7dd3fc" : "#d4b483"} strokeWidth={penWidth(p.l)} />
              ) : p.t === "T" ? (
                <text key={`fur-${i}`} x={p.x} y={svgY(p.y)} fontSize={p.h} fill="#a8a29e">{p.s}</text>
              ) : null
            )}
            </g>
            )}
            {/* Estructura visible: columnas macizas + vigas doble línea (retícula real) */}
            {(() => {
              // SSOT: los MISMOS nodos clampados que levanta el IFC (antes el
              // 2D pintaba 16 columnas crudas y el 3D sólo 6).
              const geo = structureOf(plan);
              const vsX = geo.xs;
              const hsY = geo.ys;
              const col = geo.colW, vb = 0.25;
              return (
                <g>
                  {vsX.flatMap((x) => hsY.map((y) => (
                    <rect key={`c-${x}-${y}`} x={x - col / 2} y={svgY(y + col / 2)} width={col} height={col} fill="#f59e0b" stroke="#fbbf24" strokeWidth={0.03} />
                  )))}
                  {hsY.flatMap((y) => vsX.slice(0, -1).map((x, i) => {
                    const x2 = vsX[i + 1];
                    return (
                      <g key={`vb-${y}-${i}`}>
                        <line x1={x} y1={svgY(y - vb / 2)} x2={x2} y2={svgY(y - vb / 2)} stroke="#f59e0b" strokeOpacity={0.55} strokeWidth={0.04} />
                        <line x1={x} y1={svgY(y + vb / 2)} x2={x2} y2={svgY(y + vb / 2)} stroke="#f59e0b" strokeOpacity={0.55} strokeWidth={0.04} />
                      </g>
                    );
                  }))}
                </g>
              );
            })()}
            {/* Targets de EDICIÓN: vanos y muros interiores arrastrables.
                Líneas invisibles gruesas: hit fácil sin ensuciar el dibujo. */}
            {plan.doors.filter((d) => d.level === level).map((d, i) => {
              const isY = d.axis === "y";
              const half = d.width / 2;
              return (
                <line key={`hit-d-${i}`}
                  x1={isY ? d.x : d.x - half} y1={svgY(isY ? d.y - half : d.y)}
                  x2={isY ? d.x : d.x + half} y2={svgY(isY ? d.y + half : d.y)}
                  stroke="transparent" strokeWidth={0.7} style={{ cursor: "move" }} className="hover:stroke-fuchsia-500/60"
                  onPointerDown={(e) => onEditPointerDown(e, "door", i, isY ? "y" : "x", isY ? d.x : d.y)}
                  onPointerMove={onEditPointerMove} onPointerUp={onEditPointerUp} />
              );
            })}
            {plan.windows.filter((w) => w.level === level).map((w, i) => {
              const r2 = rooms.find((rr) => rr.name.toLowerCase().split(" ").join("") === w.room.toLowerCase().split(" ").join(""));
              if (!r2) return null;
              const horiz = w.wall === "norte" || w.wall === "sur";
              const yy = w.wall === "norte" ? r2.y + r2.depth : r2.y;
              const xx = horiz ? w.x : (w.wall === "este" ? r2.x + r2.width : r2.x);
              return (
                <line key={`hit-w-${i}`}
                  x1={horiz ? w.x - w.width / 2 : xx} y1={svgY(horiz ? yy : w.x - w.width / 2)}
                  x2={horiz ? w.x + w.width / 2 : xx} y2={svgY(horiz ? yy : w.x + w.width / 2)}
                  stroke="transparent" strokeWidth={0.7} style={{ cursor: "move" }} className="hover:stroke-fuchsia-500/60"
                  onPointerDown={(e) => onEditPointerDown(e, "window", i, horiz ? "x" : "y", horiz ? yy : xx)}
                  onPointerMove={onEditPointerMove} onPointerUp={onEditPointerUp} />
              );
            })}
            {rooms.flatMap((r) => {
              const te = 0.14;
              const edges: Array<{ axis: "x" | "y"; at: number; x1: number; y1: number; x2: number; y2: number }> = [];
              if (r.y > te + 0.02) edges.push({ axis: "x", at: r.y, x1: r.x, y1: r.y, x2: r.x + r.width, y2: r.y });
              if (r.y + r.depth < D - te - 0.02) edges.push({ axis: "x", at: r.y + r.depth, x1: r.x, y1: r.y + r.depth, x2: r.x + r.width, y2: r.y + r.depth });
              if (r.x > te + 0.02) edges.push({ axis: "y", at: r.x, x1: r.x, y1: r.y, x2: r.x, y2: r.y + r.depth });
              if (r.x + r.width < W - te - 0.02) edges.push({ axis: "y", at: r.x + r.width, x1: r.x + r.width, y1: r.y, x2: r.x + r.width, y2: r.y + r.depth });
              return edges.map((ed, k) => (
                <line key={`hit-m-${r.name}-${k}`}
                  x1={ed.x1} y1={svgY(ed.y1)} x2={ed.x2} y2={svgY(ed.y2)}
                  stroke="transparent" strokeWidth={0.5} style={{ cursor: ed.axis === "x" ? "row-resize" : "col-resize" }} className="hover:stroke-fuchsia-500/60"
                  onPointerDown={(e) => onEditPointerDown(e, "wall", 0, ed.axis, ed.at)}
                  onPointerMove={onEditPointerMove} onPointerUp={onEditPointerUp} />
              ));
            })}
            {/* Retícula estructural */}
            {plan.structure?.axes.filter((a) => plan.levels === 1 || true).map((a, i) =>
              a.orientation === "vertical" ? (
                <g key={`ax-${i}`}>
                  <line x1={a.at} y1={svgY(-1.2)} x2={a.at} y2={svgY(D + 1.2)} stroke="#f87171" strokeWidth={penWidth("EJES")} strokeDasharray="0.4 0.25" />
                  <text x={a.at - 0.08} y={svgY(D + 1.5)} fontSize={0.26} fill="#f87171">{a.id}</text>
                </g>
              ) : (
                <g key={`ax-${i}`}>
                  <line x1={-1.2} y1={svgY(a.at)} x2={W + 1.2} y2={svgY(a.at)} stroke="#f87171" strokeWidth={penWidth("EJES")} strokeDasharray="0.4 0.25" />
                  <text x={-1.1} y={svgY(a.at) + 0.1} fontSize={0.26} fill="#f87171">{a.id}</text>
                </g>
              ),
            )}
            {/* Eléctrico */}
            {plan.electrical?.points.filter((p) => p.level === level).map((p, i) => (
              <g key={`el-${i}`}>
                <circle cx={p.x} cy={svgY(p.y)} r={0.13} fill="none" stroke="#fbbf24" strokeWidth={penWidth("ELECTRICO", true)} />
                <text x={p.x} y={svgY(p.y) + 0.08} textAnchor="middle" fontSize={0.16} fill="#fbbf24">
                  {p.kind === "tablero" ? "TB" : p.kind === "iluminacion" ? "L" : p.kind === "interruptor" ? "I" : p.kind === "tomacorriente_especial" ? "TE" : "T"}
                </text>
              </g>
            ))}
            {/* Hidrosanitario */}
            {plan.hydro?.points.filter((p) => p.level === level).map((p, i) => (
              <g key={`hy-${i}`}>
                <circle cx={p.x} cy={svgY(p.y)} r={0.14} fill="none" stroke="#60a5fa" strokeWidth={penWidth("HIDROSANITARIO", true)} />
                <text x={p.x} y={svgY(p.y) + 0.08} textAnchor="middle" fontSize={0.14} fill="#93c5fd">
                  {p.kind === "sanitario" ? "SA" : p.kind === "lavamanos" ? "LM" : p.kind === "ducha" ? "DU" : p.kind === "lavaplatos" ? "LP" : p.kind === "lavadero" ? "LD" : p.kind === "calentador" ? "CA" : "PH"}
                </text>
              </g>
            ))}
            {/* Cotas totales */}
            <g stroke="#a78bfa" strokeWidth={penWidth("COTAS")} fill="#c4b5fd">
              <line x1={0} y1={svgY(-0.9)} x2={W} y2={svgY(-0.9)} />
              <line x1={0} y1={svgY(-1.05)} x2={0} y2={svgY(-0.75)} />
              <line x1={W} y1={svgY(-1.05)} x2={W} y2={svgY(-0.75)} />
              <text x={W / 2} y={svgY(-1.2)} textAnchor="middle" fontSize={0.26}>{W.toFixed(2)} m</text>
              <line x1={-0.9} y1={svgY(0)} x2={-0.9} y2={svgY(D)} />
              <text x={-1.15} y={svgY(D / 2)} textAnchor="middle" fontSize={0.26} transform={`rotate(-90 ${-1.15} ${svgY(D / 2)})`}>{D.toFixed(2)} m</text>
            </g>
            {/* Título */}
            <text x={0} y={svgY(D + 1.9)} fontSize={0.3} fill="#e2e8f0">
              {plan.name}{plan.levels > 1 ? ` — Nivel ${level + 1}` : ""}
            </text>
          </g>
        ))}
      </svg>
      {/* Leyenda flotante */}
      <div className="pointer-events-none absolute bottom-2 left-2 rounded-lg bg-[#070d1a]/85 p-2 text-[9px] leading-relaxed text-slate-400 backdrop-blur">
        <p><span className="text-emerald-400">─</span> puertas · <span className="text-sky-400">━</span> ventanas · <span className="text-red-400">┄</span> retícula · <span className="text-amber-400">◯</span> eléctrico · <span className="text-blue-400">◯</span> hidro</p>
        <p className="mt-0.5 text-slate-500">arrastrar = mover · rueda = zoom · doble clic = ajustar</p>
      </div>
      <div className="pointer-events-none absolute right-2 top-2 rounded-lg bg-[#070d1a]/85 px-2.5 py-1.5 text-right backdrop-blur">
        <p className="text-xs font-semibold text-slate-200">{plan.name}</p>
        <p className="text-[10px] text-slate-500">
          {plan.levels} nivel(es) · {totalArea(plan).toFixed(1)} m²
          {plan.structure ? ` · ${STRUCTURE_LABELS[plan.structure.system]}` : ""}
        </p>
      </div>
    </div>
  );
}

// ── Expediente derecho: gates + memos ────────────────────────────────────────
function Dossier({ gates, plan, constructorMemo, civilMemo, equipment, revisions }: {
  gates: Gate[] | null; plan: FloorPlan | null;
  constructorMemo: ConstructorMemo | null; civilMemo: CivilMemo | null;
  equipment: Equipment; revisions: RevisionLog[];
}) {
  return (
    <div className="space-y-3">
      {/* Puertas de verificación */}
      {gates?.map((g) => {
        const fails = gateFails(g);
        return (
          <div key={g.stage} className={`rounded-xl border p-3 ${fails === 0 ? "border-emerald-500/25 bg-emerald-500/[0.05]" : "border-amber-500/25 bg-amber-500/[0.05]"}`}>
            <p className={`text-[10px] font-semibold uppercase tracking-wide ${fails === 0 ? "text-emerald-300" : "text-amber-300"}`}>
              {fails === 0 ? "✓" : "⚠"} {g.title} {fails > 0 && `· ${fails} por corregir`}
            </p>
            <div className="mt-1.5 space-y-1">
              {g.checks.filter((c) => !c.pass).slice(0, 6).map((c) => (
                <p key={c.id} className="text-[10px] leading-relaxed text-amber-200/90">
                  ✗ <span className="font-medium">{c.label}:</span> {c.detail}
                  {c.ref && <span className="text-amber-500/70"> ({c.ref})</span>}
                </p>
              ))}
              {fails === 0 && <p className="text-[10px] text-emerald-200/80">Todas las verificaciones pasaron ({g.checks.length} checks)</p>}
            </div>
          </div>
        );
      })}

      {/* Memoria de diseño del arquitecto (por qué así) */}
      {plan?.designReport && (
        <Memo title="🏛️ Memoria de diseño — por qué así">
          {plan.designReport.orientation && <p className="text-[10px] leading-relaxed text-slate-300">🧭 <span className="text-slate-500">Orientación:</span> {plan.designReport.orientation}</p>}
          {plan.designReport.wind && <p className="text-[10px] leading-relaxed text-slate-300">🌬️ <span className="text-slate-500">Ventilación:</span> {plan.designReport.wind}</p>}
          {plan.designReport.lighting && <p className="text-[10px] leading-relaxed text-slate-300">💡 <span className="text-slate-500">Iluminación:</span> {plan.designReport.lighting}</p>}
          {plan.designReport.zoning && <p className="text-[10px] leading-relaxed text-slate-300">🏘️ <span className="text-slate-500">Zonificación:</span> {plan.designReport.zoning}</p>}
          {plan.designReport.dimensioning && <p className="text-[10px] leading-relaxed text-slate-300">📐 <span className="text-slate-500">Dimensionamiento:</span> {plan.designReport.dimensioning}</p>}
          {plan.designReport.decisions.slice(0, 6).map((d, i) => (
            <p key={i} className="text-[10px] leading-relaxed text-slate-400">• <span className="text-slate-300">{d.issue}:</span> {d.decision} — <span className="text-slate-500">{d.reason}</span></p>
          ))}
        </Memo>
      )}

      {/* Registro de revisiones del profesional */}
      {revisions.length > 0 && (
        <Memo title={`📝 Revisiones del profesional (${revisions.length})`}>
          {revisions.map((rev, i) => (
            <div key={i} className="rounded-lg bg-white/[0.03] p-2">
              <p className="text-[10px] text-amber-200">R{i + 1} · "{rev.feedback.slice(0, 90)}"</p>
              {rev.changes.map((c, j) => (
                <p key={j} className="text-[10px] leading-relaxed text-slate-300">✏️ {c.change} — <span className="text-slate-500">{c.why}</span></p>
              ))}
            </div>
          ))}
        </Memo>
      )}

      {/* Memo constructor */}
      {constructorMemo && (
        <Memo title="👷 Constructor — materiales y métodos">
          {constructorMemo.materials?.slice(0, 8).map((m, i) => (
            <p key={i} className="text-[10px] leading-relaxed text-slate-300">
              <span className="text-slate-500">{m.element}:</span> {m.suggestion} — <span className="text-slate-500">{m.reason}</span>
            </p>
          ))}
          {constructorMemo.methods?.slice(0, 4).map((m, i) => (
            <p key={`m${i}`} className="text-[10px] leading-relaxed text-slate-400">
              🔧 {m.stage}: {m.suggestion}
            </p>
          ))}
        </Memo>
      )}

      {/* Memo ingeniero civil */}
      {civilMemo && (
        <Memo title="🏗️ Ingeniero Civil — estructura (NSR-10)">
          <p className="text-[10px] font-medium text-slate-200">
            {STRUCTURE_LABELS[civilMemo.system as keyof typeof STRUCTURE_LABELS] ?? civilMemo.system}
            {civilMemo.foundation ? ` · ${civilMemo.foundation}` : ""}
          </p>
          <p className="text-[10px] leading-relaxed text-slate-400">{civilMemo.justification}</p>
          {civilMemo.spanWarnings?.slice(0, 3).map((w, i) => (
            <p key={i} className="text-[10px] text-amber-300/80">⚠ {w}</p>
          ))}
        </Memo>
      )}

      {/* Tabla resumen de espacios */}
      {plan && plan.rooms.length > 0 && (
        <Memo title="📋 Programa de espacios">
          <div className="space-y-0.5">
            {plan.rooms.map((r) => (
              <div key={r.name} className="flex items-baseline justify-between gap-2 text-[10px]">
                <span className="min-w-0 truncate text-slate-300">{r.name}</span>
                <span className="shrink-0 font-mono text-slate-500">
                  {r.width.toFixed(1)}×{r.depth.toFixed(1)} · {roomArea(r).toFixed(1)} m²
                </span>
              </div>
            ))}
          </div>
          <p className="mt-1.5 border-t border-white/[0.06] pt-1.5 text-[10px] font-medium text-slate-300">
            Total: {totalArea(plan).toFixed(1)} m² · {plan.levels} nivel(es)
          </p>
        </Memo>
      )}

      {/* Acabados */}
      {plan?.finishes && plan.finishes.length > 0 && (
        <Memo title="🎨 Acabados por espacio">
          {plan.finishes.map((f, i) => (
            <p key={i} className="text-[10px] leading-relaxed text-slate-300">
              <span className="text-slate-500">{f.room}:</span> {f.floor} · {f.walls}
            </p>
          ))}
        </Memo>
      )}

      {/* Equipos */}
      {equipment.length > 0 && (
        <Memo title="🔌 Equipos sugeridos">
          {equipment.map((e, i) => (
            <p key={i} className="text-[10px] leading-relaxed text-slate-300">
              • {e.item}{e.room ? <span className="text-slate-500"> ({e.room})</span> : null}
            </p>
          ))}
        </Memo>
      )}

      {!gates && !constructorMemo && !civilMemo && (
        <p className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3 text-[11px] leading-relaxed text-slate-500">
          El expediente se construye etapa por etapa: verificaciones, memos de
          expertos, programa y acabados.
        </p>
      )}
    </div>
  );
}

function Memo({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{title}</p>
      <div className="mt-1.5 space-y-1">{children}</div>
    </div>
  );
}

function slugify(s: string): string {
  return s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "plano";
}

// ── LÁMINAS DE IMPRESIÓN (formato OBRAHUB 700×500 · o ISO A1/A2 · monocromo)
// Salida VECTORIAL vía impresión del navegador: Ctrl+P → "Guardar como PDF"
// al tamaño elegido (la @page lo pide). MISMA definición de láminas que el
// DXF (sheetContents), MISMA tabla de impresión CPNAA §4.3 (plotMm), texto
// y achurado a TAMAÑO DE PAPEL (guía §2.5: la anotación responde a la
// escala) y ESCALA DEL CAJETÍN REAL (serie 1:50…1:200 auto-fit).
const PAGE_FORMATS = {
  OBRAHUB: { w: 700, h: 500, label: "OBRAHUB 700×500" },
  PLIEGO: { w: 1000, h: 700, label: "PLIEGO CURADURÍA 1000×700" },
  A1: { w: 841, h: 594, label: "ISO A1 841×594" },
  A2: { w: 594, h: 420, label: "ISO A2 594×420" },
} as const;
type PageFmt = keyof typeof PAGE_FORMATS;

function PrintSheets({ plan, onClose }: { plan: FloorPlan; onClose: () => void }) {
  const [fmt, setFmt] = useState<PageFmt>("PLIEGO");
  const sheets = sheetContents(plan);
  const fecha = new Date().toISOString().slice(0, 10);
  const total = sheets.length;
  const city = plan.site?.city ? plan.site.city.toUpperCase() : "COLOMBIA";
  const { w: PAGE_W, h: PAGE_H } = PAGE_FORMATS[fmt];
  const M = 10, CAJ_W = 68;
  const availW = PAGE_W - 2 * M - CAJ_W - 8; // área de dibujo: IZQUIERDA del cajetín
  const availH = PAGE_H - 2 * M;
  return (
    <div className="fixed inset-0 z-[80] overflow-auto bg-black/70 p-4 print:block print:bg-white print:p-0">
      <style>{`@page { size: ${PAGE_W}mm ${PAGE_H}mm; margin: 0 } .sheet { page-break-after: always } @media print { .no-print { display: none !important } }`}</style>
      <div className="no-print mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold text-white">📄 Láminas {PAGE_FORMATS[fmt].label} mm — usa <b>Imprimir → Guardar como PDF</b> a ese tamaño. La escala del cajetín es la real.</p>
        <div className="flex items-center gap-1.5">
          {(Object.keys(PAGE_FORMATS) as PageFmt[]).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFmt(f)}
              title="La guía §4.1 recomienda los formatos ISO 216; OBRAHUB 700×500 es el formato de oficina"
              className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${fmt === f ? "bg-blue-500/25 text-blue-100 ring-1 ring-blue-400/40" : "text-slate-400 hover:bg-white/[0.06]"}`}>
              {PAGE_FORMATS[f].label}
            </button>
          ))}
          <button type="button" onClick={onClose} className="ml-2 rounded-lg bg-white/10 px-3 py-1.5 text-xs text-white hover:bg-white/20">Cerrar ✕</button>
        </div>
      </div>
      {sheets.map((s, idx) => {
        const b = primsBounds(s.prims);
        const sx = b.maxX - b.minX, sy = b.maxY - b.minY;
        // Escala con TAMAÑOS DE PAPEL FINALES (texto ya clamped ≥2.5 mm):
        // misma decisión que el DXF (fitSheetScale en views.ts).
        const den = fitSheetScale(s.prims, availW, availH);
        const k = 1000 / den; // mm de papel por metro de modelo
        const syv = (y: number) => sy - (y - b.minY);
        const vb = `${b.minX} 0 ${sx} ${sy}`;
        // Grosor de MODELO = mm de papel (tabla CPNAA a 1:den) × den/1000.
        // thin = ×0.72 EXACTO en los tres salidores (PDF/DXF/pantalla);
        // el DXF redondea a centésimas de mm (370) — diferencia ≤0.01 mm.
        const sw = (layer: string, thin = false) => plotMm(PEN_BY_LAYER[layer] ?? "profile", den) * (den / 1000) * (thin ? 0.72 : 1);
        const swAchu = plotMm("achu", den) * (den / 1000);
        // TEXTO a tamaño de papel: nunca por debajo del piso del libro.
        const th = (h: number) => Math.max(h, ANNOT.minTextMm / k);
        // Barra de escala gráfica que SIEMPRE cabe en el cajetín.
        const bar = scaleBarMm(k, 58);
        const barMid = +(bar.segs[0] + bar.segs[1]).toFixed(2);
        const fmtM = (v: number) => (Number.isInteger(v) ? String(v) : String(+v.toFixed(2)));
        const pochéSólido = (p: { l: string; w: number; h: number }) => p.l !== "MUROS" || Math.min(p.w, p.h) * k < HATCH.solidBelowMm;
        return (
          <div key={s.code} className="sheet mx-auto mb-4 bg-white" style={{ width: `${PAGE_W}mm`, height: `${PAGE_H}mm`, position: "relative" }}>
            {/* Marco doble 5/10 mm (formato OBRAHUB) */}
            <div style={{ position: "absolute", inset: "5mm", border: "0.2mm solid #000" }} />
            <div style={{ position: "absolute", inset: "10mm", border: "0.45mm solid #000" }} />
            {/* Contenido a 1:den REAL, centrado SOLO en el área de dibujo
                (a la izquierda del cajetín — jamás lo invade) */}
            <div style={{ position: "absolute", left: `${M + (availW - sx * k) / 2}mm`, top: `${M + (availH - sy * k) / 2}mm`, width: `${sx * k}mm`, height: `${sy * k}mm` }}>
              <svg width="100%" height="100%" viewBox={vb} preserveAspectRatio="none">
                {s.prims.map((p, i) =>
                  p.t === "L" ? <line key={i} x1={p.x1} y1={syv(p.y1)} x2={p.x2} y2={syv(p.y2)} stroke="#000" strokeWidth={sw(p.l, p.thin)} strokeDasharray={p.dash ? dashOf(p.l) : undefined} />
                  : p.t === "H" ? <rect key={i} x={p.x} y={syv(p.y + p.h)} width={p.w} height={p.h} fill="none" stroke="#000" strokeWidth={sw(p.l)} />
                  : p.t === "F" ? (
                    pochéSólido(p) ? (
                      // SÍMBOLO o banda que imprime <1.6 mm → relleno macizo
                      <rect key={i} x={p.x} y={syv(p.y + p.h)} width={p.w} height={p.h} fill="#000" stroke="#000" strokeWidth={sw(p.l)} />
                    ) : (
                      <g key={i}>
                        {/* POCHÉ de muro: rayado a ESPACIADO DE PAPEL constante
                            (guía §2.5) — la MISMA representación del DXF */}
                        <rect x={p.x} y={syv(p.y + p.h)} width={p.w} height={p.h} fill="none" stroke="#000" strokeWidth={sw(p.l)} />
                        {hatch45(p, k).map((h, j) => (
                          <line key={j} x1={h.ax} y1={syv(h.ay)} x2={h.bx} y2={syv(h.by)} stroke="#000" strokeWidth={swAchu} />
                        ))}
                      </g>
                    )
                  )
                  : p.t === "C" ? <circle key={i} cx={p.x} cy={syv(p.y)} r={p.r} fill="none" stroke="#000" strokeWidth={sw(p.l)} />
                  : <text key={i} x={p.x} y={syv(p.y)} fontSize={th(p.h)} fill="#000" fontFamily="monospace">{p.s}</text>
                )}
              </svg>
            </div>
            {/* Cajetín OBRAHUB (papel mm) — escala y fecha REALES + barra que cabe */}
            <div style={{ position: "absolute", right: `${M}mm`, bottom: `${M}mm`, width: `${CAJ_W}mm`, border: "0.4mm solid #000", background: "#fff", fontFamily: "monospace", fontSize: "2.5mm", lineHeight: 1.45, color: "#000", padding: "1.6mm" }}>
              <div style={{ fontSize: "3.8mm", fontWeight: 700, letterSpacing: "0.5mm" }}>OBRAHUB</div>
              <div style={{ fontSize: "2.2mm" }}>CONSTRUCTION OS · CRATERE S.A.S.</div>
              <div style={{ borderTop: "0.2mm solid #000", margin: "1mm 0" }} />
              <div>PROYECTO</div>
              <div>{plan.name.toUpperCase().slice(0, 26)}</div>
              <div>UBICACIÓN: {city.slice(0, 30)}</div>
              {/* Título con wrap por palabras — jamás truncado (review #13) */}
              {(s.title.match(/(\S+\s?){1,26}/g) ?? [s.title]).slice(0, 2).map((ln, i) => (
                <div key={i} style={{ fontWeight: 700 }}>{i === 0 ? `${s.code} — ${ln.trim()}` : ln.trim()}</div>
              ))}
              <div>ESCALA 1:{den} · MM · S.I.</div>
              <div>FECHA {fecha}</div>
              <div>DIBUJÓ: OBRAHUB DISEÑO IA</div>
              <div>REVISÓ: PENDIENTE</div>
              <div>REQUIERE FIRMA ING. MATRICULADO</div>
              <div style={{ fontWeight: 700 }}>LÁMINA {idx + 1}/{total}</div>
              {/* Escala gráfica DENTRO del cajetín: mide con regla */}
              <svg width={`${bar.totalMm}mm`} height="6mm" viewBox={`0 0 ${bar.totalMm} 6`} style={{ marginTop: "1mm", display: "block" }}>
                {(() => {
                  let bx = 0;
                  return bar.segs.map((m, i) => {
                    const w = m * k;
                    const seg = <rect key={i} x={bx} y={1} width={w} height={2.4} fill={i % 2 === 0 ? "#000" : "none"} stroke="#000" strokeWidth="0.18" />;
                    bx += w;
                    return seg;
                  });
                })()}
                <text x="0" y="0.9" dy="-0.1" fontSize="2.2" fontFamily="monospace" fill="#000">{fmtM(0)}</text>
                <text x={bar.segs[0] * k + bar.segs[1] * k} y="0.9" fontSize="2.2" fontFamily="monospace" fill="#000">{fmtM(barMid)}</text>
                <text x={bar.totalMm - 4} y="0.9" fontSize="2.2" fontFamily="monospace" fill="#000">{fmtM(bar.total)} m</text>
              </svg>
            </div>
            {/* Norte (esquina inferior izquierda) */}
            <svg style={{ position: "absolute", left: `${M + 3}mm`, bottom: `${M + 2}mm` }} width="9mm" height="12mm" viewBox="0 0 9 12">
              <polygon points="4.5,0.8 6.4,10.8 4.5,8.2 2.6,10.8" fill="#000" />
              <text x="3.4" y="11.8" fontSize="2.6" fontFamily="monospace" fill="#000">N</text>
            </svg>
          </div>
        );
      })}
    </div>
  );
}

/** Rayado 45° de un rect F (poché) en unidades de MODELO con ESPACIADO DE
 *  PAPEL constante (paso mm/k — idéntico al motor DXF, guía §2.5). */
function hatch45(p: { x: number; y: number; w: number; h: number }, k: number): Array<{ ax: number; ay: number; bx: number; by: number }> {
  const x0 = p.x, y0 = p.y, x1 = p.x + p.w, y1 = p.y + p.h;
  const step = HATCH.spacingMm / k;
  const out: Array<{ ax: number; ay: number; bx: number; by: number }> = [];
  for (let s = -p.h; s < p.w; s += step) {
    const ax = Math.max(x0, x0 + s), ay = Math.min(y1, y0 + s + p.h);
    const bx = Math.min(x1, x0 + s + p.h), by = Math.max(y0, y0 + s);
    if (ax < bx && by < ay) out.push({ ax, ay, bx, by });
  }
  return out;
}

// -- PASAPORTE DE MATERIALES (broche sostenible del ciclo) --------------------
function PassportPanel({ plan }: { plan: FloorPlan }) {
  const v = useMemo(() => valueTakeoff(takeoff(plan)), [plan]);
  const recs = useMemo(() => recommendations(v), [v]);
  const fmtCOP = (n: number) => "$" + Math.round(n).toLocaleString("es-CO");
  return (
    <div className="absolute inset-0 overflow-y-auto bg-[#0a1120] p-4 sm:p-6">
      <div className="mx-auto max-w-3xl">
        <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-emerald-400/80">Material Passport · circularidad BAMB</p>
        <h3 className="mt-1 text-xl font-semibold tracking-tight text-white">Pasaporte de materiales — {plan.name}</h3>
          <button type="button"
            onClick={() => {
              const blob = new Blob([buildEnvironmentalReport(plan)], { type: "text/plain;charset=utf-8" });
              const url = URL.createObjectURL(blob);
              const a2 = document.createElement("a");
              a2.href = url; a2.download = `reporte-ambiental-${plan.name.replace(/\s+/g, "-").toLowerCase()}.txt`; a2.click();
              URL.revokeObjectURL(url);
            }}
            className="float-right rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-[11px] font-semibold text-emerald-200 transition hover:bg-emerald-500/20">
            ⬇️ Reporte ambiental total
          </button>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          {[
            ["💰 Valor de obra", fmtCOP(v.totalCOP), "precios scraped (KB versionada)"],
            ["♱ Huella embebida", (v.co2eTotal / 1000).toFixed(1) + " t CO2e", "factores EPD LATAM"],
            ["🏦 Banco de materiales", fmtCOP(v.reuseCOP), "valor recuperable a fin de vida"],
          ].map(([t, big, sub]) => (
            <div key={t} className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-4">
              <p className="text-[10px] uppercase tracking-wide text-slate-500">{t}</p>
              <p className="mt-1 text-lg font-semibold text-white">{big}</p>
              <p className="mt-0.5 text-[10px] text-slate-500">{sub}</p>
            </div>
          ))}
        </div>
        <div className="mt-5 overflow-hidden rounded-2xl border border-white/[0.07]">
          <table className="w-full text-left text-[11px]">
            <thead className="bg-white/[0.04] text-[9.5px] uppercase tracking-wide text-slate-500">
              <tr><th className="px-3 py-2">Material</th><th className="px-2 py-2">Cant.</th><th className="px-2 py-2">Valor</th><th className="px-2 py-2">CO2e</th><th className="px-3 py-2">Recuperable</th></tr>
            </thead>
            <tbody>
              {v.lines.map((l, i) => (
                <tr key={i} className="border-t border-white/[0.05] text-slate-300" title={l.detail}>
                  <td className="px-3 py-1.5">{l.material}</td>
                  <td className="px-2 py-1.5 font-mono text-slate-400">{l.qty} {l.unit}</td>
                  <td className="px-2 py-1.5 font-mono">{l.totalCOP ? fmtCOP(l.totalCOP) : "—"}</td>
                  <td className="px-2 py-1.5 font-mono text-slate-400">{l.co2eKg ? l.co2eKg.toLocaleString("es-CO") + " kg" : "—"}</td>
                  <td className="px-3 py-1.5 font-mono text-emerald-300/80">{l.reuseValueCOP + l.recycleValueCOP ? fmtCOP(l.reuseValueCOP + l.recycleValueCOP) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-5 rounded-2xl border border-emerald-500/20 bg-emerald-500/[0.05] p-4">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-emerald-300">🧰 Recomendaciones de circularidad (por valor recuperable)</p>
          <ul className="mt-2 space-y-1.5 text-[11px] leading-relaxed text-slate-300">
            {recs.map((r, i) => <li key={i}>{r}</li>)}
          </ul>
        </div>
        <p className="mt-3 text-[9px] text-slate-600">Takeoff determinístico desde el modelo · precios KB versionada · factores EPD genéricos LATAM — para licencia requiere EPD específicos del fabricante.</p>
      </div>
    </div>
  );
}
