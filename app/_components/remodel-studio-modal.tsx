"use client";

import { useRef, useState } from "react";
import { LiveBuildStage } from "./live-build-stage";

type RemodelResult = {
  diagnostico: string;
  propuesta: string;
  normaCheck: Array<{ norma: string; detalle: string }>;
  cantidades: Array<{ codigo: string; descripcion: string; unidad: string; cantidad: number; valorUnitarioCOP: number }>;
  cronograma: Array<{ fase: string; dias: number; detalle: string }>;
  totalEstimado: number;
  totalDias: number;
  renderUrl: string | null;
  promptParaPresupuesto: string;
};

const SPACES = ["Lo que muestra el video (Auto)", "Puertas / Carpintería", "Clóset / Vestier", "Cocina", "Baño", "Sala-Comedor", "Alcoba", "Fachada", "Local Comercial", "Oficina"];
const STYLES = [
  "Moderno Contemporáneo",
  "Nórdico Madera Cálida",
  "Minimalista Blanco + Roble",
  "Industrial Cálido",
  "Lujo Sobrio (Mármol + Negro)",
];

const fmtCOP = (n: number) =>
  "COP $" + Math.round(n).toLocaleString("es-CO", { maximumFractionDigits: 0 });

/** El espacio que se va a capturar se deduce del oficio elegido en el paso 1. */
function spaceForTrade(label?: string): string {
  const l = (label ?? "").toLowerCase();
  if (/plomer/.test(l)) return "Baño";
  if (/carpinter/.test(l)) return "Cocina";
  if (/obra total/.test(l)) return "Local Comercial";
  return "Lo que muestra el video (Auto)";
}

