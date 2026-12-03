"use client";

import { Suspense, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { formatCOP } from "@/lib/prices";

type QuotePayload = {
  title: string;
  brand?: string;
  total: number;
  items: Array<{ desc: string; qty: number; unit: string; sub: number }>;
};

function ApproveContent() {
  const sp = useSearchParams();
  const payload = useMemo<QuotePayload | null>(() => {
    const raw = sp.get("q");
    if (!raw) return null;
    try {
      const json = decodeURIComponent(escape(atob(raw)));
      return JSON.parse(json) as QuotePayload;
    } catch {
      return null;
    }
  }, [sp]);

  const [clientName, setClientName] = useState("");
  const [clientId, setClientId] = useState("");
  const [approvedAt, setApprovedAt] = useState<string | null>(null);

  if (!payload) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#060b16] p-6 text-center text-slate-300">
        <div className="max-w-md rounded-2xl border border-white/10 bg-white/[0.03] p-6">
          <h1 className="text-lg font-bold text-white">Enlace de aprobación inválido</h1>
          <p className="mt-2 text-xs text-slate-400">Solicita a tu contratista un nuevo enlace desde ObraHub.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#060b16] px-4 py-8 text-white">
      <div className="mx-auto max-w-2xl rounded-2xl border border-white/10 bg-[#0b1324] p-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 pb-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">{payload.brand || "ObraHub · Cotización Oficial"}</p>
            <h1 className="mt-1 text-xl font-bold text-white">{payload.title}</h1>
          </div>
          <span className="rounded-lg bg-emerald-500/20 px-3 py-1 text-sm font-bold text-emerald-300">
            {formatCOP(payload.total)}
          </span>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-white/10 text-slate-400">
              <tr><th className="py-2">Actividad</th><th className="py-2 text-right">Cant.</th><th className="py-2 text-right">Subtotal</th></tr>
            </thead>
            <tbody className="divide-y divide-white/5 text-slate-200">
              {payload.items.map((it, i) => (
                <tr key={i}>
                  <td className="py-2 pr-3">{it.desc}</td>
                  <td className="whitespace-nowrap py-2 text-right">{it.qty} {it.unit}</td>
                  <td className="whitespace-nowrap py-2 text-right font-semibold">{formatCOP(it.sub)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {approvedAt ? (
          <div className="mt-6 rounded-xl border border-emerald-400/40 bg-emerald-500/15 p-4 text-center">
            <p className="text-sm font-bold text-emerald-200">✅ Cotización / Otrosí APROBADO digitalmente</p>
            <p className="mt-1 text-xs text-slate-200">
              Firmado por <strong>{clientName}</strong> (CC/NIT {clientId}) · {approvedAt}
            </p>
            <button type="button" onClick={() => window.print()} className="mt-3 rounded-lg bg-white/15 px-4 py-1.5 text-xs font-bold text-white hover:bg-white/25">
              🖨️ Guardar comprobante PDF
            </button>
          </div>
        ) : (
          <div className="mt-6 space-y-3 rounded-xl border border-white/10 bg-white/[0.03] p-4">
            <p className="text-xs font-bold text-white">Firma digital de aprobación del cliente</p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input value={clientName} onChange={(e) => setClientName(e.target.value)} placeholder="Tu nombre completo" className="rounded-lg border border-white/10 bg-[#060b16] px-3 py-2 text-xs text-white" />
              <input value={clientId} onChange={(e) => setClientId(e.target.value)} placeholder="Cédula o NIT" className="rounded-lg border border-white/10 bg-[#060b16] px-3 py-2 text-xs text-white" />
            </div>
            <button
              type="button"
              disabled={!clientName.trim() || !clientId.trim()}
              onClick={() => setApprovedAt(new Date().toLocaleString("es-CO"))}
              className="w-full rounded-xl bg-emerald-500 py-2.5 text-xs font-bold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-40"
            >
              ✅ Aprobar y Firmar Cotización / Otrosí
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default function ApprovePage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#060b16]" />}>
      <ApproveContent />
    </Suspense>
  );
}
