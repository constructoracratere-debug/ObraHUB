"use client";

import { useEffect, useRef, useState } from "react";
import { formatCOP } from "@/lib/prices";
import type { QuoteLinkPayload, QuoteSignature, ScheduleLink } from "@/lib/quotes/link-store";
import { PlanMapCanvas } from "@/app/_components/plan-map-canvas";

type Loaded = { payload: QuoteLinkPayload; signed?: QuoteSignature };

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleString("es-CO", { year: "numeric", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" });

/** Recuadro para firmar con el dedo (celular) o el mouse. Devuelve la firma como PNG. */
function SignaturePad({ onChange }: { onChange: (png: string | null) => void }) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const strokes = useRef(0);

  const resize = () => {
    const c = canvas.current, w = wrap.current;
    if (!c || !w) return;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const { width, height } = w.getBoundingClientRect();
    const img = strokes.current > 0 ? c.toDataURL() : null;
    c.width = Math.round(width * ratio);
    c.height = Math.round(height * ratio);
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.scale(ratio, ratio);
    ctx.lineWidth = 2.2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#0f172a";
    if (img) {
      const im = new Image();
      im.onload = () => ctx.drawImage(im, 0, 0, width, height);
      im.src = img;
    }
  };

  useEffect(() => {
    resize();
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const point = (e: React.PointerEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const down = (e: React.PointerEvent) => {
    canvas.current?.setPointerCapture(e.pointerId);
    drawing.current = true;
    last.current = point(e);
    strokes.current++;
  };
  const move = (e: React.PointerEvent) => {
    if (!drawing.current) return;
    const p = point(e), ctx = canvas.current?.getContext("2d");
    if (!ctx || !last.current) return;
    ctx.beginPath();
    ctx.moveTo(last.current.x, last.current.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    last.current = p;
  };
  const up = () => {
    if (!drawing.current) return;
    drawing.current = false;
    onChange(strokes.current > 0 ? exportPng() : null);
  };
  /** PNG pequeño (máx. 700 px de ancho) para que pese poco al guardarse. */
  const exportPng = () => {
    const c = canvas.current;
    if (!c) return null;
    const out = document.createElement("canvas");
    const w = Math.min(700, c.width);
    out.width = w;
    out.height = Math.round((c.height / c.width) * w);
    const ctx = out.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.drawImage(c, 0, 0, out.width, out.height);
    return out.toDataURL("image/png");
  };
  const clear = () => {
    const c = canvas.current, ctx = c?.getContext("2d");
    if (c && ctx) ctx.clearRect(0, 0, c.width, c.height);
    strokes.current = 0;
    onChange(null);
  };

  return (
    <div>
      <div
        ref={wrap}
        className="h-40 touch-none select-none rounded-xl border-2 border-dashed border-slate-300 bg-white"
      >
        <canvas ref={canvas} className="h-full w-full cursor-crosshair"
          onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerLeave={up} onPointerCancel={up} />
      </div>
      <div className="mt-1.5 flex items-center justify-between gap-3 text-[11px] text-slate-500">
        <span className="min-w-0">Firma con el dedo o el mouse dentro del recuadro</span>
        <button type="button" onClick={clear} className="shrink-0 whitespace-nowrap font-semibold text-slate-600 underline hover:text-slate-900">Borrar</button>
      </div>
    </div>
  );
}

function QuoteTable({ payload }: { payload: QuoteLinkPayload }) {
  return (
    <div className="mt-4 overflow-x-auto">
      <table className="w-full text-left text-xs">
        <thead className="border-b border-white/10 text-slate-400">
          <tr><th className="py-2">Actividad</th><th className="py-2 text-right">Cant.</th><th className="py-2 text-right">Subtotal</th></tr>
        </thead>
        <tbody className="divide-y divide-white/5 text-slate-200">
          {payload.items.map((it, i) => (
            <tr key={i}>
              <td className="py-2 pr-3">{it.desc}</td>
              <td className="whitespace-nowrap py-2 pr-3 text-right">{it.qty} {it.unit}</td>
              <td className="whitespace-nowrap py-2 text-right font-semibold">{formatCOP(it.sub)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const dayLabel = (iso: string) => {
  const d = new Date(`${iso}T12:00:00`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString("es-CO", { day: "numeric", month: "short" });
};

/** Cronograma adjunto: cuándo empieza, cuándo termina y qué se hace cada semana. */
function ScheduleSection({ schedule }: { schedule: ScheduleLink }) {
  const chapters = [...new Set(schedule.tasks.map((t) => t.chapter || "Actividades"))];
  return (
    <details className="mt-4 rounded-xl border border-sky-400/20 bg-sky-500/[0.05] p-3">
      <summary className="cursor-pointer list-none text-xs font-bold text-sky-200">📅 Cronograma de obra</summary>
      <div className="mt-2 grid grid-cols-3 gap-2 text-center">
        {[
          ["Inicio", dayLabel(schedule.start)],
          ["Terminación", dayLabel(schedule.end)],
          ["Duración", `${schedule.days} días`],
        ].map(([k, v]) => (
          <div key={k} className="rounded-lg bg-white/5 px-1 py-2">
            <p className="text-[10px] uppercase text-slate-400">{k}</p>
            <p className="text-xs font-bold text-white">{v}</p>
          </div>
        ))}
      </div>
      <div className="mt-3 space-y-2">
        {chapters.map((ch) => (
          <div key={ch}>
            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">{ch}</p>
            <ul className="mt-0.5 space-y-0.5">
              {schedule.tasks.filter((t) => (t.chapter || "Actividades") === ch).map((t, i) => (
                <li key={i}>
                  {t.guide ? (
                    <details className="rounded-lg bg-white/[0.03] px-2 py-1">
                      <summary className="flex cursor-pointer list-none items-baseline justify-between gap-2 text-[11px]">
                        <span className="min-w-0 text-slate-200">{t.name} <span className="text-[9.5px] font-semibold text-sky-300">· {schedule.plano && t.donde ? "dónde y cómo" : "cómo se hace"}</span></span>
                        <span className="shrink-0 font-mono text-[10px] text-sky-200">{dayLabel(t.start)} – {dayLabel(t.end)}</span>
                      </summary>
                      {schedule.plano && t.donde && (
                        <div className="mt-2 rounded-lg border border-emerald-400/25 bg-emerald-500/[0.07] p-2">
                          <p className="text-[11px] font-bold text-emerald-200">📍 DÓNDE: {t.donde}</p>
                          <p className="mb-1.5 text-[10px] text-slate-400">En el plano, en verde:</p>
                          <PlanMapCanvas imagen={schedule.plano.imagen} espacios={schedule.plano.espacios} highlight={t.espacios ?? []} maxHeight={260} />
                          <p className="mt-1.5 text-[10px] leading-snug text-slate-400">
                            {t.espacios && t.espacios.length > 0
                              ? `Ve al espacio${t.espacios.length > 1 ? "s" : ""} ${t.espacios.join(", ")}: ${schedule.plano.espacios.filter((e) => t.espacios?.includes(e.id)).map((e) => e.nombre).join(", ")}.`
                              : "Es de toda la obra: se hace en todos los espacios."}
                          </p>
                        </div>
                      )}
                      <ActivitySteps guide={t.guide} />
                    </details>
                  ) : (
                    <div className="flex items-baseline justify-between gap-2 px-2 py-1 text-[11px]">
                      <span className="min-w-0 text-slate-200">{t.name}</span>
                      <span className="shrink-0 font-mono text-[10px] text-sky-200">{dayLabel(t.start)} – {dayLabel(t.end)}</span>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <p className="mt-2 text-[10px] text-slate-500">Fechas en días calendario. Pueden cambiar por clima o por cambios en el alcance; si eso pasa, te avisamos antes.</p>
    </details>
  );
}

type LinkGuide = NonNullable<ScheduleLink["tasks"][number]["guide"]>;

/** 📘 «Cómo se hace» una actividad, en palabras simples (para quien no lee planos). */
function ActivitySteps({ guide }: { guide: LinkGuide }) {
  return (
    <div className="mt-2 space-y-2 border-t border-white/[0.06] pt-2">
      <p className="text-[11px] leading-snug text-slate-300">{guide.queEs}</p>
      <ol className="space-y-1">
        {guide.pasos.map((p, i) => (
          <li key={i} className="flex gap-2 text-[11px] leading-snug text-slate-300">
            <span className="mt-px flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-sky-500/20 text-[9px] font-bold text-sky-300">{i + 1}</span>
            <span>{p}</span>
          </li>
        ))}
      </ol>
      {guide.listo?.length > 0 && (
        <div>
          <p className="text-[9.5px] font-bold uppercase tracking-wide text-emerald-300">Cómo saber que quedó bien</p>
          <ul className="mt-0.5 space-y-0.5">
            {guide.listo.map((l, i) => <li key={i} className="text-[11px] leading-snug text-slate-300">✓ {l}</li>)}
          </ul>
        </div>
      )}
      {guide.advertencia && <p className="rounded-lg bg-amber-500/10 px-2 py-1.5 text-[10.5px] leading-snug text-amber-200">⚠️ {guide.advertencia}</p>}
      <p className="text-[9.5px] text-slate-500">Dónde se hace cada cosa la señala el contratista o el maestro en la obra. Si algo no cuadra con estas fechas, escríbenos.</p>
    </div>
  );
}

/** El cliente escribe qué quiere cambiar y se lo manda al contratista por WhatsApp. */
function ProposeChanges({ payload }: { payload: QuoteLinkPayload }) {
  const [text, setText] = useState("");
  const [copied, setCopied] = useState(false);
  const digits = (payload.phone ?? "").replace(/\D/g, "").replace(/^0+/, "");
  const message = `Hola ${payload.brand}, revisé la cotización ${payload.number} (${payload.title}) y quiero proponerte cambios:\n\n${text.trim()}`;
  const send = () => {
    if (!text.trim()) return;
    if (digits) {
      window.open(`https://wa.me/${digits.length === 10 ? `57${digits}` : digits}?text=${encodeURIComponent(message)}`, "_blank", "noopener,noreferrer");
      return;
    }
    navigator.clipboard?.writeText(message);
    setCopied(true);
  };
  return (
    <details className="mt-3 rounded-xl border border-amber-400/25 bg-amber-500/[0.05] p-3">
      <summary className="cursor-pointer list-none text-xs font-bold text-amber-200">✏️ Quiero proponer cambios</summary>
      <p className="mt-1.5 text-[11px] text-slate-300">Cuéntale qué cambiarías (una actividad, un material, una fecha, la forma de pago…). Le llega por WhatsApp.</p>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={3}
        placeholder="Ej.: quitar el enchape del patio y cambiar la pintura a lavable…"
        className="mt-2 w-full resize-y rounded-lg border border-white/10 bg-[#060b16] px-3 py-2 text-xs text-white"
      />
      <button
        type="button"
        disabled={!text.trim()}
        onClick={send}
        className="mt-2 w-full rounded-xl bg-amber-400 py-2.5 text-xs font-bold text-slate-950 hover:bg-amber-300 disabled:opacity-40"
      >
        {digits ? "📲 Enviar mi propuesta por WhatsApp" : copied ? "✔ Propuesta copiada: pégasela a tu contratista" : "Copiar mi propuesta"}
      </button>
    </details>
  );
}

function Invalid() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#060b16] p-6 text-center text-slate-300">
      <div className="max-w-md rounded-2xl border border-white/10 bg-white/[0.03] p-6">
        <h1 className="text-lg font-bold text-white">Enlace de aprobación inválido</h1>
        <p className="mt-2 text-xs text-slate-400">Puede que se haya cortado al copiarlo. Pídele a tu contratista un enlace nuevo desde ObraHub.</p>
      </div>
    </div>
  );
}

/** Página de aprobación con la cotización ya cargada (o `error` si no se encontró). */
export function ApproveQuote({ linkId, loaded, error, onRetry }: { linkId: string; loaded: Loaded | null; error: string | null; onRetry?: () => void }) {
  const [name, setName] = useState("");
  const [idNumber, setIdNumber] = useState("");
  const [png, setPng] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [signed, setSigned] = useState<QuoteSignature | undefined>(undefined);

  useEffect(() => {
    // llega una cotización nueva (o ya firmada): se limpia el formulario
    setName(""); setIdNumber(""); setPng(null); setSaving(false); setSigned(undefined);
  }, [loaded]);

  if (error) return <Invalid />;
  if (!loaded) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#060b16] p-6 text-center text-slate-400">
        <div>
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-emerald-400 border-t-transparent" />
          <p className="mt-3 text-xs">Abriendo tu cotización…</p>
          {onRetry && <button type="button" onClick={onRetry} className="mt-3 rounded-lg bg-white/10 px-3 py-2 text-xs font-semibold text-white hover:bg-white/20">Volver a intentar</button>}
        </div>
      </div>
    );
  }

  const p = loaded.payload;
  const s = signed ?? loaded.signed;
  const digits = (p.phone ?? "").replace(/\D/g, "").replace(/^0+/, "");
  const whatsapp = digits
    ? `https://wa.me/${digits.length === 10 ? `57${digits}` : digits}?text=${encodeURIComponent(
        `Hola ${p.brand}, apruebo la cotización ${p.number} por ${formatCOP(p.total)}. Firmado por ${s?.name ?? name}, CC/NIT ${s?.idNumber ?? idNumber}.`,
      )}`
    : null;

  const submit = async () => {
    if (!linkId || !png) return;
    setSaving(true);
    try {
      const res = await fetch("/api/quotes/sign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: linkId, name, idNumber, signature: png }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "No se pudo guardar la firma");
      setSigned(data.signed as QuoteSignature);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) {
      alert(e instanceof Error ? e.message : "No se pudo guardar la firma. Revisa tu conexión e intenta de nuevo.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#060b16] px-4 py-6 text-white">
      <div className="mx-auto max-w-2xl rounded-2xl border border-white/10 bg-[#0b1324] p-5 shadow-2xl sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 pb-4">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">{p.brand || "Cotización"}</p>
            <h1 className="mt-1 text-lg font-bold text-white sm:text-xl">{p.title}</h1>
            <p className="mt-0.5 text-[11px] text-slate-400">{p.number}</p>
          </div>
          <span className="rounded-lg bg-emerald-500/20 px-3 py-1.5 text-sm font-bold text-emerald-300">{formatCOP(p.total)}</span>
        </div>

        <QuoteTable payload={p} />

        {p.schedule && <ScheduleSection schedule={p.schedule} />}

        {s ? (
          <div className="mt-6 rounded-xl border border-emerald-400/40 bg-emerald-500/10 p-4">
            <p className="text-center text-sm font-bold text-emerald-200">✅ Cotización aprobada y firmada</p>
            <p className="mt-1 text-center text-xs text-slate-300">
              <strong className="text-white">{s.name}</strong> · CC/NIT {s.idNumber}
              <br />{fmtDate(s.signedAt)}
            </p>
            {s.signature && (
              <div className="mx-auto mt-3 max-w-xs rounded-lg border border-slate-200 bg-white p-2">
                {/* Firma dibujada por el cliente en esta misma página */}
                <img src={s.signature} alt={`Firma de ${s.name}`} className="h-20 w-full object-contain" />
                <p className="text-center text-[9px] text-slate-500">Firma del cliente</p>
              </div>
            )}
            <div className="mt-4 flex flex-col gap-2 sm:flex-row">
              {whatsapp && (
                <a href={whatsapp} target="_blank" rel="noopener noreferrer" className="flex-1 rounded-xl bg-emerald-500 py-2.5 text-center text-xs font-bold text-slate-950 hover:bg-emerald-400">
                  📲 Avisar al contratista por WhatsApp
                </a>
              )}
              <button type="button" onClick={() => window.print()} className="flex-1 rounded-xl bg-white/15 px-4 py-2.5 text-xs font-bold text-white hover:bg-white/25">
                🖨️ Guardar comprobante
              </button>
            </div>
          </div>
        ) : !linkId ? (
          <div className="mt-6 rounded-xl border border-amber-400/30 bg-amber-500/10 p-4 text-center text-xs text-amber-100">
            Para aprobar y firmar pídele a tu contratista el enlace actualizado de esta cotización.
          </div>
        ) : (
          <div className="mt-6 space-y-3 rounded-xl border border-white/10 bg-white/[0.03] p-4">
            <p className="text-xs font-bold text-white">Para aprobar, firma con tu nombre, cédula y firma</p>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Tu nombre completo *" autoComplete="name" className="w-full rounded-lg border border-white/10 bg-[#060b16] px-3 py-2.5 text-sm text-white" />
            <input value={idNumber} onChange={(e) => setIdNumber(e.target.value)} placeholder="Cédula o NIT *" inputMode="numeric" autoComplete="off" className="w-full rounded-lg border border-white/10 bg-[#060b16] px-3 py-2.5 text-sm text-white" />
            <SignaturePad onChange={setPng} />
            <button
              type="button"
              disabled={name.trim().length < 3 || idNumber.trim().length < 4 || !png || saving}
              onClick={submit}
              className="w-full rounded-xl bg-emerald-500 py-3 text-sm font-bold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-40"
            >
              {saving ? "Guardando firma…" : "✅ Aprobar y firmar cotización"}
            </button>
            <p className="text-center text-[10.5px] text-slate-500">
              {!png ? "Falta tu firma en el recuadro." : "Al firmar apruebas el alcance y el precio de esta cotización."}
            </p>
          </div>
        )}

        {!s && <ProposeChanges payload={p} />}

        <p className="mt-4 text-center text-[10px] text-slate-600">Aprobación digital · ObraHub</p>
      </div>
    </div>
  );
}
