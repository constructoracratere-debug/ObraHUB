/**
 * 📄 ORDEN DE COMPRA EN PDF — archivo real (Carta), sin dependencias.
 * Un PDF por proveedor, listo para adjuntar en WhatsApp o mandar por correo.
 * Reutiliza el ensamblador de la cotización (lib/quotes/quote-pdf.ts).
 */

import type { APUBudget } from "@/lib/budget";
import { assembleLetter, QuoteDoc } from "@/lib/quotes/quote-pdf";
import { lineQuantity, type PoBuyer, type PoDelivery, type PurchaseOrder } from "./purchase-order";

const INK = "0.08", MUTED = "0.42", LINE = "0.78", ACCENT = "0.02 0.45 0.32";
const cop = (n: number) => `COP $${Math.round(n).toLocaleString("es-CO")}`;

const COL = { cant: 268, unit: 384, total: 492 }; // columnas: cantidad | v. unit. ref. | total ref. (subtotales a la derecha)
const PAGE_BOTTOM = 792 - 58;

export function buildPoPdf(order: PurchaseOrder, budget: APUBudget, buyer: PoBuyer, delivery: PoDelivery, issuedOn: string): Uint8Array {
  const render = (pageCount: number) => {
    const d = new QuoteDoc();
    let page = 1;
    let y = 46;
    const header = (first: boolean) => {
      d.rect(40, 32, 532, 5, ACCENT);
      y = 54;
      d.text(40, y, `ORDEN DE COMPRA ${order.number}`, 15, { bold: true });
      d.text(572, y, issuedOn, 8.5, { color: MUTED, align: "right" });
      y += 15;
      if (!first) {
        d.text(40, y, `${order.supplier.name} · ${budget.titulo}`, 8.5, { color: MUTED });
        y += 14;
      }
      d.text(572, 792 - 26, `Página ${page} de ${pageCount}`, 7.5, { color: MUTED, align: "right" });
      d.text(40, 792 - 26, "Generado con ObraHub · los precios son de referencia y los confirma el proveedor", 7, { color: MUTED });
    };
    const need = (h: number) => { if (y + h > PAGE_BOTTOM) { d.newPage(); page++; header(false); } };
    header(true);

    // Quién compra / a quién se compra
    const block = (x: number, title: string, rows: [string, string][]) => {
      d.text(x, y, title, 6.8, { bold: true, color: ACCENT });
      let k = y + 11;
      for (const [label, value] of rows) {
        d.text(x, k, label, 7.6, { color: MUTED });
        d.text(x + 46, k, value.slice(0, 70), 8.2, { bold: true });
        k += 10.5;
      }
      return k;
    };
    const yBuyer = block(40, "COMPRADOR (quién ordena y a quién se factura)", [
      ["Empresa / nombre:", buyer.company || "—"],
      ["NIT / CC:", buyer.nit || "—"],
      ["Teléfono:", buyer.phone || "—"],
      ["Ciudad:", buyer.city || "—"],
    ]);
    const ySupplier = block(312, "PROVEEDOR (quién prepara el despacho)", [
      ["Proveedor:", order.supplier.name],
      ["NIT:", order.supplier.nit],
      ["Teléfono:", `+${order.supplier.phone.replace(/^57/, "57 ")}`],
      ["Correo:", order.supplier.email],
    ]);
    y = Math.max(yBuyer, ySupplier) + 6;

    // Encargo
    d.hLine(40, y, 572, 0.9, INK);
    y += 12;
    d.text(40, y, "ENCARGO", 6.8, { bold: true, color: ACCENT });
    y += 11;
    const field = (label: string, value: string) => {
      d.text(40, y, label, 7.6, { color: MUTED });
      const lines = split(value, 470, 8.2);
      d.text(112, y, lines[0], 8.2, { bold: true });
      y += 10.5;
      for (let k = 1; k < lines.length; k++) { d.text(112, y, lines[k], 8.2, { bold: true }); y += 10.5; }
    };
    need(70);
    field("Obra:", budget.titulo);
    field("Entregar en:", delivery.address);
    field("Fecha:", `${delivery.date} · ${delivery.window}`);
    field("Pago:", delivery.payment);
    field("Factura a nombre de:", delivery.invoiceTo);
    y += 6;

    // Lista de productos
    need(48);
    d.rect(40, y, 532, 15, INK);
    d.text(45, y + 10.5, "PRODUCTOS A PREPARAR (cantidades ya redondeadas al empaque)", 8, { bold: true, color: "1" });
    y += 15;
    d.rect(40, y, 532, 12, "0.90");
    d.text(45, y + 8.5, "PRODUCTO Y ESPECIFICACIÓN", 6.5, { bold: true, color: MUTED });
    d.text(COL.cant, y + 8.5, "CANTIDAD A PEDIR", 6.5, { bold: true, color: MUTED });
    d.text(COL.unit, y + 8.5, "V. UNIT. REF.", 6.5, { bold: true, color: MUTED, align: "right" });
    d.text(567, y + 8.5, "TOTAL REF.", 6.5, { bold: true, color: MUTED, align: "right" });
    y += 12;

    order.lines.forEach((l, i) => {
      const qty = lineQuantity(l);
      const needTxt = l.pack ? `${l.cantidad.toLocaleString("es-CO", { maximumFractionDigits: 2 })} ${l.unidad} necesarios` : "";
      const specs = [...l.especificacion];
      const para = l.para.length === 1 ? `Para: ${l.para[0]}` : `Para: ${l.para.length} partidas (${l.para.map((p) => p.split(" (")[0]).slice(0, 3).join(" · ")}${l.para.length > 3 ? "…" : ""})`;
      const nameLines = split(l.producto, 212, 8, true);
      const qLines = [qty, needTxt].filter(Boolean);
      const specLines = specs.length ? split(specs.join(" · "), 212, 7) : [];
      const paraLines = split(para, 500, 6.8);
      const h = Math.max(nameLines.length + specLines.length, qLines.length) * 9.6 + paraLines.length * 8 + 6;
      need(h + 2);
      d.text(45, y + 9, `${i + 1}.`, 7.5, { color: MUTED });
      nameLines.forEach((t, k) => d.text(58, y + 9 + k * 9.6, t, 8, { bold: true }));
      specLines.forEach((t, k) => d.text(58, y + 9 + (nameLines.length + k) * 9.6, t, 7, { color: "0.25" }));
      qLines.forEach((t, k) => d.text(COL.cant, y + 9 + k * 9.6, t, 8, k === 0 ? { bold: true, color: ACCENT } : { color: MUTED }));
      d.text(COL.unit, y + 9, `${cop(l.unitPrice)}/${l.unidad}`, 7.5, { align: "right" });
      d.text(567, y + 9, cop(l.subtotal), 8, { bold: true, align: "right" });
      let py = y + 9 + Math.max(nameLines.length + specLines.length, qLines.length) * 9.6;
      for (const t of paraLines) { d.text(58, py, t, 6.8, { color: MUTED }); py += 8; }
      y += h;
      d.hLine(40, y, 572, 0.35);
    });
    y += 8;

    // Totales y condiciones
    need(150);
    const bx = 310, bw = 262;
    const row = (label: string, value: string, o: { bold?: boolean; size?: number } = {}) => {
      d.text(bx + 8, y, label, o.size ?? 8, { bold: o.bold });
      d.text(bx + bw - 8, y, value, o.size ?? 8, { bold: o.bold, align: "right" });
      y += 13;
    };
    d.rect(bx, y - 9, bw, 54, "0.955");
    row("Valor de referencia (materiales)", cop(order.subtotal));
    row("IVA 19% estimado", cop(order.iva));
    d.hLine(bx + 8, y + 1, bx + bw - 8, 0.8, INK);
    y += 3;
    row("TOTAL ESTIMADO CON IVA", cop(order.total), { bold: true, size: 10 });
    y += 10;

    d.text(40, y, "CONDICIONES Y LO QUE PEDIMOS CONFIRMAR", 6.8, { bold: true, color: ACCENT });
    y += 12;
    const notas = [
      `1. Precios: los de esta orden son de referencia de la base ObraHub. El proveedor confirma precio final antes del despacho.`,
      `2. Cantidad: ya incluyen desperdicio de obra y vienen redondeadas al empaque en que se vende el producto. Favor despachar completo.`,
      `3. Confirmar por este medio: disponibilidad, precio final, fecha y hora de despacho, y si entrega en la obra o se recoge en tienda.`,
      `4. Facturar a nombre de: ${delivery.invoiceTo}. Enviar factura electrónica antes de la entrega.`,
      `5. Todo producto debe cumplir la especificación escrita en cada línea. Si no hay exactamente esa, avisar antes de cambiarla.`,
      `6. Forma de pago: ${delivery.payment}.`,
    ];
    for (const n of notas) for (const ln of split(n, 532, 7.8)) { need(11); d.text(40, y, ln, 7.8); y += 10; }
    if (order.sinEmpaque > 0) {
      for (const ln of split(`7. Hay ${order.sinEmpaque} producto(s) cuya presentación de venta no conocemos: se pide la cantidad exacta y el vendedor la acomoda en su empaque.`, 532, 7.8)) { need(11); d.text(40, y, ln, 7.8); y += 10; }
    }

    // Firmas
    need(64);
    y += 22;
    d.hLine(40, y, 270, 0.7, MUTED);
    d.hLine(342, y, 572, 0.7, MUTED);
    d.text(155, y + 11, buyer.company || "Comprador", 8, { bold: true, align: "center" });
    d.text(155, y + 21, "Ordenado por (firma y fecha)", 7, { color: MUTED, align: "center" });
    d.text(457, y + 11, order.supplier.name, 8, { bold: true, align: "center" });
    d.text(457, y + 21, "Aceptado por el proveedor (firma y fecha)", 7, { color: MUTED, align: "center" });
    return d.pages;
  };

  const first = render(1);
  return assembleLetter(first.length > 1 ? render(first.length) : first);
}

/** Parte un texto en líneas de un ancho aproximado (Helvetica ~0.61 em, bold 0.66 em). */
function split(s: string, maxW: number, size: number, bold = false): string[] {
  const w = (t: string) => t.length * size * (bold ? 0.66 : 0.61);
  const out: string[] = [];
  let cur = "";
  for (const word of s.split(/\s+/).filter(Boolean)) {
    const cand = cur ? `${cur} ${word}` : word;
    if (w(cand) > maxW && cur) { out.push(cur); cur = word; } else cur = cand;
  }
  if (cur) out.push(cur);
  return out.length ? out : [""];
}
