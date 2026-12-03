"use client";

import { useEffect, useState } from "react";
import type { APUBudget } from "@/lib/budget";
import { formatCOP } from "@/lib/prices";

export type ContractorBrand = {
  company: string;
  nit: string;
  phone: string;
  city: string;
  validityDays: number;
  paymentTerms: string;
  clientName: string;
  logoDataUrl?: string;
};

const BRAND_KEY = "obrahub-contractor-brand-v1";

const DEFAULT_BRAND: ContractorBrand = {
  company: "Mi Empresa / Maestro Independiente",
  nit: "",
  phone: "",
  city: "Bogotá / Cundinamarca",
  validityDays: 15,
  paymentTerms: "50% anticipo · 30% avance de obra · 20% contra entrega a satisfacción",
  clientName: "",
};

export function loadContractorBrand(): ContractorBrand {
  if (typeof window === "undefined") return DEFAULT_BRAND;
  try {
    const raw = window.localStorage.getItem(BRAND_KEY);
    if (raw) return { ...DEFAULT_BRAND, ...JSON.parse(raw) };
  } catch { /* ignore */ }
  return DEFAULT_BRAND;
}

export function buildWhatsAppQuoteUrl(budget: APUBudget, brand: ContractorBrand): string {
  const lines: string[] = [
    `*COTIZACIÓN DE OBRA — ${brand.company}*`,
    brand.city ? `📍 ${brand.city}` : "",
    brand.clientName ? `👤 Cliente: ${brand.clientName}` : "",
    ``,
    `*Proyecto:* ${budget.titulo}`,
    `*Resumen por capítulos:*`,
    ...budget.capitulos.map((c, i) => {
      const sub = c.items.reduce((s, it) => s + it.subtotal, 0);
      return `${i + 1}. ${c.nombre}: ${formatCOP(sub)}`;
    }),
    ``,
    `• Costo directo: ${formatCOP(budget.resumen.costosDirectos)}`,
    `• AIU: ${formatCOP(budget.resumen.valorAIU)}`,
    `• IVA (19% s/utilidad): ${formatCOP(budget.resumen.valorIVA)}`,
    `💰 *TOTAL LLAVE EN MANO: ${formatCOP(budget.resumen.total)}*`,
    ``,
    `📅 Validez: ${brand.validityDays} días`,
    `💳 Forma de pago: ${brand.paymentTerms}`,
    brand.phone ? `📞 Contacto: ${brand.phone}` : "",
    `_Generado con ObraHub_`,
  ].filter(Boolean);
  return `https://wa.me/?text=${encodeURIComponent(lines.join("\n"))}`;
}

/**
 * 📄 Modal de Cotización Profesional en PDF con marca del contratista + WhatsApp en 1 clic.
 */
