"use client";

/**
 * 📐 VISOR DE DXF — Dimensión 1 · Documentos.
 *
 * Lee el archivo con lib/cad/dxf-read.ts y lo dibuja en un canvas propio.
 * Por qué no librería: la anterior (WebGL) no dibujaba el texto, dejaba los
 * muros huecos, arrancaba con colores chillones y encerraba mal la vista.
 *
 * Tres formas de ver el mismo dibujo:
 *  - 🖨️ Plano: como sale en papel — tinta sobre blanco, poché gris.
 *  - 🌙 Oscuro: mesa de dibujo — línea clara sobre negro.
 *  - 🎨 Colores: el color de cada capa, como en el CAD.
 * En las tres: panel de capas (apagar, aislar), zoom con rueda y pellizco,
 * desplazamiento, encuadre, escala aproximada y coordenadas del cursor.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { readDxf, type DxfDrawing, type Fig } from "@/lib/cad/dxf-read";
import { destinations } from "@/lib/cad/dxf-nav";

type DxfPreviewProps = { url: string; filename: string };
type Mode = "plano" | "oscuro" | "colores";
/** pantalla = (x·k + tx, −y·k + ty) */
type View = { k: number; tx: number; ty: number };

const MODES: Array<{ id: Mode; label: string; title: string }> = [
  { id: "plano", label: "🖨️ Plano", title: "Como sale en papel: tinta sobre blanco" },
  { id: "oscuro", label: "🌙 Oscuro", title: "Mesa de dibujo: línea clara sobre negro" },
  { id: "colores", label: "🎨 Colores", title: "Color de cada capa, como en el CAD" },
];

/** Color índice de AutoCAD (ACI) → css. Aproximado para la banda 10–249. */
export function aci(n: number): string {
  if (n === 7 || n === 255) return "#ffffff";
  if (n === 0 || n === 256) return "#ffffff";
  if (n >= 250) return ["#333333", "#505050", "#6a6a6a", "#828282", "#bfbfbf"][n - 250] ?? "#999999";
  if (n > 249) return "#999999";
  if (n >= 10) {
    const idx = n - 10, hue = Math.floor(idx / 10) * 15, w = idx % 10;
    if (w === 0) return `hsl(${hue} 100% 50%)`;
    if (w === 1) return `hsl(${hue} 100% 75%)`;
    return `hsl(${hue} ${Math.max(20, 100 - (w - 2) * 16)}% 50%)`;
  }
  return ["#ff0000", "#ffff00", "#00ff00", "#00ffff", "#0000ff", "#ff00ff", "#ffffff", "#7a7a7a", "#a0a0a0"][n - 1] ?? "#ffffff";
}

type Box = { x0: number; y0: number; x1: number; y1: number };
const boxOf = (f: Fig): Box => {
  if (f.type === "line") return { x0: Math.min(f.x1, f.x2), y0: Math.min(f.y1, f.y2), x1: Math.max(f.x1, f.x2), y1: Math.max(f.y1, f.y2) };
  if (f.type === "circle" || f.type === "arc") return { x0: f.cx - f.r, y0: f.cy - f.r, x1: f.cx + f.r, y1: f.cy + f.r };
  if (f.type === "text") { const w = f.s.length * f.h * 0.7; return { x0: f.x, y0: f.y - f.h, x1: f.x + w, y1: f.y + f.h }; }
  const xs = f.pts.map((p) => p[0]), ys = f.pts.map((p) => p[1]);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
};

type Style = { ink: string; fill: string; paper: string; heavy: string; colored: boolean; faint: string };
const STYLE: Record<Mode, Style> = {
  plano: { ink: "#1d2530", fill: "#c9d1dc", paper: "#ffffff", heavy: "#0b1017", colored: false, faint: "#8a94a3" },
  oscuro: { ink: "#d7e1ee", fill: "#33445c", paper: "#0d1219", heavy: "#ffffff", colored: false, faint: "#7d8a9c" },
  colores: { ink: "#ffffff", fill: "#ffffff", paper: "#111418", heavy: "#ffffff", colored: true, faint: "#ffffff" },
};

const MIN_TEXT_PX = 2.6; // por debajo de esto el rótulo es ruido: se omite hasta acercar
const FONT = '"Segoe UI", Arial, Helvetica, sans-serif';

