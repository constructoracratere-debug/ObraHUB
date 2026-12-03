"use client";

import { useEffect, useMemo, useState } from "react";
import type { APUBudget } from "@/lib/budget";
import { formatCOP } from "@/lib/prices";
import { COLOMBIAN_SUPPLIERS, type ColombianSupplier } from "@/lib/procurement/suppliers-co";
import { buildPoMessage, buildPurchaseOrders, lineQuantity, type PoBuyer, type PoDelivery, type PurchaseOrder } from "@/lib/procurement/purchase-order";
import { buildPoPdf } from "@/lib/procurement/po-pdf";
import { loadContractorBrand } from "./quote-pdf-modal";

type POStatus = "borrador" | "enviada" | "confirmada" | "en_obra";

const STATUS_BADGE: Record<POStatus, { label: string; cls: string }> = {
  borrador: { label: "Borrador", cls: "bg-slate-500/20 text-slate-300" },
  enviada: { label: "Enviada", cls: "bg-sky-500/20 text-sky-200" },
  confirmada: { label: "Confirmada", cls: "bg-amber-500/20 text-amber-200" },
  en_obra: { label: "Recibida en obra", cls: "bg-emerald-500/20 text-emerald-200" },
};

const INPUT = "w-full rounded-lg border border-white/10 bg-[#0d162a] px-2.5 py-2 text-xs text-white placeholder:text-slate-500";
const LABEL = "mb-1 block text-[10px] font-semibold uppercase text-slate-400";
const esDate = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("es-CO", { year: "numeric", month: "long", day: "numeric" });

