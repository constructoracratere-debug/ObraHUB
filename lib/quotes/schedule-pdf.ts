/**
 * 📅 CRONOGRAMA DE OBRA EN PDF — archivo real (Carta), sin dependencias.
 * Sale del MISMO presupuesto (lib/pipeline.ts `budgetToSchedule`): una barra por
 * actividad, agrupada por capítulo, con la ruta crítica marcada. Se adjunta junto
 * con la cotización en el mismo mensaje de WhatsApp.
 */

import type { APUBudget } from "@/lib/budget";
import type { ScheduleTask } from "@/lib/pipeline";
import { assembleLetter, QuoteDoc, type QuoteBrand, type QuoteMeta } from "@/lib/quotes/quote-pdf";

export type ScheduleSummary = {
  start: string; // ISO yyyy-mm-dd
  end: string;
  days: number;
  tasks: Array<{ name: string; start: string; end: string; chapter: string }>;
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

/** Resumen del cronograma para guardarlo con el enlace del cliente. */
export function scheduleSummary(tasks: ScheduleTask[]): ScheduleSummary | null {
  const acts = tasks.filter((t) => t.taskType !== "summary" && t.startDate && t.endDate);
  if (acts.length === 0) return null;
  const start = acts.reduce((m, t) => (at(t.startDate) < m ? at(t.startDate) : m), at(acts[0].startDate));
  const end = acts.reduce((m, t) => (at(t.endDate) > m ? at(t.endDate) : m), at(acts[0].startDate));
  return {
    start: iso(start), end: iso(end), days: Math.round((end.getTime() - start.getTime()) / DAY) + 1,
    tasks: acts.slice(0, 80).map((t) => ({ name: t.name, start: t.startDate.slice(0, 10), end: t.endDate.slice(0, 10), chapter: t.chapter ?? "" })),
  };
}

export function buildSchedulePdf(tasks: ScheduleTask[], budget: APUBudget, brand: QuoteBrand, meta: QuoteMeta): Uint8Array {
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
  return assembleLetter(first.length > 1 ? render(first.length) : first);
}