/** Repinta todo. `hidden` son las capas apagadas; `dpr` es la densidad de puntos del monitor. */
function draw(ctx: CanvasRenderingContext2D, d: DxfDrawing, v: View, st: Style, hidden: Set<string>, W: number, H: number, dpr = 1) {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = st.paper;
  ctx.fillRect(0, 0, W, H);
  ctx.setTransform(v.k * dpr, 0, 0, -v.k * dpr, v.tx * dpr, v.ty * dpr);
  const px = 1 / v.k; // un píxel de pantalla, en unidades de dibujo
  const vis = new Map<string, string>(); // capa → color resuelto
  // en tinta única, las instalaciones se pierden sobre la línea del muro: llevan su tinta propia (como en un plano impreso a color)
  const inkOf = (layer: string): string | null => {
    if (/^I-?ELEC/.test(layer)) return st.colored ? null : "#b45309";
    if (/^I-?(HIDR|SANI|AGUA|GAS)/.test(layer)) return st.colored ? null : "#1d4ed8";
    if (/^A-?(COTAS|EJES|ROTULO)/.test(layer)) return st.colored ? null : st.faint;
    return null;
  };
  const colorOf = (f: Fig): string => {
    const special = f.type !== "solid" ? inkOf(f.layer) : null;
    if (special) return special;
    if (!st.colored) return f.type === "solid" ? st.fill : f.lw >= 35 ? st.heavy : st.ink;
    let c = vis.get(f.layer);
    if (!c) {
      const L = d.layers.find((l) => l.name === f.layer);
      c = aci(f.color === 256 ? (L?.color ?? 7) : f.color);
      vis.set(f.layer, c);
    }
    return c;
  };
  const ltOf = (layer: string, lt: string) => d.linetypes.get(lt || d.layers.find((l) => l.name === layer)?.linetype || "");
  const setDash = (layer: string, lt: string) => {
    const pat = ltOf(layer, lt);
    if (!pat || !pat.length || pat.every((p) => p >= 0)) { ctx.setLineDash([]); return; }
    const pxs = pat.map((p) => Math.abs(p) * v.k);
    if (pxs.reduce((a, b) => a + b, 0) < 8) { ctx.setLineDash([]); return; } // de lejos una línea de puntos se ve igual que una continua
    ctx.setLineDash(pxs);
  };
  const onScreen = (b: Box) => {
    const x0 = b.x0 * v.k + v.tx, x1 = b.x1 * v.k + v.tx, y0 = -b.y1 * v.k + v.ty, y1 = -b.y0 * v.k + v.ty;
    return x1 >= 0 && x0 <= W && y1 >= 0 && y0 <= H;
  };

  // 1) rellenos · 2) líneas · 3) texto (así el rótulo nunca queda tapado)
  ctx.lineWidth = px;
  for (const f of d.figs) {
    if (f.type !== "solid" || hidden.has(f.layer) || f.pts.length < 3) continue;
    ctx.fillStyle = colorOf(f);
    ctx.beginPath();
    ctx.moveTo(f.pts[0][0], f.pts[0][1]);
    for (let i = 1; i < f.pts.length; i++) ctx.lineTo(f.pts[i][0], f.pts[i][1]);
    ctx.closePath();
    ctx.fill();
  }
  for (const f of d.figs) {
    if (f.type === "solid" || f.type === "text" || hidden.has(f.layer)) continue;
    const wide = f.lw >= 35;
    ctx.lineWidth = wide ? 2 * px : px;
    ctx.strokeStyle = colorOf(f);
    if (f.type === "line") {
      if (!onScreen(boxOf(f))) continue;
      setDash(f.layer, f.lt);
      ctx.beginPath(); ctx.moveTo(f.x1, f.y1); ctx.lineTo(f.x2, f.y2); ctx.stroke();
    } else if (f.type === "poly") {
      if (!onScreen(boxOf(f))) continue;
      setDash(f.layer, f.lt);
      ctx.beginPath(); ctx.moveTo(f.pts[0][0], f.pts[0][1]);
      for (let i = 1; i < f.pts.length; i++) ctx.lineTo(f.pts[i][0], f.pts[i][1]);
      if (f.closed) ctx.closePath();
      ctx.stroke();
    } else if (f.type === "circle") {
      const b = boxOf(f); if (!onScreen(b)) continue;
      setDash(f.layer, f.lt);
      ctx.beginPath(); ctx.arc(f.cx, f.cy, f.r, 0, Math.PI * 2); ctx.stroke();
    } else if (f.type === "arc") {
      const b = boxOf(f); if (!onScreen(b)) continue;
      setDash(f.layer, f.lt);
      let a1 = f.a1; while (a1 <= f.a0) a1 += 360;
      ctx.beginPath(); ctx.arc(f.cx, f.cy, f.r, (-f.a0 * Math.PI) / 180, (-a1 * Math.PI) / 180, true); ctx.stroke();
    }
  }
  ctx.setLineDash([]);
  ctx.textBaseline = "alphabetic";
  for (const f of d.figs) {
    if (f.type !== "text" || hidden.has(f.layer)) continue;
    const size = f.h * v.k;
    if (size < MIN_TEXT_PX) continue;
    if (!onScreen(boxOf(f))) continue;
    ctx.save();
    ctx.translate(f.x, f.y);
    ctx.rotate(-f.rot); // el eje y del dibujo va hacia arriba
    ctx.scale(1, -1);
    // el lienzo ya va escalado por el zoom: la letra se da en UNIDADES DEL DIBUJO (no en píxeles)
    ctx.font = `${f.h}px ${FONT}`;
    ctx.fillStyle = colorOf(f);
    const w = ctx.measureText(f.s).width;
    ctx.fillText(f.s, f.halign === 1 ? -w / 2 : f.halign === 2 ? -w : 0, f.valign === 3 ? f.h : f.valign === 2 ? f.h / 2 : f.valign === 1 ? -f.h * 0.2 : 0);
    ctx.restore();
  }
}