export function PurchaseOrderModal({
  open,
  onClose,
  budget,
  projectSlug,
}: {
  open: boolean;
  onClose: () => void;
  budget: APUBudget;
  projectSlug?: string;
}) {
  const [selectedChapter, setSelectedChapter] = useState("ALL");
  const [buyer, setBuyer] = useState<PoBuyer>({ company: "", nit: "", phone: "", city: "" });
  const [delivery, setDelivery] = useState<PoDelivery>({
    address: "",
    date: new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10),
    window: "7:00 a.m. a 3:00 p.m.",
    payment: "Pago contra entrega",
    invoiceTo: "",
  });
  const [supplierOverride, setSupplierOverride] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [poStatuses, setPoStatuses] = useState<Record<string, POStatus>>(() => {
    if (typeof window === "undefined") return {};
    try {
      const raw = localStorage.getItem(`obrahub-po-status:${projectSlug || "default"}`);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  // Los datos del contratista ya se guardaron al enviar una cotización: se reutilizan.
  useEffect(() => {
    if (!open) return;
    const b = loadContractorBrand();
    setBuyer((prev) => (prev.company ? prev : { company: b.company, nit: b.nit, phone: b.phone, city: b.city }));
    setDelivery((prev) => (prev.address || prev.invoiceTo ? prev : { ...prev, invoiceTo: b.company ? `${b.company}${b.nit ? ` · NIT ${b.nit}` : ""}` : "" }));
  }, [open]);

  const setStatus = (supplierId: string, st: POStatus) => {
    setPoStatuses((prev) => {
      const next = { ...prev, [supplierId]: st };
      try {
        localStorage.setItem(`obrahub-po-status:${projectSlug || "default"}`, JSON.stringify(next));
      } catch { /* ignore */ }
      return next;
    });
  };

  const orders = useMemo(
    () => buildPurchaseOrders(budget, selectedChapter, supplierOverride),
    [budget, selectedChapter, supplierOverride],
  );

  if (!open) return null;

  const missing = [!buyer.company && "quién compra (empresa o tu nombre)", !buyer.phone && "tu teléfono", !delivery.address.trim() && "dirección de entrega en obra"].filter(Boolean) as string[];
  const ready = missing.length === 0;

  const pdfFile = (o: PurchaseOrder) => {
    const bytes = buildPoPdf(o, budget, buyer, { ...delivery, invoiceTo: delivery.invoiceTo || `${buyer.company}${buyer.nit ? ` · NIT ${buyer.nit}` : ""}` }, esDate(new Date().toISOString().slice(0, 10)));
    const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    return new File([ab], `${o.number}.pdf`, { type: "application/pdf" });
  };

  /** En el celular adjunta el PDF al panel de compartir (WhatsApp); en computador descarga y abre el chat. */
  const sendPdf = async (o: PurchaseOrder) => {
    const file = pdfFile(o);
    const message = buildPoMessage(o, budget, buyer, delivery);
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    setBusy(o.number);
    try {
      if (typeof nav.canShare === "function" && nav.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], text: message, title: o.number });
        setStatus(o.supplier.id, "enviada");
        return;
      }
      const url = URL.createObjectURL(file);
      const a = document.createElement("a");
      a.href = url;
      a.download = file.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      setStatus(o.supplier.id, "enviada");
    } catch (e) {
      if ((e as { name?: string })?.name !== "AbortError") throw e;
    } finally {
      setBusy(null);
    }
  };

  const mailUrl = (o: PurchaseOrder) =>
    `mailto:${o.supplier.email}?subject=${encodeURIComponent(`Orden de compra ${o.number} — ${buyer.company}`)}&body=${encodeURIComponent(buildPoMessage(o, budget, buyer, delivery))}`;

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/75 p-2 backdrop-blur-sm sm:p-3">
      <div className="flex max-h-[96vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#09101f] shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-white/10 px-5 py-3.5">
          <div>
            <h3 className="text-sm font-bold text-white">📦 Órdenes de compra listas para el proveedor</h3>
            <p className="text-[11px] text-slate-400">Cada orden trae los productos, la cantidad en su empaque, quién compra, dónde entregar y cómo pagar. El vendedor solo prepara el despacho.</p>
          </div>
          <button type="button" onClick={onClose} className="shrink-0 rounded-lg bg-white/10 px-2.5 py-1 text-xs font-bold text-slate-300 hover:bg-white/20 hover:text-white">✕</button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
          {/* 1 · Quién compra y cómo se entrega */}
          <section className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
            <p className="mb-3 text-[11px] font-bold uppercase tracking-wide text-emerald-300">1 · Datos que va a leer el proveedor</p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className={LABEL}>Empresa o tu nombre *</label>
                <input value={buyer.company} onChange={(e) => setBuyer({ ...buyer, company: e.target.value })} placeholder="Constructora ABC" className={INPUT} />
              </div>
              <div>
                <label className={LABEL}>NIT / Cédula</label>
                <input value={buyer.nit} onChange={(e) => setBuyer({ ...buyer, nit: e.target.value })} placeholder="Para la factura" className={INPUT} />
              </div>
              <div>
                <label className={LABEL}>Tu celular / WhatsApp *</label>
                <input value={buyer.phone} onChange={(e) => setBuyer({ ...buyer, phone: e.target.value })} placeholder="300 000 0000" className={INPUT} />
              </div>
              <div>
                <label className={LABEL}>Ciudad</label>
                <input value={buyer.city} onChange={(e) => setBuyer({ ...buyer, city: e.target.value })} placeholder="Bogotá" className={INPUT} />
              </div>
              <div>
                <label className={LABEL}>Fase a pedir</label>
                <select value={selectedChapter} onChange={(e) => setSelectedChapter(e.target.value)} className={INPUT}>
                  <option value="ALL">Toda la obra ({budget.capitulos.length} capítulos)</option>
                  {budget.capitulos.map((c) => <option key={c.nombre} value={c.nombre}>{c.nombre}</option>)}
                </select>
              </div>
              <div>
                <label className={LABEL}>Factura a nombre de</label>
                <input value={delivery.invoiceTo} onChange={(e) => setDelivery({ ...delivery, invoiceTo: e.target.value })} placeholder={buyer.company || "Se usa la empresa de arriba"} className={INPUT} />
              </div>
            </div>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className={LABEL}>Entregar en (dirección de la obra) *</label>
                <input value={delivery.address} onChange={(e) => setDelivery({ ...delivery, address: e.target.value })} placeholder="Calle 00 # 00-00, barrio, municipio" className={INPUT} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={LABEL}>Fecha en obra</label>
                  <input type="date" value={delivery.date} onChange={(e) => setDelivery({ ...delivery, date: e.target.value })} className={INPUT} />
                </div>
                <div>
                  <label className={LABEL}>Horario para recibir</label>
                  <select value={delivery.window} onChange={(e) => setDelivery({ ...delivery, window: e.target.value })} className={INPUT}>
                    <option>7:00 a.m. a 3:00 p.m.</option>
                    <option>8:00 a.m. a 12:00 m.</option>
                    <option>1:00 p.m. a 5:00 p.m.</option>
                    <option>Cualquier horario</option>
                  </select>
                </div>
              </div>
              <div className="sm:col-span-2">
                <label className={LABEL}>Cómo se paga al proveedor</label>
                <select value={delivery.payment} onChange={(e) => setDelivery({ ...delivery, payment: e.target.value })} className={INPUT}>
                  <option>Pago contra entrega</option>
                  <option>Transferencia al confirmar la orden</option>
                  <option>50% anticipo, 50% contra entrega</option>
                  <option>Crédito 30 días</option>
                </select>
              </div>
            </div>
            {!ready && (
              <p className="mt-3 rounded-lg bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
                Falta para poder enviar: {missing.join(" · ")}. Sin esto el proveedor no sabría a quién facturar ni a dónde llevar el material.
              </p>
            )}
          </section>

          {orders.length === 0 && (
            <div className="rounded-xl border border-white/10 bg-white/[0.02] p-6 text-center text-xs text-slate-300">
              Este presupuesto no tiene materiales en la fase elegida. Genera el presupuesto APU primero.
            </div>
          )}

          {/* 2 · Una orden por proveedor */}
          {orders.map((o) => {
            const st = poStatuses[o.supplier.id] ?? "borrador";
            const badge = STATUS_BADGE[st];
            return (
              <section key={o.number} className="overflow-hidden rounded-xl border border-white/10 bg-white/[0.025]">
                <div className="flex flex-wrap items-start justify-between gap-3 p-4 pb-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-white">{o.supplier.name}</span>
                      <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-slate-300">NIT {o.supplier.nit}</span>
                      <span className="rounded bg-violet-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-violet-200">{o.number}</span>
                      <span className={`rounded px-2 py-0.5 text-[10px] font-bold ${badge.cls}`}>{badge.label}</span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-400">{o.supplier.categoryLabel} · entrega estimada {o.supplier.leadTimeDays} día(s) · +{o.supplier.phone}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-bold text-emerald-300">{formatCOP(o.total)}</p>
                    <p className="text-[10px] text-slate-400">{o.lines.length} producto(s) · con IVA · referencia</p>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-[11px]">
                    <thead className="border-y border-white/10 bg-white/[0.03] text-[10px] uppercase text-slate-400">
                      <tr>
                        <th className="px-4 py-1.5">Producto y especificación</th>
                        <th className="px-2 py-1.5">Cantidad a pedir</th>
                        <th className="px-2 py-1.5 text-right">V. unit. ref.</th>
                        <th className="px-4 py-1.5 text-right">Total ref.</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5 text-slate-200">
                      {o.lines.map((l) => (
                        <tr key={l.key}>
                          <td className="px-4 py-2 align-top">
                            <p className="font-semibold text-white">{l.producto}</p>
                            {l.especificacion.length > 0 && <p className="text-[10px] text-sky-300">Especificación: {l.especificacion.join(" · ")}</p>}
                            <p className="mt-0.5 text-[10px] text-slate-500">Para: {l.para.map((p) => p.split(" (")[0]).join(" · ")}</p>
                          </td>
                          <td className="px-2 py-2 align-top">
                            <p className="font-mono font-bold text-emerald-300">{lineQuantity(l)}</p>
                            {l.pack && <p className="text-[10px] text-slate-400">{l.cantidad.toLocaleString("es-CO", { maximumFractionDigits: 2 })} {l.unidad} necesarios</p>}
                            {!l.pack && <p className="text-[10px] text-amber-300">pedir exacto</p>}
                          </td>
                          <td className="whitespace-nowrap px-2 py-2 text-right align-top text-slate-300">{formatCOP(l.unitPrice)}/{l.unidad}</td>
                          <td className="whitespace-nowrap px-4 py-2 text-right align-top font-semibold">{formatCOP(l.subtotal)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <details className="border-t border-white/10 px-4 py-2 text-[10.5px] text-slate-400">
                  <summary className="cursor-pointer list-none">Mover un producto a otro proveedor</summary>
                  <div className="mt-2 space-y-1.5">
                    {o.lines.map((l) => (
                      <label key={l.key} className="flex flex-wrap items-center gap-2">
                        <span className="min-w-0 flex-1 truncate text-slate-200">{l.producto}</span>
                        <select
                          value={o.supplier.id}
                          onChange={(e) => setSupplierOverride((prev) => ({ ...prev, [l.partidaKeys[0]]: e.target.value }))}
                          className="rounded border border-white/10 bg-[#0d162a] px-1.5 py-0.5 text-[10px] text-slate-200"
                        >
                          {COLOMBIAN_SUPPLIERS.filter((s: ColombianSupplier) => s.id !== o.supplier.id).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                        </select>
                      </label>
                    ))}
                  </div>
                </details>

                <div className="flex flex-col gap-2 border-t border-white/10 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[10px] text-slate-400">Estado:</span>
                    {(["borrador", "enviada", "confirmada", "en_obra"] as POStatus[]).map((s) => (
                      <button key={s} type="button" onClick={() => setStatus(o.supplier.id, s)} className={`rounded px-2 py-0.5 text-[10px] font-semibold transition ${st === s ? "bg-emerald-500 text-slate-950" : "bg-white/5 text-slate-400 hover:bg-white/10"}`}>{STATUS_BADGE[s].label}</button>
                    ))}
                  </div>
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
                    <button type="button" disabled={!ready || busy !== null} onClick={() => sendPdf(o)} className="rounded-lg bg-emerald-500 px-3 py-2.5 text-[11px] font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-40">
                      {busy === o.number ? "Preparando…" : "📲 Enviar PDF + pedido por WhatsApp"}
                    </button>
                    <button type="button" disabled={!ready} onClick={() => { const f = pdfFile(o); const u = URL.createObjectURL(f); window.open(u, "_blank", "noopener,noreferrer"); }} className="rounded-lg bg-white/10 px-3 py-2.5 text-[11px] font-semibold text-white hover:bg-white/20 disabled:opacity-40">
                      👁️ Ver la orden
                    </button>
                    <a href={mailUrl(o)} onClick={() => setStatus(o.supplier.id, "enviada")} aria-disabled={!ready} className={`rounded-lg bg-sky-500/20 px-3 py-2.5 text-center text-[11px] font-semibold text-sky-200 ring-1 ring-sky-400/40 hover:bg-sky-500/30 ${!ready ? "pointer-events-none opacity-40" : ""}`}>
                      📧 Correo
                    </a>
                  </div>
                </div>
              </section>
            );
          })}

          <p className="text-[10.5px] text-slate-500">Los precios son de referencia de la base de ObraHub: el proveedor confirma el precio final. Las cantidades ya incluyen desperdicio y vienen redondeadas al empaque.</p>
        </div>
      </div>
    </div>
  );
}
