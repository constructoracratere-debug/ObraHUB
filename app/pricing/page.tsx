"use client";

import Link from "next/link";
import { useState } from "react";

const PLANS = [
  {
    id: "independiente",
    badge: "MÁS POPULAR · MAESTROS Y CONTRATISTAS",
    name: "Plan Independiente / Maestro",
    priceCOP: "COP $49.000",
    period: "/ mes",
    subtitle: "Se paga solo evitando un solo error de presupuesto o cerrando 1 cliente más.",
    features: [
      "5D Costos y Presupuestos APU ilimitados (COP $)",
      "Video IA 20s + Audio → Render fotorrealista + Cantidades + Cronograma",
      "Cotizaciones PDF con tu logo, WhatsApp y Link de Aprobación digital",
      "Control Presupuesto vs. Ejecutado (escaneo OCR de facturas)",
      "Duplicado de cotizaciones y Otrosí + Órdenes de Compra (Proveedores CO)",
    ],
    cta: "Suscribirme con Wompi / PSE / Tarjeta",
    highlight: true,
  },
  {
    id: "constructora",
    badge: "ESTUDIOS DE ARQUITECTURA Y CONSTRUCTORAS",
    name: "Plan Estudio / Constructora",
    priceCOP: "COP $189.000",
    period: "/ mes",
    subtitle: "Todo el ecosistema BIM 1D → 7D NSR-10 para radicar en curaduría y controlar obra.",
    features: [
      "Todo lo del Plan Independiente / Maestro incluido",
      "Diseño IA NSR-10 Título E + Urbanizaciones < 2.000 m² sin STI",
      "Exportación IFC4 3D + PDF Pliego Curaduría + DXF Completo por capas",
      "Biblioteca de 6 casas tipo verificadas + S-05 despiece de acero 6m",
      "Gantt 4D con Ruta Crítica + Gestión de Garantías y Postventa 7D",
    ],
    cta: "Suscribirme Plan Constructora",
    highlight: false,
  },
];

export default function PricingPage() {
  const [selected, setSelected] = useState<string | null>(null);

  const handleCheckout = (planId: string) => {
    setSelected(planId);
    // Integración lista para Wompi / MercadoPago Checkout URL vía env pública
    const checkoutUrl =
      planId === "independiente"
        ? process.env.NEXT_PUBLIC_WOMPI_PLAN_INDEPENDIENTE_URL
        : process.env.NEXT_PUBLIC_WOMPI_PLAN_CONSTRUCTORA_URL;
    if (checkoutUrl) {
      window.open(checkoutUrl, "_blank", "noopener,noreferrer");
    }
  };

  return (
    <div className="min-h-screen bg-[#060b16] px-4 py-12 text-white">
      <div className="mx-auto max-w-5xl">
        <div className="text-center">
          <span className="rounded-full bg-emerald-500/15 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-emerald-300">
            🇨🇴 Planes ObraHub Colombia · Sin permanencia
          </span>
          <h1 className="mt-4 text-3xl font-extrabold tracking-tight sm:text-4xl">
            Deja de perder dinero en presupuestos y sobrecostos
          </h1>
          <p className="mx-auto mt-3 max-w-2xl text-sm text-slate-400">
            Empieza enviando tu primera cotización con Video IA gratis en 60 segundos. Cuando veas la reacción de tu cliente, activa tu plan con PSE, Nequi o tarjeta vía Wompi / MercadoPago.
          </p>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2">
          {PLANS.map((p) => (
            <div
              key={p.id}
              className={`flex flex-col justify-between rounded-2xl border p-6 shadow-2xl ${
                p.highlight
                  ? "border-emerald-400/50 bg-gradient-to-b from-emerald-500/[0.08] to-[#0b1324]"
                  : "border-white/10 bg-[#0b1324]"
              }`}
            >
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">{p.badge}</span>
                <h2 className="mt-2 text-xl font-bold text-white">{p.name}</h2>
                <div className="mt-3 flex items-baseline gap-1.5">
                  <span className="text-3xl font-extrabold text-white">{p.priceCOP}</span>
                  <span className="text-xs text-slate-400">{p.period}</span>
                </div>
                <p className="mt-2 text-xs text-slate-400">{p.subtitle}</p>
                <ul className="mt-5 space-y-2.5 text-xs text-slate-200">
                  {p.features.map((f) => (
                    <li key={f} className="flex items-start gap-2">
                      <span className="text-emerald-400">✓</span>
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="mt-6">
                <button
                  type="button"
                  onClick={() => handleCheckout(p.id)}
                  className={`w-full rounded-xl py-3 text-xs font-bold transition ${
                    p.highlight
                      ? "bg-emerald-500 text-slate-950 hover:bg-emerald-400"
                      : "bg-white/10 text-white hover:bg-white/20"
                  }`}
                >
                  {p.cta}
                </button>
                {selected === p.id && !process.env.NEXT_PUBLIC_WOMPI_PLAN_INDEPENDIENTE_URL && (
                  <p className="mt-2 text-center text-[11px] text-amber-300">
                    Pasarela lista: configura tu link de suscripción Wompi/MercadoPago en Vercel (`NEXT_PUBLIC_WOMPI_PLAN_*_URL`) para cobro automático.
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="mt-8 text-center">
          <Link href="/" className="text-xs font-semibold text-slate-400 hover:text-white">
            ← Volver a ObraHub
          </Link>
        </div>
      </div>
    </div>
  );
}
