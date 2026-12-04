/**
 * 📄 COTIZACIÓN PDF DE OBRA — archivo real, sin dependencias.
 *
 * Genera un PDF 1.4 multi-página (Carta, Helvetica WinAnsi) listo para
 * adjuntar en WhatsApp o guardar. Mismo ensamblador determinista que el
 * motor de plot (lib/design/plot.ts): latin1, xref correcto, sin comprimir.
 */

import type { APUBudget } from "@/lib/budget";
import { formatCOP } from "@/lib/prices";

export type QuoteBrand = {
  company: string;
  nit: string;
  phone: string;
  city: string;
  validityDays: number;
  paymentTerms: string;
  clientName: string;
  clientPhone?: string;
  logoDataUrl?: string;
};

export type QuoteMeta = {
  number: string;
  dateLabel: string;
  approvalUrl?: string;
  /** p.ej. "Cronograma adjunto: 7 dic 2026 → 12 jun 2027 (188 días)" — se imprime y va en el mensaje */
  scheduleNote?: string;
};

const W = 612, H = 792; // Carta en puntos
const L = 40, R = W - 40;
const TOP = 48, BOTTOM = 60;
const INK = "0.08", MUTED = "0.42", LINE = "0.78";
const ACCENT = "0.02 0.45 0.32";

const esc = (s: string) =>
  s
    .replace(/[\n\r\t]/g, " ")
    .replace(/[–—‐]/g, "-")
    .replace(/[“”„]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/…/g, "...")
    .replace(/₡/g, "C$")
    .replace(/[^\x20-\xFF]/g, "")
    .replace(/([()\\])/g, "\\$1");

const f = (n: number) => (Math.round(n * 100) / 100).toString();
/** Ancho aproximado del texto en puntos (Helvetica ~0.52 em, bold ~0.56 em). */
const width = (s: string, size: number, bold: boolean) => s.length * size * (bold ? 0.66 : 0.61);

function wrap(s: string, maxW: number, size: number, bold = false): string[] {
  const words = s.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const cand = cur ? `${cur} ${w}` : w;
    if (width(cand, size, bold) > maxW && cur) {
      lines.push(cur);
      cur = w;
    } else cur = cand;
  }
  if (cur) lines.push(cur);
  // Palabras más anchas que la columna: se cortan para no invadir la siguiente.
  return lines.flatMap((ln) => {
    const out: string[] = [];
    let rest = ln;
    while (width(rest, size, bold) > maxW && rest.length > 3) {
      let k = rest.length;
      while (k > 1 && width(rest.slice(0, k), size, bold) > maxW) k--;
      out.push(rest.slice(0, k));
      rest = rest.slice(k);
    }
    out.push(rest);
    return out;
  });
}

/** Imagen JPEG embebida: bytes como cadena latin1 (1 carácter = 1 byte). */
export type PdfImage = { key: string; bytes: string; w: number; h: number };

export class QuoteDoc {
  pages: string[][] = [[]];
  /** imágenes del documento (una por clave) y cuáles usa cada página */
  readonly images: PdfImage[] = [];
  private pageImages: Array<Set<string>> = [new Set()];
  private cur(): string[] { return this.pages[this.pages.length - 1]; }
  private add(s: string) { this.cur().push(s); }
  newPage() { this.pages.push([]); this.pageImages.push(new Set()); }
  /** índice (1 based) de una imagen en el documento, registrándola si es nueva */
  useImage(img: PdfImage): number {
    let i = this.images.findIndex((x) => x.key === img.key);
    if (i < 0) { this.images.push(img); i = this.images.length - 1; }
    this.pageImages[this.pages.length - 1].add(img.key);
    return i + 1;
  }
  /** Qué imágenes usa cada página (claves), para sus recursos. */
  imagesPerPage(): Array<PdfImage[]> { return this.pageImages.map((keys) => this.images.filter((im) => keys.has(im.key))); }

