"use client";

import { Suspense, useMemo } from "react";
import { useSearchParams } from "next/navigation";
import { ApproveQuote } from "@/app/_components/approve-quote";
import type { QuoteLinkPayload } from "@/lib/quotes/link-store";

/**
 * /approve?q=... — formato ANTIGUO (la cotización iba dentro del enlace y WhatsApp
 * lo cortaba). Se sigue mostrando por los mensajes ya enviados, pero para firmar
 * hace falta un enlace nuevo, que es corto.
 */
function LegacyApprove() {
  const sp = useSearchParams();
  const payload = useMemo<QuoteLinkPayload | null>(() => {
    const raw = sp.get("q");
    if (!raw) return null;
    try {
      return JSON.parse(decodeURIComponent(escape(atob(raw)))) as QuoteLinkPayload;
    } catch {
      return null;
    }
  }, [sp]);
  if (!payload) return <ApproveQuote linkId="" loaded={null} error="invalid" />;
  return (
    <div>
      <div className="mx-auto mt-4 flex max-w-2xl items-center justify-between gap-3 rounded-xl border border-amber-400/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-100">
        <span>Este enlace es de una versión anterior y no permite firmar. Pídele a tu contratista el enlace nuevo (es más corto).</span>
      </div>
      <ApproveQuote linkId="" loaded={{ payload }} error={null} />
    </div>
  );
}

export default function ApprovePage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#060b16]" />}>
      <LegacyApprove />
    </Suspense>
  );
}
