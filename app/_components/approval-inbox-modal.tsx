"use client";

import { useEffect, useState } from "react";
import { formatCOP } from "@/lib/prices";
import type { ApprovalSummary } from "@/lib/quotes/link-store";

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleString("es-CO", { year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/**
 * ✍️ Firmas recibidas — cotizaciones enviadas con enlace y su estado:
 * quién firmó, cédula, fecha y la firma del cliente.
 */
export function ApprovalInboxModal({ onClose }: { onClose: () => void }) {
  const [rows, setRows] = useState<ApprovalSummary[] | null>(null);
  const [noTable, setNoTable] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/quotes/link", { cache: "no-store" })
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || "No se pudieron cargar");
        if (d.table === false) setNoTable(true);
        setRows(d.approvals ?? []);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "No se pudieron cargar"));
  }, []);

  const firmadas = (rows ?? []).filter((r) => r.signed);
  const pendientes = (rows ?? []).filter((r) => !r.signed);

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm">
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#080f1e] shadow-xl">
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
          <div>
            <h3 className="text-sm font-bold text-white">✍️ Firmas recibidas</h3>
            <p className="text-[11px] text-slate-400">Cotizaciones que enviaste con enlace de aprobación y cómo van.</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg bg-white/10 px-3 py-2.5 text-xs font-semibold text-slate-300 hover:bg-white/20">Cerrar</button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-4 sm:p-5">
          {error && <p className="rounded-lg bg-rose-500/15 px-3 py-2 text-xs text-rose-300">{error}</p>}
          {rows === null && !error && !noTable && <p className="text-xs text-slate-400">Cargando…</p>}

          {noTable && (
            <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 p-4 text-xs text-amber-100">
              <p className="font-bold">Todavía no se puede listar las firmas.</p>
              <p className="mt-1">Para verlas aquí hay que crear la tabla en Supabase: abre el panel → SQL Editor y pega el contenido de <code className="rounded bg-black/30 px-1">supabase/quote-approvals.sql</code>. Mientras tanto, los enlaces y las firmas se siguen guardando en archivos y el cliente te avisa por WhatsApp.</p>
            </div>
          )}

          {rows !== null && rows.length === 0 && !noTable && (
            <p className="rounded-xl border border-white/10 bg-white/[0.02] p-6 text-center text-xs text-slate-300">
              Aún no has enviado cotizaciones con enlace de firma. Se aparecen aquí al usar "Enviar cotización al cliente".
            </p>
          )}

          {firmadas.length > 0 && (
            <>
              <p className="text-[10.5px] font-bold uppercase tracking-wider text-emerald-300">Firmadas · {firmadas.length}</p>
              {firmadas.map((r) => (
                <div key={r.id} className="rounded-xl border border-emerald-400/30 bg-emerald-500/[0.06] p-3.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white">{r.title}</p>
                      <p className="text-[10.5px] text-slate-400">{r.number}</p>
                      <p className="mt-1 text-[11px] text-emerald-100">
                        Firmado por <strong className="text-white">{r.signed?.name}</strong> · CC/NIT {r.signed?.idNumber}
                        <br />{fmtDate(r.signed?.signedAt ?? "")}
                      </p>
                    </div>
                    <p className="text-sm font-bold text-emerald-300">{formatCOP(r.total)}</p>
                  </div>
                  {r.signed?.signature && <img src={r.signed.signature} alt={`Firma de ${r.signed.name}`} className="mx-auto mt-2 h-16 max-w-[220px] bg-white object-contain p-1" />}
                  <div className="mt-2 flex flex-wrap gap-2">
                    <a href={`/approve/${r.id}`} target="_blank" rel="noopener noreferrer" className="rounded-lg bg-white/10 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-white/20">Ver comprobante</a>
                  </div>
                </div>
              ))}
            </>
          )}

          {pendientes.length > 0 && (
            <>
              <p className="pt-1 text-[10.5px] font-bold uppercase tracking-wider text-slate-400">Sin firma todavía · {pendientes.length}</p>
              {pendientes.map((r) => (
                <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.02] p-3">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-slate-200">{r.title}</p>
                    <p className="text-[10.5px] text-slate-500">{r.number}{r.createdAt ? ` · enviada ${fmtDate(r.createdAt)}` : ""}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <p className="text-xs font-bold text-slate-300">{formatCOP(r.total)}</p>
                    <a href={`/approve/${r.id}`} target="_blank" rel="noopener noreferrer" className="rounded-lg bg-white/10 px-2.5 py-1.5 text-[11px] font-semibold text-sky-200 hover:bg-white/20">Abrir enlace</a>
                  </div>
                </div>
              ))}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