  text(x: number, yTop: number, s: string, size: number, opts: { bold?: boolean; color?: string; align?: "left" | "right" | "center" } = {}) {
    const safe = esc(s);
    if (!safe.trim()) return;
    const w = width(safe, size, !!opts.bold);
    const dx = opts.align === "right" ? x - w : opts.align === "center" ? x - w / 2 : x;
    const fill = opts.color?.includes(" ") ? `${opts.color} rg` : `${opts.color ?? INK} g`;
    this.add(`${fill} BT /${opts.bold ? "F2" : "F1"} ${f(size)} Tf ${f(dx)} ${f(H - yTop)} Td (${safe}) Tj ET`);
  }
  hLine(x1: number, yTop: number, x2: number, w = 0.6, color = LINE) {
    this.add(`${color} G ${f(w)} w ${f(x1)} ${f(H - yTop)} m ${f(x2)} ${f(H - yTop)} l S`);
  }
  vLine(x: number, yTop1: number, yTop2: number, w = 0.4, color = LINE) {
    this.add(`${color} G ${f(w)} w ${f(x)} ${f(H - yTop1)} m ${f(x)} ${f(H - yTop2)} l S`);
  }
  rect(x: number, yTop: number, w: number, h: number, fill: string) {
    this.add(`${fill} g ${f(x)} ${f(H - yTop - h)} ${f(w)} ${f(h)} re f`);
  }
  /** Rectángulo SOLO con borde (marcar un espacio del plano). color RGB 0–1. */
  strokeRect(x: number, yTop: number, w: number, h: number, rgb: string, widthPt = 1.2) {
    this.add(`q ${rgb} RG ${f(widthPt)} w ${f(x)} ${f(H - yTop - h)} ${f(w)} ${f(h)} re S Q`);
  }
  /** Círculo relleno (la burbuja con el número del espacio). */
  circle(cx: number, yTopCenter: number, r: number, rgb: string) {
    const x = cx, y = H - yTopCenter, k = 0.5522847495 * r;
    this.add(`q ${rgb} rg ${f(x + r)} ${f(y)} m ${f(x + r)} ${f(y + k)} ${f(x + k)} ${f(y + r)} ${f(x)} ${f(y + r)} c ${f(x - k)} ${f(y + r)} ${f(x - r)} ${f(y + k)} ${f(x - r)} ${f(y)} c ${f(x - r)} ${f(y - k)} ${f(x - k)} ${f(y - r)} ${f(x)} ${f(y - r)} c ${f(x + k)} ${f(y - r)} ${f(x + r)} ${f(y - k)} ${f(x + r)} ${f(y)} c f Q`);
  }
  /** Imagen JPEG colocada en el rectángulo dado. */
  image(img: PdfImage, x: number, yTop: number, w: number, h: number) {
    const n = this.useImage(img);
    this.add(`q ${f(w)} 0 0 ${f(h)} ${f(x)} ${f(H - yTop - h)} cm /Im${n} Do Q`);
  }
}

/**
 * Convierte un data URL JPEG en imagen embebible: bytes latin1 + dimensiones
 * leídas de la cabecera del JPEG. null si no es un JPEG válido.
 */
export function pdfImageFromDataUrl(key: string, dataUrl: string): PdfImage | null {
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl ?? "");
  if (!m) return null;
  let bin: string;
  try { bin = atob(m[1]); } catch { return null; }
  const bytes: number[] = [];
  for (let i = 0; i < bin.length; i++) bytes.push(bin.charCodeAt(i));
  // marcador SOF0/SOF2 (0xFFC0/0xFFC2): altura y ancho
  for (let i = 2; i < bytes.length - 9; i++) {
    if (bytes[i] === 0xff && (bytes[i + 1] === 0xc0 || bytes[i + 1] === 0xc2)) {
      return { key, bytes: bin, w: (bytes[i + 7] << 8) | bytes[i + 8], h: (bytes[i + 5] << 8) | bytes[i + 6] };
    }
  }
  return null;
}

