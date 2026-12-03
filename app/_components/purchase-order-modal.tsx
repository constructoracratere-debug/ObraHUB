"use client";

import { useMemo, useState } from "react";
import type { APUBudget } from "@/lib/budget";
import { COLOMBIAN_SUPPLIERS, matchSupplierForItem, type ColombianSupplier } from "@/lib/procurement/suppliers-co";

type POStatus = "borrador" | "enviada" | "confirmada" | "en_obra";

const fmtCOP = (n: number) =>
  "COP $" + Math.round(n).toLocaleString("es-CO", { maximumFractionDigits: 0 });

const STATUS_BADGE: Record<POStatus, { label: string; cls: string }> = {
  borrador: { label: "Borrador", cls: "bg-slate-500/20 text-slate-300" },
  enviada: { label: "Enviada", cls: "bg-sky-500/20 text-sky-200" },
  confirmada: { label: "Confirmada", cls: "bg-amber-500/20 text-amber-200" },
  en_obra: { label: "Recibida en obra", cls: "bg-emerald-500/20 text-emerald-200" },
};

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
  const [selectedChapter, setSelectedChapter] = useState<string>("ALL");
  const [deliveryAddress, setDeliveryAddress] = useState("Obra en sitio · Cundinamarca / Bogotá");
  const [deliveryDate, setDeliveryDate] = useState(() => {
    const d = new Date(Date.now() + 3 * 86400000);
    return d.toISOString().slice(0, 10);
  });
  const [supplierOverride, setSupplierOverride] = useState<Record<string, string>>({});
  const [poStatuses, setPoStatuses] = useState<Record<string, POStatus>>(() => {
    if (typeof window === "undefined") return {};
    try {
      const raw = localStorage.getItem(`obrahub-po-status:${projectSlug || "default"}`);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  const setStatus = (supplierId: string, st: POStatus) => {
    setPoStatuses((prev) => {
      const next = { ...prev, [supplierId]: st };
      try {
        localStorage.setItem(`obrahub-po-status:${projectSlug || "default"}`, JSON.stringify(next));
      } catch { /* ignore */ }
      return next;
    });
  };

  // Lista plana de ítems 1:1 con el Presupuesto / IFC (cero redondeos artificiales: 5 ladrillos = 5 ladrillos)
  const flatItems = useMemo(() => {
    const out: Array<{
      key: string;
      capitulo: string;
      codigo: string;
      descripcion: string;
      unidad: string;
      cantidad: number;
      unitPrice: number;
      subtotal: number;
      supplier: ColombianSupplier;
    }> = [];
    for (const cap of budget.capitulos) {
      if (selectedChapter !== "ALL" && cap.nombre !== selectedChapter) continue;
      for (const it of cap.items) {
        const key = `${cap.nombre}::${it.codigo}::${it.descripcion}`;
        const defaultSup = matchSupplierForItem(it.descripcion, cap.nombre);
        const ovId = supplierOverride[key];
        const supplier = (ovId ? COLOMBIAN_SUPPLIERS.find((s) => s.id === ovId) : null) ?? defaultSup;
        const unitPrice = it.cantidad > 0 ? Math.round(it.subtotal / it.cantidad) : it.precioUnitarioTotal;
        out.push({
          key,
          capitulo: cap.nombre,
          codigo: it.codigo,
          descripcion: it.descripcion,
          unidad: it.unidad,
          cantidad: it.cantidad,
          unitPrice,
          subtotal: it.subtotal,
          supplier,
        });
      }
    }
    return out;
  }, [budget, selectedChapter, supplierOverride]);

  const bySupplier = useMemo(() => {
    const map = new Map<string, { supplier: ColombianSupplier; items: typeof flatItems; total: number }>();
    for (const it of flatItems) {
      const cur = map.get(it.supplier.id) ?? { supplier: it.supplier, items: [], total: 0 };
      cur.items.push(it);
      cur.total += it.subtotal;
      map.set(it.supplier.id, cur);
    }
    return [...map.values()].sort((a, b) => b.total - a.total);
  }, [flatItems]);

  if (!open) return null;

  const poNumber = (supId: string) =>
    `OC-${new Date().getFullYear()}-${supId.slice(0, 3).toUpperCase()}-${String(budget.capitulos.length).padStart(2, "0")}`;

  const buildOrderText = (sup: ColombianSupplier, items: typeof flatItems, total: number) => {
    const num = poNumber(sup.id);
    return [
      `ORDEN DE COMPRA ${num} — OBRAHUB`,
      `Proveedor: ${sup.name} (NIT ${sup.nit})`,
      `Proyecto: ${budget.titulo}`,
      `Fase / Capítulo: ${selectedChapter === "ALL" ? "Obra completa" : selectedChapter}`,
      `Dirección de entrega: ${deliveryAddress}`,
      `Fecha requerida en obra: ${deliveryDate}`,
      ``,
      `ÍTEMS (Cantidades exactas 1:1 con Presupuesto / Modelo BIM IFC):`,
      ...items.map((it, i) => `${i + 1}. ${it.descripcion} — ${it.cantidad} ${it.unidad} × ${fmtCOP(it.unitPrice)} = ${fmtCOP(it.subtotal)}`),
      ``,
      `TOTAL ESTIMADO OC: ${fmtCOP(total)} COP`,
      `Por favor confirmar disponibilidad, factura electrónica y horario de despacho.`,
    ].join("\n");
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm">
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#09101f] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-white">📦 Órdenes de Compra · Proveedores Oficiales Colombia</h3>
              <span className="rounded-md bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                ✓ Trazabilidad 1:1 IFC ↔ APU ↔ OC
              </span>
            </div>
            <p className="mt-0.5 text-[11px] text-slate-400">
              Filtra por fase constructiva, revisa cantidades exactas (si el IFC tiene 5 ladrillos, se piden 5 ladrillos) y emite la Orden de Compra por proveedor.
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

        {/* Controles de Fase y Entrega */}
        <div className="grid grid-cols-1 gap-2.5 border-b border-white/10 bg-white/[0.02] px-5 py-3 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-[10px] font-semibold uppercase text-slate-400">Fase / Capítulo a pedir</label>
            <select
              value={selectedChapter}
              onChange={(e) => setSelectedChapter(e.target.value)}
              className="w-full rounded-lg border border-white/10 bg-[#0d162a] px-2.5 py-1.5 text-xs text-white"
            >
              <option value="ALL">Todas las fases ({budget.capitulos.length} capítulos)</option>
              {budget.capitulos.map((c) => (
                <option key={c.nombre} value={c.nombre}>{c.nombre} ({c.items.length} ítems)</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[10px] font-semibold uppercase text-slate-400">Dirección de entrega en obra</label>
            <input
              value={deliveryAddress}
              onChange={(e) => setDeliveryAddress(e.target.value)}
              className="w-full rounded-lg border border-white/10 bg-[#0d162a] px-2.5 py-1.5 text-xs text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-[10px] font-semibold uppercase text-slate-400">Fecha requerida en obra</label>
            <input
              type="date"
              value={deliveryDate}
              onChange={(e) => setDeliveryDate(e.target.value)}
              className="w-full rounded-lg border border-white/10 bg-[#0d162a] px-2.5 py-1.5 text-xs text-white"
            />
          </div>
        </div>

        {/* Lista de Órdenes agrupadas por Proveedor Oficial */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {bySupplier.map(({ supplier, items, total }) => {
            const st = poStatuses[supplier.id] ?? "borrador";
            const badge = STATUS_BADGE[st];
            const text = buildOrderText(supplier, items, total);
            return (
              <div key={supplier.id} className="rounded-xl border border-white/10 bg-white/[0.025] p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-white">{supplier.name}</span>
                      <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-slate-300">NIT {supplier.nit}</span>
                      <span className="rounded bg-violet-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-violet-200">{poNumber(supplier.id)}</span>
                      <span className={`rounded px-2 py-0.5 text-[10px] font-bold ${badge.cls}`}>{badge.label}</span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      {supplier.categoryLabel} · {supplier.coverage} · Entrega est. {supplier.leadTimeDays} día(s)
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-bold text-emerald-300">{fmtCOP(total)}</p>
                    <p className="text-[10px] text-slate-400">{items.length} ítem(s) exactos</p>
                  </div>
                </div>

                {/* Tabla de ítems exactos */}
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full text-left text-[11px]">
                    <thead className="border-b border-white/10 text-slate-400">
                      <tr>
                        <th className="py-1 pr-2">Descripción</th>
                        <th className="py-1 pr-2">Proveedor</th>
                        <th className="py-1 text-right">Cant. exacta</th>
                        <th className="py-1 text-right">V. Unitario</th>
                        <th className="py-1 text-right">Subtotal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5 text-slate-200">
                      {items.map((it) => (
                        <tr key={it.key}>
                          <td className="py-1.5 pr-2">{it.descripcion}</td>
                          <td className="py-1.5 pr-2">
                            <select
                              value={it.supplier.id}
                              onChange={(e) => setSupplierOverride((prev) => ({ ...prev, [it.key]: e.target.value }))}
                              className="rounded border border-white/10 bg-[#0d162a] px-1.5 py-0.5 text-[10px] text-slate-200"
                            >
                              {COLOMBIAN_SUPPLIERS.map((s) => (
                                <option key={s.id} value={s.id}>{s.name}</option>
                              ))}
                            </select>
                          </td>
                          <td className="whitespace-nowrap py-1.5 text-right font-semibold text-emerald-200">
                            {it.cantidad} {it.unidad}
                          </td>
                          <td className="whitespace-nowrap py-1.5 text-right text-slate-300">{fmtCOP(it.unitPrice)}</td>
                          <td className="whitespace-nowrap py-1.5 text-right font-semibold">{fmtCOP(it.subtotal)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Acciones de la OC + Trazabilidad */}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] text-slate-400">Estado:</span>
                    {(["borrador", "enviada", "confirmada", "en_obra"] as POStatus[]).map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setStatus(supplier.id, s)}
                        className={`rounded px-2 py-0.5 text-[10px] font-semibold transition ${
                          st === s ? "bg-emerald-500 text-slate-950" : "bg-white/5 text-slate-400 hover:bg-white/10"
                        }`}
                      >
                        {STATUS_BADGE[s].label}
                      </button>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <a
                      href={`https://wa.me/${supplier.phone}?text=${encodeURIComponent(text)}`}
                      target="_blank"
                      rel="noreferrer"
                      onClick={() => setStatus(supplier.id, "enviada")}
                      className="rounded-lg bg-emerald-500/20 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-200 ring-1 ring-emerald-400/40 hover:bg-emerald-500/30"
                    >
                      💬 Enviar OC WhatsApp
                    </a>
                    <a
                      href={`mailto:${supplier.email}?subject=${encodeURIComponent(`Orden de Compra ${poNumber(supplier.id)} — ${budget.titulo}`)}&body=${encodeURIComponent(text)}`}
                      onClick={() => setStatus(supplier.id, "enviada")}
                      className="rounded-lg bg-sky-500/20 px-2.5 py-1.5 text-[11px] font-semibold text-sky-200 ring-1 ring-sky-400/40 hover:bg-sky-500/30"
                    >
                      📧 Enviar Correo
                    </a>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="rounded-lg bg-white/10 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-white/20"
                    >
                      🖨️ PDF OC
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