export function QuotePdfModal({
  budget,
  onClose,
}: {
  budget: APUBudget;
  onClose: () => void;
}) {
  const [brand, setBrand] = useState<ContractorBrand>(DEFAULT_BRAND);
  const [quoteNo] = useState(() => `COT-${new Date().toISOString().slice(2, 10).replace(/-/g, "")}-${Math.floor(100 + Math.random() * 900)}`);
  const today = new Date().toLocaleDateString("es-CO", { year: "numeric", month: "long", day: "numeric" });

  useEffect(() => {
    setBrand(loadContractorBrand());
  }, []);

  const updateBrand = (patch: Partial<ContractorBrand>) => {
    setBrand((prev) => {
      const next = { ...prev, ...patch };
      try { window.localStorage.setItem(BRAND_KEY, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  };

  const handleLogo = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") updateBrand({ logoDataUrl: reader.result });
    };
    reader.readAsDataURL(f);
  };

  return (
    <div className="fixed inset-0 z-[95] overflow-auto bg-black/80 p-3 backdrop-blur-sm print:bg-white print:p-0">
      <style>{`@page { size: letter; margin: 12mm; } @media print { .no-print { display: none !important; } body { background: #fff !important; } }`}</style>

      {/* Barra de configuración de marca (oculta al imprimir) */}
      <div className="no-print mx-auto mb-3 max-w-4xl rounded-2xl border border-white/10 bg-[#080f1e] p-4 shadow-xl">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-white">📄 Cotización Profesional PDF — Personaliza tu Marca</h3>
            <p className="text-[11px] text-slate-400">Tus datos se guardan automáticamente para futuras cotizaciones.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={buildWhatsAppQuoteUrl(budget, brand)}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-bold text-slate-950 transition hover:bg-emerald-400"
            >
              📲 Enviar por WhatsApp
            </a>
            <button
              type="button"
              onClick={() => window.print()}
              className="rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-blue-500"
            >
              🖨️ Imprimir / Guardar PDF
            </button>
            <button type="button" onClick={onClose} className="rounded-xl bg-white/10 px-3 py-2 text-xs text-slate-300 hover:bg-white/20">
              Cerrar
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
          <input value={brand.company} onChange={(e) => updateBrand({ company: e.target.value })} placeholder="Empresa o nombre del maestro" className="rounded-lg border border-white/10 bg-[#050b14] px-2.5 py-1.5 text-xs text-white" />
          <input value={brand.nit} onChange={(e) => updateBrand({ nit: e.target.value })} placeholder="NIT o Cédula" className="rounded-lg border border-white/10 bg-[#050b14] px-2.5 py-1.5 text-xs text-white" />
          <input value={brand.phone} onChange={(e) => updateBrand({ phone: e.target.value })} placeholder="WhatsApp / Celular" className="rounded-lg border border-white/10 bg-[#050b14] px-2.5 py-1.5 text-xs text-white" />
          <input value={brand.city} onChange={(e) => updateBrand({ city: e.target.value })} placeholder="Ciudad" className="rounded-lg border border-white/10 bg-[#050b14] px-2.5 py-1.5 text-xs text-white" />
          <input value={brand.clientName} onChange={(e) => updateBrand({ clientName: e.target.value })} placeholder="Nombre del cliente (opcional)" className="rounded-lg border border-white/10 bg-[#050b14] px-2.5 py-1.5 text-xs text-white sm:col-span-2" />
          <input value={brand.paymentTerms} onChange={(e) => updateBrand({ paymentTerms: e.target.value })} placeholder="Forma de pago" className="rounded-lg border border-white/10 bg-[#050b14] px-2.5 py-1.5 text-xs text-white" />
          <label className="flex cursor-pointer items-center justify-center rounded-lg border border-dashed border-white/20 bg-white/[0.03] px-2.5 py-1.5 text-xs text-slate-300 hover:bg-white/[0.08]">
            {brand.logoDataUrl ? "✓ Cambiar logo" : "🖼️ Subir tu logo"}
            <input type="file" accept="image/*" onChange={handleLogo} className="hidden" />
          </label>
        </div>
      </div>

      {/* Documento imprimible limpio (fondo blanco, tipografía profesional) */}
      <div className="mx-auto max-w-4xl rounded-xl bg-white p-8 text-slate-900 shadow-2xl print:max-w-none print:rounded-none print:p-0 print:shadow-none">
        {/* Encabezado */}
        <div className="flex items-start justify-between border-b-2 border-slate-900 pb-4">
          <div className="flex items-center gap-4">
            {brand.logoDataUrl && (
              <img src={brand.logoDataUrl} alt="Logo" className="h-14 w-14 rounded-lg object-contain" />
            )}
            <div>
              <h1 className="text-xl font-extrabold tracking-tight text-slate-900">{brand.company}</h1>
              <p className="text-xs text-slate-600">
                {[brand.nit ? `NIT/CC: ${brand.nit}` : "", brand.phone ? `Tel/WhatsApp: ${brand.phone}` : "", brand.city].filter(Boolean).join(" · ")}
              </p>
            </div>
          </div>
          <div className="text-right">
            <p className="text-xs font-bold uppercase tracking-widest text-emerald-700">Cotización de Obra</p>
            <p className="font-mono text-sm font-bold text-slate-900">{quoteNo}</p>
            <p className="text-[11px] text-slate-500">{today}</p>
          </div>
        </div>

        {/* Datos del proyecto */}
        <div className="mt-4 grid grid-cols-2 gap-4 rounded-lg bg-slate-50 p-3.5 text-xs">
          <div>
            <p className="text-[10px] font-bold uppercase text-slate-500">Proyecto / Alcance</p>
            <p className="mt-0.5 font-semibold text-slate-900">{budget.titulo}</p>
          </div>
          <div>
            <p className="text-[10px] font-bold uppercase text-slate-500">Cliente & Validez</p>
            <p className="mt-0.5 text-slate-800">{brand.clientName || "A quien corresponda"} · Validez: <strong>{brand.validityDays} días</strong></p>
          </div>
        </div>

        {/* Tabla por capítulos */}
        <div className="mt-5 space-y-4">
          {budget.capitulos.map((cap, ci) => {
            const capSub = cap.items.reduce((s, it) => s + it.subtotal, 0);
            return (
              <div key={cap.nombre}>
                <div className="flex items-center justify-between bg-slate-900 px-3 py-1.5 text-xs font-bold text-white">
                  <span>{ci + 1}. {cap.nombre.toUpperCase()}</span>
                  <span>{formatCOP(capSub)}</span>
                </div>
                <table className="w-full border-collapse text-[11px]">
                  <thead>
                    <tr className="border-b border-slate-300 bg-slate-100 text-left text-[10px] uppercase text-slate-600">
                      <th className="px-2 py-1.5">Ítem</th>
                      <th className="px-2 py-1.5">Descripción</th>
                      <th className="px-2 py-1.5 text-center">Und</th>
                      <th className="px-2 py-1.5 text-right">Cant.</th>
                      <th className="px-2 py-1.5 text-right">V. Unitario</th>
                      <th className="px-2 py-1.5 text-right">Subtotal</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cap.items.map((it) => {
                      const unitPrice = it.cantidad > 0 ? Math.round(it.subtotal / it.cantidad) : it.precioUnitarioTotal;
                      return (
                        <tr key={it.codigo} className="border-b border-slate-200">
                          <td className="px-2 py-1.5 font-mono text-[10px] text-slate-500">{it.codigo}</td>
                          <td className="px-2 py-1.5 text-slate-800">{it.descripcion}</td>
                          <td className="px-2 py-1.5 text-center text-slate-600">{it.unidad}</td>
                          <td className="px-2 py-1.5 text-right font-mono">{it.cantidad}</td>
                          <td className="px-2 py-1.5 text-right font-mono">{formatCOP(unitPrice)}</td>
                          <td className="px-2 py-1.5 text-right font-mono font-semibold">{formatCOP(it.subtotal)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            );
          })}
        </div>

        {/* Resumen financiero */}
        <div className="mt-6 flex justify-end">
          <div className="w-full max-w-sm rounded-lg border border-slate-300 p-3.5 text-xs">
            <div className="flex justify-between py-1 text-slate-600">
              <span>Costo directo</span>
              <span className="font-mono font-semibold text-slate-900">{formatCOP(budget.resumen.costosDirectos)}</span>
            </div>
            <div className="flex justify-between py-1 text-slate-600">
              <span>AIU (Administración · Imprevistos · Utilidad)</span>
              <span className="font-mono">{formatCOP(budget.resumen.valorAIU)}</span>
            </div>
            <div className="flex justify-between py-1 text-slate-600">
              <span>IVA (19% sobre utilidad)</span>
              <span className="font-mono">{formatCOP(budget.resumen.valorIVA)}</span>
            </div>
            <div className="mt-2 flex justify-between border-t-2 border-slate-900 pt-2 text-sm font-extrabold text-slate-900">
              <span>TOTAL LLAVE EN MANO</span>
              <span className="font-mono text-emerald-700">{formatCOP(budget.resumen.total)}</span>
            </div>
          </div>
        </div>

        {/* Condiciones comerciales y firmas */}
        <div className="mt-6 border-t border-slate-200 pt-4 text-[11px] text-slate-600">
          <p><strong>Forma de pago:</strong> {brand.paymentTerms}</p>
          <p className="mt-1"><strong>Validez de la oferta:</strong> {brand.validityDays} días calendario a partir de la fecha de emisión.</p>
          <div className="mt-10 grid grid-cols-2 gap-12 text-center text-xs">
            <div className="border-t border-slate-400 pt-2">
              <p className="font-semibold text-slate-800">{brand.company}</p>
              <p className="text-[10px] text-slate-500">Contratista / Presupuestador</p>
            </div>
            <div className="border-t border-slate-400 pt-2">
              <p className="font-semibold text-slate-800">{brand.clientName || "Aceptación del Cliente"}</p>
              <p className="text-[10px] text-slate-500">Firma y Cédula / NIT</p>
            </div>
          </div>
          <p className="mt-6 text-center text-[9.5px] text-slate-400">
            Presupuesto técnico de referencia generado con ObraHub. Los diseños y contratos definitivos deben ser revisados por profesional competente.
          </p>
        </div>
      </div>
    </div>
  );
}
