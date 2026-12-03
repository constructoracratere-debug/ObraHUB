"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { AssistantMessage } from "@/app/_components/assistant-message";
import { FOLDER_TEMPLATE, folderIcon } from "@/lib/folders";
import type { KBDocument } from "@/lib/documents";
import {
  ACCEPTED_EXTENSIONS,
  fileIcon,
  formatFileSize,
  isExcelFile,
  previewKind,
  type ProjectFile,
} from "@/lib/files";
import { CostosTool } from "@/app/_components/costos-tool";
import { ColombiaMap } from "@/app/_components/colombia-map";
const AmericasMap = dynamic(() => import("@/app/_components/americas-map").then((m) => m.AmericasMap), { ssr: false });
// Code-split the Gantt tool — its bundle (with the chart renderer) only loads
// when the user opens the Seguimiento card. Keeps login/snappy.
// when the user opens the Seguimiento tool — can never break login.
const GanttTool = dynamic(() => import("@/app/_components/gantt-tool").then((m) => m.GanttTool), {
  ssr: false,
  loading: () => (
    <div className="flex items-center justify-center py-16">
      <p className="text-sm text-slate-500">Cargando cronograma…</p>
    </div>  ),
});

// Code-split the IFC viewer — the web-ifc WASM + Three.js bundle is heavy
// (~1.5 MB) and must only load when a user actually opens a .ifc file.
const IfcViewer = dynamic(() => import("@/app/_components/ifc-viewer").then((m) => m.IfcViewer), {
  ssr: false,
  loading: () => (
    <div className="flex h-full items-center justify-center">
      <p className="text-sm text-slate-500">Cargando visor BIM…</p>
    </div>
  ),
});

// Code-split the bitácora tool — loaded when the user opens Bitácora Diaria.
const BitacoraTool = dynamic(() => import("@/app/_components/bitacora-tool").then((m) => m.BitacoraTool), {
  ssr: false,
  loading: () => (
    <div className="flex items-center justify-center py-16">
      <p className="text-sm text-slate-500">Cargando bitácora…</p>
    </div>
  ),
});

// Code-split the control dashboard — S-curve + earned value.
const VisualConsultant = dynamic(() => import("@/app/_components/visual-consultant").then((m) => m.VisualConsultant), {
  ssr: false,
  loading: () => (<div className="flex items-center justify-center py-16"><p className="text-sm text-slate-500">Cargando consultor visual…</p></div>),
});

const NewsTool = dynamic(() => import("@/app/_components/news-tool").then((m) => m.NewsTool), {
  ssr: false,
  loading: () => (<div className="flex items-center justify-center py-16"><p className="text-sm text-slate-500">Cargando noticias…</p></div>),
});

const ControlTool = dynamic(() => import("@/app/_components/control-tool").then((m) => m.ControlTool), {
  ssr: false,
  loading: () => (
    <div className="flex items-center justify-center py-16">
      <p className="text-sm text-slate-500">Cargando control de obra…</p>
    </div>
  ),
});

// Estudio de diseño multi-agente (✏️ Diseño IA) — el motor DXF corre en el
// navegador; solo las etapas LLM van al servidor.
const PassportTool = dynamic(() => import("@/app/_components/passport-tool").then((m) => m.PassportTool), {
  ssr: false,
  loading: () => (<div className="flex items-center justify-center py-16"><p className="text-sm text-slate-500">Cargando pasaporte…</p></div>),
});
const StructuralTool = dynamic(() => import("@/app/_components/structural-tool").then((m) => m.StructuralTool), {
  ssr: false,
  loading: () => (<div className="flex items-center justify-center py-16"><p className="text-sm text-slate-500">Cargando calculista…</p></div>),
});
const MaintenanceTool = dynamic(() => import("@/app/_components/maintenance-tool").then((m) => m.MaintenanceTool), {
  ssr: false,
  loading: () => (<div className="flex items-center justify-center py-16"><p className="text-sm text-slate-500">Cargando manual 7D…</p></div>),
});
const KitTool = dynamic(() => import("@/app/_components/kit-tool").then((m) => m.KitTool), {
  ssr: false,
  loading: () => (<div className="flex items-center justify-center py-16"><p className="text-sm text-slate-500">Cargando kit…</p></div>),
});
const DesignTool = dynamic(() => import("@/app/_components/design-tool").then((m) => m.DesignTool), {
  ssr: false,
  loading: () => (
    <div className="flex items-center justify-center py-16">
      <p className="text-sm text-slate-500">Cargando estudio de diseño…</p>
    </div>
  ),
});

// Code-split the DXF viewer — three.js + dxf-viewer bundle, loaded on demand.
const DxfPreview = dynamic(() => import("@/app/_components/dxf-preview").then((m) => m.DxfPreview), {
  ssr: false,
  loading: () => (
    <div className="flex h-full items-center justify-center">
      <p className="text-sm text-slate-500">Cargando visor de planos…</p>
    </div>
  ),
});

// Code-split the DWG viewer — libredwg WASM (~9.5MB) + dxf-viewer.
const DwgPreview = dynamic(() => import("@/app/_components/dwg-preview").then((m) => m.DwgPreview), {
  ssr: false,
  loading: () => (
    <div className="flex h-full items-center justify-center">
      <p className="text-sm text-slate-500">Cargando visor DWG…</p>
    </div>
  ),
});

// Code-split the Excel viewer — ExcelJS, loaded on demand.
const ExcelPreview = dynamic(() => import("@/app/_components/excel-preview").then((m) => m.ExcelPreview), {
  ssr: false,
  loading: () => (
    <div className="flex h-full items-center justify-center">
      <p className="text-sm text-slate-500">Cargando hoja de cálculo…</p>
    </div>
  ),
});

const ACTIVE_PROJECT_KEY = "obrahub-active-project";
const ACTIVE_FOLDER_KEY = "obrahub-active-folder";
const ACTIVE_TOOL_KEY = "obrahub-active-tool";
const CHAT_HISTORY_KEY = "obrahub-chat-history";

type ToolId = "storage" | "normativa" | "costos" | "seguimiento" | "bitacora" | "control" | "diseno" | "pasaporte" | "kit" | "estructural" | "mantenimiento";

type BimDimGroup = {
  dim: "1D" | "2D" | "3D" | "4D" | "5D" | "6D" | "7D";
  title: string;
  hint: string;
  badge: string;
  tools: ToolId[];
};

const BIM_DIMENSIONS: BimDimGroup[] = [
  { dim: "1D", title: "Plan, Documentos y Normativa", hint: "Sube tus planos/contratos y consulta NSR-10, RETIE y RAS.", badge: "bg-slate-500/20 text-slate-200 ring-slate-400/30", tools: ["storage", "normativa"] },
  { dim: "2D", title: "Diseño Arquitectónico y Estructural", hint: "Diseña con IA (Skill 0.0 Freestyle · Skill 1 Título E · Skill 2 VIS) y calcula estructura.", badge: "bg-blue-500/20 text-blue-200 ring-blue-400/30", tools: ["diseno", "estructural"] },
  { dim: "3D", title: "Modelo BIM IFC y Cantidades", hint: "Centraliza tus 2D e IFC para extraer cantidades exactas y disparar todo el proyecto.", badge: "bg-indigo-500/20 text-indigo-200 ring-indigo-400/30", tools: ["kit"] },
  { dim: "4D", title: "Tiempo y Programación", hint: "Diagrama Gantt profesional con ruta crítica (CPM), hitos y dependencias.", badge: "bg-purple-500/20 text-purple-200 ring-purple-400/30", tools: ["seguimiento"] },
  { dim: "5D", title: "Costos, Compras y Ejecución en Campo", hint: "Presupuestos APU + compras, bitácora diaria con evidencia y control Curva S.", badge: "bg-amber-500/20 text-amber-200 ring-amber-400/30", tools: ["costos", "bitacora", "control"] },
  { dim: "6D", title: "Sostenibilidad, CO₂ y Residuos", hint: "Huella embebida, circularidad de materiales y valor recuperable al desmontaje.", badge: "bg-emerald-500/20 text-emerald-200 ring-emerald-400/30", tools: ["pasaporte"] },
  { dim: "7D", title: "Operación y Mantenimiento (Manual del Edificio)", hint: "Vida útil por material/equipo, cada cuántos años toca mantenimiento y seguimiento post-entrega.", badge: "bg-teal-500/20 text-teal-200 ring-teal-400/30", tools: ["mantenimiento"] },
];

type ToolDef = {
  id: ToolId;
  title: string;
  description: string;
  icon: string;
  available: boolean;
  gradient: string;
};

const TOOLS: ToolDef[] = [
{
    id: "storage",
    title: "Documentos",
    description: "Planos, contratos y modelos BIM (IFC/Revit/DWG) del proyecto.",
    icon: "📁",
    available: true,
    gradient: "from-blue-500/15 to-blue-600/5",
  },
{
    id: "diseno",
    title: "Diseño Arquitectónico asistido por IA",
    description: "Estudio multi-agente: sitio (POT) → arquitecto → constructor + ingeniero → instalaciones → plano DXF por capas.",
    icon: "✏️",
    available: true,
    gradient: "from-indigo-500/15 to-indigo-600/5",
  },
  {
    id: "estructural",
    title: "Diseño Estructural asistido por IA",
    description: "Calculista NSR-10: cargas, combinaciones Título B, peso sísmico y predimensionado — número por número, artículo por artículo.",
    icon: "🏗️",
    available: true,
    gradient: "from-orange-500/15 to-orange-600/5",
  },
{
    id: "normativa",
    title: "Interventor IA",
    description: "Fotos de obra → análisis experto + NSR-10 · preguntas técnicas · notas de voz.",
    icon: "👁️",
    available: true,
    gradient: "from-cyan-500/15 to-cyan-600/5",
  },
{
    id: "kit",
    title: "Kit del Proyecto (IFC totalizado)",
    description: "Selecciona los archivos oficiales — 2D, IFC con cantidades — que alimentarán Costos, Seguimiento, Bitácora, Control y Pasaporte.",
    icon: "📦",
    available: true,
    gradient: "from-amber-500/15 to-amber-600/5",
  },
{
    id: "costos",
    title: "Costos y Presupuestos",
    description: "Genera presupuestos APU con IA y guárdalos en el proyecto.",
    icon: "💰",
    available: true,
    gradient: "from-amber-500/15 to-amber-600/5",
  },
{
    id: "seguimiento",
    title: "Seguimiento de Obra",
    description: "Cronograma Gantt con tareas, dependencias y avance.",
    icon: "📊",
    available: true,
    gradient: "from-purple-500/15 to-purple-600/5",
  },
{
    id: "bitacora",
    title: "Bitácora Diaria",
    description: "Registro diario de obra: clima, personal y avance por tarea.",
    icon: "📔",
    available: true,
    gradient: "from-rose-500/15 to-rose-600/5",
  },
{
    id: "control",
    title: "Control de Obra",
    description: "Curva S, SPI/CPI, alertas e informe de asamblea semanal.",
    icon: "📈",
    available: true,
    gradient: "from-teal-500/15 to-teal-600/5",
  },
{
    id: "pasaporte",
    title: "Pasaporte de Materiales",
    description: "Takeoff ladrillo a ladrillo, CO₂e, banco de materiales, circularidad y desmonte del último diseño.",
    icon: "🌱",
    available: true,
    gradient: "from-emerald-500/15 to-emerald-600/5",
  },
  {
    id: "mantenimiento",
    title: "Manual del Edificio (7D)",
    description: "Vida útil por material/equipo, calendario de mantenimiento post-entrega, alertas y manual imprimible para el cliente.",
    icon: "📘",
    available: true,
    gradient: "from-teal-500/15 to-teal-600/5",
  },
];

type Project = {
  name: string;
  slug: string;
  createdAt: string;
  updatedAt: string;
};

type Folder = {
  id: string;
  name: string;
  slug: string;
  createdAt: string;
  updatedAt: string;
};

const suggestions = [
  "¿Cuál es el recubrimiento mínimo para columnas?",
  "¿Cuántos pisos permite la NSR para bahareque?",
  "¿Qué requisitos tiene una zapata aislada?",
  "¿Cómo clasifica la NSR las edificaciones?",
  "¿Qué requisitos tiene una columna confinada?",
];

const trustBadges = [
  "🧊 BIM 3D · 4D · 5D",
  "💰 APU con IA",
  "📔 Bitácora legal",
  "📈 Curva S y alertas",
  "📊 Informe de asamblea",
  "⚖️ NSR-10 con citas",
];

const features = [
  {
    title: "Consultar normativa oficial",
    description: "NSR-10, RETIE, RAS, NTC y más — respuestas con citas por página.",
    icon: (
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M12 6.042A8.967 8.967 0 006 3.75c-1.052 0-2.062.18-3 .512v14.25A8.987 8.987 0 016 18c2.305 0 4.408.867 6 2.292m6-12.18A8.967 8.967 0 0118 3.75c1.052 0 2.062.18 3 .512v14.25A8.987 8.987 0 0018 18a8.967 8.967 0 00-6 2.292m0-12.18v12.18"
      />
    ),
  },
  {
    title: "Búsqueda inteligente en normativa",
    description: "Encuentra artículos relevantes por palabras clave técnicas en segundos.",
    icon: (
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z"
      />
    ),
  },
  {
    title: "Referencias por página",
    description: "Cada respuesta cita las páginas del documento oficial consultado.",
    icon: (
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M17.593 3.322c1.1.128 1.907 1.077 1.907 2.185V21L12 17.25 4.5 21V5.507c0-1.108.806-2.057 1.907-2.185a48.507 48.507 0 0111.186 0z"
      />
    ),
  },
  {
    title: "Asistente técnico especializado",
    description: "Entrenado para ingeniería, arquitectura y gestión de obra en Colombia.",
    icon: (
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09zM18.259 8.715L18 9.75l-.259-1.035a3.375 3.375 0 00-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 002.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 002.455 2.456L21.75 6l-1.036.259a3.375 3.375 0 00-2.455 2.456z"
      />
    ),
  },
  {
    title: "Respuestas en lenguaje profesional",
    description: "Terminología técnica precisa para informes, diseño y supervisión de obra.",
    icon: (
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z"
      />
    ),
  },
];

function Logo({ className = "", size = "default" }: { className?: string; size?: "default" | "large" }) {
  return (
    <span
      className={`font-semibold tracking-tight text-white ${size === "large" ? "text-xl sm:text-2xl" : "text-base"} ${className}`}
    >
      Obra<span className="text-blue-400">Hub</span>
    </span>
  );
}

function Icon({
  children,
  className = "",
  strokeWidth = 1.5,
}: {
  children: React.ReactNode;
  className?: string;
  strokeWidth?: number;
}) {
  return (
    <svg
      className={className}
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={strokeWidth}
    >
      {children}
    </svg>
  );
}

type Message = {
  role: "user" | "assistant";
  content: string;
  timestamp?: string;
};

type Memory = {
  id: string;
  content: string;
  source: "manual" | "auto";
  createdAt: string;
};

