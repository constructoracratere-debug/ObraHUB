"use client";

import { useCallback, useEffect, useState } from "react";
import { ApproveQuote } from "@/app/_components/approve-quote";

type Loaded = { payload: import("@/lib/quotes/link-store").QuoteLinkPayload; signed?: import("@/lib/quotes/link-store").QuoteSignature };

/** /approve/{código} — enlace corto que el cliente recibe por WhatsApp. */
export default function ApproveByIdPage({ params }: { params: Promise<{ id: string }> }) {
  const [id, setId] = useState<string>("");
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => { params.then((p) => setId(String(p.id ?? ""))); }, [params]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!/^[a-zA-Z0-9_-]{10,16}$/.test(id)) { if (id) setError("invalid"); return; }
    let alive = true;
    setLoaded(null); setError(null);
    fetch(`/api/quotes/link?id=${encodeURIComponent(id)}`, { cache: "no-store" })
      .then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(d.error || "not found"); return d as Loaded; })
      .then((d) => { if (alive) setLoaded(d); })
      .catch(() => { if (alive) setError("not found"); });
    return () => { alive = false; };
  }, [id, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  if (!id) return <div className="min-h-screen bg-[#060b16]" />;
  return <ApproveQuote linkId={id} loaded={loaded} error={error} onRetry={retry} />;
}
