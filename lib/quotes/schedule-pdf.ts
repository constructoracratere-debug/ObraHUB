/**
 * 📅 CRONOGRAMA DE OBRA EN PDF — archivo real (Carta), sin dependencias.
 * Sale del MISMO presupuesto (lib/pipeline.ts `budgetToSchedule`): una barra por
 * actividad, agrupada por capítulo, con la ruta crítica marcada. Se adjunta junto
 * con la cotización en el mismo mensaje de WhatsApp.
 */

import type { APUBudget } from "@/lib/budget";
import type { ScheduleTask } from "@/lib/pipeline";
import { whereText, type PlanSpace } from "@/lib/plan-map";
import { assembleLetter, pdfImageFromDataUrl, QuoteDoc, type PdfImage, type QuoteBrand, type QuoteMeta } from "@/lib/quotes/quote-pdf";

export type ScheduleSummary = {
  start: string; // ISO yyyy-mm-dd
  end: string;
  days: number;
  /** 📍 el plano, para mostrar DÓNDE se hace cada actividad (si el presupuesto salió de un plano) */
  plano?: { imagen: string; espacios: PlanSpace[] };
  tasks: Array<{ name: string; start: string; end: string; chapter: string; espacios?: number[]; donde?: string; guide?: { queEs: string; pasos: string[]; listo: string[]; advertencia?: string } }>;
};

