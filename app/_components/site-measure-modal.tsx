"use client";

import { useEffect, useRef, useState } from "react";

export type MeasuredEntry = {
  id: string;
  label: string;
  widthM: number;
  heightM: number;
  qty: number;
  unit: "m²" | "ml" | "und";
  photoUrl?: string;
};

type Pt = { x: number; y: number };

/**
 * 📷 Medidor de Sitio por Cámara / Foto (Celular + Desktop).
 * 1. Abre cámara trasera en vivo o sube foto del espacio (muro, cocina, mueble, baño).
 * 2. Calibra escala tocando 2 puntos de una referencia conocida (ej. puerta 2.10 m o metro 1.00 m).
 * 3. Toca 2 puntos para medir Largo (m) y 2 puntos para Alto (m) → m² automáticos, editables a mano.
 */
export function SiteMeasureModal({
  onClose,
  onAddMeasure,
}: {
  onClose: () => void;
  onAddMeasure: (m: MeasuredEntry) => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [camError, setCamError] = useState<string | null>(null);

  const [step, setStep] = useState<"cal" | "width" | "height">("cal");
  const [refMeters, setRefMeters] = useState(2.1); // puerta estándar 2.10 m
  const [calPts, setCalPts] = useState<Pt[]>([]);
  const [wPts, setWPts] = useState<Pt[]>([]);
  const [hPts, setHPts] = useState<Pt[]>([]);

  const [label, setLabel] = useState("Muro / Zona medida");
  const [widthM, setWidthM] = useState(3.0);
  const [heightM, setHeightM] = useState(2.6);
  const [qty, setQty] = useState(1);

  // 🎥 Escaneo automático por Video (12 s → 8 fotogramas HD → Vision AI sin puntos manuales)
  const [scanning, setScanning] = useState(false);
  const [scanSec, setScanSec] = useState(0);
  const stopScanRef = useRef(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [aiSummary, setAiSummary] = useState<string | null>(null);
  const [aiItems, setAiItems] = useState<MeasuredEntry[]>([]);

  async function runAutoVideoScan() {
    if (!videoRef.current || scanning || analyzing) return;
    stopScanRef.current = false;
    setScanning(true);
    setAiSummary(null);
    setAiItems([]);
    const frames: string[] = [];
    const grab = () => {
      const v = videoRef.current;
      if (!v) return;
      const c = document.createElement("canvas");
      c.width = 960;
      c.height = Math.round((v.videoHeight / Math.max(1, v.videoWidth)) * 960) || 540;
      const ctx = c.getContext("2d");
      if (!ctx) return;
      ctx.drawImage(v, 0, 0, c.width, c.height);
      frames.push(c.toDataURL("image/jpeg", 0.78));
    };
    // 12 segundos capturando 8 fotogramas en barrido lento (muros, esquinas, pisos, cielorraso, vanos)
    const grabAt = new Set([12, 10, 9, 7, 6, 4, 2, 1]);
    for (let s = 12; s >= 1; s--) {
      if (stopScanRef.current) break;
      setScanSec(s);
      if (grabAt.has(s)) grab();
      await new Promise((r) => setTimeout(r, 1000));
    }
    setScanning(false);
    setScanSec(0);
    stream?.getTracks().forEach((t) => t.stop());
    setStream(null);
    if (frames.length === 0) return;
    setPhoto(frames[0]);
    setAnalyzing(true);
    try {
      const res = await fetch("/api/budgets/measure-vision", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ frames }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Error analizando video");
      setAiSummary(`${data.summary} (${data.referenceUsed})`);
      setAiItems((data.items ?? []).map((it: MeasuredEntry) => ({ ...it, photoUrl: frames[0] })));
    } catch (e) {
      setCamError(e instanceof Error ? e.message : "No se pudo analizar el video");
    } finally {
      setAnalyzing(false);
    }
  }

  useEffect(() => {
    return () => {
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [stream]);

  async function startCamera() {
    setCamError(null);
    setPhoto(null);
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } },
        audio: false,
      });
      setStream(s);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = s;
          void videoRef.current.play();
        }
      }, 60);
    } catch {
      setCamError("No se pudo abrir la cámara. Puedes subir una foto del sitio directamente.");
    }
  }

  function captureFrame() {
    const v = videoRef.current;
    if (!v) return;
    const c = document.createElement("canvas");
    c.width = v.videoWidth || 1280;
    c.height = v.videoHeight || 720;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(v, 0, 0, c.width, c.height);
    setPhoto(c.toDataURL("image/jpeg", 0.85));
    stream?.getTracks().forEach((t) => t.stop());
    setStream(null);
    setCalPts([]); setWPts([]); setHPts([]); setStep("cal");
  }

  function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setPhoto(reader.result);
        setCalPts([]); setWPts([]); setHPts([]); setStep("cal");
      }
    };
    reader.readAsDataURL(f);
  }

  const dist = (a: Pt, b: Pt) => Math.hypot(b.x - a.x, b.y - a.y);
  const pxPerMeter = calPts.length === 2 && refMeters > 0 ? dist(calPts[0], calPts[1]) / refMeters : null;

  function handleCanvasClick(e: React.MouseEvent<HTMLDivElement>) {
    if (!photo) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const pt: Pt = { x: e.clientX - rect.left, y: e.clientY - rect.top };

    if (step === "cal") {
      const next = calPts.length >= 2 ? [pt] : [...calPts, pt];
      setCalPts(next);
      if (next.length === 2) setStep("width");
    } else if (step === "width") {
      const next = wPts.length >= 2 ? [pt] : [...wPts, pt];
      setWPts(next);
      if (next.length === 2 && pxPerMeter) {
        setWidthM(Math.round((dist(next[0], next[1]) / pxPerMeter) * 100) / 100);
        setStep("height");
      }
    } else {
      const next = hPts.length >= 2 ? [pt] : [...hPts, pt];
      setHPts(next);
      if (next.length === 2 && pxPerMeter) {
        setHeightM(Math.round((dist(next[0], next[1]) / pxPerMeter) * 100) / 100);
      }
    }
  }

  const areaM2 = Math.round(widthM * heightM * qty * 100) / 100;

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm">
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#080f1e] shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
          <div>
            <h3 className="text-sm font-bold text-white">📷 Medir Sitio con Cámara / Foto (Puntos de Referencia)</h3>
            <p className="text-[11px] text-slate-400">Calibra con 2 puntos (ej. puerta 2.10 m) y mide largo × alto al instante. Edita cualquier cifra antes de agregar.</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg bg-white/10 px-2.5 py-1 text-xs text-slate-300 hover:bg-white/20">✕</button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={startCamera} className="rounded-lg bg-emerald-500/20 px-3 py-1.5 text-xs font-semibold text-emerald-200 ring-1 ring-emerald-400/40 hover:bg-emerald-500/30">
              📹 Abrir cámara en vivo
            </button>
            <label className="cursor-pointer rounded-lg bg-sky-500/20 px-3 py-1.5 text-xs font-semibold text-sky-200 ring-1 ring-sky-400/40 hover:bg-sky-500/30">
              🖼️ Subir foto del sitio
              <input type="file" accept="image/*" capture="environment" onChange={handleFile} className="hidden" />
            </label>
            <label className="ml-auto flex items-center gap-1.5 text-[11px] text-slate-300">
              <span>Referencia (m):</span>
              <input
                type="number" step="0.05" min="0.1" value={refMeters}
                onChange={(e) => setRefMeters(Number(e.target.value) || 1)}
                className="w-16 rounded border border-white/15 bg-[#050b14] px-2 py-1 text-xs text-white"
              />
            </label>
          </div>

          {camError && <p className="rounded-lg bg-amber-500/15 px-3 py-2 text-xs text-amber-200">{camError}</p>}

          {stream && !photo && (
            <div className="relative overflow-hidden rounded-xl border border-white/10 bg-black">
              <video ref={videoRef} playsInline muted className="max-h-72 w-full object-contain" />
              <div className="absolute bottom-3 left-0 right-0 flex flex-wrap justify-center gap-2 px-2">
                <button
                  type="button"
                  onClick={runAutoVideoScan}
                  disabled={scanning}
                  className="rounded-full bg-amber-400 px-5 py-2 text-xs font-extrabold text-slate-950 shadow-lg hover:bg-amber-300 disabled:opacity-70"
                >
                  {scanning ? `🎥 Escaneando muros/pisos… (${scanSec}s)` : "🎥 Escanear con Video IA (5s · Automático)"}
                </button>
                <button
                  type="button"
                  onClick={captureFrame}
                  disabled={scanning}
                  className="rounded-full bg-white/20 px-4 py-2 text-xs font-semibold text-white backdrop-blur hover:bg-white/30"
                >
                  📸 Foto manual
                </button>
              </div>
            </div>
          )}

          {analyzing && (
            <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 p-3 text-center text-xs font-semibold text-amber-200">
              🤖 Analizando fotogramas del video con IA para medir muros, pisos y cielorrasos automáticamente…
            </div>
          )}

          {aiItems.length > 0 && (
            <div className="space-y-2 rounded-xl border border-emerald-400/30 bg-emerald-500/10 p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-emerald-200">✨ Medidas detectadas automáticamente por Video IA (editables)</p>
                <button
                  type="button"
                  onClick={() => {
                    for (const it of aiItems) onAddMeasure(it);
                    onClose();
                  }}
                  className="rounded-lg bg-emerald-500 px-3 py-1.5 text-[11px] font-bold text-slate-950 hover:bg-emerald-400"
                >
                  + Agregar todas ({aiItems.length}) al presupuesto
                </button>
              </div>
              {aiSummary && <p className="text-[11px] text-slate-300">{aiSummary}</p>}
              <div className="space-y-1.5">
                {aiItems.map((it) => (
                  <div key={it.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-[#050b14]/80 px-2.5 py-1.5 text-xs">
                    <input value={it.label} onChange={(e) => setAiItems((arr) => arr.map((x) => (x.id === it.id ? { ...x, label: e.target.value } : x)))} className="min-w-[140px] flex-1 rounded bg-white/[0.04] px-2 py-1 text-xs text-white" />
                    <input type="number" step="0.1" value={it.widthM} onChange={(e) => setAiItems((arr) => arr.map((x) => (x.id === it.id ? { ...x, widthM: Number(e.target.value) || 0 } : x)))} className="w-16 rounded bg-white/[0.04] px-1.5 py-1 text-right text-xs text-white" />
                    <span className="text-slate-500">×</span>
                    <input type="number" step="0.1" value={it.heightM} onChange={(e) => setAiItems((arr) => arr.map((x) => (x.id === it.id ? { ...x, heightM: Number(e.target.value) || 0 } : x)))} className="w-16 rounded bg-white/[0.04] px-1.5 py-1 text-right text-xs text-white" />
                    <span className="font-mono text-emerald-300">{(it.widthM * it.heightM * it.qty).toFixed(2)} {it.unit}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {photo && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <button type="button" onClick={() => { setCalPts([]); setStep("cal"); }} className={`rounded-md px-2 py-1 font-semibold ${step === "cal" ? "bg-amber-400/25 text-amber-200 ring-1 ring-amber-400/50" : "bg-white/5 text-slate-400"}`}>
                  1. Calibrar ({calPts.length}/2)
                </button>
                <button type="button" onClick={() => { setWPts([]); setStep("width"); }} disabled={!pxPerMeter} className={`rounded-md px-2 py-1 font-semibold disabled:opacity-40 ${step === "width" ? "bg-sky-400/25 text-sky-200 ring-1 ring-sky-400/50" : "bg-white/5 text-slate-400"}`}>
                  2. Medir Largo ({wPts.length}/2)
                </button>
                <button type="button" onClick={() => { setHPts([]); setStep("height"); }} disabled={!pxPerMeter} className={`rounded-md px-2 py-1 font-semibold disabled:opacity-40 ${step === "height" ? "bg-emerald-400/25 text-emerald-200 ring-1 ring-emerald-400/50" : "bg-white/5 text-slate-400"}`}>
                  3. Medir Alto ({hPts.length}/2)
                </button>
              </div>
              <div onClick={handleCanvasClick} className="relative cursor-crosshair overflow-hidden rounded-xl border border-white/15 bg-black">
                <img ref={imgRef} src={photo} alt="Sitio capturado" className="max-h-72 w-full select-none object-contain" />
                <svg className="pointer-events-none absolute inset-0 h-full w-full">
                  {calPts.length === 2 && <line x1={calPts[0].x} y1={calPts[0].y} x2={calPts[1].x} y2={calPts[1].y} stroke="#fbbf24" strokeWidth={2.5} strokeDasharray="5 3" />}
                  {wPts.length === 2 && <line x1={wPts[0].x} y1={wPts[0].y} x2={wPts[1].x} y2={wPts[1].y} stroke="#38bdf8" strokeWidth={3} />}
                  {hPts.length === 2 && <line x1={hPts[0].x} y1={hPts[0].y} x2={hPts[1].x} y2={hPts[1].y} stroke="#34d399" strokeWidth={3} />}
                  {[...calPts.map((p) => ({ ...p, c: "#fbbf24" })), ...wPts.map((p) => ({ ...p, c: "#38bdf8" })), ...hPts.map((p) => ({ ...p, c: "#34d399" }))].map((p, i) => (
                    <circle key={i} cx={p.x} cy={p.y} r={5} fill={p.c} stroke="#000" strokeWidth={1.5} />
                  ))}
                </svg>
              </div>
            </div>
          )}

          {/* Edición directa de medidas calculadas */}
          <div className="grid grid-cols-2 gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-3 sm:grid-cols-5">
            <label className="col-span-2 text-[10.5px] text-slate-400">
              Zona / Elemento
              <input value={label} onChange={(e) => setLabel(e.target.value)} className="mt-1 w-full rounded-lg border border-white/10 bg-[#050b14] px-2.5 py-1.5 text-xs text-white" />
            </label>
            <label className="text-[10.5px] text-slate-400">
              Largo (m)
              <input type="number" step="0.05" min="0.05" value={widthM} onChange={(e) => setWidthM(Number(e.target.value) || 0)} className="mt-1 w-full rounded-lg border border-white/10 bg-[#050b14] px-2.5 py-1.5 text-xs text-white" />
            </label>
            <label className="text-[10.5px] text-slate-400">
              Alto/Ancho (m)
              <input type="number" step="0.05" min="0.05" value={heightM} onChange={(e) => setHeightM(Number(e.target.value) || 0)} className="mt-1 w-full rounded-lg border border-white/10 bg-[#050b14] px-2.5 py-1.5 text-xs text-white" />
            </label>
            <label className="text-[10.5px] text-slate-400">
              Cant.
              <input type="number" min="1" value={qty} onChange={(e) => setQty(Math.max(1, Number(e.target.value) || 1))} className="mt-1 w-full rounded-lg border border-white/10 bg-[#050b14] px-2.5 py-1.5 text-xs text-white" />
            </label>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-white/10 bg-[#060b16] px-4 py-3">
          <p className="text-xs text-slate-300">
            Área calculada: <strong className="text-emerald-300">{areaM2.toFixed(2)} m²</strong>
          </p>
          <button
            type="button"
            onClick={() => {
              onAddMeasure({
                id: `M-${Date.now()}`,
                label: label.trim() || "Zona medida",
                widthM,
                heightM,
                qty,
                unit: "m²",
                photoUrl: photo ?? undefined,
              });
              onClose();
            }}
            className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-emerald-400"
          >
            + Agregar medida al presupuesto
          </button>
        </div>
      </div>
    </div>
  );
}
