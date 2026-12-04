"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { APUBudget } from "@/lib/budget";
import { buildQuoteMessage, buildQuotePdf, buildWhatsAppUrl, type QuoteMeta } from "@/lib/quotes/quote-pdf";
import { buildSchedulePdf, scheduleSummary, type ScheduleSummary } from "@/lib/quotes/schedule-pdf";
import { budgetToSchedule } from "@/lib/pipeline";

export type ContractorBrand = {
  company: string;
  nit: string;
  phone: string;
  city: string;
  validityDays: number;
  paymentTerms: string;
  clientName: string;
  /** Celular del cliente: si se registra, el envío abre directo su chat. */
  clientPhone?: string;
};

const BRAND_KEY = "obrahub-contractor-brand-v1";

const DEFAULT_BRAND: ContractorBrand = {
  company: "",
  nit: "",
  phone: "",
  city: "",
  validityDays: 15,
  paymentTerms: "50% anticipo · 30% avance de obra · 20% contra entrega",
  clientName: "",
  clientPhone: "",
};

export function loadContractorBrand(): ContractorBrand {
  if (typeof window === "undefined") return DEFAULT_BRAND;
  try {
    const raw = window.localStorage.getItem(BRAND_KEY);
    if (raw) return { ...DEFAULT_BRAND, ...JSON.parse(raw) };
  } catch { /* ignore */ }
  return DEFAULT_BRAND;
}

/**
 * 🔗 Enlace CORTO de aprobación: la cotización se guarda en el servidor y el
 * enlace solo lleva un código (https://.../approve/k7Qx2mVp9a). El formato
 * anterior metía la cotización en el enlace y WhatsApp lo cortaba.
 */
export async function createApprovalLink(budget: APUBudget, brand: ContractorBrand, number: string, schedule?: ScheduleSummary | null): Promise<string> {
  const res = await fetch("/api/quotes/link", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      number,
      title: budget.titulo,
      brand: brand.company || "Tu contratista",
      phone: brand.phone,
      total: budget.resumen.total,
      items: budget.capitulos.flatMap((c) => c.items.map((i) => ({ desc: i.descripcion || "", qty: i.cantidad, unit: i.unidad, sub: i.subtotal }))),
      ...(schedule ? { schedule } : {}),
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "No se pudo crear el enlace");
  return data.url as string;
}

const fileName = (meta: QuoteMeta) => `Cotizacion-${meta.number}.pdf`;

/**
 * 📄 Cotización en PDF + envío por WhatsApp.
 * El PDF es un archivo real (lib/quotes/quote-pdf.ts): en el celular se
 * adjunta a WhatsApp junto con el texto; en computador se descarga y se
 * abre WhatsApp con el mensaje.
 */