const INK = "0.08", MUTED = "0.42", LINE = "0.82", ACCENT = "0.02 0.45 0.32";
const DAY = 86400000;
const L = 40, R = 572;
const NAME_W = 212; // columna de nombres
const T0 = L + NAME_W, T1 = R; // área del calendario
const ROW = 13.5;
const BOTTOM = 792 - 50;

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const short = (d: Date) => `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
const long = (d: Date) => d.toLocaleDateString("es-CO", { day: "numeric", month: "long", year: "numeric" });
const at = (s: string) => new Date(`${s.slice(0, 10)}T12:00:00`);
const wrap = (s: string, maxChars: number): string[] => {
  const out: string[] = [];
  let cur = "";
  for (const w of s.split(/\s+/).filter(Boolean)) {
    if ((cur + " " + w).trim().length > maxChars && cur) { out.push(cur); cur = w; } else cur = (cur + " " + w).trim();
  }
  if (cur) out.push(cur);
  return out.slice(0, 2);
};

/** Enlace del cliente: la versión corta de la guía (qué es, pasos, cómo saber que quedó bien). */
export function guideForLink(t: ScheduleTask): ScheduleSummary["tasks"][number]["guide"] {
  const g = t.howto;
  if (!g) return undefined;
  return {
    queEs: g.queEs.slice(0, 300),
    pasos: g.pasos.map((p) => p.slice(0, 240)),
    listo: g.listo.map((p) => p.slice(0, 200)),
    ...(g.advertencia ? { advertencia: g.advertencia.slice(0, 240) } : {}),
  };
}

/** Resumen del cronograma para guardarlo con el enlace del cliente. */
export function scheduleSummary(tasks: ScheduleTask[], plano?: { imagen: string; espacios: PlanSpace[] } | null): ScheduleSummary | null {
  const acts = tasks.filter((t) => t.taskType !== "summary" && t.startDate && t.endDate);
  if (acts.length === 0) return null;
  const start = acts.reduce((m, t) => (at(t.startDate) < m ? at(t.startDate) : m), at(acts[0].startDate));
  const end = acts.reduce((m, t) => (at(t.endDate) > m ? at(t.endDate) : m), at(acts[0].startDate));
  return {
    start: iso(start), end: iso(end), days: Math.round((end.getTime() - start.getTime()) / DAY) + 1,
    ...(acts.some((t) => (t.espacios ?? []).length > 0) && plano?.imagen && plano.espacios?.length ? { plano: { imagen: plano.imagen, espacios: plano.espacios.slice(0, 40) } } : {}),
    tasks: acts.slice(0, 80).map((t) => ({
      name: t.name, start: t.startDate.slice(0, 10), end: t.endDate.slice(0, 10), chapter: t.chapter ?? "",
      ...(plano?.espacios?.length && t.taskType === "task" ? { espacios: t.espacios ?? [], donde: whereText(t.espacios, plano.espacios) } : {}),
      guide: guideForLink(t),
    })),
  };
}

const wrapAll = (s: string, maxChars: number): string[] => {
  const out: string[] = [];
  let cur = "";
  for (const w of s.split(/\s+/).filter(Boolean)) {
    if ((cur + " " + w).trim().length > maxChars && cur) { out.push(cur); cur = w; } else cur = (cur + " " + w).trim();
  }
  if (cur) out.push(cur);
  return out;
};

/**
 * 📘 Guía paso a paso: una sección por actividad, en palabras simples para
 * quien ejecuta la obra sin saber leer planos. Devuelve las páginas extra.
 */
function renderGuidePages(tasks: ScheduleTask[], brand: QuoteBrand, meta: QuoteMeta, budget: APUBudget, firstPage: number): { pages: string[][]; images: PdfImage[]; imagesPerPage: PdfImage[][] } {
  const d = new QuoteDoc();
  let page = firstPage;
  let y = 46;
  const header = (first: boolean) => {
    d.rect(L, 32, R - L, 5, ACCENT);
    y = 54;
    d.text(L, y, "GUÍA PASO A PASO DE LA OBRA", 15, { bold: true });
    d.text(R, y, meta.number, 8.5, { bold: true, align: "right" });
    y += 14;
    d.text(L, y, [brand.company, brand.phone ? `Tel/WhatsApp: ${brand.phone}` : ""].filter(Boolean).join(" · "), 8, { color: MUTED });
    y += 11;
    d.text(L, y, budget.titulo.slice(0, 110), 9.5, { bold: true });
    y += 13;
    if (first) {
      const intro = spaces.length > 0 && img
        ? "Cada actividad trae su propio tutorial: qué es, qué necesita, cómo se hace paso a paso y cómo saber que quedó bien. Además trae el plano con sus espacios en verde: ahí se hace esa actividad."
        : "Cada actividad trae su propio tutorial: qué es, qué necesita, cómo se hace paso a paso y cómo saber que quedó bien. Dónde se hace cada cosa la señala siempre el maestro o el ingeniero sobre el plano o en la obra.";
      for (const ln of wrapAll(intro, 118)) {
        d.text(L, y, ln, 8.5);
        y += 11;
      }
      y += 4;
    }
    d.text(R, 792 - 26, `Página ${page}`, 7.5, { color: MUTED, align: "right" });
    d.text(L, 792 - 26, "Generado con ObraHub · guía de ejecución", 7, { color: MUTED });
  };
  const need = (h: number) => { if (y + h > BOTTOM) { d.newPage(); page++; header(false); } };
  /** 📍 el plano con sus espacios: en verde los de la actividad (vacío = todos), burbuja con el número. */
  const img = budget.plano?.imagen ? pdfImageFromDataUrl("plano", budget.plano.imagen) : null;
  const spaces = budget.plano?.espacios ?? [];
  const drawPlan = (ids: number[], x: number, maxW: number, maxH: number): number => {
    if (!img || img.w < 8 || img.h < 8) return 0;
    const k = Math.min(maxW / img.w, maxH / img.h);
    const w = img.w * k, h = img.h * k;
    d.image(img, x, y, w, h);
    for (const sp of spaces) {
      const on = ids.length === 0 || ids.includes(sp.id);
      const sx = x + sp.x * w, sy = y + sp.y * h, sw = sp.w * w, sh = sp.h * h;
      d.strokeRect(sx, sy, sw, sh, on ? "0 0.55 0.3" : "0.6 0.6 0.6", on ? 2 : 0.6);
      const r = Math.max(5, Math.min(8, Math.min(sw, sh) / 2));
      const cx = sx + r + 1.5, cy = sy + r + 1.5;
      d.circle(cx, cy, r, on ? "0 0.5 0.28" : "0.3 0.3 0.3");
      d.text(cx, cy + r * 0.34, String(sp.id), r * 0.95, { bold: true, color: "1", align: "center" });
    }
    return h;
  };
  header(true);
  if (img && spaces.length > 0) {
    need(120);
    d.text(L, y, "EL PLANO Y SUS ESPACIOS (para que sepas adónde ir)", 10, { bold: true, color: ACCENT });
    y += 14;
    const h = drawPlan([], L, 300, 190);
    // a la derecha, la lista de espacios con su número
    let ly = y + 2;
    for (const sp of spaces) {
      if (ly > y + h - 6) break;
      d.circle(L + 318, ly + 5, 5.5, "0.3 0.3 0.3");
      d.text(L + 318, ly + 7.3, String(sp.id), 6.5, { bold: true, color: "1", align: "center" });
      d.text(L + 328, ly, sp.nombre.slice(0, 26), 7.6);
      ly += 11.5;
    }
    y += Math.max(h, 60) + 10;
  }
  /** Lista con viñeta o número; cada párrafo puede ocupar varios renglones. */
  const list = (title: string, items: string[], numbered = false, right?: (i: number) => string) => {
    if (!items.length) return;
    need(13);
    d.text(L, y, title, 8, { bold: true, color: ACCENT });
    y += 11;
    items.forEach((it, i) => {
      const lines = wrapAll(it, numbered ? 108 : 110);
      for (const ln of lines) {
        need(10);
        d.text(L + 14, y, ln, 7.6);
        y += 9.5;
      }
      d.text(L, y - 9.5 * lines.length, numbered ? `${i + 1}.` : "-", 7.6, { bold: numbered });
      if (right) d.text(R, y - 9.5, right(i), 7.6, { align: "right", bold: true });
    });
    y += 3;
  };
  for (const t of tasks) {
    if (t.taskType !== "task" || !t.howto) continue;
    const g = t.howto;
    need(70);
    d.rect(L, y, R - L, 27, "0.93");
    d.text(L + 6, y + 8, t.name.slice(0, 95), 10.5, { bold: true });
    d.text(L + 6, y + 16, `${short(at(t.startDate))} al ${short(at(t.endDate))} · ${g.oficio}${t.critical ? " · ruta crítica (no se puede retrasar)" : ""}`, 7.2, { color: MUTED });
    y += 32;
    for (const ln of wrapAll(g.queEs, 118)) { need(10); d.text(L, y, ln, 8.4); y += 10.5; }
    y += 2;
    // 📍 DÓNDE: el plano con los espacios de esta actividad (las de toda la obra no llevan mapa propio)
    if (img && spaces.length > 0 && t.espacios && t.espacios.length > 0) {
      need(110);
      d.text(L, y, `DÓNDE: ${whereText(t.espacios, spaces)}`, 8, { bold: true, color: ACCENT });
      y += 12;
      const h = drawPlan(t.espacios, L, 210, 140);
      let ly = y + 2;
      for (const sp of spaces.filter((e) => t.espacios?.includes(e.id))) {
        d.circle(L + 226, ly + 5, 5.5, "0 0.5 0.28");
        d.text(L + 226, ly + 7.3, String(sp.id), 6.5, { bold: true, color: "1", align: "center" });
        d.text(L + 236, ly, sp.nombre.slice(0, 34), 8, { bold: true });
        ly += 12;
      }
      d.text(L + 226, ly + 4, "En el plano, los espacios en verde son los de esta actividad.", 7, { color: MUTED });
      y += Math.max(h, 60) + 6;
    } else if (img && spaces.length > 0) {
      need(11);
      d.text(L, y, "DÓNDE: en toda la obra (se hace en todos los espacios).", 8, { bold: true, color: ACCENT });
      y += 12;
    }
    list("QUÉ NECESITAS", g.necesitas);
    if (g.materiales?.length) {
      const mats = g.materiales.slice(0, 30).map((m) => `${m.name}`);
      const qty = g.materiales.slice(0, 30).map((m) => `${m.qty.toLocaleString("es-CO", { maximumFractionDigits: 2 })} ${m.unit}`.slice(0, 42));
      list("QUÉ COMPRAR (lo que calculó el presupuesto para esta actividad)", mats, false, (i) => qty[i]);
    }
    list("PASO A PASO", g.pasos, true);
    list("CÓMO SABER QUE QUEDÓ BIEN", g.listo);
    list("ERRORES QUE NO DEBES COMETER", g.errores);
    list("RECOMENDACIONES", g.consejos);
    if (g.advertencia) {
      const lines = wrapAll(`IMPORTANTE: ${g.advertencia}`, 112);
      need(12 + 10 * lines.length);
      d.rect(L, y, R - L, 6 + 10 * lines.length, "0.985 0.93 0.80");
      for (const ln of lines) { d.text(L + 6, y + 8, ln, 7.8, { bold: true }); y += 10; }
      y += 6;
    }
    y += 6;
    d.hLine(L, y, R, 0.3);
    y += 8;
  }
  return { pages: d.pages, images: d.images, imagesPerPage: d.imagesPerPage() };
}

export function buildSchedulePdf(tasks: ScheduleTask[], budget: APUBudget, brand: QuoteBrand, meta: QuoteMeta, opts: { includeGuide?: boolean } = {}): Uint8Array {
  const sum = scheduleSummary(tasks);
  const start = sum ? at(sum.start) : new Date();
  const end = sum ? at(sum.end) : start;
  const totalDays = Math.max(1, Math.round((end.getTime() - start.getTime()) / DAY) + 1);
  const xOf = (d: Date) => T0 + ((d.getTime() - start.getTime()) / DAY / totalDays) * (T1 - T0);
  const rows = tasks.filter((t) => t.taskType !== "summary" || true);

  const render = (pageCount: number) => {
    const d = new QuoteDoc();
    let page = 1;
    let y = 46;
    const header = (first: boolean) => {
      d.rect(L, 32, R - L, 5, ACCENT);
      y = 54;
      d.text(L, y, "CRONOGRAMA DE OBRA", 15, { bold: true });
      d.text(R, y, meta.number, 8.5, { bold: true, align: "right" });
      y += 14;
      d.text(L, y, [brand.company, brand.phone ? `Tel/WhatsApp: ${brand.phone}` : ""].filter(Boolean).join(" · "), 8, { color: MUTED });
      y += 11;
      d.text(L, y, budget.titulo.slice(0, 110), 9.5, { bold: true });
      y += 14;
      if (!first) {
        d.text(L, y, `Continuación · ${budget.titulo.slice(0, 60)}`, 7.5, { color: MUTED });
        y += 10;
      }
      d.text(R, 792 - 26, `Página ${page} de ${pageCount}`, 7.5, { color: MUTED, align: "right" });
      d.text(L, 792 - 26, "Generado con ObraHub · fechas en días calendario", 7, { color: MUTED });
    };
    header(true);

    // Resumen
    if (sum) {
      const cell = (x: number, w: number, label: string, value: string) => {
        d.rect(x, y, w, 30, "0.955");
        d.text(x + 6, y + 10, label, 6.5, { bold: true, color: MUTED });
        d.text(x + 6, y + 22, value, 9, { bold: true });
      };
      const n = 4, gap = 6, w = (R - L - gap * (n - 1)) / n;
      cell(L, w, "INICIO", long(start));
      cell(L + (w + gap), w, "TERMINACIÓN", long(end));
      cell(L + (w + gap) * 2, w, "DURACIÓN", `${sum.days} días`);
      cell(L + (w + gap) * 3, w, "ACTIVIDADES", String(sum.tasks.length));
      y += 38;
    }

    // Encabezado del calendario: meses
    const axis = () => {
      d.rect(L, y, R - L, 14, INK);
      d.text(L + 5, y + 9.5, "ACTIVIDAD", 6.5, { bold: true, color: "1" });
      const m = new Date(start.getFullYear(), start.getMonth(), 1);
      const months: Array<{ d: Date; label: string }> = [];
      while (m <= end) { months.push({ d: new Date(m), label: m.toLocaleDateString("es-CO", { month: "short", year: "2-digit" }).replace(".", "") }); m.setMonth(m.getMonth() + 1); }
      // si el proyecto dura menos de ~10 semanas se marcan semanas en vez de meses
      const byWeek = totalDays <= 70;
      const ticks: Array<{ d: Date; label: string }> = [];
      if (byWeek) for (let k = 0; k <= Math.floor(totalDays / 7); k++) { const dd = new Date(start.getTime() + k * 7 * DAY); if (dd <= end || k === 0) ticks.push({ d: dd, label: short(dd) }); }
      else for (const mo of months) if (mo.d >= new Date(start.getTime() - 31 * DAY)) ticks.push(mo);
      for (let i = 0; i < ticks.length; i++) {
        const x = Math.max(T0, xOf(ticks[i].d));
        const nx = i + 1 < ticks.length ? Math.max(T0 + 1, xOf(ticks[i + 1].d)) : T1;
        if (nx - x < 22) continue;
        d.text(x + 3, y + 9.5, ticks[i].label, 6.5, { bold: true, color: "1" });
        if (x > T0) d.vLine(x, y, y + 14);
      }
      y += 14;
    };
    axis();

    const need = (h: number) => { if (y + h > BOTTOM) { d.newPage(); page++; header(false); axis(); } };
    let current = "";
    rows.forEach((t) => {
      if (t.taskType === "summary") return; // el capítulo se muestra como línea de grupo al cambiar
      const chapter = t.chapter ?? "";
      if (chapter && chapter !== current) {
        need(ROW + 4);
        d.rect(L, y, R - L, ROW + 1, "0.90");
        d.text(L + 5, y + 9, chapter.toUpperCase().slice(0, 60), 7, { bold: true, color: INK });
        y += ROW + 2;
        current = chapter;
      }
      need(ROW);
      const isMilestone = t.taskType === "milestone";
      const s = at(t.startDate), e = at(t.endDate);
      const name = wrap(t.name, 34);
      if (rows.indexOf(t) % 2 === 0) d.rect(L, y, R - L, ROW, "0.975");
      d.text(L + 5, y + 9, name[0], 7);
      if (name[1]) d.text(L + 5, y + 9 + 7, name[1], 6.5, { color: MUTED });
      const x1 = xOf(s), x2 = Math.max(x1 + 2.5, xOf(e) + (T1 - T0) / totalDays);
      if (isMilestone) d.rect(x1 - 2, y + 4.5, 5, 5, INK);
      else d.rect(x1, y + 4, x2 - x1, ROW - 8, t.critical ? "0.10" : "0.50");
      const dur = `${Math.round((e.getTime() - s.getTime()) / DAY) + 1} d`;
      const durW = dur.length * 4;
      if (x2 - x1 > durW + 6) d.text(x1 + 3, y + 9, dur, 6, { color: "1" });
      else d.text(Math.min(T1 - durW, x2 + 3), y + 9, dur, 6, { color: MUTED });
      d.text(L + NAME_W - 60, y + 9, `${short(s)}-${short(e)}`, 6.5, { color: MUTED });
      d.hLine(L, y + ROW, R, 0.25);
      y += ROW;
    });
    y += 10;
    d.rect(L, y - 6.5, 9, 6, "0.10");
    d.text(L + 13, y, "actividad en ruta crítica (si se retrasa, la obra se retrasa) ·", 6.8, { color: MUTED });
    d.rect(L + 232, y - 6.5, 9, 6, "0.50");
    d.text(L + 245, y, "actividad con holgura · fechas en días calendario · los traslapos son intencionales, como en obra.", 6.8, { color: MUTED });
    return d.pages;
  };
  const first = render(1);
  const gantt = first.length > 1 ? render(first.length) : first;
  if (opts.includeGuide === false || !tasks.some((t) => t.howto && t.taskType === "task")) return assembleLetter(gantt);
  const guide = renderGuidePages(tasks, brand, meta, budget, gantt.length + 1);
  return assembleLetter([...gantt, ...guide.pages], guide.images, [...gantt.map(() => []), ...guide.imagesPerPage]);
}
