"use client";

import { useMemo, useRef, useState } from "react";
import type { APUBudget } from "@/lib/budget";
import { formatCOP } from "@/lib/prices";

type Expense = {
  id: string;
  vendor: string;
  date: string;
  amountCOP: number;
  chapter: string;
  description: string;
};

export function BudgetActualsModal({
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
  const storageKey = `obrahub-actuals:${projectSlug || budget.titulo}`;
  const fileRef = useRef<HTMLInputElement>(null);
  const [expenses, setExpenses] = useState<Expense[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const raw = localStorage.getItem(storageKey);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [scanning, setScanning] = useState(false);
  const [vendor, setVendor] = useState("");
  const [amount, setAmount] = useState("");
  const [chapter, setChapter] = useState(budget.capitulos[0]?.nombre ?? "General");
  const [description, setDescription] = useState("");

  const persist = (next: Expense[]) => {
    setExpenses(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch { /* ignore */ }
  };

  const handleReceiptPhoto = (file: File | undefined) => {
    if (!file) return;
    setScanning(true);
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const res = await fetch("/api/budgets/receipt-ocr", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            imageBase64: String(reader.result),
            chapters: budget.capitulos.map((c) => c.nombre),
          }),
        });
        const data = await res.json();
        if (res.ok) {
          setVendor(data.vendor || "");
          setAmount(String(data.amountCOP || ""));
          setChapter(data.chapter || budget.capitulos[0]?.nombre || "General");
          setDescription(data.description || "");
        }
      } finally {
        setScanning(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const addExpense = () => {
    const val = Math.round(Number(amount) || 0);
    if (!val) return;
    persist([
      {
        id: `exp-${Date.now()}`,
        vendor: vendor.trim() || "Ferretería / Nómina",
        date: new Date().toISOString().slice(0, 10),
        amountCOP: val,
        chapter,
        description: description.trim() || "Gasto de obra",
      },
      ...expenses,
    ]);
    setVendor("");
    setAmount("");
    setDescription("");
  };

  const stats = useMemo(() => {
    const budgeted = budget.resumen.total;
    const spent = expenses.reduce((s, e) => s + e.amountCOP, 0);
    const pct = budgeted > 0 ? (spent / budgeted) * 100 : 0;
    const byChapter = budget.capitulos.map((c) => {
      const capBudget = c.items.reduce((s, i) => s + i.subtotal, 0);
      const capSpent = expenses.filter((e) => e.chapter === c.nombre).reduce((s, e) => s + e.amountCOP, 0);
      const capPct = capBudget > 0 ? (capSpent / capBudget) * 100 : 0;
      return { name: c.nombre, capBudget, capSpent, capPct };
    });
    return { budgeted, spent, remaining: budgeted - spent, pct, byChapter };
  }, [budget, expenses]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm">
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#09101f] shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
          <div>
            <h3 className="text-sm font-bold text-white">📊 Control Presupuesto vs. Ejecutado (Realidad en Obra)</h3>
            <p className="text-[11px] text-slate-400">
              Sube foto de cada factura de ferretería o nómina — ObraHub detecta sobrecostos en tiempo real por capítulo.
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg bg-white/10 px-2.5 py-1 text-xs font-bold text-slate-300 hover:bg-white/20">✕</button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* KPIs */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
              <p className="text-[10.5px] uppercase text-slate-400">Presupuestado</p>
              <p className="mt-1 text-base font-bold text-white">{formatCOP(stats.budgeted)}</p>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
              <p className="text-[10.5px] uppercase text-slate-400">Ejecutado real ({stats.pct.toFixed(1)}%)</p>
              <p className={`mt-1 text-base font-bold ${stats.pct > 100 ? "text-rose-400" : "text-emerald-300"}`}>
                {formatCOP(stats.spent)}
              </p>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
              <p className="text-[10.5px] uppercase text-slate-400">{stats.remaining >= 0 ? "Saldo disponible" : "Sobrecosto acumulado"}</p>
              <p className={`mt-1 text-base font-bold ${stats.remaining < 0 ? "text-rose-400" : "text-sky-300"}`}>
                {formatCOP(Math.abs(stats.remaining))}
              </p>
            </div>
          </div>

          {/* Semáforo por capítulo */}
          <div className="space-y-2 rounded-xl border border-white/10 bg-white/[0.02] p-3.5">
            <p className="text-xs font-bold text-white">Semáforo de control por capítulo</p>
            {stats.byChapter.map((c) => {
              const over = c.capPct > 100;
              const warn = c.capPct >= 85 && c.capPct <= 100;
              return (
                <div key={c.name} className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-medium text-slate-200">{c.name}</span>
                    <span className={over ? "font-bold text-rose-400" : warn ? "font-bold text-amber-300" : "text-slate-300"}>
                      {formatCOP(c.capSpent)} / {formatCOP(c.capBudget)}
                      {over ? ` · ⚠️ Sobrecosto +${(c.capPct - 100).toFixed(0)}%` : ""}
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      className={`h-full rounded-full ${over ? "bg-rose-500" : warn ? "bg-amber-400" : "bg-emerald-400"}`}
                      style={{ width: `${Math.min(100, c.capPct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Registrar gasto (Foto OCR o manual) */}
          <div className="rounded-xl border border-emerald-400/25 bg-emerald-500/[0.04] p-3.5">
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold text-emerald-200">Registrar factura / recibo de obra</p>
              <input ref={fileRef} type="file" accept="image/*" capture="environment" onChange={(e) => handleReceiptPhoto(e.target.files?.[0])} className="hidden" />
              <button
                type="button"
                disabled={scanning}
                onClick={() => fileRef.current?.click()}
                className="rounded-lg bg-emerald-500/20 px-3 py-1.5 text-xs font-bold text-emerald-200 ring-1 ring-emerald-400/40 hover:bg-emerald-500/30"
              >
                {scanning ? "⏳ Leyendo factura con IA…" : "📸 Escanear Foto de Factura (OCR)"}
              </button>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
              <input value={vendor} onChange={(e) => setVendor(e.target.value)} placeholder="Proveedor / Nómina" className="rounded-lg border border-white/10 bg-[#0d162a] px-2.5 py-1.5 text-xs text-white" />
              <input value={amount} onChange={(e) => setAmount(e.target.value)} type="number" placeholder="Valor COP" className="rounded-lg border border-white/10 bg-[#0d162a] px-2.5 py-1.5 text-xs text-white" />
              <select value={chapter} onChange={(e) => setChapter(e.target.value)} className="rounded-lg border border-white/10 bg-[#0d162a] px-2.5 py-1.5 text-xs text-white">
                {budget.capitulos.map((c) => <option key={c.nombre} value={c.nombre}>{c.nombre}</option>)}
              </select>
              <button type="button" onClick={addExpense} className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400">
                + Registrar gasto
              </button>
            </div>
          </div>

          {/* Historial de facturas */}
          {expenses.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-bold text-slate-300">Facturas registradas ({expenses.length})</p>
              {expenses.map((e) => (
                <div key={e.id} className="flex items-center justify-between rounded-lg bg-white/[0.03] px-3 py-2 text-xs">
                  <div>
                    <p className="font-semibold text-white">{e.vendor} <span className="text-[10px] text-slate-400">· {e.chapter} · {e.date}</span></p>
                    <p className="text-[11px] text-slate-400">{e.description}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-emerald-300">{formatCOP(e.amountCOP)}</span>
                    <button type="button" onClick={() => persist(expenses.filter((x) => x.id !== e.id))} className="text-slate-500 hover:text-rose-400">✕</button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