export function QuotePdfModal({
  budget,
  onClose,
}: {
  budget: APUBudget;
  onClose: () => void;
}) {
  const [brand, setBrand] = useState<ContractorBrand>(DEFAULT_BRAND);
  const [includeApproval, setIncludeApproval] = useState(true);
  const [status, setStatus] = useState<string | null>(null);
  const [approvalUrl, setApprovalUrl] = useState<string | undefined>(undefined);
  const [approvalError, setApprovalError] = useState<string | null>(null);
  const [meta] = useState<QuoteMeta>(() => ({
    number: `COT-${new Date().toISOString().slice(2, 10).replace(/-/g, "")}-${Math.floor(100 + Math.random() * 900)}`,
    dateLabel: new Date().toLocaleDateString("es-CO", { year: "numeric", month: "long", day: "numeric" }),
  }));
  const [includeSchedule, setIncludeSchedule] = useState(true);
  const [crews, setCrews] = useState(1);
  const [workSaturdays, setWorkSaturdays] = useState(false);
  const [includeGuide, setIncludeGuide] = useState(true);
  // El cronograma sale del mismo presupuesto (sin IA) y arranca el lunes siguiente
  const [startDate, setStartDate] = useState(() => {
    const d = new Date(); d.setDate(d.getDate() + (((8 - d.getDay()) % 7) || 7));
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  });

  useEffect(() => { setBrand(loadContractorBrand()); }, []);

  /** Cronograma: una actividad por partida, con fechas, dependencias y ruta crítica. */
  const tasks = useMemo(() => {
    if (!includeSchedule) return null;
    try { return budgetToSchedule(budget, new Date(`${startDate}T12:00:00`), { crews, workSaturdays }); } catch { return null; }
  }, [budget, startDate, includeSchedule, crews, workSaturdays]); // eslint-disable-line react-hooks/exhaustive-deps
  const schedule = useMemo(() => (tasks ? scheduleSummary(tasks, budget.plano ?? null) : null), [tasks, budget.plano]); // eslint-disable-line react-hooks/exhaustive-deps
  const scheduleNote = schedule
    ? `Cronograma adjunto: ${new Date(`${schedule.start}T12:00:00`).toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric" })} → ${new Date(`${schedule.end}T12:00:00`).toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric" })} (${schedule.days} días, ${schedule.tasks.length} actividades).`
    : undefined;

  // El enlace corto se crea la primera vez que hace falta y se renueva si cambia el cronograma
  const linkRef = useRef<{ key: string; url: string; error: string | null } | null>(null);
  const linkKey = `${schedule?.start}|${schedule?.end}|${schedule?.tasks.length}`;
  const getApprovalUrl = async (): Promise<string | undefined> => {
    const cur = linkRef.current;
    if (cur && cur.key === linkKey && !cur.error) return cur.url;
    const savedBrand = loadContractorBrand();
    try {
      const url = await createApprovalLink(budget, savedBrand, meta.number, schedule);
      linkRef.current = { key: linkKey, url, error: null };
      setApprovalUrl(url); setApprovalError(null);
      return url;
    } catch (e) {
      const msg = e instanceof Error ? e.message : "No se pudo crear el enlace de firma";
      linkRef.current = { key: linkKey, url: "", error: msg };
      setApprovalUrl(undefined); setApprovalError(msg);
      return undefined;
    }
  };
  useEffect(() => { getApprovalUrl(); // eslint-disable-line react-hooks/exhaustive-deps
  }, [linkKey]);
  const linkBusy = includeApproval && !approvalUrl && !approvalError;

  const updateBrand = (patch: Partial<ContractorBrand>) => {
    setBrand((prev) => {
      const next = { ...prev, ...patch };
      try { window.localStorage.setItem(BRAND_KEY, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  };

  const fullMeta: QuoteMeta = { ...meta, approvalUrl: includeApproval ? approvalUrl : undefined, scheduleNote };

  const toFile = (bytes: Uint8Array, name: string) =>
    new File([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], name, { type: "application/pdf" });
  const buildFiles = (withSchedule: boolean): File[] => {
    const files = [toFile(buildQuotePdf(budget, brand, fullMeta), fileName(meta))];
    if (withSchedule && tasks && schedule) files.push(toFile(buildSchedulePdf(tasks, budget, brand, { ...meta, approvalUrl: fullMeta.approvalUrl }, { includeGuide }), `Cronograma-${meta.number}.pdf`));
    return files;
  };
  const download = (file: File) => {
    const url = URL.createObjectURL(file);
    const a = document.createElement("a");
    a.href = url;
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  const sendWhatsApp = async () => {
    setStatus(null);
    if (includeApproval) await getApprovalUrl();
    const files = buildFiles(!!schedule);
    const message = buildQuoteMessage(budget, brand, fullMeta);
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    if (typeof nav.canShare === "function" && nav.canShare?.({ files })) {
      try {
        await navigator.share({ files, text: message, title: `Cotización ${meta.number}` });
        return; // el usuario eligió WhatsApp (u otra app) en el panel del celular
      } catch (e) {
        if ((e as { name?: string })?.name === "AbortError") return; // canceló
        // si falla el panel, continúa con el respaldo
      }
    }
    // Respaldo (computador o navegador sin compartir varios archivos): descarga + WhatsApp con el texto
    for (const f of files) download(f);
    window.open(buildWhatsAppUrl(message, brand.clientPhone), "_blank", "noopener,noreferrer");
    setStatus(files.length > 1 ? "Los 2 PDF se descargaron. Adjúntalos en el chat de WhatsApp que se abrió." : "PDF descargado. Adjúntalo en el chat de WhatsApp que se abrió.");
  };

  const downloadAll = () => { for (const f of buildFiles(!!schedule)) download(f); };
  const openFile = (file: File) => window.open(URL.createObjectURL(file), "_blank", "noopener,noreferrer");

  const quoteFile = () => buildFiles(false)[0];
  const scheduleFile = () => (tasks ? buildFiles(true)[1] : null);

  const previewUrl = useMemo(() => {
    try {
      const bytes = buildQuotePdf(budget, brand, fullMeta);
      return URL.createObjectURL(new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], { type: "application/pdf" }));
    } catch {
      return null;
    }
  }, [budget, brand.company, brand.nit, brand.phone, brand.city, brand.clientName, brand.validityDays, brand.paymentTerms, includeApproval]); // eslint-disable-line react-hooks/exhaustive-deps

  const field = "rounded-lg border border-white/10 bg-[#050b14] px-2.5 py-2 text-xs text-white placeholder:text-slate-500";

  return (
    <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm">
      <div className="flex max-h-[94vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#080f1e] shadow-xl">
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
          <div>
            <h3 className="text-sm font-bold text-white">Enviar cotización al cliente</h3>
            <p className="text-[11px] text-slate-400">Tus datos se guardan una sola vez y quedan para las siguientes cotizaciones.</p>
          </div>
          <button type="button" onClick={onClose} className="shrink-0 rounded-lg bg-white/10 px-3 py-2.5 text-xs font-semibold text-slate-300 hover:bg-white/20">Cerrar</button>
        </div>

        <div className="grid min-h-0 flex-1 grid-cols-1 content-start gap-4 overflow-y-auto p-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:content-stretch">
          {/* Datos */}
          <div className="space-y-2">
            <p className="text-[10.5px] font-bold uppercase tracking-wider text-emerald-300">Tus datos</p>
            <input value={brand.company} onChange={(e) => updateBrand({ company: e.target.value })} placeholder="Empresa o tu nombre *" className={field} />
            <div className="grid grid-cols-2 gap-2">
              <input value={brand.nit} onChange={(e) => updateBrand({ nit: e.target.value })} placeholder="NIT o Cédula" className={field} />
              <input value={brand.phone} onChange={(e) => updateBrand({ phone: e.target.value })} placeholder="Tu WhatsApp / Celular" className={field} />
            </div>
            <input value={brand.city} onChange={(e) => updateBrand({ city: e.target.value })} placeholder="Ciudad" className={field} />
            <p className="pt-2 text-[10.5px] font-bold uppercase tracking-wider text-sky-300">Cliente</p>
            <div className="grid grid-cols-2 gap-2">
              <input value={brand.clientName} onChange={(e) => updateBrand({ clientName: e.target.value })} placeholder="Nombre del cliente" className={field} />
              <input value={brand.clientPhone ?? ""} onChange={(e) => updateBrand({ clientPhone: e.target.value })} placeholder="Celular del cliente (opcional)" className={field} />
            </div>
            <p className="pt-2 text-[10.5px] font-bold uppercase tracking-wider text-amber-300">Condiciones</p>
            <input value={brand.paymentTerms} onChange={(e) => updateBrand({ paymentTerms: e.target.value })} placeholder="Forma de pago" className={field} />
            <input type="number" min={1} value={brand.validityDays} onChange={(e) => updateBrand({ validityDays: Number(e.target.value) || 15 })} placeholder="Días de validez" className={field} />
            <label className="flex min-h-[40px] cursor-pointer items-center gap-2 rounded-lg border border-white/10 bg-white/[0.03] px-3 text-[11px] text-slate-300">
              <input type="checkbox" checked={includeApproval} onChange={(e) => setIncludeApproval(e.target.checked)} className="h-4 w-4 accent-emerald-500" />
              Incluir link para que el cliente apruebe con su firma
            </label>
                        <label className="flex min-h-[40px] cursor-pointer items-center gap-2 rounded-lg border border-white/10 bg-white/[0.03] px-3 text-[11px] text-slate-300">
              <input type="checkbox" checked={includeSchedule} onChange={(e) => setIncludeSchedule(e.target.checked)} className="h-4 w-4 accent-sky-500" />
              Adjuntar cronograma de obra (PDF con fechas y ruta crítica)
            </label>
            {includeSchedule && (
              <div className="rounded-lg border border-sky-400/20 bg-sky-500/[0.05] px-3 py-2 text-[11px] text-slate-300">
                <div className="flex flex-wrap items-center gap-2">
                  <span>Inicio de obra:</span>
                  <input type="date" value={startDate} onChange={(e) => e.target.value && setStartDate(e.target.value)} className="rounded border border-white/10 bg-[#050b14] px-2 py-1 text-xs text-white" />
                  <span>Cuadrillas en paralelo:</span>
                  <select value={crews} onChange={(e) => setCrews(Number(e.target.value))} className="rounded border border-white/10 bg-[#050b14] px-2 py-1 text-xs text-white">
                    {[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n}{n === 1 ? " (yo solo / mi cuadrilla)" : ""}</option>)}
                  </select>
                  <label className="flex cursor-pointer items-center gap-1.5">
                    <input type="checkbox" checked={workSaturdays} onChange={(e) => setWorkSaturdays(e.target.checked)} className="h-3.5 w-3.5 accent-sky-500" />
                    Trabajo los sábados
                  </label>
                </div>
                <label className="mt-2 flex cursor-pointer items-start gap-2 text-[11px] text-slate-300">
                  <input type="checkbox" checked={includeGuide} onChange={(e) => setIncludeGuide(e.target.checked)} className="mt-0.5 h-3.5 w-3.5 accent-sky-500" />
                  <span>Incluir la <b className="font-semibold text-sky-200">guía paso a paso</b> en el PDF del cronograma: cada actividad con qué es, qué comprar, cómo se hace, cómo saber que quedó bien y errores a evitar (para quien no sabe leer planos).</span>
                </label>
                <p className="mt-1 text-slate-400">Los días de cada partida salen de los jornales de tu presupuesto: si cobras 1,67 días de pintor, el cronograma dice 2.</p>
                {schedule && <p className="mt-1 text-sky-200">{scheduleNote} El cliente lo ve en su enlace y puede proponer cambios.</p>}
                {!schedule && <p className="mt-1 text-amber-300">Este presupuesto no genera actividades de cronograma (revisa las partidas).</p>}
              </div>
            )}
            {includeApproval && approvalError && <p className="text-[10.5px] text-rose-300">No se pudo crear el enlace de firma ({approvalError}). El PDF saldrá sin enlace.</p>}
            {includeApproval && !approvalError && !approvalUrl && <p className="text-[10.5px] text-slate-500">Creando el enlace de firma…</p>}
            {!brand.company.trim() && <p className="text-[10.5px] text-slate-500">Escribe tu nombre o empresa para habilitar el envío.</p>}
          </div>

          {/* Vista previa del archivo real: solo en pantalla grande (los navegadores
              de celular no dibujan PDF dentro de la página; ahí se abre aparte). */}
          <div className="hidden min-h-[320px] rounded-xl border border-white/10 bg-white/5 md:block">
            {previewUrl ? (
              <iframe title="Vista previa de la cotización" src={previewUrl} className="h-full min-h-[320px] w-full rounded-xl" />
            ) : (
              <p className="p-4 text-xs text-slate-400">La vista previa no está disponible en este navegador.</p>
            )}
          </div>
        </div>

        {/* Acciones fijas: siempre visibles sin importar cuánto se llene el formulario */}
        <div className="border-t border-white/10 bg-[#080f1e] px-5 py-3">
          <button
            type="button"
            disabled={!brand.company.trim() || (includeApproval && !approvalUrl && !approvalError)}
            onClick={sendWhatsApp}
            className="w-full rounded-xl bg-emerald-500 py-3 text-xs font-bold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-40"
          >
            📲 Enviar por WhatsApp ({schedule ? "cotización + cronograma" : "PDF"} + mensaje)
          </button>
          <div className="mt-1.5 grid grid-cols-2 gap-2 md:hidden">
            <button type="button" disabled={linkBusy} onClick={() => openFile(quoteFile())} className="rounded-xl bg-white/10 py-2.5 text-xs font-semibold text-white hover:bg-white/20 disabled:opacity-40">
              👁️ Ver PDF
            </button>
            <button type="button" disabled={linkBusy} onClick={() => { const f = scheduleFile(); if (f) openFile(f); }} className="rounded-xl bg-white/10 py-2.5 text-xs font-semibold text-white hover:bg-white/20 disabled:opacity-40">
              👁️ Ver cronograma
            </button>
          </div>
          <button type="button" disabled={linkBusy} onClick={downloadAll} className="mt-1.5 hidden w-full rounded-xl bg-white/10 py-2.5 text-xs font-semibold text-white hover:bg-white/20 disabled:opacity-40 md:block">
            ⬇️ {schedule ? "Descargar los 2 PDF" : "Solo descargar PDF"}
          </button>
          {status && <p className="mt-1.5 text-[11px] text-sky-300">{status}</p>}
        </div>
      </div>
    </div>
  );
}