export function RemodelStudioModal({
  open,
  onClose,
  onApplyToBudget,
  tradeLabel,
  trades,
}: {
  open: boolean;
  onClose: () => void;
  /** Recibe SOLO el texto de esta captura: la pantalla lo suma al oficio del paso 1. */
  onApplyToBudget: (promptText: string) => void;
  tradeLabel?: string;
  /** Oficios elegidos en el paso 1: la captura trabaja sobre ellos. */
  trades?: string[];
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const stopRecRef = useRef(false);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [recording, setRecording] = useState(false);
  const [recSec, setRecSec] = useState(0);
  const [frames, setFrames] = useState<string[]>([]);
  const [beforeImg, setBeforeImg] = useState<string | null>(null);
  // el espacio se deduce del oficio del paso 1; el usuario lo puede cambiar
  const [spaceType, setSpaceType] = useState(spaceForTrade(tradeLabel));
  const [style, setStyle] = useState("Moderno Contemporáneo");
  const [city, setCity] = useState("Bogotá / Cundinamarca");
  const [specs, setSpecs] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<RemodelResult | null>(null);

  if (!open) return null;

  const handleFile = (file: File | undefined) => {
    if (!file) return;
    setError(null);
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const max = 960;
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement("canvas");
        c.width = Math.round(img.width * scale);
        c.height = Math.round(img.height * scale);
        const ctx = c.getContext("2d");
        ctx?.drawImage(img, 0, 0, c.width, c.height);
        setBeforeImg(c.toDataURL("image/jpeg", 0.78));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const startCamera = async () => {
    setError(null);
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
      setStream(s);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = s;
          void videoRef.current.play();
        }
      }, 60);
    } catch {
      setError("No se pudo abrir la cámara. Puedes subir una foto o permitir el acceso a cámara.");
    }
  };

  const record20sVideo = async () => {
    if (!videoRef.current || recording) return;
    stopRecRef.current = false;
    setRecording(true);
    setError(null);
    const captured: string[] = [];
    const grab = () => {
      const v = videoRef.current;
      if (!v) return;
      const c = document.createElement("canvas");
      c.width = 960;
      c.height = Math.round((v.videoHeight / Math.max(1, v.videoWidth)) * 960) || 540;
      const ctx = c.getContext("2d");
      if (!ctx) return;
      ctx.drawImage(v, 0, 0, c.width, c.height);
      captured.push(c.toDataURL("image/jpeg", 0.76));
    };
    // 20 segundos → 10 fotogramas (uno cada 2s) recorriendo todo el espacio 360°
    for (let s = 20; s >= 1; s--) {
      if (stopRecRef.current) break;
      setRecSec(s);
      if (s % 2 === 0 || s === 1) grab();
      await new Promise((r) => setTimeout(r, 1000));
    }
    setRecording(false);
    setRecSec(0);
    stream?.getTracks().forEach((t) => t.stop());
    setStream(null);
    if (captured.length > 0) {
      setFrames(captured.slice(0, 10));
      setBeforeImg(captured[0]);
    }
  };

  const runRemodel = async () => {
    const payloadFrames = frames.length > 0 ? frames : beforeImg ? [beforeImg] : [];
    if (payloadFrames.length === 0) {
      setError("Graba el video de 20 segundos o sube una foto del espacio actual.");
      return;
    }
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch("/api/budgets/remodel-vision", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ frames: payloadFrames, imageBase64: payloadFrames[0], spaceType, style, specs, city, tradeLabel, trades }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "No se pudo generar la propuesta");
      setResult(data as RemodelResult);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error inesperado");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm">
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#09101f] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
          <div>
            <h3 className="text-sm font-bold text-white">✨ Paso 2 · Captura en sitio — Video → medidas + Render</h3>
            <p className="text-[11px] text-slate-400">
              Recorre el espacio en 20 s. Lo que salga aquí SE SUMA a los oficios del paso 1 (no los reemplaza).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-white/10 px-2.5 py-1 text-xs font-bold text-slate-300 hover:bg-white/20 hover:text-white"
          >
            ✕
          </button>
        </div>
        {trades && trades.length > 0 && (
          <div className="border-b border-white/10 bg-emerald-500/[0.07] px-5 py-2 text-[11px] text-emerald-200">
            Trabajando sobre el paso 1: <strong>{trades.join(" · ")}</strong>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {loading ? (
            <div className="py-8">
              <LiveBuildStage mode="budget" title="Analizando recorrido de 20s, norma y generando Render IA…" />
            </div>
          ) : !result ? (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              {/* Video 20s / Foto actual */}
              <div className="flex flex-col gap-3">
                <label className="text-xs font-semibold text-slate-200">1. Recorrido en Video 20s (10 fotogramas 360°) o Foto</label>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={(e) => {
                    setFrames([]);
                    handleFile(e.target.files?.[0]);
                  }}
                  className="hidden"
                />
                {stream ? (
                  <div className="relative overflow-hidden rounded-xl border border-emerald-400/50 bg-black">
                    <video ref={videoRef} playsInline muted className="h-[240px] w-full object-cover" />
                    <div className="flex items-center justify-between gap-2 bg-[#0b1324] p-2.5">
                      {!recording ? (
                        <button
                          type="button"
                          onClick={record20sVideo}
                          className="flex-1 rounded-lg bg-red-500 px-3 py-2 text-xs font-bold text-white hover:bg-red-400"
                        >
                          🔴 Iniciar Barrido 20s (10 fotogramas)
                        </button>
                      ) : (
                        <>
                          <span className="text-xs font-bold text-red-300">🔴 Grabando… {recSec}s (mueve lento 360°)</span>
                          <button
                            type="button"
                            onClick={() => { stopRecRef.current = true; }}
                            className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950"
                          >
                            ⏹️ Detener
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="flex min-h-[240px] flex-col items-center justify-center overflow-hidden rounded-xl border border-dashed border-emerald-400/40 bg-white/[0.03] p-4 text-center">
                    {beforeImg ? (
                      <div className="w-full space-y-2">
                        <img src={beforeImg} alt="Estado actual" className="max-h-[220px] w-full rounded-lg object-cover" />
                        {frames.length > 1 && (
                          <p className="text-[11px] font-semibold text-emerald-300">
                            ✓ {frames.length} fotogramas HD capturados del recorrido en video (listo para presupuesto inicial)
                          </p>
                        )}
                      </div>
                    ) : (
                      <>
                        <span className="text-3xl">🎥</span>
                        <p className="mt-2 text-xs font-semibold text-white">Graba un video de 20s recorriendo todo el espacio</p>
                        <p className="mt-1 text-[11px] text-slate-400">Captura 10 fotogramas (muros, pisos, mesón, techos, puntos) para cantidades reales</p>
                      </>
                    )}
                    <div className="mt-3 flex flex-wrap justify-center gap-2">
                      <button
                        type="button"
                        onClick={startCamera}
                        className="rounded-lg bg-emerald-500/20 px-3 py-1.5 text-xs font-bold text-emerald-200 ring-1 ring-emerald-400/40 hover:bg-emerald-500/30"
                      >
                        🎥 Grabar Video 20s
                      </button>
                      <button
                        type="button"
                        onClick={() => fileRef.current?.click()}
                        className="rounded-lg bg-white/10 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-white/15"
                      >
                        📁 Subir foto
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Especificaciones */}
              <div className="flex flex-col gap-3">
                <label className="text-xs font-semibold text-slate-200">2. Especificaciones del cliente</label>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <span className="mb-1 block text-[10.5px] text-slate-400">Tipo de espacio</span>
                    <select
                      value={spaceType}
                      onChange={(e) => setSpaceType(e.target.value)}
                      className="w-full rounded-lg border border-white/10 bg-[#0d162a] px-2.5 py-2 text-xs text-white"
                    >
                      {SPACES.map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <span className="mb-1 block text-[10.5px] text-slate-400">Ciudad (precios COP)</span>
                    <input
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="w-full rounded-lg border border-white/10 bg-[#0d162a] px-2.5 py-2 text-xs text-white"
                    />
                  </div>
                </div>
                <div>
                  <span className="mb-1 block text-[10.5px] text-slate-400">Estilo arquitectónico</span>
                  <select
                    value={style}
                    onChange={(e) => setStyle(e.target.value)}
                    className="w-full rounded-lg border border-white/10 bg-[#0d162a] px-2.5 py-2 text-xs text-white"
                  >
                    {STYLES.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <span className="text-[10.5px] text-slate-400">Materiales, muebles e instalaciones deseadas</span>
                    <button
                      type="button"
                      onClick={() => {
                        const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
                        if (!SR) { setError("Dictado por voz disponible en Chrome/Edge."); return; }
                        const rec = new SR();
                        rec.lang = "es-CO";
                        rec.onresult = (ev: any) => {
                          const txt = ev.results?.[0]?.[0]?.transcript;
                          if (txt) setSpecs((prev) => (prev.trim() ? `${prev.trim()}. ${txt}` : txt));
                        };
                        rec.start();
                      }}
                      className="rounded bg-sky-500/20 px-2 py-0.5 text-[10px] font-bold text-sky-200 ring-1 ring-sky-400/40 hover:bg-sky-500/30"
                    >
                      🎙️ Dictar Audio
                    </button>
                  </div>
                  <textarea
                    rows={4}
                    value={specs}
                    onChange={(e) => setSpecs(e.target.value)}
                    className="w-full rounded-lg border border-white/10 bg-[#0d162a] p-2.5 text-xs text-white"
                  />
                </div>
                {error && <p className="rounded-lg bg-red-500/15 px-3 py-2 text-xs text-red-300">{error}</p>}
                <button
                  type="button"
                  disabled={loading || !beforeImg}
                  onClick={runRemodel}
                  className="mt-1 w-full rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 px-4 py-2.5 text-xs font-bold text-slate-950 shadow-lg transition hover:brightness-110 disabled:opacity-45"
                >
                  {loading ? "⏳ Analizando foto, norma y generando Render IA (15–25s)…" : "✨ Generar Render + Plan + Cantidades + Cronograma"}
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Antes vs Después */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="overflow-hidden rounded-xl border border-white/10 bg-white/[0.02] p-2.5">
                  <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">Estado Actual (Antes)</p>
                  {beforeImg && <img src={beforeImg} alt="Antes" className="h-60 w-full rounded-lg object-cover" />}
                </div>
                <div className="overflow-hidden rounded-xl border border-emerald-400/35 bg-emerald-500/[0.04] p-2.5">
                  <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-300">Propuesta Render IA (Después · {style})</p>
                  {result.renderUrl ? (
                    <img src={result.renderUrl} alt="Render después" className="h-60 w-full rounded-lg object-cover" />
                  ) : (
                    <div className="flex h-60 items-center justify-center rounded-lg bg-slate-900 text-xs text-slate-400">
                      Render visual no disponible en este intento — plan técnico, cantidades y cronograma listos abajo.
                    </div>
                  )}
                </div>
              </div>

              {/* Diagnóstico + Propuesta + Norma */}
              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
                  <p className="text-[11px] font-bold text-amber-300">🔍 Diagnóstico en sitio</p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-300">{result.diagnostico}</p>
                </div>
                <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
                  <p className="text-[11px] font-bold text-emerald-300">🏗️ Propuesta constructiva</p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-300">{result.propuesta}</p>
                </div>
                <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
                  <p className="text-[11px] font-bold text-sky-300">✅ Cumplimiento Normativo (CO)</p>
                  <ul className="mt-1 space-y-1 text-[11px] text-slate-300">
                    {result.normaCheck.map((n, i) => (
                      <li key={i}><strong className="text-white">{n.norma}:</strong> {n.detalle}</li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* Cantidades APU + Cronograma */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3">
                  <div className="mb-2 flex items-center justify-between">
                    <p className="text-xs font-bold text-white">📋 Cantidades reales estimadas (APU)</p>
                    <span className="rounded-md bg-emerald-500/20 px-2 py-0.5 text-xs font-bold text-emerald-300">
                      Est. {fmtCOP(result.totalEstimado)}
                    </span>
                  </div>
                  <div className="max-h-56 overflow-y-auto text-[11px]">
                    <table className="w-full text-left">
                      <thead className="border-b border-white/10 text-slate-400">
                        <tr><th className="py-1">Ítem</th><th className="py-1 text-right">Cant.</th><th className="py-1 text-right">Subtotal</th></tr>
                      </thead>
                      <tbody className="divide-y divide-white/5 text-slate-200">
                        {result.cantidades.map((c, i) => (
                          <tr key={i}>
                            <td className="py-1.5 pr-2">{c.descripcion}</td>
                            <td className="whitespace-nowrap py-1.5 text-right">{c.cantidad} {c.unidad}</td>
                            <td className="whitespace-nowrap py-1.5 text-right font-semibold">{fmtCOP(c.cantidad * c.valorUnitarioCOP)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3">
                  <div className="mb-2 flex items-center justify-between">
                    <p className="text-xs font-bold text-white">📅 Cronograma de ejecución</p>
                    <span className="rounded-md bg-sky-500/20 px-2 py-0.5 text-xs font-bold text-sky-300">
                      {result.totalDias} días hábiles
                    </span>
                  </div>
                  <div className="space-y-2">
                    {result.cronograma.map((f, i) => (
                      <div key={i} className="rounded-lg bg-white/[0.03] px-2.5 py-2">
                        <div className="flex items-center justify-between text-xs font-semibold text-white">
                          <span>{f.fase}</span>
                          <span className="text-sky-300">{f.dias} d</span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-slate-400">{f.detalle}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Acciones */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
                <button
                  type="button"
                  onClick={() => setResult(null)}
                  className="rounded-lg bg-white/10 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-white/15"
                >
                  ← Probar otro estilo / foto
                </button>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="rounded-lg bg-white/10 px-3 py-2 text-xs font-semibold text-white hover:bg-white/20"
                  >
                    🖨️ Imprimir / Guardar PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onApplyToBudget(result.promptParaPresupuesto);
                      onClose();
                    }}
                    className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                  >
                    ⚡ Cargar al Presupuesto APU →
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
