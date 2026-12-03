import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

/**
 * GET /api/news?category=&country=&q=&days=&limit= — LATAM construction news feed
 * (scraped daily by /api/cron/news).
 * `days` filtra por frescura (default 7 días). `days=all` desactiva el filtro.
 */
export async function GET(request: NextRequest) {
  try {
    const s = await createClient();
    const {
      data: { user },
    } = await s.auth.getUser();
    if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });

    const sp = new URL(request.url).searchParams;
    const category = sp.get("category");
    const country = sp.get("country");
    const q = sp.get("q");
    const daysParam = sp.get("days");
    const limit = Math.min(60, Number(sp.get("limit") ?? 30));
    const days = daysParam === "all" ? 0 : Math.min(365, Math.max(1, Number(daysParam ?? 7) || 7));

    let query = s
      .from("news_items")
      .select("id, title, summary, source, category, country, image_url, link, published_at")
      .order("published_at", { ascending: false })
      .limit(limit);
    if (category) query = query.eq("category", category);
    if (country) query = query.eq("country", country);
    if (q) query = query.ilike("title", `%${q}%`);
    if (days > 0) {
      query = query.gte("published_at", new Date(Date.now() - days * 24 * 3600 * 1000).toISOString());
    }

    const { data, error } = await query;
    if (error) throw error;
    const decodeHtml = (str: string | null | undefined) =>
      (str ?? "")
        .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n)))
        .replace(/&quot;/g, '"')
        .replace(/&apos;|&#039;/g, "'")
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&nbsp;/g, " ");
    const OFF_TOPIC = /asesinad|crimen|desapareci|homicidi|sicari|capturad|secuestr|feminicid|narcotr[aá]f|far[aá]ndula|f[uú]tbol|selecci[oó]n colombia|elecciones|congreso|senado|fiscal[ií]a/i;
    // Lista blanca estricta: SOLO fuentes oficiales y temas técnicos de construcción, ingeniería y vivienda en Colombia
    const OFFICIAL_CONSTRUCTION = /copnia|cpnaa|camacol|minvivienda|fna\b|fondo nacional del ahorro|sociedad colombiana de ingenieros|\bsci\b|\bsca\b|igac|dane|iccv|nsr-?10|retie|\bras\b|curadur[ií]a|licencia de construcci[oó]n|vivienda\s*vis|mi casa ya|construcci[oó]n|infraestructura|edificaci[oó]n|mamposter[ií]a|concreto|cemento|acero|\bbim\b|\bifc\b|obra civil|\bpot\b|inv[ií]as|\bani\b|arquitectura|urbanismo|subsidio de vivienda/i;
    const filtered = (data ?? [])
      .map((it) => ({ ...it, title: decodeHtml(it.title), summary: decodeHtml(it.summary) }))
      .filter((it) => {
        const txt = `${it.source ?? ""} ${it.title} ${it.summary}`;
        return !OFF_TOPIC.test(txt) && OFFICIAL_CONSTRUCTION.test(txt);
      });
    const OFFICIAL_FALLBACK = [
      { id: "off-copnia", title: "COPNIA — Registro, matrícula profesional y normatividad de ingeniería en Colombia", summary: "Consulta de certificados de vigencia, trámites de matrícula profesional y circulares oficiales del Consejo Profesional Nacional de Ingeniería.", source: "COPNIA", category: "Normativa", country: "CO", image_url: null, link: "https://www.copnia.gov.co", published_at: new Date().toISOString() },
      { id: "off-cpnaa", title: "CPNAA — Consejo Profesional Nacional de Arquitectura y sus Profesiones Auxiliares", summary: "Actualizaciones regulatorias, matrícula profesional de arquitectos y guías técnicas de ejercicio en Colombia.", source: "CPNAA", category: "Normativa", country: "CO", image_url: null, link: "https://cpnaa.gov.co", published_at: new Date().toISOString() },
      { id: "off-fna", title: "FNA — Fondo Nacional del Ahorro · Financiación VIS/VIP y crédito constructor", summary: "Tasas vigentes, ahorro voluntario y líneas de financiación para proyectos de vivienda en Colombia.", source: "FNA", category: "Financiación", country: "CO", image_url: null, link: "https://www.fna.gov.co", published_at: new Date().toISOString() },
      { id: "off-camacol", title: "Camacol — Indicadores del sector edificador, lanzamientos VIS y costos ICCV", summary: "Seguimiento oficial de actividad edificadora, licenciamiento y precios de materiales de construcción en Colombia.", source: "Camacol", category: "Mercado", country: "CO", image_url: null, link: "https://camacol.co", published_at: new Date().toISOString() },
      { id: "off-minvivienda", title: "MinVivienda — Reglamentación NSR-10, RAS y decretos de licenciamiento urbanístico", summary: "Resoluciones vigentes, Mi Casa Ya, normas técnicas de agua potable (RAS) y curadurías urbanas.", source: "MinVivienda", category: "Normativa", country: "CO", image_url: null, link: "https://www.minvivienda.gov.co", published_at: new Date().toISOString() },
    ];
    const items = filtered.length >= 3 ? filtered : [...filtered, ...OFFICIAL_FALLBACK].slice(0, limit);
    return NextResponse.json({ items });
  } catch (e) {
    console.error("GET news:", e);
    return NextResponse.json({ error: "Failed to load news" }, { status: 500 });
  }
}
