"use client";

import { useRef, useState } from "react";
import type { PlanSpace } from "@/lib/plan-map";

/**
 * 📍 El plano con sus espacios numerados encima.
 *
 * - Solo lectura (highlight): los espacios de una actividad quedan pintados de verde y los demás en gris.
 * - Editable: se toca un espacio para elegirlo, se arrastra para moverlo, se estira de la esquina para
 *   cambiarle el tamaño y se toca un sitio vacío del plano para agregar uno.
 * Todo quien no sabe leer planos necesita ver DÓNDE: esto se lo enseña.
 */
export function PlanMapCanvas({
  imagen,
  espacios,
  highlight,
  selectedId,
  onSelect,
  onAdd,
  onMove,
  onResize,
  maxHeight = 420,
}: {
  imagen: string;
  espacios: PlanSpace[];
  /** ids de los espacios que se quieren resaltar */
  highlight?: number[];
  selectedId?: number | null;
  onSelect?: (id: number) => void;
  onAdd?: (x: number, y: number) => void;
  onMove?: (id: number, x: number, y: number) => void;
  onResize?: (id: number, w: number, h: number) => void;
  maxHeight?: number;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [aspect, setAspect] = useState(1.4);
  const editable = !!(onMove || onAdd || onResize);
  const drag = useRef<{ id: number; mode: "move" | "resize"; sx: number; sy: number; x: number; y: number; w: number; h: number } | null>(null);

  const rel = (e: React.PointerEvent) => {
    const r = boxRef.current?.getBoundingClientRect();
    if (!r) return { x: 0, y: 0, w: 1, h: 1 };
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height, w: r.width, h: r.height };
  };
  const startDrag = (e: React.PointerEvent, s: PlanSpace, mode: "move" | "resize") => {
    if (!editable) return;
    e.stopPropagation();
    e.preventDefault();
    onSelect?.(s.id);
    drag.current = { id: s.id, mode, sx: e.clientX, sy: e.clientY, x: s.x, y: s.y, w: s.w, h: s.h };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const moveDrag = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const r = boxRef.current?.getBoundingClientRect();
    if (!r) return;
    const dx = (e.clientX - d.sx) / r.width, dy = (e.clientY - d.sy) / r.height;
    if (d.mode === "move") onMove?.(d.id, Math.max(0, Math.min(1 - d.w, d.x + dx)), Math.max(0, Math.min(1 - d.h, d.y + dy)));
    else onResize?.(d.id, Math.max(0.03, Math.min(1 - d.x, d.w + dx)), Math.max(0.03, Math.min(1 - d.y, d.h + dy)));
  };
  const endDrag = () => { drag.current = null; };

  return (
    <div
      ref={boxRef}
      className={`relative w-full select-none overflow-hidden rounded-xl border border-white/15 bg-white ${editable && onAdd ? "cursor-crosshair" : ""}`}
      style={{ aspectRatio: String(aspect), maxHeight }}
      onPointerMove={moveDrag}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onPointerDown={(e) => {
        // toque en un sitio vacío del plano → espacio nuevo
        if (e.target !== e.currentTarget) return;
        if (!onAdd) return;
        const p = rel(e);
        onAdd(Math.max(0, Math.min(1, p.x)), Math.max(0, Math.min(1, p.y)));
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={imagen}
        alt="Plano"
        draggable={false}
        onLoad={(e) => setAspect(e.currentTarget.naturalWidth / Math.max(1, e.currentTarget.naturalHeight))}
        className="pointer-events-none absolute inset-0 h-full w-full object-fill"
      />
      {espacios.map((s) => {
        const on = highlight?.includes(s.id) ?? false;
        const sel = selectedId === s.id;
        const dim = highlight && !on;
        return (
          <div
            key={s.id}
            role={editable ? "button" : undefined}
            aria-label={`Espacio ${s.id}: ${s.nombre}`}
            onPointerDown={(e) => startDrag(e, s, "move")}
            className={`absolute touch-none ${editable ? "cursor-move" : "pointer-events-none"} ${sel ? "z-20" : "z-10"}`}
            style={{ left: `${s.x * 100}%`, top: `${s.y * 100}%`, width: `${s.w * 100}%`, height: `${s.h * 100}%` }}
          >
            <div
              className={`h-full w-full rounded-md border-2 transition-colors ${
                sel ? "border-amber-400 bg-amber-400/25" : on ? "border-emerald-400 bg-emerald-400/35" : dim ? "border-slate-400/60 bg-slate-500/10" : "border-sky-400/80 bg-sky-400/15"
              }`}
            />
            <span
              className={`absolute left-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full border-2 text-[11px] font-extrabold shadow ${
                sel ? "border-white bg-amber-400 text-slate-950" : on ? "border-white bg-emerald-500 text-white" : "border-white bg-slate-700 text-white"
              }`}
            >
              {s.id}
            </span>
            {sel && editable && onResize && (
              <span
                onPointerDown={(e) => startDrag(e, s, "resize")}
                className="absolute -bottom-1.5 -right-1.5 h-4 w-4 cursor-nwse-resize rounded-full border-2 border-white bg-amber-400"
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
