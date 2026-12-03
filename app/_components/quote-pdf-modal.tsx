"use client";

import { useEffect, useMemo, useState } from "react";
import type { APUBudget } from "@/lib/budget";
import { buildQuoteMessage, buildQuotePdf, buildWhatsAppUrl, type QuoteMeta } from "@/lib/quotes/quote-pdf";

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
export async function createApprovalLink(budget: APUBudget, brand: ContractorBrand, number: string): Promise<string> {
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

  useEffect(() => { setBrand(loadContractorBrand()); }, []);

  // El enlace se crea una sola vez al abrir (con el número de esta cotización)
  useEffect(() => {
    createApprovalLink(budget, loadContractorBrand(), meta.number)
      .then(setApprovalUrl)
      .catch((e) => setApprovalError(e instanceof Error ? e.message : "No se pudo crear el enlace de firma"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [budget]);

  const updateBrand = (patch: Partial<ContractorBrand>) => {
    setBrand((prev) => {
      const next = { ...prev, ...patch };
      try { window.localStorage.setItem(BRAND_KEY, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  };

  const fullMeta: QuoteMeta = { ...meta, approvalUrl: includeApproval ? approvalUrl : undefined };

  const makeFile = () => {
    const bytes = buildQuotePdf(budget, brand, fullMeta);
    const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    return new File([ab], fileName(meta), { type: "application/pdf" });
  };

  const sendWhatsApp = async () => {
    setStatus(null);
    const file = makeFile();
    const message = buildQuoteMessage(budget, brand, fullMeta);
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    if (typeof nav.canShare === "function" && nav.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], text: message, title: `Cotización ${meta.number}` });
        return; // el usuario eligió WhatsApp (u otra app) en el panel del celular
      } catch (e) {
        if ((e as { name?: string })?.name === "AbortError") return; // canceló
        // si falla el panel, continúa con el respaldo
      }
    }
    // Respaldo (computador o navegador sin compartir archivos): descarga + WhatsApp con el texto
    const url = URL.createObjectURL(file);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName(meta);
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    window.open(buildWhatsAppUrl(message, brand.clientPhone), "_blank", "noopener,noreferrer");
    setStatus("PDF descargado. Adjúntalo en el chat de WhatsApp que se abrió.");
  };

  const downloadPdf = () => {
    const file = makeFile();
    const url = URL.createObjectURL(file);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName(meta);
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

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
            📲 Enviar por WhatsApp (PDF + mensaje)
          </button>
          <div className="mt-1.5 grid grid-cols-2 gap-2 md:hidden">
            <button type="button" disabled={!previewUrl} onClick={() => window.open(previewUrl ?? "", "_blank", "noopener,noreferrer")} className="rounded-xl bg-white/10 py-2.5 text-xs font-semibold text-white hover:bg-white/20 disabled:opacity-40">
              👁️ Ver PDF
            </button>
            <button type="button" onClick={downloadPdf} className="rounded-xl bg-white/10 py-2.5 text-xs font-semibold text-white hover:bg-white/20">
              ⬇️ Descargar PDF
            </button>
          </div>
          <button type="button" onClick={downloadPdf} className="mt-1.5 hidden w-full rounded-xl bg-white/10 py-2.5 text-xs font-semibold text-white hover:bg-white/20 md:block">
            ⬇️ Solo descargar PDF
          </button>
          {status && <p className="mt-1.5 text-[11px] text-sky-300">{status}</p>}
        </div>
      </div>
    </div>
  );
}