function assemble(pages: string[][], images: PdfImage[] = [], imagesPerPage: Array<PdfImage[]> = []): string {
  const objs: string[] = [];
  const kids: string[] = [];
  const first = 5;
  const imageObjId = (img: PdfImage) => first + pages.length * 2 + images.indexOf(img);
  pages.forEach((_, i) => kids.push(`${first + i * 2} 0 R`));
  objs.push("<</Type/Catalog/Pages 2 0 R>>");
  objs.push(`<</Type/Pages/Kids[${kids.join(" ")}]/Count ${pages.length}>>`);
  objs.push("<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>");
  objs.push("<</Type/Font/Subtype/Type1/BaseFont/Helvetica-Bold/Encoding/WinAnsiEncoding>>");
  pages.forEach((ops, i) => {
    const stream = ops.join("\n");
    const used = imagesPerPage[i] ?? [];
    const xobj = used.length ? `/XObject<<${used.map((im) => `/Im${images.indexOf(im) + 1} ${imageObjId(im)} 0 R`).join("")}>>` : "";
    objs.push(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${W} ${H}]/Resources<</Font<</F1 3 0 R/F2 4 0 R>>${xobj}>>/Contents ${first + i * 2 + 1} 0 R>>`);
    objs.push(`<</Length ${stream.length}>>\nstream\n${stream}\nendstream`);
  });
  for (const img of images) {
    objs.push(`<</Type/XObject/Subtype/Image/Width ${img.w}/Height ${img.h}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${img.bytes.length}>>\nstream\n${img.bytes}\nendstream`);
  }
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objs.forEach((body, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) out += `${String(off).padStart(10, "0")} 00000 n \n`;
  out += `trailer\n<</Size ${objs.length + 1}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF\n`;
  return out;
}

const COL = { code: L, desc: L + 44, unit: 322, qty: 404, price: 486, sub: R };
const DESC_W = COL.unit - COL.desc - 18;

/** Encabezado de marca que se repite en TODAS las páginas. */
function header(d: QuoteDoc, brand: QuoteBrand, meta: QuoteMeta, page: number, total: number, isFirst: boolean) {
  d.rect(L, TOP - 14, R - L, 5, ACCENT);
  let y = TOP + 10;
  d.text(L, y, brand.company || "Cotización de obra", 14, { bold: true });
  y += 13;
  d.text(L, y, [brand.nit ? `NIT/CC: ${brand.nit}` : "", brand.phone ? `Tel/WhatsApp: ${brand.phone}` : "", brand.city].filter(Boolean).join(" · "), 8, { color: MUTED });
  d.text(R, TOP + 10, "COTIZACIÓN DE OBRA", 11, { bold: true, color: ACCENT, align: "right" });
  d.text(R, TOP + 23, meta.number, 8.5, { bold: true, align: "right" });
  d.text(R, TOP + 33, meta.dateLabel, 8, { color: MUTED, align: "right" });
  if (!isFirst) {
    d.text(R, TOP + 44, `Proyecto: ${projectTitle}`, 7.5, { color: MUTED, align: "right" });
  }
  y = Math.max(y, TOP + 44) + 9;
  d.hLine(L, y, R, 0.9, INK);
  d.text(R, H - 26, `Página ${page} de ${total}`, 7.5, { color: MUTED, align: "right" });
  d.text(L, H - 26, "Generado con ObraHub", 7.5, { color: MUTED });
  return y + 12;
}

/** Título que se repite en el encabezado de las páginas de continuación. */
let projectTitle = "";

export function buildQuotePdf(budget: APUBudget, brand: QuoteBrand, meta: QuoteMeta): Uint8Array {
  const items = budget.capitulos.flatMap((c) => c.items);
  const total = budget.resumen?.total ?? items.reduce((s, i) => s + (i.subtotal || 0), 0);

  const render = (pageCount: number): string[][] => {
    const d = new QuoteDoc();
    let page = 1;
    let y = header(d, brand, meta, page, pageCount, true);
    projectTitle = budget.titulo;

    // Datos del proyecto
    d.rect(L, y, R - L, 38, "0.955");
    d.text(L + 8, y + 12, "PROYECTO / ALCANCE", 6.5, { bold: true, color: MUTED });
    const rightX = L + (R - L) * 0.58;
    wrap(budget.titulo, rightX - L - 24, 9.5, true).slice(0, 2)
      .forEach((ln, k) => d.text(L + 8, y + 23 + k * 11, ln, 9.5, { bold: true }));
    d.text(rightX, y + 12, "CLIENTE", 6.5, { bold: true, color: MUTED });
    d.text(R - 8, y + 23, brand.clientName || "A quien corresponda", 9.5, { align: "right" });
    y += 48;

    const need = (h: number) => { if (y + h > H - BOTTOM) { d.newPage(); page++; y = header(d, brand, meta, page, pageCount, false); } };

    // Capítulos
    budget.capitulos.forEach((cap, ci) => {
      const capSub = cap.items.reduce((s, it) => s + (it.subtotal || 0), 0);
      need(62);
      d.rect(L, y, R - L, 15, INK);
      // El rectángulo es negro: el texto va en blanco.
      d.text(L + 5, y + 10.5, `${ci + 1}. ${(cap.nombre || "").toUpperCase()}`, 8, { bold: true, color: "1" });
      d.text(R - 5, y + 10.5, formatCOP(capSub), 8, { bold: true, color: "1", align: "right" });
      y += 15;
      d.rect(L, y, R - L, 12, "0.90");
      d.text(COL.desc, y + 8.5, "DESCRIPCIÓN", 6.5, { bold: true, color: MUTED });
      d.text(COL.unit + 17, y + 8.5, "UND", 6.5, { bold: true, color: MUTED, align: "center" });
      d.text(COL.qty, y + 8.5, "CANT.", 6.5, { bold: true, color: MUTED, align: "right" });
      d.text(COL.price, y + 8.5, "V. UNITARIO", 6.5, { bold: true, color: MUTED, align: "right" });
      d.text(R - 5, y + 8.5, "SUBTOTAL", 6.5, { bold: true, color: MUTED, align: "right" });
      y += 12;

      cap.items.forEach((it) => {
        const qty = Number(it.cantidad) || 0;
        const sub = Number(it.subtotal) || 0;
        const unitPrice = qty > 0 ? sub / qty : Number(it.precioUnitarioTotal) || 0;
        const lines = wrap(it.descripcion || "", DESC_W, 7.5);
        const rowH = Math.max(13, lines.length * 9.5 + 4);
        need(rowH + 2);
        d.text(COL.desc, y + 9, lines[0], 7.5);
        for (let k = 1; k < lines.length; k++) d.text(COL.desc, y + 9 + k * 9.5, lines[k], 7.5);
        d.text(COL.unit + 17, y + 9, it.unidad || "", 7.5, { align: "center" });
        d.text(COL.qty, y + 9, String(qty), 7.5, { align: "right" });
        d.text(COL.price, y + 9, formatCOP(unitPrice), 7.5, { align: "right" });
        d.text(R - 5, y + 9, formatCOP(sub), 7.5, { bold: true, align: "right" });
        y += rowH;
        d.hLine(L, y, R, 0.35);
      });
      y += 8;
    });

    // Resumen financiero
    const r = budget.resumen;
    need(112);
    d.rect(L, y, R - L, 0.1, LINE);
    const bx = R - 262, bw = 262;
    d.text(L, y + 14, "RESUMEN FINANCIERO", 6.5, { bold: true, color: MUTED });
    const row = (label: string, value: string, opts: { bold?: boolean; size?: number; color?: string } = {}) => {
      d.text(bx + 8, y + 14, label, opts.size ?? 8, { bold: opts.bold, color: opts.color ?? INK });
      d.text(bx + bw - 8, y + 14, value, opts.size ?? 8, { bold: opts.bold, color: opts.color ?? INK, align: "right" });
      y += 14;
    };
    d.rect(bx, y, bw, 57, "0.955");
    row("Costo directo", formatCOP(r?.costosDirectos ?? 0));
    row("AIU (Administración · Imprevistos · Utilidad)", formatCOP(r?.valorAIU ?? 0));
    row("IVA", formatCOP(r?.valorIVA ?? 0));
    d.hLine(bx + 8, y + 1, bx + bw - 8, 0.8, INK);
    y += 3;
    row("TOTAL LLAVE EN MANO", formatCOP(total), { bold: true, size: 10.5 });
    y += 8;

    // Condiciones
    need(96);
    d.text(L, y, "CONDICIONES COMERCIALES", 6.5, { bold: true, color: MUTED });
    y += 11;
    for (const ln of wrap(`Forma de pago: ${brand.paymentTerms}`, R - L, 8)) { d.text(L, y, ln, 8); y += 10; }
    for (const ln of wrap(`Validez de la oferta: ${brand.validityDays} días calendario a partir de la fecha de emisión.`, R - L, 8)) { d.text(L, y, ln, 8); y += 10; }
    if (meta.scheduleNote) { need(12); for (const ln of wrap(meta.scheduleNote, R - L, 8)) { d.text(L, y, ln, 8); y += 10; } }

    // Firmas
    need(70);
    y += 26;
    d.hLine(L, y, L + 230, 0.7, MUTED);
    d.hLine(R - 230, y, R, 0.7, MUTED);
    d.text(L + 115, y + 11, brand.company || "Contratista", 8, { bold: true, align: "center" });
    d.text(L + 115, y + 21, "Contratista / Presupuestador", 7, { color: MUTED, align: "center" });
    d.text(R - 115, y + 11, brand.clientName || "Aceptación del cliente", 8, { bold: true, align: "center" });
    d.text(R - 115, y + 21, "Firma y Cédula / NIT", 7, { color: MUTED, align: "center" });
    y += 34;
    for (const ln of wrap("Cotización de referencia generada con ObraHub. Los diseños y contratos definitivos deben ser revisados por profesional competente.", R - L, 6.8)) {
      d.text(L, y, ln, 6.8, { color: MUTED });
      y += 8.5;
    }
    return d.pages;
  };

  const first = render(1);
  const bytes = assemble(first.length > 1 ? render(first.length) : first);
  return Uint8Array.from(bytes, (c) => c.charCodeAt(0) & 0xff);
}

/** PDF Carta multipágina a partir de páginas de operaciones ya dibujadas (lo usan otros documentos: órdenes de compra). */
export function assembleLetter(pages: string[][], images: PdfImage[] = [], imagesPerPage: Array<PdfImage[]> = []): Uint8Array {
  const bytes = assemble(pages, images, imagesPerPage);
  return Uint8Array.from(bytes, (c) => c.charCodeAt(0) & 0xff);
}

/** Mensaje de WhatsApp que acompaña al PDF. */
export function buildQuoteMessage(budget: APUBudget, brand: QuoteBrand, meta: QuoteMeta): string {
  const total = budget.resumen?.total ?? budget.capitulos.reduce((s, c) => s + c.items.reduce((x, i) => x + (i.subtotal || 0), 0), 0);
  return [
    `*COTIZACIÓN DE OBRA — ${brand.company}*`,
    brand.clientName ? `Hola ${brand.clientName}, te comparto la cotización ${meta.number} en PDF adjunto.` : `Te comparto la cotización ${meta.number} en PDF adjunto.`,
    ``,
    `*Proyecto:* ${budget.titulo}`,
    ...budget.capitulos.map((c, i) => {
      const sub = c.items.reduce((s, it) => s + (it.subtotal || 0), 0);
      return `${i + 1}. ${c.nombre}: ${formatCOP(sub)}`;
    }),
    ``,
    `💰 *TOTAL: ${formatCOP(total)}*`,
    `📅 Validez: ${brand.validityDays} días`,
    `💳 Forma de pago: ${brand.paymentTerms}`,
    meta.scheduleNote ? `📅 ${meta.scheduleNote}` : "",
    meta.scheduleNote ? "📎 Te adjunto 2 PDF: la cotización y el cronograma de obra. Si quieres cambiar algo, respondeme con la propuesta." : "",
    meta.approvalUrl ? `✅ Apruébala aquí con tu firma: ${meta.approvalUrl}` : "",
    brand.phone ? `📞 ${brand.phone}` : "",
    `_Generado con ObraHub_`,
  ].filter(Boolean).join("\n");
}

/** Enlace de WhatsApp: con número del cliente va directo a su chat. */
export function buildWhatsAppUrl(message: string, phone?: string): string {
  const digits = (phone ?? "").replace(/\D/g, "").replace(/^0+/, "");
  const colombia = digits.length === 10 ? `57${digits}` : digits;
  return `https://wa.me/${colombia}?text=${encodeURIComponent(message)}`;
}