function fitView(b: NonNullable<DxfDrawing["bounds"]>, W: number, H: number): View {
  const k = Math.min(W / (b.maxX - b.minX), H / (b.maxY - b.minY)) * 0.95;
  return { k, tx: (W - (b.maxX - b.minX) * k) / 2 - b.minX * k, ty: (H + (b.maxY - b.minY) * k) / 2 + b.minY * k };
}
/** Acerca o aleja manteniendo el punto (mx, my) de pantalla bajo el cursor. */
function zoomAt(v: View, f: number, mx: number, my: number): View {
  const k = Math.min(Math.max(v.k * f, 1e-4), 1e6), r = k / v.k;
  return { k, tx: mx - (mx - v.tx) * r, ty: my - (my - v.ty) * r };
}

export function DxfPreview({ url, filename }: DxfPreviewProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dRef = useRef<DxfDrawing | null>(null);
  const viewRef = useRef<View>({ k: 1, tx: 0, ty: 0 });
  const modeRef = useRef<Mode>("plano");
  const hiddenRef = useRef<Set<string>>(new Set());
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>("plano");
  const [hidden, setHidden] = useState<string[]>([]);
  const [showLayers, setShowLayers] = useState(true);
  const [filter, setFilter] = useState("");
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);
  const [zoom, setZoom] = useState(100);
  const [size, setSize] = useState({ w: 0, h: 0 });

  const repaint = useCallback(() => {
    const c = canvasRef.current, d = dRef.current;
    if (!c || !d) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    const r = c.getBoundingClientRect();
    draw(ctx, d, viewRef.current, STYLE[modeRef.current], hiddenRef.current, r.width, r.height, c.width / Math.max(r.width, 1));
  }, []);

  const applyView = useCallback((v: View) => {
    const d = dRef.current, r = canvasRef.current?.getBoundingClientRect();
    viewRef.current = v;
    if (d?.bounds && r && r.width && r.height) {
      const base = fitView(d.bounds, r.width, r.height).k;
      setZoom(Math.round((v.k / base) * 100));
    }
    repaint();
  }, [repaint]);

  // ── carga ──
  useEffect(() => {
    let cancelled = false;
    setState("loading");
    setError(null);
    fitted.current = false;
    (async () => {
      try {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`No se pudo descargar el archivo (${res.status}).`);
        const buf = await res.arrayBuffer();
        await new Promise((r) => setTimeout(r, 30)); // deja pintar el aviso de "leyendo"
        if (cancelled) return;
        const text = new TextDecoder("utf-8").decode(buf);
        const d = readDxf(text);
        if (!d.figs.length) throw new Error("El archivo no trae figuras que este visor sepa leer.");
        dRef.current = d;
        // las capas que vienen apagadas o congeladas en el archivo siguen apagadas
        const off = d.layers.filter((l) => l.off || l.frozen).map((l) => l.name);
        hiddenRef.current = new Set(off);
        setHidden(off);
        setState("ready");
      } catch (err) {
        if (cancelled) return;
        console.error("DXF load error:", err);
        setError(err instanceof Error ? err.message : "Error al leer el plano DXF");
        setState("error");
      }
    })();
    return () => { cancelled = true; };
  }, [url]);

  // ── tamaño del lienzo y encuadre inicial ──
  useEffect(() => {
    const wrap = wrapRef.current, canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const resize = () => {
      const w = wrap.clientWidth, h = wrap.clientHeight;
      if (!w || !h) return;
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`; canvas.style.height = `${h}px`;
      setSize({ w, h });
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);
    return () => ro.disconnect();
  }, []);

  // al quedar listo el dibujo (y al cambiar el tamaño del lienzo) se encuadra todo
  const fitted = useRef(false);
  useEffect(() => {
    if (state !== "ready" || !size.w || !size.h || !dRef.current?.bounds) return;
    const v = fitted.current ? viewRef.current : fitView(dRef.current.bounds, size.w, size.h);
    fitted.current = true;
    applyView(v);
  }, [state, size, applyView]);
  useEffect(() => { modeRef.current = mode; hiddenRef.current = new Set(hidden); repaint(); }, [mode, hidden, repaint]);

  // ── ratón, rueda, pellizco ──
  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const d = () => dRef.current;
    const pointers = new Map<number, { x: number; y: number }>();
    let drag: { x: number; y: number; v: View; moved: boolean } | null = null;
    let pinch: { dist: number; v: View; mx: number; my: number } | null = null;
    const pos = (e: { clientX: number; clientY: number }) => { const r = c.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };

    const onDown = (e: PointerEvent) => {
      if (!d()) return;
      c.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, pos(e));
      if (pointers.size === 1) drag = { ...pos(e), v: viewRef.current, moved: false };
      else if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinch = { dist: Math.hypot(a.x - b.x, a.y - b.y), v: viewRef.current, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
        drag = null;
      }
    };
    const onMove = (e: PointerEvent) => {
      const p = pos(e);
      if (pointers.has(e.pointerId)) pointers.set(e.pointerId, p);
      if (pinch && pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const dist = Math.hypot(a.x - b.x, a.y - b.y), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        const v = zoomAt(pinch.v, dist / Math.max(pinch.dist, 1), pinch.mx, pinch.my);
        viewRef.current = { ...v, tx: v.tx + (mx - pinch.mx), ty: v.ty + (my - pinch.my) };
        applyView(viewRef.current);
        return;
      }
      if (drag) {
        const dx = p.x - drag.x, dy = p.y - drag.y;
        if (Math.hypot(dx, dy) > 2) drag.moved = true;
        if (drag.moved) applyView({ ...drag.v, tx: drag.v.tx + dx, ty: drag.v.ty + dy });
        return;
      }
      if (d()) {
        const v = viewRef.current;
        setCursor({ x: (p.x - v.tx) / v.k, y: (p.y - v.ty) / -v.k });
      }
    };
    const onUp = (e: PointerEvent) => { pointers.delete(e.pointerId); drag = null; if (pointers.size < 2) pinch = null; };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (!d()) return;
      const p = pos(e);
      const f = e.deltaY === 0 && e.deltaX !== 0 ? 1 : Math.pow(1.0015, -e.deltaY);
      applyView(zoomAt(viewRef.current, f, p.x, p.y));
    };
    const onDbl = (e: MouseEvent) => { const p = pos(e); applyView(zoomAt(viewRef.current, 2, p.x, p.y)); };
    c.addEventListener("pointerdown", onDown);
    c.addEventListener("pointermove", onMove);
    c.addEventListener("pointerup", onUp);
    c.addEventListener("pointercancel", onUp);
    c.addEventListener("wheel", onWheel, { passive: false });
    c.addEventListener("dblclick", onDbl);
    return () => {
      c.removeEventListener("pointerdown", onDown); c.removeEventListener("pointermove", onMove);
      c.removeEventListener("pointerup", onUp); c.removeEventListener("pointercancel", onUp);
      c.removeEventListener("wheel", onWheel); c.removeEventListener("dblclick", onDbl);
    };
  }, [applyView]);

  // ── capas ──
  const layerInfo = useMemo(() => {
    const d = dRef.current;
    if (!d) return [];
    const count = new Map<string, number>();
    for (const f of d.figs) count.set(f.layer, (count.get(f.layer) ?? 0) + 1);
    const names = new Set<string>([...d.layers.map((l) => l.name), ...count.keys()]);
    return [...names].filter((n) => count.has(n) || d.layers.some((l) => l.name === n)).map((name) => {
      const L = d.layers.find((l) => l.name === name);
      return { name, color: L?.color ?? 7, n: count.get(name) ?? 0 };
    });
  }, [state]);
  const shown = layerInfo.filter((l) => l.name.toLowerCase().includes(filter.toLowerCase()));
  const toggle = (name: string) => setHidden((h) => (h.includes(name) ? h.filter((x) => x !== name) : [...h, name]));
  const solo = (name: string) => setHidden((h) => (h.length === layerInfo.length - 1 && !h.includes(name) ? [] : layerInfo.map((l) => l.name).filter((n) => n !== name)));

  const d = dRef.current;
  const upm = d?.unitsPerMetre ?? 1;
  // índice para ir directo a una planta, un corte o una lámina sin buscarlos a ciegas
  const dests = useMemo(() => (dRef.current ? destinations(dRef.current) : []), [state]);
  const groups = (["Plantas", "Cortes y fachadas", "Láminas"] as const).filter((g) => dests.some((x) => x.group === g));
  const goTo = (id: string) => {
    const dest = dests.find((x) => x.id === id), r = canvasRef.current?.getBoundingClientRect();
    if (!dest || !r) return;
    applyView(fitView(dest.box, r.width, r.height));
  };
  const fmtM = (u: number) => (u / upm).toLocaleString("es-CO", { maximumFractionDigits: 2 });
  // escala en pantalla: 1 unidad de dibujo = k px = k·0.0254/96 m en un monitor de 96 ppp
  const baseK = d?.bounds && size.w && size.h ? fitView(d.bounds, size.w, size.h).k : 0;
  const paperScale = baseK ? Math.round(upm / (baseK * (zoom / 100) * 0.0254 / 96)) : 0;

  const btn = "rounded-lg border border-slate-600/60 bg-slate-900/85 px-3 py-1.5 text-xs font-medium text-slate-100 backdrop-blur transition hover:bg-slate-700/70 disabled:opacity-40";

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden bg-[#0a1120]">
      <div ref={wrapRef} className="relative h-full min-h-0 flex-1">
        <canvas ref={canvasRef} className="block cursor-crosshair touch-none" onPointerLeave={() => setCursor(null)} />
        {state === "loading" && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#0a1120]/90 backdrop-blur">
            <div className="w-72 max-w-[90%] text-center">
              <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/10 text-3xl">📐</div>
              <p className="text-sm font-medium text-white">Leyendo el plano…</p>
              <p className="mt-1 text-xs text-slate-400">Descargando y armando el dibujo</p>
            </div>
          </div>
        )}
        {state === "error" && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#0a1120]/90 backdrop-blur">
            <div className="max-w-md px-6 text-center">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-red-500/10 text-2xl">⚠️</div>
              <p className="text-sm font-medium text-white">No se pudo abrir el plano DXF</p>
              <p className="mt-1 text-xs text-slate-400">{error}</p>
              <p className="mt-3 text-[11px] text-slate-500">Guarda el archivo como DXF ASCII (versión 2000 o posterior) y vuelve a intentarlo.</p>
            </div>
          </div>
        )}
      </div>

      {state === "ready" && (
        <>
          {/* barra superior */}
          <div className="pointer-events-none absolute left-3 top-3 z-10 flex items-center gap-2">
            <button type="button" onClick={() => setShowLayers((s) => !s)} className={`${btn} pointer-events-auto`}>Capas {layerInfo.length}</button>
            {groups.length > 0 && (
              <select value="" onChange={(e) => goTo(e.target.value)} title="Ir a una planta, un corte o una lámina" aria-label="Ir a…"
                className={`${btn} pointer-events-auto max-w-[15rem] cursor-pointer`}>
                <option value="">Ir a…</option>
                {groups.map((g) => (
                  <optgroup key={g} label={g}>
                    {dests.filter((x) => x.group === g).map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
                  </optgroup>
                ))}
              </select>
            )}
            <span className="hidden rounded-lg border border-white/[0.08] bg-[#0a1120]/80 px-3 py-1.5 text-xs text-slate-300 backdrop-blur sm:inline">📐 {filename}</span>
          </div>

          {/* forma de ver */}
          <div className="pointer-events-none absolute bottom-10 left-3 z-10 flex flex-wrap items-center gap-1 rounded-xl border border-white/[0.08] bg-[#0a1120]/85 p-1 backdrop-blur">
            {MODES.map((m) => (
              <button key={m.id} type="button" title={m.title} onClick={() => setMode(m.id)}
                className={`pointer-events-auto rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition ${mode === m.id ? "bg-blue-500/20 text-blue-200 ring-1 ring-blue-400/30" : "text-slate-400 hover:bg-white/[0.06] hover:text-slate-200"}`}>
                {m.label}
              </button>
            ))}
          </div>

          {/* zoom */}
          <div className="absolute bottom-10 right-3 z-10 flex flex-col items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#0a1120]/85 p-1 backdrop-blur">
            <button type="button" title="Acercar" className={btn} onClick={() => { const r = canvasRef.current?.getBoundingClientRect(); if (r) applyView(zoomAt(viewRef.current, 1.5, r.width / 2, r.height / 2)); }}>＋</button>
            <button type="button" title="Ajustar a la ventana" className={`${btn} min-w-[3.4rem] text-center`} onClick={() => { const r = canvasRef.current?.getBoundingClientRect(); if (r && d?.bounds) applyView(fitView(d.bounds, r.width, r.height)); }}>{zoom}%</button>
            <button type="button" title="Alejar" className={btn} onClick={() => { const r = canvasRef.current?.getBoundingClientRect(); if (r) applyView(zoomAt(viewRef.current, 1 / 1.5, r.width / 2, r.height / 2)); }}>−</button>
            <button type="button" title="Ajustar a la ventana" className={btn} onClick={() => { const r = canvasRef.current?.getBoundingClientRect(); if (r && d?.bounds) applyView(fitView(d.bounds, r.width, r.height)); }}>🎯</button>
          </div>

          {/* estado */}
          <div className="pointer-events-none absolute bottom-3 left-3 right-3 z-10 flex flex-wrap items-center gap-x-4 gap-y-1 px-1 text-[11px] text-slate-400">
            <span className="tabular-nums">Zoom {zoom}%</span>
            {paperScale > 0 && <span className="tabular-nums">Escala en pantalla ≈ 1:{paperScale.toLocaleString("es-CO")}</span>}
            <span className="tabular-nums">{d?.figs.length.toLocaleString("es-CO")} figuras</span>
            {d?.bounds && <span className="tabular-nums">{fmtM(d.bounds.maxX - d.bounds.minX)} × {fmtM(d.bounds.maxY - d.bounds.minY)} m</span>}
            {cursor && <span className="tabular-nums">X {fmtM(cursor.x)} · Y {fmtM(cursor.y)} m</span>}
            <span className="ml-auto hidden md:inline">Rueda: zoom · Arrastrar: mover · Doble clic: acercar</span>
          </div>

          {/* capas */}
          {showLayers && (
            <div className="absolute right-3 top-3 z-10 flex max-h-[56vh] w-60 flex-col rounded-xl border border-white/[0.06] bg-[#0a1120]/95 backdrop-blur-xl">
              <div className="border-b border-white/[0.06] p-2">
                <div className="mb-1.5 flex items-center justify-between">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Capas</p>
                  <div className="flex gap-1 text-[10px]">
                    <button type="button" className="text-slate-400 hover:text-white" onClick={() => setHidden([])}>Todas</button>
                    <button type="button" className="text-slate-400 hover:text-white" onClick={() => setHidden(layerInfo.map((l) => l.name))}>Ninguna</button>
                  </div>
                </div>
                <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Buscar capa…" className="w-full rounded-md border border-white/[0.08] bg-white/[0.04] px-2 py-1 text-[11px] text-slate-200 outline-none placeholder:text-slate-600 focus:border-blue-400/40" />
              </div>
              <div className="overflow-y-auto p-1.5">
                {shown.map((l) => (
                  <button key={l.name} type="button" title={`${l.n.toLocaleString("es-CO")} figuras · doble clic: dejar solo esta capa`} onClick={() => toggle(l.name)} onDoubleClick={() => solo(l.name)}
                    className="flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-[11px] transition hover:bg-white/[0.04]">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-sm border border-white/25" style={{ backgroundColor: hidden.includes(l.name) ? "transparent" : aci(l.color) }} />
                    <span className={`truncate ${hidden.includes(l.name) ? "text-slate-600 line-through" : "text-slate-200"}`}>{l.name}</span>
                    <span className="ml-auto text-[10px] tabular-nums text-slate-500">{l.n.toLocaleString("es-CO")}</span>
                  </button>
                ))}
                {shown.length === 0 && <p className="px-2 py-2 text-[11px] text-slate-500">Ninguna capa coincide.</p>}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