function MemoryPanel({
  memories,
  open,
  onToggle,
  newMemory,
  setNewMemory,
  onAdd,
  onDelete,
  isSaving,
}: {
  memories: Memory[];
  open: boolean;
  onToggle: () => void;
  newMemory: string;
  setNewMemory: (v: string) => void;
  onAdd: () => void;
  onDelete: (id: string) => void;
  isSaving: boolean;
}) {
  return (
    <div className="mt-8 rounded-xl border border-white/[0.06] bg-white/[0.02]">
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full items-center justify-between px-4 py-3 text-left transition hover:bg-white/[0.02]"
      >
        <span className="flex items-center gap-2 text-sm font-medium text-slate-200">
          <svg className="h-4 w-4 text-blue-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09z" />
          </svg>
          Memoria del proyecto
          <span className="rounded-full bg-blue-500/10 px-2 py-0.5 text-[11px] font-medium text-blue-300">
            {memories.length}
          </span>
        </span>
        <Icon
          className={`h-4 w-4 text-slate-500 transition-transform ${open ? "rotate-180" : ""}`}
          strokeWidth={2}
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
        </Icon>
      </button>

      {open && (
        <div className="border-t border-white/[0.06] px-4 py-4">
          <p className="mb-3 text-xs leading-relaxed text-slate-500">
            Notas que el asistente recordará al responder consultas de este proyecto.
            Ej: &ldquo;edificio de 8 pisos, f&apos;c=28 MPa, suelo tipo D&rdquo;.
          </p>

          <div className="mb-3 flex gap-2">
            <input
              type="text"
              value={newMemory}
              onChange={(e) => setNewMemory(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  onAdd();
                }
              }}
              placeholder="Añadir una nota del proyecto…"
              disabled={isSaving}
              className="flex-1 rounded-lg border border-white/[0.08] bg-[#050b14] px-3 py-2 text-base text-slate-200 placeholder:text-slate-600 focus:border-blue-500/40 focus:outline-none disabled:opacity-50 sm:text-sm"
            />
            <button
              type="button"
              onClick={onAdd}
              disabled={!newMemory.trim() || isSaving}
              className="rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white transition hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isSaving ? "…" : "Añadir"}
            </button>
          </div>

          {memories.length === 0 ? (
            <p className="py-2 text-center text-xs text-slate-600">
              Sin notas aún. El asistente usará estas notas para dar mejores respuestas.
            </p>
          ) : (
            <ul className="space-y-1.5">
              {memories.map((m) => (
                <li
                  key={m.id}
                  className="group flex items-start gap-2 rounded-lg border border-white/[0.04] bg-white/[0.02] px-3 py-2"
                >
                  <span className="min-w-0 flex-1 text-sm leading-relaxed text-slate-300">
                    {m.content}
                  </span>
                  <button
                    type="button"
                    onClick={() => onDelete(m.id)}
                    aria-label="Eliminar nota"
                    className="-mr-1 shrink-0 rounded-lg p-2 text-slate-500 transition hover:bg-red-500/10 hover:text-red-400 md:text-slate-600 md:opacity-0 md:transition md:group-hover:opacity-100"
                  >
                    <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M14.74 9l-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 01-2.244 2.077H8.084a2.25 2.25 0 01-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 00-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 013.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 00-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 00-7.5 0" />
                    </svg>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

/** Derives up-to-two uppercase initials from a full name, e.g. "Diego Pineda" -> "DP". */
function initialsFromName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "OH";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function AppShell({ profile }: { profile: { full_name?: string | null; profession_type?: string | null } }) {
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  // Recordar la preferencia "minimizado" del sidebar entre sesiones
  useEffect(() => {
    try {
      if (localStorage.getItem("obrapp-sidebar-collapsed") === "1") setSidebarCollapsed(true);
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem("obrapp-sidebar-collapsed", sidebarCollapsed ? "1" : "0");
    } catch {}
  }, [sidebarCollapsed]);
  const [activeProjectSlug, setActiveProjectSlug] = useState<string | null>(null);

  // Chivato de recursos que fallan al cargar (chunks 404 por caché vieja del
  // service worker, red caída al pedir un módulo…). Antes estos fallos eran
  // SILENCIOSOS: la herramienta no abría y no se veía nada. Ahora el usuario
  // ve la causa y la cura (recarga dura).
  const [resourceError, setResourceError] = useState<string | null>(null);
  useEffect(() => {
    const isResourceFailure = (msg: string) =>
      /Loading chunk|dynamically imported module|Importing a module script failed|Failed to fetch|error loading dynamically/i.test(msg);
    const onError = (e: ErrorEvent) => {
      const msg = e?.message ?? "";
      if (isResourceFailure(msg)) setResourceError(msg);
    };
    const onRejection = (e: PromiseRejectionEvent) => {
      const msg = String((e as PromiseRejectionEvent)?.reason?.message ?? e?.reason ?? "");
      if (isResourceFailure(msg)) setResourceError(msg);
    };
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);

  // Portfolio health cards (Home dashboard).
  const [portfolio, setPortfolio] = useState<Array<{
    slug: string; name: string; progress: number; spi: number | null;
    alerts: number; critical: number; totalBudget: number | null;
    tasksTotal: number; nextMilestone: { name: string; date: string } | null;
    daysSinceBitacora: number | null; city: string | null;
  }>>([]);
  const [continuePoint, setContinuePoint] = useState<{ slug: string; tool: ToolId; label: string } | null>(null);
  const [bellOpen, setBellOpen] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);

  /** Seeds a full demo project (tasks + budget + links + 3 días de bitácora)
   *  using the existing APIs — the 30-second onboarding "wow". */
  async function seedDemoProject() {
    if (demoBusy) return;
    setDemoBusy(true);
    try {
      const pr = await fetch("/api/projects", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "Demo — Edificio Los Alisos" }) });
      const slug = (await pr.json()).project?.slug;
      if (!slug) throw new Error();
      const taskDefs: Array<[string, string, string, number]> = [
        ["Preliminares y localización", "2026-08-01", "2026-08-08", 100],
        ["Excavación y movimiento de tierras", "2026-08-08", "2026-08-18", 62],
        ["Zapatas y cimentación", "2026-08-15", "2026-09-05", 18],
        ["Estructura en concreto P1", "2026-09-01", "2026-10-15", 0],
        ["Mampostería y acabados", "2026-10-01", "2026-12-10", 0],
      ];
      const tr = await fetch(`/api/projects/${slug}/tasks`, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tasks: taskDefs.map(([name, startDate, endDate, progress]) => ({ name, startDate, endDate, progress: Number(progress) })) }) });
      const tasks = (await tr.json()).tasks ?? [];
      const budget = { titulo: "Demo — Presupuesto Obra Gris", capitulos: [
        { nombre: "1. Preliminares", items: [ { codigo: "1.1", descripcion: "Localización y replanteo", unidad: "m2", cantidad: 420, materiales: [], manoObra: [], equipos: [], costoDirecto: 2100, aiu: { administracion: 13, imprevistos: 3, utilidad: 6 }, precioUnitarioTotal: 2562, subtotal: 1076040 } ] },
        { nombre: "2. Cimentación", items: [
          { codigo: "2.1", descripcion: "Excavación zanjas a máquina", unidad: "m3", cantidad: 380, materiales: [], manoObra: [], equipos: [], costoDirecto: 14500, aiu: { administracion: 13, imprevistos: 3, utilidad: 6 }, precioUnitarioTotal: 17690, subtotal: 6722200 },
          { codigo: "2.2", descripcion: "Concreto 3000 psi zapatas", unidad: "m3", cantidad: 95, materiales: [], manoObra: [], equipos: [], costoDirecto: 410000, aiu: { administracion: 13, imprevistos: 3, utilidad: 6 }, precioUnitarioTotal: 500200, subtotal: 47519000 } ] },
        { nombre: "3. Estructura", items: [ { codigo: "3.1", descripcion: "Columnas y vigas 3000 psi", unidad: "m3", cantidad: 110, materiales: [], manoObra: [], equipos: [], costoDirecto: 430000, aiu: { administracion: 13, imprevistos: 3, utilidad: 6 }, precioUnitarioTotal: 524600, subtotal: 57706000 } ] } ],
        resumen: { costosDirectos: 113017240, aiuTotal: 22, valorAIU: 24863793, subtotalConAIU: 137881033, iva: 19, valorIVA: 26197396, total: 164078429 } };
      const br = await fetch(`/api/projects/${slug}/budgets`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ budget, source: "manual" }) });
      const budgetId = (await br.json()).id;
      // link items → tasks
      const cr = await fetch(`/api/projects/${slug}/control`);
      const items = (await cr.json()).items ?? [];
      const linkPairs = [[0, 0], [1, 1], [2, 2], [3, 3]];
      for (const [ii, ti] of linkPairs) {
        if (items[ii] && tasks[ti]) {
          await fetch(`/api/projects/${slug}/budgets`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ itemId: items[ii].id, taskId: tasks[ti].id }) });
        }
      }
      // 3 días de bitácora
      const days: Array<[string, string, number, number, number[][]]> = [["2026-08-12", "soleado", 0, 12, [[1, 40]]], ["2026-08-13", "nublado", 1, 11, [[1, 52], [2, 5]]], ["2026-08-14", "lluvia", 4, 8, [[1, 62], [2, 18]]]];
      for (const [entryDate, weather, rainHours, workersTotal, prog] of days) {
        await fetch(`/api/projects/${slug}/bitacora`, { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ entryDate, weather, rainHours: Number(rainHours), workersTotal: Number(workersTotal), workersDetail: { Oficial: Math.ceil(Number(workersTotal) / 3), Ayudante: Number(workersTotal) - Math.ceil(Number(workersTotal) / 3) }, equipment: { Retroexcavadora: 1 }, observations: "Jornada de obra — proyecto demo", incidents: "", delays: Number(rainHours) > 2 ? "Lluvia fuerte en la tarde" : "", taskProgress: (prog as number[][]).map(([ti, progress]) => ({ taskId: tasks[ti].id, progress: Number(progress) })) }) });
      }
      void budgetId;
      openProject(slug);
      setActiveTool(null);
      await fetch("/api/portfolio").then(() => window.location.reload());
    } catch {
      setError("No se pudo crear el demo — inténtalo de nuevo");
    } finally { setDemoBusy(false); }
  }
  const alertProjects = portfolio.filter((c) => c.alerts > 0).sort((a, b) => b.critical - a.critical);
  const totalCritical = portfolio.reduce((n, c) => n + c.critical, 0);

  useEffect(() => {
    const raw = localStorage.getItem("obrapp-continue");
    if (!raw || !raw.includes("|")) return;
    const [slug, tool] = raw.split("|") as [string, ToolId];
    const label = TOOLS.find((t) => t.id === tool)?.title ?? tool;
    setContinuePoint({ slug, tool, label });
  }, [portfolio.length]); // refresh when projects load

  const [portfolioSummary, setPortfolioSummary] = useState<{
    projects: number; avgSpi: number | null; critical: number; alerts: number; bacTotal: number; stale: number;
  } | null>(null);

  // Homepage health cards, summary strip and map pins all come from
  // /api/portfolio. Reusable so the UI reflects deletions immediately —
  // antes solo se refrescaba al entrar/salir de un proyecto y el homepage
  // quedaba mostrando proyectos ya borrados.
  const loadPortfolio = useCallback(async () => {
    try {
      const r = await fetch("/api/portfolio");
      if (!r.ok) return;
      const d = await r.json();
      setPortfolio(d.cards ?? []);
      setPortfolioSummary(d.summary ?? null);
    } catch { /* decorative */ }
  }, []);

  useEffect(() => {
    void loadPortfolio();
  }, [activeProjectSlug, loadPortfolio]); // refresh when returning from a project

  const [projects, setProjects] = useState<Project[]>([]);
  const [isLoadingProjects, setIsLoadingProjects] = useState(true);
  const [showCreateProject, setShowCreateProject] = useState(false);
  const [newProjectName, setNewProjectName] = useState("");
  const [newProjectCity, setNewProjectCity] = useState("");
  const [isCreatingProject, setIsCreatingProject] = useState(false);
  const [selectedTemplateFolders, setSelectedTemplateFolders] = useState<string[]>([
    ...FOLDER_TEMPLATE,
  ]);
  const [projectToDelete, setProjectToDelete] = useState<Project | null>(null);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [isDeletingProject, setIsDeletingProject] = useState(false);
  const [projectError, setProjectError] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [isLoadingConversations, setIsLoadingConversations] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // 🧠 Multi-LLM: qué modelo respondió la última consulta (y en cuánto).
  const [lastProvider, setLastProvider] = useState<string | null>(null);
  const [chatHistory, setChatHistory] = useState<Array<{ question: string; answer: string; timestamp: string }>>([]);
  const [showHistoryPanel, setShowHistoryPanel] = useState(false);
  const [pendingStart, setPendingStart] = useState<{ skill?: "0" | "1" | "2"; tool: ToolId } | null>(null);
  const mainScrollRef = useRef<HTMLDivElement>(null);
  const [memories, setMemories] = useState<Memory[]>([]);
  const [showMemory, setShowMemory] = useState(false);
  const [newMemory, setNewMemory] = useState("");
  const [isSavingMemory, setIsSavingMemory] = useState(false);
  const [folders, setFolders] = useState<Folder[]>([]); // root folders (for sidebar/launcher)
  const [subfolders, setSubfolders] = useState<Folder[]>([]); // children of active folder
  const [folderPath, setFolderPath] = useState<Folder[]>([]); // breadcrumb chain
  const [activeFolderId, setActiveFolderId] = useState<string | null>(null);
  const [activeFolderSlug, setActiveFolderSlug] = useState<string | null>(null);
  const [activeTool, setActiveTool] = useState<ToolId | null>(null);
  const [isLoadingFolders, setIsLoadingFolders] = useState(false);
  const [files, setFiles] = useState<ProjectFile[]>([]);
  // Project members (collaboration)
  const [members, setMembers] = useState<Array<{ userId: string; email: string; role: string }>>([]);
  const [memberEmail, setMemberEmail] = useState("");
  const [memberRole, setMemberRole] = useState("editor");
  const [memberBusy, setMemberBusy] = useState(false);
  const [memberError, setMemberError] = useState<string | null>(null);

  async function loadMembers(slug: string) {
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(slug)}/members`);
      const data = await res.json();
      setMembers(res.ok ? (data.members ?? []) : []);
    } catch { setMembers([]); }
  }

  async function handleInviteMember() {
    if (!activeProjectSlug || !memberEmail.trim() || memberBusy) return;
    setMemberBusy(true); setMemberError(null);
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(activeProjectSlug)}/members`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: memberEmail.trim(), role: memberRole }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Error al invitar");
      setMemberEmail("");
      await loadMembers(activeProjectSlug);
    } catch (err) {
      setMemberError(err instanceof Error ? err.message : "Error al invitar");
    } finally { setMemberBusy(false); }
  }

  async function handleRemoveMember(userId: string) {
    if (!activeProjectSlug) return;
    try {
      await fetch(`/api/projects/${encodeURIComponent(activeProjectSlug)}/members?userId=${userId}`, { method: "DELETE" });
      setMembers((m) => m.filter((x) => x.userId !== userId));
    } catch { /* ignore */ }
  }

  useEffect(() => {
    if (activeProjectSlug) void loadMembers(activeProjectSlug);
  }, [activeProjectSlug]);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<string | null>(null);
  const [previewFile, setPreviewFile] = useState<ProjectFile | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const [fileInputKey, setFileInputKey] = useState(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Shared state for passing prompts from the IFC viewer to Costos/Seguimiento.
  // When the user clicks "Generar Presupuesto" inside the IFC viewer, we close
  // the preview modal, set this prompt, and switch to the costos tool.
  const [pendingBudgetPrompt, setPendingBudgetPrompt] = useState<string | null>(null);
  const [pendingScheduleContext, setPendingScheduleContext] = useState<string | null>(null);

  // IFC 4D highlight: when the Gantt asks to "view linked elements in model",
  // we open the IFC file and pass these GlobalIds to highlight after load.
  const [ifcHighlightIds, setIfcHighlightIds] = useState<string[]>([]);
  const [showCreateFolder, setShowCreateFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [isCreatingFolder, setIsCreatingFolder] = useState(false);
  const [folderError, setFolderError] = useState<string | null>(null);
  const [documents, setDocuments] = useState<KBDocument[]>([]);
  const [selectedDocumentIds, setSelectedDocumentIds] = useState<string[]>([]);
  const [showDocuments, setShowDocuments] = useState(false);
  const [selectorCountry, setSelectorCountry] = useState<"colombia" | "mexico">("colombia");
  const docsRef = useRef<HTMLDivElement>(null);
  const hasRestoredProject = useRef(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Auto-grow the chat textarea as the user types (up to max-h-36).
  function autoGrowTextarea() {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 144)}px`; // 144px = max-h-36
  }

  // Reset height when input is cleared (e.g., after sending).
  useEffect(() => {
    if (input === "" && textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
  }, [input]);

  // Load the global KB documents once on mount.
  useEffect(() => {
    async function loadDocuments() {
      try {
        const res = await fetch("/api/documents");
        const data = await res.json();
        if (res.ok) setDocuments(data.documents ?? []);
      } catch {
        // keep empty state
      }
    }
    void loadDocuments();
  }, []);

  // Close the documents popover when clicking outside it.
  useEffect(() => {
    if (!showDocuments) return;
    function onClick(e: MouseEvent) {
      if (docsRef.current && !docsRef.current.contains(e.target as Node)) {
        setShowDocuments(false);
      }
    }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [showDocuments]);

  // Close the mobile drawer on Escape.
  useEffect(() => {
    if (!sidebarOpen) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setSidebarOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sidebarOpen]);

  const displayName = profile.full_name?.trim() || "Profesional";
  const initials = initialsFromName(displayName);

  const activeProject = projects.find((project) => project.slug === activeProjectSlug);
  const activeFolder = folderPath.length > 0 ? folderPath[folderPath.length - 1] : null;
  const showHero = messages.length === 0 && !activeProjectSlug;
  useEffect(() => {
    if (showHero) mainScrollRef.current?.scrollTo({ top: 0 });
  }, [showHero]);
  const selectorDocs = documents.filter((d) => d.country === selectorCountry);

  // Scope label for the normativa UI — reflects what the user actually
  // selected (or the whole library) instead of a hardcoded "NSR-10".
  const activeScopeLabel =
    selectedDocumentIds.length === 0
      ? "biblioteca completa"
      : documents.filter((d) => selectedDocumentIds.includes(d.id)).length > 2
        ? `${selectedDocumentIds.length} normas seleccionadas`
        : documents
            .filter((d) => selectedDocumentIds.includes(d.id))
            .map((d) => d.title.split(" - ")[0].split("(")[0].trim())
            .join(" · ") || "biblioteca completa";

  // Tool Launcher: a project is selected but no tool is active yet.
  const showToolLauncher =
    !!activeProjectSlug && !activeTool && !activeFolderSlug && !isLoadingConversations;

  // Storage tool (folder grid): the old folder dashboard, now nested under the tool.
  const showFolderDashboard =
    !!activeProjectSlug &&
    activeTool === "storage" &&
    !activeFolderId &&
    !isLoadingConversations;

  // The chat composer lives on EVERY conversation surface: hero, normativa
  // tool, folder chat, and crucially the main chat AFTER the first answer —
  // antes el composer se desmontaba tras la 1ª respuesta (showHero pasaba a
  // false) y el usuario no podía seguir preguntando. Se oculta solo cuando
  // una herramienta de pantalla completa reemplaza al chat.
  const fullScreenTool =
    activeTool === "costos" ||
    activeTool === "seguimiento" ||
    activeTool === "bitacora" ||
    activeTool === "control" ||
    activeTool === "diseno" ||
    activeTool === "pasaporte" ||
    activeTool === "kit" ||
    activeTool === "estructural" ||
    activeTool === "mantenimiento";
  const showComposer =
    !fullScreenTool &&
    (showHero || activeTool === "normativa" || messages.length > 0 || !!activeFolderId);
  // Legacy project landing view is replaced by the folder dashboard.

  useEffect(() => {
    async function loadProjects() {
      try {
        const res = await fetch("/api/projects");
        const data = await res.json();
        if (!res.ok) {
          throw new Error(
            typeof data.error === "string" ? data.error : "Error al cargar proyectos",
          );
        }
        setProjects(data.projects ?? []);
      } catch (err) {
        setProjectError(
          err instanceof Error ? err.message : "Error al cargar proyectos",
        );
      } finally {
        setIsLoadingProjects(false);
      }
    }

    loadProjects();
  }, []);

  useEffect(() => {
    if (isLoadingProjects || hasRestoredProject.current) return;

    // Always start at the home/dashboard page on a fresh app open.
    // Navigation state (project, tool, folder) is tracked via localStorage
    // during a session but NOT restored on next launch — the user sees
    // the project list every time they open ObraHub.
    localStorage.removeItem(ACTIVE_PROJECT_KEY);
    localStorage.removeItem(ACTIVE_FOLDER_KEY);
    localStorage.removeItem(ACTIVE_TOOL_KEY);
    hasRestoredProject.current = true;
  }, [isLoadingProjects, projects]);

  // Load chat history from localStorage on mount
  useEffect(() => {
    try {
      const stored = localStorage.getItem(CHAT_HISTORY_KEY);
      if (stored) {
        const parsed = JSON.parse(stored) as Array<{ question: string; answer: string; timestamp: string }>;
        setChatHistory(parsed);
        // Auto-open the panel if there's existing history
        // Mantener Historial colapsado por defecto para dar aire al Centro de Control.
      }
    } catch {
      // non-critical
    }
  }, []);

  async function loadProjectConversations(slug: string) {
    setIsLoadingConversations(true);
    setError(null);

    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(slug)}/conversations`);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(
          typeof data.error === "string" ? data.error : "Error al cargar conversaciones",
        );
      }
      setMessages(data.messages ?? []);
    } catch (err) {
      setMessages([]);
      setError(
        err instanceof Error ? err.message : "Error al cargar conversaciones",
      );
    } finally {
      setIsLoadingConversations(false);
    }
  }

  async function persistMessage(
    slug: string,
    role: "user" | "assistant",
    content: string,
  ) {
    const res = await fetch(`/api/projects/${encodeURIComponent(slug)}/conversations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role, content }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(
        typeof data.error === "string" ? data.error : "Error al guardar el mensaje",
      );
    }
    return data.message as Message;
  }

  async function handleCreateProject() {
    const name = newProjectName.trim();
    if (!name || isCreatingProject) return;

    setIsCreatingProject(true);
    setProjectError(null);

    try {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ city: newProjectCity.trim() || undefined,
          name,
          templateFolders: selectedTemplateFolders,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(
          typeof data.error === "string" ? data.error : "Error al crear el proyecto",
        );
      }

      const project = data.project as Project;
      setProjects((prev) => [project, ...prev]);
      setNewProjectName("");
      setNewProjectCity("");
      setSelectedTemplateFolders([...FOLDER_TEMPLATE]);
      setShowCreateProject(false);
      openProject(project.slug);
      if (pendingStart) {
        if (pendingStart.skill) {
          try { localStorage.setItem(`obrahub-skill-${project.slug}`, pendingStart.skill); } catch { /* ignore */ }
        }
        openTool(pendingStart.tool);
        setPendingStart(null);
      }
    } catch (err) {
      setProjectError(
        err instanceof Error ? err.message : "Error al crear el proyecto",
      );
    } finally {
      setIsCreatingProject(false);
    }
  }

  async function handleDeleteProject() {
    const project = projectToDelete;
    if (!project || isDeletingProject) return;

    setIsDeletingProject(true);
    try {
      const res = await fetch(`/api/projects?slug=${encodeURIComponent(project.slug)}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(typeof data.error === "string" ? data.error : "Error al eliminar");
      }
      setProjects((prev) => prev.filter((p) => p.slug !== project.slug));
      // El homepage (tarjetas de salud, contadores y mapa) debe reflejar el borrado
      // al instante, sin recargar la página.
      void loadPortfolio();
      // If the deleted project was active, go back to the hero view.
      if (activeProjectSlug === project.slug) {
        startNewChat();
      }
      setProjectToDelete(null);
      setDeleteConfirmText("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al eliminar el proyecto");
    } finally {
      setIsDeletingProject(false);
    }
  }

  function openProject(slug: string) {
    setActiveProjectSlug(slug);
    localStorage.setItem(ACTIVE_PROJECT_KEY, slug);
    localStorage.removeItem(ACTIVE_FOLDER_KEY);
    localStorage.removeItem(ACTIVE_TOOL_KEY);
    setActiveFolderSlug(null);
    setActiveTool(null);
    setMessages([]);
    setError(null);
    setSidebarOpen(false);
    setMemories([]);
    setShowMemory(false);
    // Folders are auto-loaded by the useEffect that watches activeProjectSlug.
  }

  // Open a tool within the active project.
  function openTool(tool: ToolId) {
    setActiveTool(tool);
    localStorage.setItem(ACTIVE_TOOL_KEY, tool);
    if (activeProjectSlug) localStorage.setItem("obrapp-continue", `${activeProjectSlug}|${tool}`);
    setActiveFolderSlug(null);
    localStorage.removeItem(ACTIVE_FOLDER_KEY);
    setMessages([]);
    setError(null);
    setMemories([]);
    setShowMemory(false);
    setSidebarOpen(false);

    // Normativa tool: load project-level memory (no folder).
    if (tool === "normativa" && activeProjectSlug) {
      void loadProjectMemories(activeProjectSlug);
    }
  }

  // Return from a tool view to the launcher.
  function backToLauncher() {
    setActiveTool(null);
    localStorage.removeItem(ACTIVE_TOOL_KEY);
    setActiveFolderSlug(null);
    localStorage.removeItem(ACTIVE_FOLDER_KEY);
    setMessages([]);
    setMemories([]);
    setShowMemory(false);
    setError(null);
  }

  async function loadProjectFolders(slug: string) {
    setIsLoadingFolders(true);
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(slug)}/folders`);
      const data = await res.json();
      if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Error");
      setFolders(data.folders ?? []);
    } catch {
      setFolders([]);
    } finally {
      setIsLoadingFolders(false);
    }
  }

  // Auto-reload root folders whenever the active project changes.
  // This ensures folders are always visible even after navigation or
  // state resets — the previous bug where folders "disappeared" was
  // because no effect observed activeProjectSlug.
  useEffect(() => {
    if (!activeProjectSlug) {
      setFolders([]);
      return;
    }
    void loadProjectFolders(activeProjectSlug);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeProjectSlug]);

  // Create a folder — inside the active folder (if any), or at project root.
  async function handleCreateFolder(name: string) {
    const slug = activeProjectSlug;
    if (!slug || isCreatingFolder) return;

    const parentId = activeFolderId; // null = root, id = nested

    setIsCreatingFolder(true);
    setFolderError(null);
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(slug)}/folders`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, parentId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Error");
      // Add to whichever list is currently displayed.
      if (activeFolderId) {
        setSubfolders((prev) => [data.folder, ...prev]);
      } else {
        setFolders((prev) => [data.folder, ...prev]);
      }
      setNewFolderName("");
      setShowCreateFolder(false);
    } catch (err) {
      setFolderError(err instanceof Error ? err.message : "Error al crear la carpeta");
    } finally {
      setIsCreatingFolder(false);
    }
  }

  // Delete a folder by ID — works at any nesting level.
  async function handleDeleteFolderById(folderId: string) {
    const slug = activeProjectSlug;
    if (!slug) return;
    // Optimistically remove from whichever list it's in.
    setSubfolders((prev) => prev.filter((f) => f.id !== folderId));
    setFolders((prev) => prev.filter((f) => f.id !== folderId));
    try {
      await fetch(`/api/projects/${encodeURIComponent(slug)}/folders?id=${folderId}`, {
        method: "DELETE",
      });
    } catch {
      if (activeFolderId) void loadSubfolders(activeFolderId);
      else if (slug) void loadProjectFolders(slug);
    }
  }

  // Open a folder by ID — loads its subfolders + files + breadcrumb path.
  function openFolderById(folderId: string) {
    setActiveFolderId(folderId);
    localStorage.setItem(ACTIVE_FOLDER_KEY, folderId);
    setActiveFolderSlug(null); // slug no longer used for storage nav
    setMessages([]);
    setError(null);
    setSidebarOpen(false);
    setMemories([]);
    setShowMemory(false);
    setFiles([]);
    setSubfolders([]);
    setUploadError(null);
    void loadFolderContents(folderId);
  }

  // Load subfolders + files + path for a folder.
  async function loadFolderContents(folderId: string) {
    if (!activeProjectSlug) return;
    const slug = activeProjectSlug;
    setIsLoadingFolders(true);
    try {
      const [subsRes, filesRes, pathRes] = await Promise.all([
        fetch(`/api/projects/${encodeURIComponent(slug)}/folders?parentId=${folderId}`),
        fetch(`/api/folders/${folderId}/files`),
        fetch(`/api/projects/${encodeURIComponent(slug)}/folders/${folderId}/path`),
      ]);
      const subsData = await subsRes.json();
      const filesData = await filesRes.json();
      const pathData = await pathRes.json();
      setSubfolders(subsRes.ok ? (subsData.folders ?? []) : []);
      setFiles(filesRes.ok ? (filesData.files ?? []) : []);
      setFolderPath(pathRes.ok ? (pathData.path ?? []) : []);
    } catch {
      setSubfolders([]);
      setFiles([]);
      setFolderPath([]);
    } finally {
      setIsLoadingFolders(false);
    }
  }

  async function loadSubfolders(folderId: string) {
    if (!activeProjectSlug) return;
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(activeProjectSlug)}/folders?parentId=${folderId}`);
      const data = await res.json();
      setSubfolders(res.ok ? (data.folders ?? []) : []);
    } catch {
      setSubfolders([]);
    }
  }

  // Upload files to the active folder (by folderId).
  // ZIP project import: recreates the client's existing folder tree.
  const zipInputRef = useRef<HTMLInputElement>(null);

  async function handleImportZip(zipFile: File) {
    if (!activeProjectSlug || isUploading) return;
    setIsUploading(true);
    setUploadError(null);
    try {
      const JSZip = (await import("jszip")).default;
      setUploadProgress("Leyendo ZIP…");
      const zip = await JSZip.loadAsync(zipFile);
      const entries = Object.values(zip.files).filter(
        (e) => !e.dir && !e.name.split("/").some((seg) => seg.startsWith("__MACOSX") || seg.startsWith(".")),
      );
      if (entries.length === 0) throw new Error("El ZIP no contiene archivos");

      const supabase = createClient();
      const pathCache = new Map<string, string>();
      const ensureFolder = async (dirPath: string): Promise<string> => {
        const key = dirPath || "/";
        const cached = pathCache.get(key);
        if (cached) return cached;
        const res = await fetch(`/api/projects/${encodeURIComponent(activeProjectSlug)}/folders/ensure`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ path: dirPath }),
        });
        const data = await res.json();
        if (!res.ok || !data.folderId) {
          throw new Error(typeof data.error === "string" ? data.error : "Error al crear carpetas");
        }
        pathCache.set(key, data.folderId);
        return data.folderId as string;
      };

      let done = 0;
      const failures: string[] = [];
      for (const entry of entries) {
        done++;
        const idx = entry.name.lastIndexOf("/");
        const dir = idx > 0 ? entry.name.slice(0, idx) : "";
        const name = idx > 0 ? entry.name.slice(idx + 1) : entry.name;
        try {
          setUploadProgress(`Importando ${done}/${entries.length}: ${name}`);
          const folderId = await ensureFolder(dir);
          const blob = await entry.async("blob");
          const file = new File([blob], name, { type: blob.type || "application/octet-stream" });
          if (file.size <= 4 * 1024 * 1024) {
            const form = new FormData();
            form.append("files", file);
            const res = await fetch(`/api/folders/${folderId}/files`, { method: "POST", body: form });
            if (!res.ok) throw new Error("subida falló");
          } else {
            const ticketRes = await fetch(`/api/folders/${folderId}/files/prepare?name=${encodeURIComponent(name)}`);
            const ticket = await ticketRes.json();
            if (!ticketRes.ok || !ticket.storagePath) throw new Error("prepare falló");
            const { uploadFileResumable } = await import("@/lib/storage-upload");
            await uploadFileResumable(supabase, { file, storagePath: ticket.storagePath });
            await fetch(`/api/folders/${folderId}/files/register`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ name, storagePath: ticket.storagePath, mimeType: file.type || null, sizeBytes: file.size }),
            });
          }
        } catch {
          failures.push(name);
        }
      }
      if (activeFolderId) await loadFolderContents(activeFolderId);
      else await loadProjectFolders(activeProjectSlug);
      if (failures.length > 0) {
        setUploadError(`Importados ${entries.length - failures.length}/${entries.length}. Fallaron: ${failures.slice(0, 3).join(", ")}${failures.length > 3 ? "…" : ""}`);
      }
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Error al importar el ZIP");
    } finally {
      setIsUploading(false);
      setUploadProgress(null);
      if (zipInputRef.current) zipInputRef.current.value = "";
    }
  }

  async function handleUploadFiles(selectedFiles: FileList | File[]) {
    const fid = activeFolderId;
    if (!fid || isUploading) return;

    const list = Array.from(selectedFiles);
    if (list.length === 0) return;

    setIsUploading(true);
    setUploadError(null);
    setUploadProgress(null);

    try {
      // Vercel serverless bodies are capped at ~4.5MB, so anything bigger
      // must go straight from the browser to Supabase via TUS resumable
      // upload (chunked, retryable, multi-GB capable). Small files keep
      // using the regular multipart route.
      const TUS_THRESHOLD = 4 * 1024 * 1024; // 4 MB
      const bigFiles = list.filter((f) => f.size > TUS_THRESHOLD);
      const smallFiles = list.filter((f) => f.size <= TUS_THRESHOLD);

      if (smallFiles.length > 0) {
        const form = new FormData();
        for (const f of smallFiles) form.append("files", f);
        const res = await fetch(`/api/folders/${fid}/files`, { method: "POST", body: form });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(typeof data.error === "string" ? data.error : "Error al subir");
        }
      }

      if (bigFiles.length > 0) {
        const supabase = createClient();
        for (const file of bigFiles) {
          // Phase 1 — get the storage path ticket from our API.
          setUploadProgress(`Preparando "${file.name}"…`);
          let storagePath = "";
          try {
            const ticketRes = await fetch(
              `/api/folders/${fid}/files/prepare?name=${encodeURIComponent(file.name)}`,
            );
            const ticket = await ticketRes.json();
            if (!ticketRes.ok || !ticket.storagePath) {
              throw new Error(typeof ticket.error === "string" ? ticket.error : "Error al preparar la subida");
            }
            storagePath = ticket.storagePath;
          } catch (err) {
            throw new Error(
              `"${file.name}": no se pudo preparar la subida (${err instanceof Error ? err.message : "error"})`,
            );
          }

          // Phase 2 — TUS resumable upload, browser → Supabase directly.
          const { uploadFileResumable } = await import("@/lib/storage-upload");
          try {
            await uploadFileResumable(supabase, {
              file,
              storagePath,
              onProgress: (p) => {
                setUploadProgress(`Subiendo "${file.name}"… ${Math.round(p * 100)}%`);
              },
            });
          } catch (err) {
            throw new Error(
              `"${file.name}": ${err instanceof Error ? err.message : "falló la subida del archivo"}`,
            );
          }

          // Phase 3 — index the uploaded object in the files table.
          try {
            const regRes = await fetch(`/api/folders/${fid}/files/register`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                name: file.name,
                storagePath,
                mimeType: file.type || null,
                sizeBytes: file.size,
              }),
            });
            const reg = await regRes.json();
            if (!regRes.ok) {
              throw new Error(typeof reg.error === "string" ? reg.error : "error desconocido");
            }
          } catch (err) {
            throw new Error(
              `"${file.name}" se subió pero no se pudo registrar (${err instanceof Error ? err.message : "error"})`,
            );
          }
        }
      }

      await loadFolderContents(fid);
      setFileInputKey((k) => k + 1);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Error al subir archivos");
    } finally {
      setIsUploading(false);
      setUploadProgress(null);
    }
  }

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  useEffect(() => {
    if (!confirmDeleteId) return;
    const t = setTimeout(() => setConfirmDeleteId(null), 3500);
    return () => clearTimeout(t);
  }, [confirmDeleteId]);

  /** Doble clic de confirmación: el 1er clic arma '¿Borrar?', el 2º ejecuta. */
  function requestDeleteFile(fileId: string) {
    if (confirmDeleteId !== fileId) {
      setConfirmDeleteId(fileId);
      return;
    }
    setConfirmDeleteId(null);
    void handleDeleteFile(fileId);
  }

  async function handleDeleteFile(fileId: string) {
    const fid = activeFolderId;
    if (!fid) return;
    setFiles((prev) => prev.filter((f) => f.id !== fileId));
    try {
      await fetch(`/api/folders/${fid}/files?id=${fileId}`, { method: "DELETE" });
    } catch {
      void loadFolderContents(fid);
    }
  }

  function handleDownloadFile(fileId: string) {
    const fid = activeFolderId;
    if (!fid) return;
    window.open(`/api/folders/${fid}/files/download?id=${fileId}`, "_blank");
  }

  // Open the preview modal for a file.
  async function handlePreviewFile(file: ProjectFile) {
    const fid = activeFolderId;
    if (!fid) return;
    const kind = previewKind(file.name, file.mimeType);
    if (kind === "none") {
      handleDownloadFile(file.id);
      return;
    }
    setPreviewFile(file);
    setPreviewUrl(null);
    setIsLoadingPreview(true);
    try {
      const res = await fetch(`/api/folders/${fid}/files/preview?id=${file.id}`);
      const data = await res.json();
      if (res.ok) setPreviewUrl(data.url);
    } catch {
      // ignore
    } finally {
      setIsLoadingPreview(false);
    }
  }

  // Open an IFC file from the Gantt (4D link navigation) with specific elements highlighted.
  // Loads the file metadata, sets the highlight IDs, then opens the preview modal.
  async function openIfcWithHighlights(fileId: string, globalIds: string[]) {
    if (!activeFolderId) return;
    setIfcHighlightIds(globalIds);
    // Find the file in the current folder's file list, or fetch it directly.
    let file = files.find((f) => f.id === fileId);
    if (!file) {
      // Fetch file metadata via the preview endpoint (it returns name + mime).
      try {
        const res = await fetch(`/api/folders/${activeFolderId}/files/preview?id=${fileId}`);
        if (res.ok) {
          const data = await res.json();
          file = {
            id: fileId,
            folderId: activeFolderId,
            name: data.name ?? "modelo.ifc",
            storagePath: "",
            mimeType: data.mimeType ?? null,
            sizeBytes: 0,
            createdAt: new Date().toISOString(),
          };
        }
      } catch {
        /* ignore */
      }
    }
    if (file) {
      await handlePreviewFile(file);
    }
  }

  function backToDashboard() {
    setActiveFolderId(null);
    setActiveFolderSlug(null);
    localStorage.removeItem(ACTIVE_FOLDER_KEY);
    setMessages([]);
    setMemories([]);
    setShowMemory(false);
    setFiles([]);
    setSubfolders([]);
    setFolderPath([]);
    setUploadError(null);
    setPreviewFile(null);
    if (activeProjectSlug) void loadProjectFolders(activeProjectSlug);
  }

  async function loadFolderConversations(projectSlug: string, folderSlug: string) {
    setIsLoadingConversations(true);
    setError(null);
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(projectSlug)}/folders/${encodeURIComponent(folderSlug)}/conversations`);
      const data = await res.json();
      if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Error");
      setMessages(data.messages ?? []);
    } catch (err) {
      setMessages([]);
      setError(err instanceof Error ? err.message : "Error al cargar conversaciones");
    } finally {
      setIsLoadingConversations(false);
    }
  }

  async function loadFolderMemories(projectSlug: string, folderSlug: string) {
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(projectSlug)}/folders/${encodeURIComponent(folderSlug)}/memories`);
      const data = await res.json();
      if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Error");
      setMemories(data.memories ?? []);
    } catch {
      setMemories([]);
    }
  }

  async function persistFolderMessage(
    projectSlug: string,
    folderSlug: string,
    role: "user" | "assistant",
    content: string,
  ) {
    const res = await fetch(`/api/projects/${encodeURIComponent(projectSlug)}/folders/${encodeURIComponent(folderSlug)}/conversations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role, content }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Error al guardar");
    return data.message as Message;
  }

  async function handleAddFolderMemory() {
    const content = newMemory.trim();
    const pSlug = activeProjectSlug;
    const fSlug = activeFolderSlug;
    if (!content || !pSlug || !fSlug || isSavingMemory) return;

    setIsSavingMemory(true);
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(pSlug)}/folders/${encodeURIComponent(fSlug)}/memories`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Error");
      setMemories((prev) => [data.memory, ...prev]);
      setNewMemory("");
    } catch {
      // keep UI responsive
    } finally {
      setIsSavingMemory(false);
    }
  }

  async function handleDeleteFolderMemory(id: string) {
    setMemories((prev) => prev.filter((m) => m.id !== id));
    // Folder memories deletion is via the project-level memories DELETE route,
    // which is keyed on memory id and RLS-scoped through folders → projects.
    // Reuse the generic endpoint by id.
    const pSlug = activeProjectSlug;
    if (!pSlug) return;
    try {
      await fetch(`/api/projects/${encodeURIComponent(pSlug)}/memories?id=${id}`, { method: "DELETE" });
    } catch {
      if (activeFolderSlug) void loadFolderMemories(pSlug, activeFolderSlug);
    }
  }

  async function loadProjectMemories(slug: string) {
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(slug)}/memories`);
      const data = await res.json();
      if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Error");
      setMemories(data.memories ?? []);
    } catch {
      setMemories([]);
    }
  }

  async function handleAddMemory() {
    const content = newMemory.trim();
    const slug = activeProjectSlug;
    if (!content || !slug || isSavingMemory) return;

    setIsSavingMemory(true);
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(slug)}/memories`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Error");
      setMemories((prev) => [data.memory, ...prev]);
      setNewMemory("");
    } catch {
      // ignore — keeps UI responsive
    } finally {
      setIsSavingMemory(false);
    }
  }

  async function handleDeleteMemory(id: string) {
    const slug = activeProjectSlug;
    if (!slug) return;
    setMemories((prev) => prev.filter((m) => m.id !== id));
    try {
      await fetch(`/api/projects/${encodeURIComponent(slug)}/memories?id=${id}`, {
        method: "DELETE",
      });
    } catch {
      void loadProjectMemories(slug);
    }
  }

  async function sendMessage(text: string) {
    const message = text.trim();
    if (!message || isLoading) return;

    const projectSlug = activeProjectSlug;
    const folderSlug = activeFolderSlug;

    setError(null);
    setInput("");
    setMessages((prev) => [...prev, { role: "user", content: message }]);
    setIsLoading(true);

    // Persistence helper that respects whether a folder is active.
    const persist = async (role: "user" | "assistant", content: string) => {
      if (!projectSlug) return null;
      if (folderSlug) {
        return persistFolderMessage(projectSlug, folderSlug, role, content);
      }
      return persistMessage(projectSlug, role, content);
    };

    try {
      if (projectSlug) {
        const savedUserMessage = await persist("user", message);
        if (savedUserMessage) {
          setMessages((prev) => {
            const updated = [...prev];
            const lastIndex = updated.length - 1;
            if (lastIndex >= 0 && updated[lastIndex]?.role === "user") {
              updated[lastIndex] = savedUserMessage;
            }
            return updated;
          });
        }
      }

      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message,
          history: messages.slice(-6).map((m) => ({ role: m.role, content: m.content })),
          projectSlug: projectSlug ?? undefined,
          folderSlug: folderSlug ?? undefined,
          documentIds:
            (activeTool === "normativa" || !activeProjectSlug) && selectedDocumentIds.length > 0
              ? selectedDocumentIds
              : undefined,
        }),
      });
      let data: Record<string, unknown>;
      try {
        data = (await res.json()) as Record<string, unknown>;
      } catch {
        // Vercel devuelve HTML plano en 504/502 — res.json() truena si no se protege.
        throw new Error(
          res.status === 504 || res.status === 502
            ? "La respuesta tardó más de lo normal. Vuelve a enviar tu pregunta."
            : `Error ${res.status} al consultar la biblioteca.`,
        );
      }
      if (!res.ok) {
        throw new Error(typeof data.error === "string" ? data.error : "Error al enviar el mensaje");
      }

      const providerInfo =
        typeof data.provider === "string"
          ? `${data.provider}${typeof data.latencyMs === "number" ? ` · ${(data.latencyMs / 1000).toFixed(1)}s` : ""}`
          : null;
      setLastProvider(providerInfo);
      const assistantContent = typeof data.response === "string" ? data.response : "";
      if (!assistantContent) {
        throw new Error("La biblioteca respondió vacío. Vuelve a intentar tu pregunta.");
      }

      if (projectSlug) {
        try {
          const savedAssistantMessage = await persist("assistant", assistantContent);
          setMessages((prev) => [
            ...prev,
            savedAssistantMessage ?? { role: "assistant", content: assistantContent },
          ]);
        } catch {
          // La respuesta SÍ llegó; si falla el guardado no bloqueamos la conversación.
          setMessages((prev) => [
            ...prev,
            { role: "assistant", content: assistantContent },
          ]);
        }
      } else {
        setMessages((prev) => [...prev, { role: "assistant", content: assistantContent }]);
      }

      // Save to chat history (last 5 consultations)
      try {
        const stored = localStorage.getItem(CHAT_HISTORY_KEY);
        const prev = stored ? JSON.parse(stored) as Array<{ question: string; answer: string; timestamp: string }> : [];
        const entry = { question: message, answer: assistantContent, timestamp: new Date().toISOString() };
        const next = [entry, ...prev].slice(0, 5);
        setChatHistory(next);
        localStorage.setItem(CHAT_HISTORY_KEY, JSON.stringify(next));
      } catch {
        // localStorage might be full or unavailable — non-critical
      }
    } catch (err) {
      // La pregunta se queda en pantalla — borrarla hacía parecer que la app
      // "no dejaba seguir preguntando" tras el primer error.
      setError(err instanceof Error ? err.message : "Error al enviar el mensaje");
    } finally {
      setIsLoading(false);
    }
  }

  function startNewChat() {
    setActiveProjectSlug(null);
    setActiveFolderSlug(null);
    setActiveTool(null);
    localStorage.removeItem(ACTIVE_PROJECT_KEY);
    localStorage.removeItem(ACTIVE_FOLDER_KEY);
    localStorage.removeItem(ACTIVE_TOOL_KEY);
    setFolders([]);
    setMessages([]);
    setMemories([]);
    setShowMemory(false);
    setError(null);
    setInput("");
    setSidebarOpen(false);
  }

  async function handleSignOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
  }

  return (
    <div className="relative flex h-dvh overflow-hidden bg-[#050b14] text-slate-200">
      {/* Fallo de recursos visible: un chunk 404 por caché vieja antes dejaba
          la herramienta muerta y silenciosa ("no se ve nada"). */}
      {resourceError && (
        <div className="fixed inset-x-0 top-0 z-[70] border-b border-amber-500/40 bg-amber-500/15 px-4 py-2.5 text-center text-xs text-amber-100 backdrop-blur">
          <p className="font-semibold">⚠️ La app no pudo cargar un componente ({resourceError.slice(0, 80)}).</p>
          <p className="mt-0.5 text-amber-200/80">
            Casi siempre es caché vieja del navegador: haz <b>Ctrl+Shift+R</b> (o cierra y abre la app) y queda.
          </p>
          <button type="button" onClick={() => setResourceError(null)} className="mt-1 rounded-full px-2 py-0.5 text-[10px] text-amber-200/70 hover:bg-white/10">
            ocultar
          </button>
        </div>
      )}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[linear-gradient(rgba(59,130,246,0.03)_1px,transparent_1px),linear-gradient(90deg,rgba(59,130,246,0.03)_1px,transparent_1px)] bg-[size:64px_64px]"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_70%_50%_at_50%_-10%,rgba(37,99,235,0.18),transparent_60%)]"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute bottom-0 left-1/2 h-[40%] w-[80%] -translate-x-1/2 bg-[radial-gradient(ellipse_at_center,rgba(29,78,216,0.08),transparent_70%)]"
      />

      {sidebarOpen && (
        <button
          type="button"
          aria-label="Cerrar menú"
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm md:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 top-0 z-50 flex flex-col border-r border-white/[0.06] bg-[#080f1c]/95 pt-[env(safe-area-inset-top)] shadow-2xl shadow-black/40 backdrop-blur-xl transition-all duration-300 md:static md:w-[72px] md:translate-x-0 ${
          sidebarCollapsed ? "lg:w-0 lg:overflow-hidden lg:border-r-0" : "lg:w-[280px]"
        } ${sidebarOpen ? "w-[280px] translate-x-0" : "w-[280px] -translate-x-full md:translate-x-0"}`}
      >
        <div
          className={`relative border-b border-white/[0.06] py-5 ${
            sidebarCollapsed ? "flex justify-center px-2" : "px-5 md:flex md:justify-center md:px-2 lg:px-5 lg:block"
          }`}
        >
          {(sidebarCollapsed) ? (
            <button
              type="button"
              aria-label="ObraHub — abrir barra lateral"
              title="ObraHub — abrir barra lateral"
              onClick={() => setSidebarCollapsed(false)}
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-blue-700 text-xs font-bold text-white shadow-lg shadow-blue-900/50 transition hover:scale-105 hover:from-blue-400 hover:to-blue-600"
            >
              OH
            </button>
          ) : (
            <>
            <div className="hidden lg:block">
              <div className="pr-24">
                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-blue-400/80">
                  ObraHub
                </p>
                <p className="mt-1 text-sm font-medium leading-snug text-slate-300">
                  Asistente Técnico para Construcción
                </p>
              </div>
            </div>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-blue-700 text-xs font-bold text-white shadow-lg shadow-blue-900/50 lg:hidden">
              OH
            </div>
            </>
          )}
          <button
            type="button"
            aria-label={sidebarCollapsed ? "Expandir menú" : "Minimizar panel"}
            title={sidebarCollapsed ? "Expandir menú" : "Minimizar panel"}
            className="absolute right-2 top-[calc(env(safe-area-inset-top)+0.9rem)] z-10 hidden items-center gap-1.5 rounded-lg border border-white/[0.06] bg-white/[0.03] px-2 py-1.5 text-[11px] font-medium text-slate-400 transition hover:border-blue-400/30 hover:bg-blue-600/10 hover:text-blue-300 lg:flex"
            onClick={() => setSidebarCollapsed((v) => !v)}
          >
            <Icon
              className={`h-3.5 w-3.5 shrink-0 transition-transform ${sidebarCollapsed ? "rotate-180" : ""}`}
              strokeWidth={2.5}
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M11 19l-7-7 7-7m8 14l-7-7 7-7" />
            </Icon>
            {!sidebarCollapsed && <span className="hidden xl:inline">Minimizar</span>}
          </button>
          <button
            type="button"
            aria-label="Cerrar sidebar"
            className="absolute right-3 top-[calc(env(safe-area-inset-top)+1.25rem)] rounded-lg p-2.5 text-slate-400 transition hover:bg-white/5 hover:text-white md:hidden"
            onClick={() => setSidebarOpen(false)}
          >
            <Icon className="h-5 w-5">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </Icon>
          </button>
        </div>

        <div className={`flex min-h-0 flex-1 flex-col overflow-y-auto p-3 ${sidebarCollapsed ? "px-2" : ""}`}>
          <button
            type="button"
            title="Inicio"
            onClick={startNewChat}
            className={`flex w-full items-center gap-2.5 rounded-xl border border-blue-500/20 bg-blue-600/10 text-sm font-medium text-white shadow-sm shadow-blue-900/20 transition hover:border-blue-400/30 hover:bg-blue-600/20 md:justify-center md:px-2 lg:justify-start ${
              sidebarCollapsed ? "justify-center px-2 py-2.5" : "justify-start px-3.5 py-2.5 lg:px-3.5"
            }`}
          >
            <Icon className="h-4 w-4 shrink-0 text-blue-400" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 12l8.954-8.955c.44-.439 1.152-.439 1.591 0L21.75 12M4.5 9.75v10.125c0 .621.504 1.125 1.125 1.125H9.75v-4.875c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125V21h4.125c.621 0 1.125-.504 1.125-1.125V9.75" />
            </Icon>
            {!sidebarCollapsed && <span className="md:hidden lg:inline">Inicio</span>}
          </button>

          {!sidebarCollapsed && (
            <div className="mt-6 space-y-6 md:hidden lg:block">
              <section>
                <div className="mb-2 flex items-center justify-between px-2">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">
                    Proyectos
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setShowCreateProject(true);
                      setProjectError(null);
                    }}
                    className="-mr-1 rounded-md px-1.5 py-1 text-xs font-medium text-blue-400 transition hover:bg-blue-500/10 hover:text-blue-300"
                  >
                    + Nuevo Proyecto
                  </button>
                </div>
                {isLoadingProjects ? (
                  <p className="px-2 text-xs text-slate-500">Cargando proyectos…</p>
                ) : projects.length === 0 ? (
                  <button
                    type="button"
                    onClick={() => { setShowCreateProject(true); setProjectError(null); }}
                    className="mx-1 w-full rounded-xl border border-dashed border-blue-500/25 bg-blue-500/[0.04] px-3 py-2.5 text-left text-xs text-slate-300 transition hover:border-blue-400/40 hover:bg-blue-500/10"
                  >
                    <span className="block font-medium text-blue-300">+ Crea tu primer proyecto</span>
                    <span className="mt-0.5 block text-slate-500">Presupuestos, cronograma y diseño IA viven aquí</span>
                  </button>
                ) : (
                  <ul className="space-y-0.5">
                    {projects.map((project) => (
                      <li key={project.slug} className="group relative">
                        <button
                          type="button"
                          onClick={() => openProject(project.slug)}
                          className={`flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition ${
                            activeProjectSlug === project.slug
                              ? "bg-blue-500/10 text-white ring-1 ring-blue-500/25"
                              : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-200"
                          }`}
                        >
                          <Icon className="mt-0.5 h-4 w-4 shrink-0 text-slate-500 group-hover:text-blue-400">
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              d="M2.25 21h19.5m-18-18v18m10.5-18v18m6-13.5V21M6.75 6.75h.75m-.75 3h.75m-.75 3h.75m3-6h.75m-.75 3h.75m-.75 3h.75M6.75 21v-3.375c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125V21M3 3h12m-.75 4.5H21m-3.75 3.75h.008v.008h-.008v-.008z"
                            />
                          </Icon>
                          <span className="min-w-0 flex-1 pr-6">
                            <span className="block truncate">{project.name}</span>
                            <span className="mt-0.5 block text-xs text-slate-500">
                              {new Date(project.updatedAt).toLocaleDateString("es-CO", {
                                day: "numeric",
                                month: "short",
                              })}
                            </span>
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setProjectToDelete(project);
                            setDeleteConfirmText("");
                          }}
                          aria-label="Eliminar proyecto"
                          className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-slate-500 opacity-100 transition hover:bg-red-500/10 hover:text-red-400 md:opacity-0 md:group-hover:opacity-100"
                        >
                          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M14.74 9l-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 01-2.244 2.077H8.084a2.25 2.25 0 01-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 00-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 013.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 00-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 00-7.5 0" />
                          </svg>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {(showHero || activeTool === "normativa") && (
              <div>
                <p className="mb-2 px-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">
                  Conocimiento
                </p>
                <Link
                  href="/documents"
                  className="group flex items-center gap-2.5 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5 transition hover:border-blue-500/25 hover:bg-blue-500/[0.04]"
                >
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-500/10">
                    <Icon className="h-4 w-4 text-blue-400">
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M12 6.042A8.967 8.967 0 006 3.75c-1.052 0-2.062.18-3 .512v14.25A8.987 8.987 0 016 18c2.305 0 4.408.867 6 2.292m6-12.18A8.967 8.967 0 0118 3.75c1.052 0 2.062.18 3 .512v14.25A8.987 8.987 0 0018 18a8.967 8.967 0 00-6 2.292m0-12.18v12.18"
                      />
                    </Icon>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-slate-200">Biblioteca</p>
                    <p className="text-xs text-slate-500">Normativas y documentos</p>
                  </div>
                  <Icon className="h-4 w-4 shrink-0 text-slate-600 transition group-hover:text-blue-400">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                  </Icon>
                </Link>
              </div>
              )}
            </div>
          )}
        </div>

        {sidebarCollapsed && <div className="flex-1" />}

        <div className={`mt-auto border-t border-white/[0.06] p-3 ${sidebarCollapsed ? "px-2" : ""}`}>
          <div className="space-y-1">
            <Link
              href="/profile"
              className={`flex items-center rounded-xl transition hover:bg-white/[0.03] ${
                sidebarCollapsed ? "justify-center p-2" : "gap-3 px-2 py-2 md:justify-center md:p-2 lg:gap-3 lg:px-2 lg:py-2"
              }`}
            >
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-blue-500 to-blue-700 text-xs font-semibold text-white shadow-md shadow-blue-900/40 ring-2 ring-blue-500/20">
                {initials}
              </div>
              {!sidebarCollapsed && (
                <div className="min-w-0 flex-1 md:hidden lg:block">
                  <p className="truncate text-sm font-medium text-slate-200">{displayName}</p>
                  <p className="truncate text-xs text-slate-500">
                    {profile.profession_type || "Plan gratuito"}
                  </p>
                </div>
              )}
            </Link>
            {!sidebarCollapsed && (
              <button
                type="button"
                onClick={handleSignOut}
                className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left text-sm text-slate-500 transition hover:bg-white/[0.03] hover:text-red-400 md:hidden lg:flex"
              >
                <Icon className="h-4 w-4 shrink-0">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M15.75 9V5.25A2.25 2.25 0 0013.5 3h-6a2.25 2.25 0 00-2.25 2.25v13.5A2.25 2.25 0 007.5 21h6a2.25 2.25 0 002.25-2.25V15M12 9l-3 3m0 0l3 3m-3-3h12.75"
                  />
                </Icon>
                Cerrar sesión
              </button>
            )}
              <p className="px-2 pb-2 pt-1 text-[9px] leading-tight text-slate-600">
                Powered by <span className="font-semibold text-slate-500">Cratere S.A.S.</span>
                <span className="block">ObraHub · ObraGo — familia de productos</span>
              </p>
          </div>
        </div>

        <button
          type="button"
          aria-label={sidebarCollapsed ? "Expandir sidebar" : "Colapsar sidebar"}
          className="hidden border-t border-white/[0.06] p-2.5 text-slate-500 transition hover:bg-white/[0.03] hover:text-slate-300 lg:block"
          onClick={() => setSidebarCollapsed((v) => !v)}
        >
          <Icon
            className={`mx-auto h-4 w-4 transition-transform ${sidebarCollapsed ? "rotate-180" : ""}`}
            strokeWidth={2}
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M11 19l-7-7 7-7m8 14l-7-7 7-7" />
          </Icon>
        </button>
      </aside>

      <div className="relative flex min-w-0 flex-1 flex-col">
        <header className="flex shrink-0 items-center justify-between border-b border-white/[0.06] bg-[#050b14]/80 px-4 py-3.5 pt-[calc(env(safe-area-inset-top)+0.875rem)] backdrop-blur-xl sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              aria-label="Abrir menú"
              aria-expanded={sidebarOpen}
              className="shrink-0 rounded-lg p-2.5 text-slate-400 transition hover:bg-white/5 hover:text-white md:hidden"
              onClick={() => setSidebarOpen(true)}
            >
              <Icon className="h-5 w-5">
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
              </Icon>
            </button>
            {/* Sidebar oculto (lg): botón flotante para traerlo de vuelta. */}
            {sidebarCollapsed && (
              <button
                type="button"
                aria-label="Mostrar menú"
                title="Mostrar menú"
                onClick={() => setSidebarCollapsed(false)}
                className="hidden shrink-0 items-center gap-1.5 rounded-lg border border-blue-500/25 bg-blue-600/15 px-2.5 py-1.5 text-[11px] font-semibold text-blue-200 transition hover:bg-blue-600/25 lg:flex"
              >
                <Icon className="h-4 w-4" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M11 19l-7-7 7-7m8 14l-7-7 7-7" />
                </Icon>
                Menú
              </button>
            )}
            <div className="min-w-0">
              <Logo size="large" />
              {activeProject && (
                <p className="mt-0.5 flex min-w-0 items-center gap-1.5 truncate text-xs text-slate-500 sm:text-sm">
                  {activeFolderId ? (
                    // Inside a storage folder: Project › Tool › Folder
                    <button
                      type="button"
                      onClick={backToDashboard}
                      className="inline-flex min-w-0 items-center gap-1 truncate transition hover:text-slate-300"
                    >
                      <span className="truncate">{activeProject.name}</span>
                      <svg className="h-3 w-3 shrink-0 text-slate-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                      </svg>
                      <span className="hidden truncate text-slate-500 sm:inline">{TOOLS.find((t) => t.id === activeTool)?.title}</span>
                      <svg className="hidden h-3 w-3 shrink-0 text-slate-600 sm:inline" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                      </svg>
                      <span className="truncate text-slate-300">{activeFolder?.name}</span>
                    </button>
                  ) : activeTool ? (
                    // Inside a tool (no folder): Project › Tool (click project → launcher)
                    <button
                      type="button"
                      onClick={backToLauncher}
                      className="inline-flex min-w-0 items-center gap-1 truncate transition hover:text-slate-300"
                    >
                      <span className="truncate">{activeProject.name}</span>
                      <svg className="h-3 w-3 shrink-0 text-slate-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                      </svg>
                      <span className="truncate text-slate-300">
                        {TOOLS.find((t) => t.id === activeTool)?.title}
                      </span>
                    </button>
                  ) : (
                    // At the launcher
                    <>
                      <span className="text-slate-500">Proyecto:</span>
                      <span className="truncate text-slate-300">{activeProject.name}</span>
                    </>
                  )}
                </p>
              )}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {activeProjectSlug && (
              <button
                type="button"
                onClick={() => setShowMemory((v) => !v)}
                title="Memoria del proyecto"
                className="inline-flex items-center gap-1.5 rounded-full border border-blue-500/20 bg-blue-500/10 px-2.5 py-1 text-[11px] font-medium text-blue-300 transition hover:bg-blue-500/20"
              >
                <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09z" />
                </svg>
                {memories.length}
              </button>
            )}
            {(showHero || activeTool === "normativa") && (
            <div ref={docsRef} className="relative">
              <button
                type="button"
                onClick={() => setShowDocuments((v) => !v)}
                title="Documentos a buscar"
                className="inline-flex items-center gap-1.5 rounded-full border border-blue-500/20 bg-blue-500/10 px-2.5 py-1 text-[11px] font-medium text-blue-300 transition hover:bg-blue-500/20"
              >
                <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 6.042A8.967 8.967 0 006 3.75c-1.052 0-2.062.18-3 .512v14.25A8.987 8.987 0 016 18c2.305 0 4.408.867 6 2.292m6-12.18A8.967 8.967 0 0118 3.75c1.052 0 2.062.18 3 .512v14.25A8.987 8.987 0 0018 18a8.967 8.967 0 00-6 2.292m0-12.18v12.18" />
                </svg>
                {documents.length === 0
                  ? "Biblioteca"
                  : selectedDocumentIds.length === 0
                    ? "Todas"
                    : `${selectedDocumentIds.length}/${documents.length}`}
              </button>
              {showDocuments && (
                <div className="absolute right-0 top-full z-50 mt-2 w-72 rounded-xl border border-white/[0.08] bg-[#0a1120] p-2 shadow-2xl shadow-black/50">
                  <p className="px-2 py-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">
                    Documentos a buscar
                  </p>

                  {/* Country tabs */}
                  <div className="mb-1 flex gap-1 px-1">
                    {(["colombia", "mexico"] as const).map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setSelectorCountry(c)}
                        className={`flex-1 rounded-lg px-2 py-1.5 text-xs font-medium transition ${
                          selectorCountry === c
                            ? "bg-blue-500/15 text-white"
                            : "text-slate-500 hover:text-slate-300"
                        }`}
                      >
                        {c === "colombia" ? "🇨🇴 Colombia" : "🇲🇽 México"}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => setSelectedDocumentIds([])}
                    className={`flex w-full items-center justify-between rounded-lg px-2 py-2 text-left text-sm transition hover:bg-white/[0.04] ${
                      selectedDocumentIds.length === 0 ? "text-white" : "text-slate-400"
                    }`}
                  >
                    <span>Todas las normativas</span>
                    {selectedDocumentIds.length === 0 && (
                      <svg className="h-4 w-4 text-blue-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
                      </svg>
                    )}
                  </button>
                  <div className="my-1 border-t border-white/[0.06]" />
                  <div className="max-h-64 overflow-y-auto">
                    {selectorDocs.length === 0 ? (
                      <p className="px-2 py-3 text-center text-xs text-slate-600">
                        {selectorCountry === "mexico"
                          ? "México aún no tiene documentos"
                          : "Sin documentos"}
                      </p>
                    ) : (
                      selectorDocs.map((doc) => {
                        const checked = selectedDocumentIds.includes(doc.id);
                        return (
                          <button
                            key={doc.id}
                            type="button"
                            onClick={() => {
                              setSelectedDocumentIds((prev) =>
                                prev.includes(doc.id)
                                  ? prev.filter((id) => id !== doc.id)
                                  : [...prev, doc.id],
                              );
                            }}
                            className={`flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left text-sm transition hover:bg-white/[0.04] ${
                              checked ? "text-white" : "text-slate-400"
                            }`}
                          >
                            <span
                              className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                                checked
                                  ? "border-blue-500 bg-blue-600 text-white"
                                  : "border-white/[0.15] bg-transparent"
                              }`}
                            >
                              {checked && (
                                <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                                  <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
                                </svg>
                              )}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate">{doc.title}</span>
                              <span className="block text-[11px] text-slate-600">{doc.pageCount} pág.</span>
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>
            )}
            {/* History toggle — only in normativa/hero mode */}
            {(showHero || activeTool === "normativa") && (
              <button
                type="button"
                onClick={() => setShowHistoryPanel((s) => !s)}
                className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                  showHistoryPanel
                    ? "border-blue-500/30 bg-blue-500/10 text-blue-300"
                    : "border-white/[0.08] bg-white/[0.02] text-slate-400 hover:bg-white/5 hover:text-white"
                }`}
                title="Historial de consultas"
              >
                🕘 <span>Historial</span>
                {chatHistory.length > 0 && (
                  <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-blue-500 px-1 text-[9px] font-bold text-white">
                    {chatHistory.length}
                  </span>
                )}
              </button>
            )}
            <div className="relative">
              <button
                type="button"
                onClick={() => setBellOpen((o) => !o)}
                className="relative rounded-full border border-white/[0.1] bg-white/[0.03] px-2.5 py-1.5 text-sm transition hover:bg-white/[0.07]"
                title="Alertas de tus proyectos"
              >
                🔔
                {alertProjects.length > 0 && (
                  <span className={`absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[9px] font-bold text-white ${totalCritical > 0 ? "bg-red-500" : "bg-amber-500"}`}>
                    {alertProjects.length}
                  </span>
                )}
              </button>
              {bellOpen && (
                <div className="absolute right-0 top-10 z-50 w-72 rounded-xl border border-white/[0.1] bg-[#0a1120]/98 p-3 shadow-2xl backdrop-blur">
                  <div className="mb-2 flex items-center justify-between">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Alertas de proyectos</p>
                    <button type="button" onClick={() => setBellOpen(false)} className="text-slate-500 hover:text-white">✕</button>
                  </div>
                  {alertProjects.length === 0 ? (
                    <p className="py-3 text-center text-[11px] text-slate-500">Sin alertas — todo bajo control ✅</p>
                  ) : (
                    <div className="max-h-64 space-y-1 overflow-y-auto">
                      {alertProjects.slice(0, 8).map((c) => (
                        <button
                          key={c.slug}
                          type="button"
                          onClick={() => { openProject(c.slug); openTool("control"); setBellOpen(false); }}
                          className="flex w-full items-center justify-between gap-2 rounded-lg border border-white/[0.05] bg-white/[0.02] px-2.5 py-2 text-left transition hover:border-blue-500/30 hover:bg-blue-500/[0.06]"
                        >
                          <span className="min-w-0 truncate text-xs text-slate-200">{c.name}</span>
                          <span className="flex shrink-0 gap-1">
                            {c.critical > 0 && <span className="rounded-full bg-red-500/15 px-1.5 py-0.5 text-[9px] font-bold text-red-300">🔴 {c.critical}</span>}
                            {c.alerts - c.critical > 0 && <span className="rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-bold text-amber-300">🟡 {c.alerts - c.critical}</span>}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
            <span className="hidden items-center gap-1.5 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-400 sm:inline-flex">
              <span className="relative flex h-1.5 w-1.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
                <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-400" />
              </span>
              En línea
            </span>
          </div>
        </header>

        <main className="flex min-h-0 flex-1 flex-col">
          <div ref={mainScrollRef} className="flex-1 overflow-y-auto">
            <div
              className={`mx-auto flex w-full flex-col ${
                showHero
                  ? "max-w-5xl px-4 py-8 sm:px-6 sm:py-10"
                  : activeTool === "diseno" || activeTool === "pasaporte" || activeTool === "kit" || activeTool === "mantenimiento"
                  // El Diseño IA es full-bleed: sin max-width de chat y con
                  // ALTURA DEFINIDA (h-full) — antes heredaba la columna de
                  // chat (max-w-3xl, altura por contenido) y su canvas
                  // absoluto colapsaba a 0px: solo se veía la barra de etapas.
                  ? "h-full max-w-none px-0 py-0"
                  : activeTool === "seguimiento"
                  ? "max-w-[1600px] min-h-full px-4 py-4 sm:px-6 sm:py-6"
                  : "max-w-3xl min-h-full px-4 py-6 sm:px-6 sm:py-8"
              }`}
            >
              {showHero ? (
                <div className="w-full">
                  <section className="text-center">
                    <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-blue-500/20 bg-blue-500/5 px-4 py-1.5 text-xs font-medium text-blue-300">
                      <Icon className="h-3.5 w-3.5">
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M2.25 21h19.5m-18-18v18m10.5-18v18m6-13.5V21M6.75 6.75h.75m-.75 3h.75m-.75 3h.75m3-6h.75m-.75 3h.75m-.75 3h.75M6.75 21v-3.375c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125V21M3 3h12m-.75 4.5H21m-3.75 3.75h.008v.008h-.008v-.008z"
                        />
                      </Icon>
                      Construction OS · Hecho en Colombia, diseñado para Latinoamérica
                    </div>

                    {/* 3 accesos directos "Empieza en 1 clic" */}
                    <div className="mb-6 grid grid-cols-1 gap-3 text-left sm:grid-cols-3">
                      {([
                        {
                          icon: "🌿",
                          badge: "Skill 0.0",
                          title: "Freestyle Estructural",
                          desc: "Umbrales, paraderos, kioskos en Guadua · Timber · Steel",
                          cls: "from-amber-500/15 to-amber-500/[0.03] border-amber-400/25 hover:border-amber-400/50",
                          onClick: () => {
                            setPendingStart({ skill: "0", tool: "diseno" });
                            setShowCreateProject(true);
                            setProjectError(null);
                          },
                        },
                        {
                          icon: "🏡",
                          badge: "Skill 1 · NSR-10",
                          title: "Casa 1–2 pisos IA",
                          desc: "Mampostería confinada E.3: 2D + 3D IFC + Presupuesto",
                          cls: "from-emerald-500/15 to-emerald-500/[0.03] border-emerald-400/25 hover:border-emerald-400/50",
                          onClick: () => {
                            setPendingStart({ skill: "1", tool: "diseno" });
                            setShowCreateProject(true);
                            setProjectError(null);
                          },
                        },
                        {
                          icon: "📦",
                          badge: "3D Kit BIM",
                          title: "Subir mi IFC / 2D",
                          desc: "Arranca desde tus planos y dispara 4D, 5D, 6D y 7D",
                          cls: "from-blue-500/15 to-indigo-500/[0.03] border-blue-400/25 hover:border-blue-400/50",
                          onClick: () => {
                            setPendingStart({ tool: "kit" });
                            setShowCreateProject(true);
                            setProjectError(null);
                          },
                        },
                      ] as const).map((card) => (
                        <button
                          key={card.title}
                          type="button"
                          onClick={card.onClick}
                          className={`group rounded-2xl border bg-gradient-to-br p-4 text-left transition-all duration-200 hover:-translate-y-0.5 ${card.cls}`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xl">{card.icon}</span>
                            <span className="rounded-full bg-white/[0.08] px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-wider text-slate-200">{card.badge}</span>
                          </div>
                          <p className="mt-2.5 text-sm font-bold text-white">{card.title}</p>
                          <p className="mt-0.5 text-[11px] leading-snug text-slate-300/80">{card.desc}</p>
                        </button>
                      ))}
                    </div>

                    {portfolio.length > 0 && (
            <div className="mb-10 rounded-3xl border border-white/[0.08] bg-gradient-to-br from-blue-500/[0.08] via-[#0a1224] to-emerald-500/[0.06] p-5 text-left shadow-2xl shadow-black/40 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-[10.5px] font-bold uppercase tracking-[0.2em] text-emerald-300">
                    Centro de Control · 1D → 7D BIM
                  </p>
                  <h2 className="mt-1 text-xl font-bold tracking-tight text-white sm:text-2xl">
                    Tus proyectos de un vistazo
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-400">
                    Entra a cualquier obra para seguir el flujo guiado desde Plan (1D) hasta Mantenimiento (7D).
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => { setShowCreateProject(true); setProjectError(null); }}
                    className="rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-4 py-2.5 text-xs font-bold text-white shadow-lg shadow-blue-950/50 transition hover:brightness-110"
                  >
                    + Nuevo Proyecto
                  </button>
                  {continuePoint && (
                    <button
                      type="button"
                      onClick={() => { openProject(continuePoint.slug); openTool(continuePoint.tool); }}
                      className="rounded-xl border border-emerald-400/30 bg-emerald-500/15 px-4 py-2.5 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/25"
                    >
                      ↩ Continuar: {continuePoint.label}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      const target = continuePoint?.slug ?? portfolio[0]?.slug;
                      if (target) { openProject(target); openTool("bitacora"); }
                    }}
                    className="rounded-xl bg-rose-600 px-4 py-2.5 text-xs font-semibold text-white shadow-lg shadow-rose-950/40 transition hover:bg-rose-500"
                  >
                    📔 Bitácora hoy
                  </button>
                </div>
              </div>
              {/* Barra horizontal interactiva 1D → 7D BIM */}
              <div className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-white/[0.06] pt-3.5">
                {BIM_DIMENSIONS.map((d) => (
                  <button
                    key={d.dim}
                    type="button"
                    onClick={() => {
                      const target = continuePoint?.slug ?? portfolio[0]?.slug;
                      if (target) { openProject(target); openTool(d.tools[0]); }
                    }}
                    title={d.hint}
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[10.5px] font-bold ring-1 transition hover:brightness-125 ${d.badge}`}
                  >
                    <span>{d.dim}</span>
                    <span className="font-medium opacity-85">{d.title.split(" ")[0].replace(",", "")}</span>
                  </button>
                ))}
              </div>
              {portfolio.length === 0 && !isLoadingProjects && (
                <div className="mt-4 rounded-2xl border border-blue-500/25 bg-blue-500/[0.06] p-5 text-left">
                  <p className="text-sm font-semibold text-white">🌱 Crea tu proyecto demo en 1 clic</p>
                  <p className="mt-1 text-xs text-slate-400">Un edificio completo con cronograma, presupuesto ($164M), bitácora de 3 días, Curva S y alertas — para explorar ObraHub antes de subir tu obra real.</p>
                  <button
                    type="button"
                    onClick={() => void seedDemoProject()}
                    disabled={demoBusy}
                    className="mt-3 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-blue-500 disabled:opacity-50"
                  >
                    {demoBusy ? "Creando demo… (10s)" : "🌱 Crear proyecto demo"}
                  </button>
                </div>
              )}
              {portfolioSummary && portfolioSummary.projects > 0 && (
                <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                  {[
                    ["🏗️ Proyectos activos", String(portfolioSummary.projects), "text-white", "border-blue-500/25 bg-blue-500/[0.07]"],
                    ["📈 SPI promedio", portfolioSummary.avgSpi != null ? portfolioSummary.avgSpi.toFixed(2) : "—", portfolioSummary.avgSpi == null ? "text-slate-300" : portfolioSummary.avgSpi >= 1 ? "text-emerald-300" : portfolioSummary.avgSpi >= 0.9 ? "text-amber-300" : "text-red-300", "border-emerald-500/25 bg-emerald-500/[0.07]"],
                    ["🔔 Alertas", `${portfolioSummary.alerts}`, portfolioSummary.critical > 0 ? "text-red-300" : "text-slate-200", portfolioSummary.critical > 0 ? "border-rose-500/30 bg-rose-500/[0.08]" : "border-white/[0.08] bg-white/[0.03]"],
                    ["💰 Cartera (BAC)", portfolioSummary.bacTotal > 0 ? `$${(portfolioSummary.bacTotal / 1e6).toFixed(1)}M` : "—", "text-amber-300", "border-amber-500/25 bg-amber-500/[0.07]"],
                    ["📔 Bitácora ≥3d", `${portfolioSummary.stale}`, portfolioSummary.stale > 0 ? "text-amber-300" : "text-sky-200", "border-sky-500/25 bg-sky-500/[0.07]"],
                  ].map(([label, value, cls, boxCls]) => (
                    <div key={label} className={`rounded-2xl border px-3.5 py-3 ${boxCls}`}>
                      <p className="truncate text-[10px] font-semibold uppercase tracking-wide text-slate-300/80">{label}</p>
                      <p className={`mt-1 text-xl font-extrabold tracking-tight ${cls}`}>{value}</p>
                    </div>
                  ))}
                </div>
              )}
              <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {portfolio.map((c) => {
                  const R = 26, C = 2 * Math.PI * R;
                  const off = C * (1 - Math.min(100, Math.max(0, c.progress)) / 100);
                  const spiCls = c.spi == null ? "text-slate-300" : c.spi >= 1 ? "text-emerald-300" : c.spi >= 0.9 ? "text-amber-300" : "text-red-300";
                  const ring = c.progress >= 70 ? "#34d399" : c.progress >= 30 ? "#38bdf8" : "#60a5fa";
                  return (
                    <button
                      key={c.slug}
                      type="button"
                      onClick={() => openProject(c.slug)}
                      className="group relative overflow-hidden rounded-2xl border border-white/[0.1] bg-gradient-to-b from-white/[0.05] to-white/[0.015] p-4 text-left shadow-lg shadow-black/25 transition-all duration-200 hover:-translate-y-0.5 hover:border-blue-400/40 hover:from-blue-500/[0.1] hover:to-emerald-500/[0.04]"
                    >
                      <div className="flex items-center gap-3.5">
                        {c.progress > 0 ? (
                          <svg viewBox="0 0 64 64" className="h-14 w-14 shrink-0 -rotate-90">
                            <circle cx="32" cy="32" r={R} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="6" />
                            <circle cx="32" cy="32" r={R} fill="none" stroke={ring} strokeWidth="6" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={off} />
                          </svg>
                        ) : (
                          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-blue-400/25 bg-blue-500/10 text-2xl">
                            🏗️
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-bold text-white group-hover:text-blue-200">{c.name}</p>
                          {c.progress > 0 ? (
                            <p className={`mt-0.5 text-lg font-extrabold ${spiCls}`}>{c.progress}%{c.spi != null && <span className="ml-2 text-xs">SPI {c.spi}</span>}</p>
                          ) : (
                            <p className="mt-0.5 text-xs font-semibold text-emerald-300">
                              {c.tasksTotal === 0 ? "Siguiente: 2D Diseño IA →" : "Siguiente: 4D Cronograma →"}
                            </p>
                          )}
                          <p className="text-[10.5px] text-slate-400">{c.tasksTotal} tareas{c.daysSinceBitacora != null ? ` · bitácora hace ${c.daysSinceBitacora}d` : " · listo para iniciar"}</p>
                        </div>
                      </div>
                      <div className="mt-3 flex items-center justify-between gap-2 border-t border-white/[0.06] pt-2.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {c.critical > 0 && <span className="rounded-full border border-red-500/30 bg-red-500/15 px-2 py-0.5 text-[10px] font-semibold text-red-300">🔴 {c.critical} críticas</span>}
                          {c.alerts > c.critical && <span className="rounded-full border border-amber-500/30 bg-amber-500/15 px-2 py-0.5 text-[10px] text-amber-300">🟡 {c.alerts - c.critical}</span>}
                          {c.nextMilestone && <span className="truncate rounded-full border border-white/[0.1] bg-white/[0.04] px-2 py-0.5 text-[10px] text-slate-300">🗓 {c.nextMilestone.date}</span>}
                          {c.alerts === 0 && !c.nextMilestone && <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-300">● Al día</span>}
                        </div>
                        <span className="shrink-0 text-[11px] font-bold text-blue-300 transition group-hover:translate-x-0.5">Abrir 1D→7D →</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Mapa de obras — SOLO cuando hay proyectos que mostrar: un mapa
              vacío al 70% del viewport comunica nada y roba el protagonismo.
              Sin proyectos: CTA compacto que invita a crear el primero. */}
          {portfolio.length > 0 ? (
            <div className="relative isolate">
              <AmericasMap cards={portfolio} onOpen={(slug) => openProject(slug)} />
            </div>
          ) : (
            <div className="mt-2 flex flex-col items-center justify-between gap-4 rounded-2xl border border-dashed border-blue-500/25 bg-blue-500/[0.04] px-6 py-6 sm:flex-row">
              <div className="flex items-center gap-4">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-500/10 text-xl ring-1 ring-blue-500/20">🗺️</span>
                <div>
                  <p className="text-sm font-semibold text-white">Tu portafolio de obras en el mapa</p>
                  <p className="mt-0.5 text-xs text-slate-500">Cada proyecto aparece geolocalizado con su avance y alertas.</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateProject(true)}
                className="shrink-0 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-500"
              >
                + Crear primer proyecto
              </button>
            </div>
          )}

          {/* Noticias LATAM — sección del Home, no herramienta */}
          <div className="mt-10">
            <NewsTool />
          </div>


          <h1 className="mx-auto max-w-3xl text-3xl font-semibold tracking-tight text-white sm:text-4xl lg:text-[2.75rem] lg:leading-tight">
                      IA para ingeniería y construcción
en Latinoamérica
                    </h1>
                    <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-slate-400 sm:text-lg">
                      Consulta la NSR-10, normativa técnica, especificaciones constructivas y criterios de
                      diseño en segundos.
                    </p>

                    <div className="mx-auto mt-8 flex max-w-2xl flex-wrap items-center justify-center gap-x-5 gap-y-3">
                      {trustBadges.map((badge) => (
                        <span
                          key={badge}
                          className="inline-flex items-center gap-1.5 text-sm text-slate-400"
                        >
                          <svg className="h-4 w-4 text-emerald-400" viewBox="0 0 20 20" fill="currentColor">
                            <path
                              fillRule="evenodd"
                              d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.857-9.809a.75.75 0 00-1.214-.882l-3.483 4.79-1.88-1.88a.75.75 0 10-1.06 1.061l2.5 2.5a.75.75 0 001.137-.089l4-5.5z"
                              clipRule="evenodd"
                            />
                          </svg>
                          {badge}
                        </span>
                      ))}
                    </div>
                  </section>

                  <section className="mt-12 sm:mt-14">
                    <div className="mb-5 flex items-end justify-between gap-4">
                      <div>
                        <h2 className="text-sm font-semibold uppercase tracking-[0.16em] text-slate-500">
                          Capacidades
                        </h2>
                        <p className="mt-1 text-lg font-medium text-white">
                          Más que un chatbot genérico
                        </p>
                      </div>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {features.map((feature) => (
                        <div
                          key={feature.title}
                          className="group rounded-2xl border border-white/[0.06] bg-white/[0.02] p-5 shadow-sm shadow-black/20 transition hover:border-blue-500/20 hover:bg-blue-500/[0.03]"
                        >
                          <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-blue-500/10 text-blue-400 ring-1 ring-blue-500/20 transition group-hover:bg-blue-500/15">
                            <Icon className="h-5 w-5">{feature.icon}</Icon>
                          </div>
                          <h3 className="text-sm font-semibold text-white">{feature.title}</h3>
                          <p className="mt-1.5 text-sm leading-relaxed text-slate-500">
                            {feature.description}
                          </p>
                        </div>
                      ))}
                    </div>
                  </section>

                  <section className="mt-12 sm:mt-14">
                    <h2 className="mb-1 text-sm font-semibold uppercase tracking-[0.16em] text-slate-500">
                      Consultas frecuentes
                    </h2>
                    <p className="mb-5 text-lg font-medium text-white">
                      O consulta la normativa en segundos — con citas por página
                    </p>
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      {suggestions.map((suggestion) => (
                        <button
                          key={suggestion}
                          type="button"
                          onClick={() => sendMessage(suggestion)}
                          disabled={isLoading}
                          className="group flex items-start gap-3 rounded-2xl border border-white/[0.06] bg-[#0a1120]/80 px-4 py-4 text-left text-sm leading-relaxed text-slate-300 shadow-sm transition hover:border-blue-500/25 hover:bg-blue-500/[0.04] hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-blue-500/10 text-blue-400 ring-1 ring-blue-500/15 transition group-hover:bg-blue-500/20">
                            <Icon className="h-3.5 w-3.5" strokeWidth={2}>
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                d="M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                              />
                            </Icon>
                          </span>
                          <span>{suggestion}</span>
                        </button>
                      ))}
                    </div>
                    <div className="mt-6">
                      <VisualConsultant />
                    </div>
                  </section>
                </div>
              ) : showToolLauncher ? (
                <div className="w-full py-4 sm:py-8">
                  <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2.5">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]" />
                        <p className="text-[10.5px] font-semibold uppercase tracking-[0.22em] text-slate-500">
                          Proyecto activo
                        </p>
                      </div>
                      <h2 className="mt-2 text-[1.75rem] font-semibold leading-none tracking-tight text-white sm:text-[2rem]">
                        {activeProject?.name}
                      </h2>
                      <p className="mt-2.5 text-[13px] text-slate-500">
                        Selecciona una herramienta para empezar a trabajar.
                      </p>
                    </div>
                    <div className="flex items-center gap-2 pb-1">
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.03] px-3 py-1.5 text-[11px] font-medium text-slate-400">
                        🏗️ {TOOLS.filter((t) => t.available).length} herramientas
                      </span>
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/20 bg-emerald-500/[0.06] px-3 py-1.5 text-[11px] font-medium text-emerald-300">
                        ● En línea
                      </span>
                    </div>
                  </div>

                  {/* Mapa guiado 1D → 7D BIM (claro desde el primer clic) */}
                  <div className="space-y-4">
                    {BIM_DIMENSIONS.map((grp) => {
                      const grpTools = grp.tools.map((id) => TOOLS.find((t) => t.id === id)).filter((t): t is ToolDef => !!t);
                      return (
                        <div key={grp.dim} className="rounded-2xl border border-white/[0.07] bg-white/[0.015] p-4">
                          <div className="mb-3 flex flex-wrap items-center gap-2.5">
                            <span className={`inline-flex items-center rounded-lg px-2.5 py-1 text-xs font-extrabold tracking-wide ring-1 ${grp.badge}`}>
                              {grp.dim}
                            </span>
                            <div>
                              <h3 className="text-sm font-semibold text-white">{grp.title}</h3>
                              <p className="text-[11px] text-slate-400">{grp.hint}</p>
                            </div>
                          </div>
                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                            {grpTools.map((tool) => (
                              <button
                                key={tool.id}
                                type="button"
                                onClick={() => (tool.available ? openTool(tool.id) : null)}
                                disabled={!tool.available}
                                className={`group relative overflow-hidden rounded-xl border border-white/[0.08] bg-gradient-to-b from-white/[0.03] to-transparent p-4 text-left transition-all duration-200 ${
                                  tool.available
                                    ? "hover:-translate-y-px hover:border-white/[0.18] hover:bg-white/[0.04]"
                                    : "cursor-not-allowed opacity-45"
                                }`}
                              >
                                <div className="mb-2.5 flex items-center gap-2.5">
                                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/[0.05] text-lg ring-1 ring-white/[0.08]">
                                    {tool.icon}
                                  </div>
                                  <span className="text-[13px] font-semibold text-slate-100">{tool.title}</span>
                                </div>
                                <p className="text-[11.5px] leading-relaxed text-slate-400">
                                  {tool.description}
                                </p>
                              </button>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <details className="group mt-8 rounded-2xl border border-white/[0.06] bg-white/[0.02] p-4 open:pb-5">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-blue-400/80">
                        👥 Miembros del proyecto
                      </p>
                      <span className="flex items-center gap-2 text-[11px] text-slate-500">
                        {members.length > 0 ? `${members.length} invitado${members.length > 1 ? "s" : ""}` : "Sin invitados"}
                        <svg className="h-3.5 w-3.5 transition group-open:rotate-180" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                        </svg>
                      </span>
                    </summary>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <input
                        type="email"
                        value={memberEmail}
                        onChange={(e) => setMemberEmail(e.target.value)}
                        placeholder="correo@ejemplo.com (debe tener cuenta ObraHub)"
                        className="min-w-0 flex-1 rounded-lg border border-white/[0.1] bg-[#050b14] px-3 py-2 text-xs text-slate-200 placeholder:text-slate-600 focus:border-blue-500/40 focus:outline-none"
                      />
                      <select
                        value={memberRole}
                        onChange={(e) => setMemberRole(e.target.value)}
                        className="rounded-lg border border-white/[0.1] bg-[#050b14] px-2 py-2 text-xs text-slate-200 focus:outline-none"
                      >
                        <option value="viewer">Solo ver</option>
                        <option value="editor">Editar</option>
                        <option value="admin">Admin</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => void handleInviteMember()}
                        disabled={memberBusy || !memberEmail.trim()}
                        className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-blue-500 disabled:opacity-50"
                      >
                        {memberBusy ? "Invitando…" : "Invitar"}
                      </button>
                    </div>
                    {memberError && <p className="mt-2 text-[11px] text-red-400">{memberError}</p>}
                    {members.length > 0 ? (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {members.map((m) => (
                          <span key={m.userId} className="inline-flex items-center gap-2 rounded-full border border-white/[0.08] bg-white/[0.03] px-3 py-1 text-[11px] text-slate-300">
                            {m.email}
                            <span className="text-[9px] uppercase tracking-wide text-blue-300">{m.role}</span>
                            <button type="button" onClick={() => void handleRemoveMember(m.userId)} className="text-slate-600 hover:text-red-400" title="Quitar">✕</button>
                          </span>
                        ))}
                      </div>
                    ) : (
                      <p className="mt-2 text-[11px] text-slate-600">Comparte el proyecto con tu equipo invitándolos por correo.</p>
                    )}
                  </details>
                </div>
              ) : showFolderDashboard ? (
                <div className="w-full py-2 sm:py-4">
                  <div className="mb-6 flex items-end justify-between gap-4">
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-blue-400/80">
                        Proyecto
                      </p>
                      <h2 className="mt-1 text-2xl font-semibold tracking-tight text-white sm:text-3xl">
                        {activeProject?.name}
                      </h2>
                      <p className="mt-2 text-sm text-slate-500">
                        Seleccione una carpeta para consultar, o cree una nueva.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setShowCreateFolder(true);
                        setFolderError(null);
                      }}
                      className="shrink-0 rounded-xl border border-blue-500/20 bg-blue-600/10 px-3.5 py-2.5 text-sm font-medium text-white transition hover:bg-blue-600/20"
                    >
                      + Carpeta
                    </button>
                  </div>

                  {isLoadingFolders ? (
                    <p className="py-12 text-center text-sm text-slate-500">Cargando carpetas…</p>
                  ) : folders.length === 0 ? (
                    <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-6 text-center sm:p-8">
                      <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-blue-500/10 ring-1 ring-blue-500/20 text-2xl">
                        📁
                      </div>
                      <h3 className="text-lg font-medium text-white">Sin carpetas aún</h3>
                      <p className="mx-auto mt-2 max-w-md text-sm text-slate-500">
                        Crea carpetas para organizar las áreas del proyecto. Empieza con una sugerencia:
                      </p>
                      <div className="mt-5 flex flex-wrap justify-center gap-2">
                        {FOLDER_TEMPLATE.map((suggestion) => (
                          <button
                            key={suggestion}
                            type="button"
                            onClick={() => handleCreateFolder(suggestion)}
                            disabled={isCreatingFolder}
                            className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.03] px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:border-blue-500/25 hover:bg-blue-500/[0.06] hover:text-white disabled:opacity-50"
                          >
                            <span>{folderIcon(suggestion)}</span>
                            {suggestion}
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setShowCreateFolder(true);
                          setFolderError(null);
                        }}
                        className="mt-5 text-sm font-medium text-blue-400 transition hover:text-blue-300"
                      >
                        Crear carpeta personalizada
                      </button>
                      <button
                        type="button"
                        onClick={() => zipInputRef.current?.click()}
                        disabled={isUploading}
                        className="mt-3 rounded-lg border border-blue-500/30 bg-blue-500/10 px-3 py-1.5 text-xs font-semibold text-blue-200 transition hover:bg-blue-500/20 disabled:opacity-50"
                      >
                        📂 Importar proyecto (ZIP)
                      </button>
                      <span className="mt-1 block text-[10px] text-slate-500">
                        Trae tu proyecto ya trabajado — se recrea la estructura de carpetas completa
                      </span>
                      <input
                        ref={zipInputRef}
                        type="file"
                        accept=".zip"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void handleImportZip(f);
                        }}
                      />
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {folders.map((folder) => (
                        <div
                          key={folder.id}
                          className="group relative rounded-2xl border border-white/[0.06] bg-white/[0.02] p-5 transition hover:border-blue-500/25 hover:bg-blue-500/[0.03]"
                        >
                          <button
                            type="button"
                            onClick={() => openFolderById(folder.id)}
                            className="block w-full text-left"
                          >
                            <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-blue-500/10 text-xl ring-1 ring-blue-500/20 transition group-hover:bg-blue-500/15">
                              {folderIcon(folder.name)}
                            </div>
                            <h3 className="truncate text-sm font-semibold text-white">{folder.name}</h3>
                            <p className="mt-1 text-xs text-slate-600">
                              {new Date(folder.updatedAt).toLocaleDateString("es-CO", { day: "numeric", month: "short" })}
                            </p>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteFolderById(folder.id)}
                            aria-label="Eliminar carpeta"
                            className="absolute right-3 top-3 rounded-lg p-2 text-slate-600 transition hover:bg-red-500/10 hover:text-red-400 md:opacity-0 md:transition md:group-hover:opacity-100"
                          >
                            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                              <path strokeLinecap="round" strokeLinejoin="round" d="M14.74 9l-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 01-2.244 2.077H8.084a2.25 2.25 0 01-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 00-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 013.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 00-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 00-7.5 0" />
                            </svg>
                          </button>
                        </div>
                      ))}
                      <button
                        type="button"
                        onClick={() => {
                          setShowCreateFolder(true);
                          setFolderError(null);
                        }}
                        className="flex min-h-[140px] flex-col items-center justify-center rounded-2xl border border-dashed border-white/[0.08] bg-transparent p-5 text-slate-500 transition hover:border-blue-500/30 hover:text-blue-400"
                      >
                        <svg className="mb-2 h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
                        </svg>
                        <span className="text-sm font-medium">Nueva carpeta</span>
                      </button>
                    </div>
                  )}
                </div>
              ) : activeTool === "storage" && activeFolderId ? (
                /* Storage tool — folder explorer: subfolders grid + files + breadcrumb */
                <div className="w-full py-2 sm:py-4">
                  {/* Dynamic breadcrumb */}
                  <div className="mb-5 flex flex-wrap items-center gap-1.5 text-sm">
                    <button
                      type="button"
                      onClick={backToDashboard}
                      className="rounded-lg px-2 py-1 text-slate-400 transition hover:bg-white/5 hover:text-white"
                    >
                      ← Raíz
                    </button>
                    {folderPath.map((f, i) => (
                      <span key={f.id} className="flex items-center gap-1.5">
                        <svg className="h-3 w-3 text-slate-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                        </svg>
                        {i === folderPath.length - 1 ? (
                          <span className="rounded-lg px-2 py-1 font-medium text-white">
                            {folderIcon(f.name)} {f.name}
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => openFolderById(f.id)}
                            className="rounded-lg px-2 py-1 text-slate-400 transition hover:bg-white/5 hover:text-white"
                          >
                            {f.name}
                          </button>
                        )}
                      </span>
                    ))}
                  </div>

                  {/* Folder contents: subfolders + upload + files (always visible) */}
                  {isLoadingFolders ? (
                    <p className="py-8 text-center text-sm text-slate-500">Cargando…</p>
                  ) : (
                    <>
                      {/* Subfolders grid */}
                      {subfolders.length > 0 && (
                        <div className="mb-6">
                          <p className="mb-2 px-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">
                            Subcarpetas ({subfolders.length})
                          </p>
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                            {subfolders.map((folder) => (
                              <div
                                key={folder.id}
                                className="group relative flex items-center gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] px-4 py-3 transition hover:border-blue-500/25"
                              >
                                <button
                                  type="button"
                                  onClick={() => openFolderById(folder.id)}
                                  className="flex min-w-0 flex-1 items-center gap-3 text-left"
                                >
                                  <span className="text-lg">{folderIcon(folder.name)}</span>
                                  <span className="min-w-0">
                                    <span className="block truncate text-sm font-medium text-slate-200">{folder.name}</span>
                                    <span className="block text-xs text-slate-600">
                                      {new Date(folder.updatedAt).toLocaleDateString("es-CO", { day: "numeric", month: "short" })}
                                    </span>
                                  </span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteFolderById(folder.id)}
                                  aria-label="Eliminar carpeta"
                                  className="shrink-0 rounded-lg p-2.5 text-slate-600 transition hover:bg-red-500/10 hover:text-red-400 md:opacity-0 md:group-hover:opacity-100"
                                >
                                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M14.74 9l-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 01-2.244 2.077H8.084a2.25 2.25 0 01-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 00-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 013.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 00-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 00-7.5 0" />
                                  </svg>
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Action bar: create subfolder */}
                      <div className="mb-4 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => { setShowCreateFolder(true); setFolderError(null); }}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.02] px-3 py-2 text-sm text-slate-400 transition hover:border-blue-500/30 hover:text-blue-400"
                        >
                          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
                          </svg>
                          Nueva subcarpeta
                        </button>
                      </div>

                      {/* Upload zone — ALWAYS visible */}
                      <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-white/[0.12] bg-white/[0.02] px-4 py-8 text-center transition hover:border-blue-500/40 hover:bg-blue-500/[0.04]">
                        <input
                          key={fileInputKey}
                          ref={fileInputRef}
                          type="file"
                          multiple
                          accept={ACCEPTED_EXTENSIONS.join(",")}
                          className="hidden"
                          onChange={(e) => {
                            if (e.target.files && e.target.files.length > 0) {
                              void handleUploadFiles(e.target.files);
                            }
                          }}
                        />
                        <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-blue-500/10 ring-1 ring-blue-500/20">
                          <svg className="h-5 w-5 text-blue-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5" />
                          </svg>
                        </div>
                        <p className="text-sm font-medium text-slate-200">
                          {isUploading ? (uploadProgress ?? "Subiendo archivos…") : "Arrastra archivos o haz clic para subir"}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          PDF, DWG, DXF, IFC, XLSX, imágenes · IFC hasta 100 MB · Revit (.rvt) hasta 300 MB
                        </p>
                        <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                          <button
                            type="button"
                            onClick={() => zipInputRef.current?.click()}
                            disabled={isUploading}
                            className="rounded-lg border border-blue-500/30 bg-blue-500/10 px-3 py-1.5 text-xs font-semibold text-blue-200 transition hover:bg-blue-500/20 disabled:opacity-50"
                          >
                            📂 Importar proyecto (ZIP)
                          </button>
                          <span className="text-[10px] text-slate-500">
                            Trae tu proyecto ya trabajado — se recrea la estructura de carpetas completa
                          </span>
                        </div>
                        <input
                          ref={zipInputRef}
                          type="file"
                          accept=".zip"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) void handleImportZip(f);
                          }}
                        />
                      </label>

                      {isUploading && uploadProgress && (
                        <div className="mt-3 rounded-lg border border-blue-500/20 bg-blue-500/5 px-3 py-2">
                          <p className="text-xs font-medium text-blue-300">{uploadProgress}</p>
                          <p className="mt-1 text-[10px] text-slate-500">
                            Subida por partes con reintentos automáticos — puedes seguir navegando.
                          </p>
                        </div>
                      )}

                      {uploadError && (
                        <p className="mt-3 rounded-lg border border-red-500/20 bg-red-500/5 px-3 py-2 text-sm text-red-400">
                          {uploadError}
                        </p>
                      )}

                      {/* File list */}
                      {files.length > 0 && (
                        <div className="mt-6">
                          <p className="mb-2 px-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">
                            Archivos ({files.length})
                          </p>
                          <ul className="space-y-1.5">
                            {files.map((file) => (
                              <li
                                key={file.id}
                                className="group flex items-center gap-3 rounded-xl border border-white/[0.04] bg-white/[0.02] px-4 py-3"
                              >
                                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/[0.04] text-base">
                                  {fileIcon(file.name)}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handlePreviewFile(file)}
                                  className="min-w-0 flex-1 text-left"
                                >
                                  <p className="truncate text-sm font-medium text-slate-200 hover:text-blue-300">{file.name}</p>
                                  <p className="mt-0.5 text-xs text-slate-600">
                                    {formatFileSize(file.sizeBytes)} ·{" "}
                                    {new Date(file.createdAt).toLocaleDateString("es-CO", { day: "numeric", month: "short" })}
                                  </p>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handlePreviewFile(file)}
                                  aria-label="Vista previa"
                                  className="shrink-0 rounded-lg p-2.5 text-slate-500 transition hover:bg-white/5 hover:text-blue-400"
                                >
                                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M2.036 12.322a1.012 1.012 0 010-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178z" />
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                                  </svg>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDownloadFile(file.id)}
                                  aria-label="Descargar"
                                  className="shrink-0 rounded-lg p-2.5 text-slate-500 transition hover:bg-white/5 hover:text-blue-400"
                                >
                                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5M16.5 12L12 16.5m0 0L7.5 12m4.5 4.5V3" />
                                  </svg>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => requestDeleteFile(file.id)}
                                  aria-label={confirmDeleteId === file.id ? "Confirmar eliminación" : "Eliminar archivo"}
                                  title={confirmDeleteId === file.id ? "Clic de nuevo para confirmar" : "Eliminar"}
                                  className={`shrink-0 rounded-lg px-2.5 py-2 text-xs font-semibold transition md:opacity-0 md:transition md:group-hover:opacity-100 ${
                                    confirmDeleteId === file.id
                                      ? "bg-red-500 text-white opacity-100"
                                      : "p-2.5 text-slate-500 hover:bg-red-500/10 hover:text-red-400"
                                  }`}
                                >
                                  {confirmDeleteId === file.id ? "¿Borrar?" : null}
                                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M14.74 9l-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 01-2.244 2.077H8.084a2.25 2.25 0 01-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 00-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 013.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 00-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 00-7.5 0" />
                                  </svg>
                                </button>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </>
                  )}
                </div>
              ) : isLoadingConversations && activeProjectSlug ? (
                <div className="my-auto flex w-full justify-center py-12">
                  <p className="text-sm text-slate-500">Cargando conversaciones…</p>
                </div>
              ) : activeTool === "costos" ? (
                <CostosTool
                  initialPrompt={pendingBudgetPrompt ?? undefined}
                  projectSlug={activeProjectSlug ?? undefined}
                  onGenerateSchedule={activeProjectSlug ? (ctx) => {
                    setPendingScheduleContext(ctx);
                    setActiveTool("seguimiento");
                  } : undefined}
                />
              ) : activeTool === "diseno" ? (
                <DesignTool projectSlug={activeProjectSlug ?? undefined} />
              ) : activeTool === "pasaporte" ? (
                <PassportTool onOpenDesign={() => setActiveTool("diseno")} projectSlug={activeProjectSlug ?? undefined} />
              ) : activeTool === "kit" ? (
                <KitTool projectSlug={activeProjectSlug ?? undefined} onNavigate={(t) => setActiveTool(t as ToolId)} />
              ) : activeTool === "estructural" ? (
                <StructuralTool projectSlug={activeProjectSlug ?? undefined} onOpenDesign={() => setActiveTool("diseno")} />
              ) : activeTool === "mantenimiento" ? (
                <MaintenanceTool projectSlug={activeProjectSlug ?? "proyecto"} projectName={activeProject?.name ?? ""} />
              ) : activeTool === "seguimiento" ? (
                activeProjectSlug ? (
                  <GanttTool
                    projectSlug={activeProjectSlug}
                    initialBudgetContext={pendingScheduleContext ?? undefined}
                    onOpenIfcWithHighlights={openIfcWithHighlights}
                  />
                ) : (
                  <div className="py-8 text-center text-sm text-slate-500">
                    Selecciona un proyecto para ver el cronograma.
                  </div>
                )
              ) : activeTool === "bitacora" ? (
                activeProjectSlug ? (
                  <BitacoraTool projectSlug={activeProjectSlug} />
                ) : (
                  <div className="py-8 text-center text-sm text-slate-500">
                    Selecciona un proyecto para llevar la bitácora.
                  </div>
                )
              ) : activeTool === "control" ? (
                activeProjectSlug ? (
                  <ControlTool projectSlug={activeProjectSlug} onOpenInViewer={async (globalIds) => {
                    // Encuentra el primer archivo IFC del proyecto y ábrelo con highlights
                    try {
                      const folders = await (await fetch(`/api/projects/${encodeURIComponent(activeProjectSlug)}/folders`)).json();
                      for (const f of (folders?.folders ?? [])) {
                        const files = await (await fetch(`/api/folders/${f.id}/files`)).json();
                        const ifc = (files?.files ?? []).find((x: { name: string }) => x.name?.toLowerCase().endsWith(".ifc"));
                        if (ifc) { void openIfcWithHighlights(ifc.id, globalIds); return; }
                      }
                    } catch { /* no IFC found */ }
                  }} />
                ) : (
                  <div className="py-8 text-center text-sm text-slate-500">
                    Selecciona un proyecto para ver el control de obra.
                  </div>
                )
              ) : (
                <div className="w-full space-y-6 pb-4">
                  {activeTool === "normativa" && activeProjectSlug && (
                    <div className="space-y-5">
                      <VisualConsultant projectSlug={activeProjectSlug} />
                      <div className="flex items-center gap-3" aria-hidden>
                        <div className="h-px flex-1 bg-white/[0.06]" />
                        <span className="text-[10px] font-medium uppercase tracking-[0.16em] text-slate-600">
                          o consulta la biblioteca por texto
                        </span>
                        <div className="h-px flex-1 bg-white/[0.06]" />
                      </div>
                    </div>
                  )}
                  {activeProjectSlug && showMemory && (
                    <MemoryPanel
                      memories={memories}
                      open={showMemory}
                      onToggle={() => setShowMemory(false)}
                      newMemory={newMemory}
                      setNewMemory={setNewMemory}
                      onAdd={activeFolderSlug ? handleAddFolderMemory : handleAddMemory}
                      onDelete={activeFolderSlug ? handleDeleteFolderMemory : handleDeleteMemory}
                      isSaving={isSavingMemory}
                    />
                  )}
                  {messages.length > 0 ? (
                    messages.map((msg, i) =>
                      msg.role === "user" ? (
                        <div key={i} className="flex justify-end">
                          <div className="max-w-[88%] rounded-2xl rounded-br-md bg-gradient-to-br from-blue-600 to-blue-700 px-4 py-3.5 text-sm leading-relaxed text-white shadow-lg shadow-blue-900/25 ring-1 ring-blue-500/20 sm:max-w-[80%]">
                            {msg.content}
                          </div>
                        </div>
                      ) : (
                        <div key={i} className="flex gap-3 sm:gap-3.5">
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-blue-700 text-[10px] font-bold text-white shadow-md shadow-blue-900/40 ring-1 ring-blue-400/20">
                            OH
                          </div>
                          <div className="max-w-[88%] rounded-2xl rounded-tl-md border border-white/[0.08] bg-[#0a1120]/90 px-4 py-4 text-sm leading-relaxed text-slate-300 shadow-sm sm:max-w-[80%]">
                            <AssistantMessage content={msg.content} />
                          </div>
                        </div>
                      ),
                    )
                  ) : (
                    <div className="my-auto flex w-full justify-center py-12">
                      <p className="text-sm text-slate-500">
                        Escriba una consulta para comenzar.
                      </p>
                    </div>
                  )}
                  {isLoading && (
                    <div className="flex gap-3 sm:gap-3.5">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-blue-700 text-[10px] font-bold text-white shadow-md shadow-blue-900/40">
                        OH
                      </div>
                      <div className="max-w-[88%] rounded-2xl rounded-tl-md border border-white/[0.08] bg-[#0a1120]/90 px-4 py-4 text-sm text-slate-500 sm:max-w-[80%]">
                        <span className="inline-flex items-center gap-2">
                          <span className="flex gap-1">
                            <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-blue-400 [animation-delay:0ms]" />
                            <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-blue-400 [animation-delay:150ms]" />
                            <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-blue-400 [animation-delay:300ms]" />
                          </span>
                          Consultando {activeScopeLabel}…
                        </span>
                      </div>
                    </div>
                  )}
                  {error && (
                    <div className="rounded-xl border border-red-500/20 bg-red-500/5 px-4 py-3 text-center text-sm text-red-400">
                      {error}
                    </div>
                  )}
                  {!error && lastProvider && !isLoading && (
                    <p className="text-center text-[10px] text-slate-600">
                      ⚡ Respondió {lastProvider}
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>

          {showComposer && (
          <div className="shrink-0 border-t border-white/[0.04] bg-[#050b14]/60 px-4 pb-[calc(env(safe-area-inset-bottom)+1rem)] pt-3 backdrop-blur-xl sm:px-6 sm:pb-[calc(env(safe-area-inset-bottom)+1.5rem)]">
            <div className={`mx-auto w-full ${showHero ? "max-w-5xl" : "max-w-3xl"}`}>
              <div className="relative flex items-end rounded-2xl border border-white/[0.08] bg-[#0a1120]/90 shadow-2xl shadow-black/30 ring-1 ring-white/[0.04] backdrop-blur-sm transition focus-within:border-blue-500/40 focus-within:ring-blue-500/15">
                <textarea
                  ref={textareaRef}
                  rows={1}
                  value={input}
                  onChange={(e) => {
                    setInput(e.target.value);
                    autoGrowTextarea();
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      sendMessage(input);
                    }
                  }}
                  placeholder="Pregunte sobre normativa, estructuras, concreto, mampostería, geotecnia, diseño sísmico y construcción..."
                  disabled={isLoading}
                  className="max-h-36 min-h-[54px] flex-1 resize-none bg-transparent px-4 py-3.5 text-base text-slate-200 placeholder:text-slate-500 focus:outline-none disabled:opacity-50 sm:px-5 sm:text-sm"
                />
                <button
                  type="button"
                  aria-label="Enviar mensaje"
                  disabled={!input.trim() || isLoading}
                  onClick={() => sendMessage(input)}
                  className="m-2 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-blue-600 text-white shadow-lg shadow-blue-900/40 transition hover:from-blue-400 hover:to-blue-500 disabled:cursor-not-allowed disabled:opacity-30 disabled:shadow-none"
                >
                  <Icon className="h-4 w-4" strokeWidth={2}>
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M6 12L3.269 3.126A59.768 59.768 0 0121.485 12 59.77 59.77 0 013.27 20.876L5.999 12zm0 0h7.5"
                    />
                  </Icon>
                </button>
              </div>
              <p className="mt-3 text-center text-[11px] leading-relaxed text-slate-600 sm:text-xs">
                Las respuestas son una ayuda técnica basada en documentación procesada. Siempre verifique el
                texto oficial de la normativa aplicable.
              </p>
            </div>
          </div>
          )}
        </main>
      </div>

      {/* ===== History Panel (right side) — only in normativa/hero mode ===== */}
      {showHistoryPanel && (showHero || activeTool === "normativa") && (
        <>
          {/* Mobile backdrop */}
          <div
            className="fixed inset-0 z-40 bg-black/60 lg:hidden"
            onClick={() => setShowHistoryPanel(false)}
          />
          <aside
            className="fixed inset-y-0 right-0 z-50 flex w-80 flex-col border-l border-white/[0.06] bg-[#0a1120] lg:static lg:z-auto lg:w-72 lg:shrink-0"
          >
            <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3">
              <p className="text-sm font-semibold text-slate-200">🕘 Historial</p>
              <button
                type="button"
                onClick={() => setShowHistoryPanel(false)}
                className="flex h-7 w-7 items-center justify-center rounded-md bg-white/5 text-slate-400 hover:text-white"
              >
                ✕
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-3">
              {chatHistory.length === 0 ? (
                <p className="mt-8 text-center text-sm text-slate-600">
                  Aún no tienes consultas guardadas.
                  <br />
                  Haz una pregunta al Consultor Normativo.
                </p>
              ) : (
                <div className="space-y-2">
                  <p className="px-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    Últimas {chatHistory.length} consultas
                  </p>
                  {chatHistory.map((entry, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => {
                        setInput(entry.question);
                        // On mobile, close panel so they can see the input.
                        // On desktop, keep it open for browsing.
                        if (window.innerWidth < 1024) setShowHistoryPanel(false);
                      }}
                      className="block w-full rounded-lg border border-white/[0.04] bg-white/[0.01] p-3 text-left transition hover:border-blue-500/20 hover:bg-blue-500/[0.04]"
                    >
                      <div className="flex items-center gap-1.5">
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-500/10 text-[10px] font-bold text-blue-400">
                          {i + 1}
                        </span>
                        <p className="line-clamp-2 flex-1 text-xs font-medium text-slate-200">
                          {entry.question}
                        </p>
                      </div>
                      <p className="mt-1.5 line-clamp-2 pl-6.5 text-[11px] text-slate-500" style={{ paddingLeft: "1.65rem" }}>
                        {entry.answer}
                      </p>
                      <p className="mt-1.5 pl-6.5 text-[10px] text-slate-600" style={{ paddingLeft: "1.65rem" }}>
                        {new Date(entry.timestamp).toLocaleDateString("es-CO", {
                          day: "numeric",
                          month: "short",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </p>
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      localStorage.removeItem(CHAT_HISTORY_KEY);
                      setChatHistory([]);
                    }}
                    className="mt-3 w-full rounded-lg border border-red-500/20 bg-red-500/5 px-3 py-2 text-xs text-red-400 transition hover:bg-red-500/10"
                  >
                    🗑 Limpiar historial
                  </button>
                </div>
              )}
            </div>
          </aside>
        </>
      )}

      {showCreateProject && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="new-project-title"
            className="w-full max-w-md rounded-2xl border border-white/[0.08] bg-[#0a1120] p-6 shadow-2xl"
          >
            <h3 id="new-project-title" className="text-lg font-semibold text-white">
              Nuevo Proyecto
            </h3>
            <p className="mt-1 text-sm text-slate-500">
              Ingrese el nombre del proyecto. El identificador se generará automáticamente.
            </p>
            <input
              type="text"
              value={newProjectName}
              onChange={(e) => setNewProjectName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleCreateProject();
                }
              }}
              placeholder="Ej. Edificio Residencial Norte"
              autoFocus
              disabled={isCreatingProject}
              className="mt-4 w-full rounded-xl border border-white/[0.08] bg-[#050b14] px-4 py-3 text-base text-slate-200 placeholder:text-slate-600 focus:border-blue-500/40 focus:outline-none disabled:opacity-50 sm:text-sm"
            />

            <p className="mt-4 text-xs font-medium text-slate-400">
              Carpetas iniciales (opcional):
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {FOLDER_TEMPLATE.map((suggestion) => {
                const checked = selectedTemplateFolders.includes(suggestion);
                return (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => {
                      setSelectedTemplateFolders((prev) =>
                        prev.includes(suggestion)
                          ? prev.filter((s) => s !== suggestion)
                          : [...prev, suggestion],
                      );
                    }}
                    disabled={isCreatingProject}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-xs font-medium transition disabled:opacity-50 ${
                      checked
                        ? "border-blue-500/40 bg-blue-500/15 text-blue-200"
                        : "border-white/[0.08] bg-white/[0.03] text-slate-500 hover:text-slate-300"
                    }`}
                  >
                    <span>{folderIcon(suggestion)}</span>
                    {suggestion}
                    {checked && (
                      <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
                      </svg>
                    )}
                  </button>
                );
              })}
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-400">Ciudad (para el mapa de obras)</label>
              <input
                type="text"
                value={newProjectCity}
                onChange={(e) => setNewProjectCity(e.target.value)}
                placeholder="Ej. Bogotá"
                className="w-full rounded-lg border border-white/[0.1] bg-[#050b14] px-3 py-2 text-sm text-slate-200 placeholder:text-slate-600 focus:border-blue-500/40 focus:outline-none"
              />
            </div>

            {projectError && (
              <p className="mt-3 text-sm text-red-400">{projectError}</p>
            )}
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowCreateProject(false);
                  setNewProjectName("");
      setNewProjectCity("");
                  setProjectError(null);
                }}
                disabled={isCreatingProject}
                className="rounded-xl px-4 py-2 text-sm text-slate-400 transition hover:bg-white/5 hover:text-white disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleCreateProject}
                disabled={!newProjectName.trim() || isCreatingProject}
                className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isCreatingProject ? "Creando…" : "Crear proyecto"}
              </button>
            </div>
          </div>
        </div>
      )}

      {projectToDelete && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-md rounded-2xl border border-white/[0.08] bg-[#0a1120] p-6 shadow-2xl"
          >
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-red-500/10 ring-1 ring-red-500/20">
              <svg className="h-6 w-6 text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" />
              </svg>
            </div>
            <h3 className="text-lg font-semibold text-white">Eliminar proyecto</h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-400">
              Esta acción eliminará permanentemente el proyecto{" "}
              <span className="font-medium text-slate-200">"{projectToDelete.name}"</span>{" "}
              y todos sus carpetas, archivos y conversaciones. No se puede deshacer.
            </p>
            <p className="mt-4 text-xs font-medium text-slate-400">
              Para confirmar, escribe el nombre del proyecto:
            </p>
            <input
              type="text"
              value={deleteConfirmText}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
              placeholder={projectToDelete.name}
              autoFocus
              disabled={isDeletingProject}
              className="mt-2 w-full rounded-xl border border-white/[0.08] bg-[#050b14] px-4 py-2.5 text-base text-slate-200 placeholder:text-slate-600 focus:border-red-500/40 focus:outline-none disabled:opacity-50 sm:text-sm"
            />
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setProjectToDelete(null);
                  setDeleteConfirmText("");
                }}
                disabled={isDeletingProject}
                className="rounded-xl px-4 py-2 text-sm text-slate-400 transition hover:bg-white/5 hover:text-white disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleDeleteProject}
                disabled={deleteConfirmText !== projectToDelete.name || isDeletingProject}
                className="rounded-xl bg-red-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isDeletingProject ? "Eliminando…" : "Eliminar proyecto"}
              </button>
            </div>
          </div>
        </div>
      )}

      {showCreateFolder && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="new-folder-title"
            className="w-full max-w-md rounded-2xl border border-white/[0.08] bg-[#0a1120] p-6 shadow-2xl"
          >
            <h3 id="new-folder-title" className="text-lg font-semibold text-white">
              Nueva Carpeta
            </h3>
            <p className="mt-1 text-sm text-slate-500">
              Organiza un área del proyecto. Cada carpeta tiene su propio chat y memoria.
            </p>
            <input
              type="text"
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleCreateFolder(newFolderName);
                }
              }}
              placeholder="Ej. Cimentación, Legal, Costos…"
              autoFocus
              disabled={isCreatingFolder}
              className="mt-4 w-full rounded-xl border border-white/[0.08] bg-[#050b14] px-4 py-3 text-base text-slate-200 placeholder:text-slate-600 focus:border-blue-500/40 focus:outline-none disabled:opacity-50 sm:text-sm"
            />
            <div className="mt-3 flex flex-wrap gap-1.5">
              {FOLDER_TEMPLATE.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => setNewFolderName(suggestion)}
                  disabled={isCreatingFolder}
                  className="rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-1 text-xs text-slate-400 transition hover:border-blue-500/25 hover:text-white"
                >
                  {folderIcon(suggestion)} {suggestion}
                </button>
              ))}
            </div>
            {folderError && (
              <p className="mt-3 text-sm text-red-400">{folderError}</p>
            )}
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowCreateFolder(false);
                  setNewFolderName("");
                  setFolderError(null);
                }}
                disabled={isCreatingFolder}
                className="rounded-xl px-4 py-2 text-sm text-slate-400 transition hover:bg-white/5 hover:text-white disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => handleCreateFolder(newFolderName)}
                disabled={!newFolderName.trim() || isCreatingFolder}
                className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isCreatingFolder ? "Creando…" : "Crear carpeta"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Document preview modal */}
      {previewFile && (() => {
        const isIfc = previewKind(previewFile.name, previewFile.mimeType) === "ifc";
        return (
        <div className="fixed inset-0 z-[70] flex flex-col bg-black/80 backdrop-blur-sm">
          <div className="flex shrink-0 items-center justify-between border-b border-white/[0.06] px-4 py-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="text-lg">{fileIcon(previewFile.name)}</span>
              <p className="truncate text-sm font-medium text-white">{previewFile.name}</p>
              <span className="hidden shrink-0 text-xs text-slate-500 sm:inline">
                {formatFileSize(previewFile.sizeBytes)}
              </span>
              {isIfc && (
                <span className="hidden shrink-0 rounded-full bg-blue-500/15 px-2 py-0.5 text-[10px] font-semibold text-blue-300 sm:inline">
                  Modelo BIM
                </span>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => previewFile && handleDownloadFile(previewFile.id)}
                className="rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-xs font-medium text-slate-300 transition hover:bg-white/[0.06] hover:text-white"
              >
                Descargar
              </button>
              <button
                type="button"
                onClick={() => { setPreviewFile(null); setPreviewUrl(null); setIfcHighlightIds([]); }}
                aria-label="Cerrar"
                className="rounded-lg p-2.5 text-slate-400 transition hover:bg-white/5 hover:text-white"
              >
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          </div>
          {/* min-h móvil: sin esto el contenedor colapsa a 0px y el visor
              DXF/IFC queda sin canvas (flex-1 necesita padre con altura). */}
          <div className="min-h-[60vh] flex-1 overflow-hidden bg-[#050b14] sm:min-h-0">
            {isLoadingPreview ? (
              <div className="flex h-full items-center justify-center">
                <p className="text-sm text-slate-500">Cargando vista previa…</p>
              </div>
            ) : !previewUrl ? (
              <div className="flex h-full items-center justify-center px-4 text-center">
                <div>
                  <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-white/[0.04] text-2xl">
                    {fileIcon(previewFile.name)}
                  </div>
                  <p className="text-sm font-medium text-white">Vista previa no disponible</p>
                  <p className="mt-1 text-sm text-slate-500">
                    Descarga el archivo para verlo.
                  </p>
                </div>
              </div>
            ) : isIfc ? (
              <IfcViewer
                url={previewUrl}
                projectSlug={activeProjectSlug ?? undefined}
                fileId={previewFile.id}
                highlightGlobalIds={ifcHighlightIds}
                onGenerateBudget={(ctx) => {
                  setPendingBudgetPrompt(ctx);
                  setPreviewFile(null);
                  setPreviewUrl(null);
                  setIfcHighlightIds([]);
                  setActiveTool("costos");
                }}
                onGenerateSchedule={(ctx) => {
                  setPendingScheduleContext(ctx);
                  setPreviewFile(null);
                  setPreviewUrl(null);
                  setIfcHighlightIds([]);
                  setActiveTool("seguimiento");
                }}
              />
            ) : previewKind(previewFile.name, previewFile.mimeType) === "pdf" ? (
              <iframe src={previewUrl} className="h-full w-full" title={previewFile.name} />
            ) : previewKind(previewFile.name, previewFile.mimeType) === "image" ? (
              <div className="flex h-full items-center justify-center overflow-auto p-4">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={previewUrl} alt={previewFile.name} className="max-h-full max-w-full rounded-lg" />
              </div>
            ) : isExcelFile(previewFile.name) ? (
              <ExcelPreview url={previewUrl} filename={previewFile.name} />
            ) : previewKind(previewFile.name, previewFile.mimeType) === "office" ? (
              <iframe
                src={`https://view.officeapps.office.com/op/embed.aspx?src=${encodeURIComponent(previewUrl)}`}
                className="h-full w-full"
                title={previewFile.name}
              />
            ) : previewKind(previewFile.name, previewFile.mimeType) === "revit" ? (
              <div className="flex h-full items-center justify-center px-4">
                <div className="max-w-md text-center">
                  <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-blue-500/10 text-4xl ring-1 ring-blue-500/20">
                    🏭
                  </div>
                  <p className="text-base font-semibold text-white">Modelo de Revit</p>
                  <p className="mt-1 text-sm text-slate-400">{previewFile.name}</p>
                  <p className="mt-4 text-sm text-slate-500">
                    Los archivos <strong className="text-slate-300">.rvt</strong> son formato
                    propietario de Autodesk Revit y no pueden visualizarse directamente en el
                    navegador.
                  </p>
                  <div className="mt-5 rounded-xl border border-blue-500/20 bg-blue-500/5 p-4 text-left">
                    <p className="text-xs font-semibold text-blue-300">💡 Para visualizar este modelo en ObraHub:</p>
                    <ol className="mt-2 space-y-1.5 text-xs text-slate-400">
                      <li>1. En Revit: <strong>Archivo → Exportar → IFC</strong></li>
                      <li>2. Sube el archivo <strong className="text-cyan-300">.ifc</strong> exportado a esta carpeta</li>
                      <li>3. Haz clic en el archivo IFC — se abrirá el visor 3D completo</li>
                    </ol>
                  </div>
                  <button
                    type="button"
                    onClick={() => previewFile && handleDownloadFile(previewFile.id)}
                    className="mt-4 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-blue-500"
                  >
                    Descargar modelo .rvt
                  </button>
                </div>
              </div>
            ) : previewKind(previewFile.name, previewFile.mimeType) === "cad" ? (
              previewFile.name.toLowerCase().endsWith(".dxf") ? (
                <DxfPreview url={previewUrl} filename={previewFile.name} />
              ) : (
                // .dwg — convert to DXF in-browser via libredwg WASM, then render.
                <DwgPreview url={previewUrl} filename={previewFile.name} />
              )
            ) : (
              <div className="flex h-full items-center justify-center px-4 text-center">
                <p className="text-sm text-slate-500">Vista previa no disponible. Descarga el archivo.</p>
              </div>
            )}
          </div>
        </div>
        );
      })()}
    </div>
  );
}
