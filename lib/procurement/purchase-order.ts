/**
 * 📦 ORDEN DE COMPRA LISTA PARA EL VENDEDOR.
 *
 * De un presupuesto APU saca, por proveedor, la lista de PRODUCTOS a comprar con
 * la cantidad ya convertida al empaque en que se vende (bultos, millares, galones,
 * tubos). El vendedor solo prepara el despacho: no calcula ni averigua.
 *
 * Reglas:
 *  - Se compran MATERIALES. La mano de obra y los equipos nunca entran en una OC.
 *  - Cantidades = cantidad de la partida × consumo por unidad (ya incluyen desperdicio).
 *  - Mismo producto para el mismo proveedor se une en una sola línea.
 *  - Los precios son de referencia de la base de ObraHub: el proveedor confirma.
 */

import type { APUBudget } from "@/lib/budget";
import { normalizeUnit, packSize } from "@/lib/units";
import { COLOMBIAN_SUPPLIERS, matchSupplierForMaterial, type ColombianSupplier } from "./suppliers-co";

export type PurchasePack = {
  /** unidad en que lo vende el proveedor: "bulto", "millar", "galón", "tubo", "caja"… */
  unidad: string;
  /** cuántas unidades de la cantidad trae cada empaque */
  tamano: number;
  /** empaques a pedir, ya redondeados (enteros; milésimas solo para millares) */
  aPedir: number;
  /** texto listo: "14 bultos (de 50 kg)" */
  etiqueta: string;
};

export type PurchaseLine = {
  key: string;
  producto: string;
  /** cantidad total necesaria en la unidad del presupuesto (ya con desperdicio) */
  cantidad: number;
  unidad: string;
  unitPrice: number;
  subtotal: number;
  pack: PurchasePack | null;
  /** partidas del presupuesto que consumen este producto (trazabilidad APU ↔ OC) */
  para: string[];
  /** clave de cada partida, para moverla a otro proveedor */
  partidaKeys: string[];
  /** especificación que el vendedor debe cumplir, sacada del nombre del producto */
  especificacion: string[];
};

export type PurchaseOrder = {
  number: string;
  supplier: ColombianSupplier;
  lines: PurchaseLine[];
  /** valor de referencia antes de IVA */
  subtotal: number;
  iva: number;
  total: number;
  /** materiales que no se pudieron asignar a un empaque conocido */
  sinEmpaque: number;
};

export type PoBuyer = { company: string; nit: string; phone: string; city: string };
export type PoDelivery = { address: string; date: string; window: string; payment: string; invoiceTo: string };

const r2 = (n: number) => Math.round(n * 100) / 100;
const fmt = (n: number, dec = 2) => n.toLocaleString("es-CO", { maximumFractionDigits: dec });

/** Especificaciones que conviene repetirle al vendedor tal cual vienen en el nombre. */
export function specsOf(name: string): string[] {
  const out: string[] = [];
  const push = (re: RegExp, label: string) => { const m = name.match(re); if (m) out.push(`${label} ${m[0].trim()}`); };
  push(/\b\d{1,2}(?:[.,]\d+)?\s*awg\b/i, "calibre");
  push(/\b\d{1,2}\/\d{1,2}["”]?(?=\s|$)/i, "diámetro");
  push(/\b\d{1,2}\s*(?:x|×)\s*\d{1,2}(?:[.,]\d+)?\s*cm\b/i, "formato");
  push(/\b\d{1,2}(?:[.,]\d+)?\s*(?:x|×)\s*\d{1,2}(?:[.,]\d+)?\s*(?:mm|m)\b/i, "medida");
  push(/\b\d{1,3}\s*(?:kg\/cm²|psi)\b/i, "resistencia");
  push(/\b\d{1,2}\s*mm\b/i, "espesor");
  push(/\b\d{1,2}(?:\.\d+)?\s*m\b/i, "longitud");
  push(/\b(astm|nsr|retie|ras|noma|gr\.?\s*60|a36|thw|thhn|pvc|cpvc|rh|mdf)\b/i, "norma / tipo");
  if (/\bblanco\b/i.test(name)) out.push("color blanco");
  else if (/\bnegro\b/i.test(name)) out.push("color negro");
  return [...new Set(out)].slice(0, 5);
}

/**
 * En qué lo vende el proveedor. Prioridad: lo que dice el nombre del ítem de la base
 * ("(bulto 50kg)", "(6m)", "(caja 100)") y, si no, el tipo de producto.
 */
export function purchasePack(name: string, unit: string, qty: number): PurchasePack | null {
  const u = normalizeUnit(unit);
  const n = name.toLowerCase();
  // unidad en que se vende, su singular, tamaño del empaque y texto del contenido
  const mk = (unidad: string, singular: string, tamano: number, contenido: string, decimales = 0): PurchasePack => {
    const raw = qty / tamano;
    const aPedir = decimales ? Math.ceil(raw * 10 ** decimales) / 10 ** decimales : Math.ceil(raw - 1e-9);
    return { unidad, tamano, aPedir, etiqueta: `${fmt(aPedir, decimales)} ${aPedir === 1 ? singular : unidad} · ${contenido}` };
  };
  const t = (s: string, re: RegExp) => re.test(s);

  // Empaques que ya trae el nombre del ítem, si la cantidad está en la unidad del contenido
  const pk = packSize(name);
  if (pk && pk.size > 0) {
    if (pk.dim === "kg" && u === "kg") return mk("bultos", "bulto", pk.size, `${pk.size} kg c/u`);
    if (pk.dim === "m" && (u === "m" || u === "ml") && !/cinta|rollo/.test(n)) return mk("tubos", "tubo", pk.size, `${pk.size} m c/u`);
    if (pk.dim === "m" && /cinta/.test(n)) return mk("rollos", "rollo", pk.size, `${pk.size} m c/u`);
    if (pk.dim === "m²" && u === "m²") return mk("láminas", "lámina", pk.size, `${pk.size.toFixed(2)} m² c/u`);
    if (pk.dim === "und" && u === "und") return mk("cajas", "caja", pk.size, `${pk.size} und c/u`);
  }
  if (u === "und" && t(n, /ladrillo|bloque/)) return mk("millares", "millar", 1000, `${fmt(qty, 0)} unidades`, 2);
  if (u === "kg" && t(n, /masilla|adhesivo|estuco|boquilla|lechada|yeso/)) return mk("bultos", "bulto", 25, "25 kg c/u");
  if (u === "kg" && t(n, /cemento|mortero|cal\b|grout|impermeabilizante|aditivo/)) return mk("bultos", "bulto", 50, "50 kg c/u");
  if (u === "litro" && t(n, /pint|esmalte|sellador|imprim|barniz|laca|soldadura|pegante|stain|diluyente|thinner|aceite/)) return mk("galones", "galón", 3.785, "3,785 L c/u");
  if (u === "und" && t(n, /tornillo|clavo|taco\b|abrazadera|remache|grapa|lija|disco|puntilla|varilla de cobre/)) return mk("cajas", "caja", 100, "100 und c/u");
  if (u === "ml" || u === "m") return { unidad: u, tamano: 1, aPedir: r2(qty), etiqueta: `${fmt(qty)} ${u === "ml" ? "metros lineales" : "metros"}` };
  // Lo demás ya viene en la unidad con que se vende (galón, bulto, lámina, m², m³, kg…): se pide exacto.
  const venta: Record<string, [string, string]> = {
    "galón": ["galones", "galón"], bulto: ["bultos", "bulto"], lamina: ["láminas", "lámina"], tubo: ["tubos", "tubo"], caja: ["cajas", "caja"], rollo: ["rollos", "rollo"],
    "m²": ["m²", "m²"], "m³": ["m³", "m³"], kg: ["kg", "kg"], par: ["pares", "par"], und: ["und", "und"],
  };
  if (venta[u]) {
    // envases se piden enteros (6,34 galones → 7); lo que se pesa o se mide se pide exacto
    const envase = !["und", "kg", "m²", "m³"].includes(u);
    return mk(venta[u][0], venta[u][1], 1, envase ? `${fmt(qty, 2)} ${u} necesarios` : "", envase ? 0 : 2);
  }
  return null;
}

const norm = (s: string) => s.toLowerCase().replace(/\s*\(.*?\)\s*/g, " ").replace(/[^a-z0-9ñ°"\/\.]+/g, " ").trim();

/**
 * Arma las órdenes de compra de un presupuesto. `chapter` = nombre del capítulo o "ALL".
 * `override`: descripción de partida → id de proveedor distinto del sugerido.
 */
export function buildPurchaseOrders(
  budget: APUBudget,
  chapter = "ALL",
  override: Record<string, string> = {},
  suppliers: ColombianSupplier[] = COLOMBIAN_SUPPLIERS,
  date = new Date(),
): PurchaseOrder[] {
  const bySupplier = new Map<string, Map<string, PurchaseLine>>();
  const add = (supplier: ColombianSupplier, line: PurchaseLine) => {
    const map = bySupplier.get(supplier.id) ?? new Map<string, PurchaseLine>();
    const prev = map.get(line.key);
    if (prev) {
      prev.cantidad = r2(prev.cantidad + line.cantidad);
      prev.subtotal += line.subtotal;
      // precio unitario promedio ponderado (mismo producto con precio distinto en dos partidas)
      prev.unitPrice = prev.cantidad > 0 ? prev.subtotal / prev.cantidad : prev.unitPrice;
      for (const p of line.para) if (!prev.para.includes(p)) prev.para.push(p);
      for (const k of line.partidaKeys) if (!prev.partidaKeys.includes(k)) prev.partidaKeys.push(k);
      prev.pack = purchasePack(prev.producto, prev.unidad, prev.cantidad);
    } else map.set(line.key, { ...line, para: [...line.para], partidaKeys: [...line.partidaKeys] });
    bySupplier.set(supplier.id, map);
  };

  for (const cap of budget.capitulos) {
    if (chapter !== "ALL" && cap.nombre !== chapter) continue;
    for (const it of cap.items) {
      const key = `${it.codigo}::${it.descripcion}`;
      const partida = `${it.codigo ? `${it.codigo} · ` : ""}${it.descripcion} (${fmt(it.cantidad)} ${it.unidad})`;
      for (const m of it.materiales ?? []) {
        const supplier = (override[key] && suppliers.find((s) => s.id === override[key])) || matchSupplierForMaterial(m.name || "", it.descripcion, cap.nombre);
        const qty = (Number(m.qty) || 0) * (Number(it.cantidad) || 0);
        if (qty <= 0) continue;
        const name = (m.name || "").trim();
        if (!name) continue;
        const unitPrice = Number(m.unitPrice) || 0;
        const unidad = normalizeUnit(m.unit) || "und";
        add(supplier, {
          key: `${norm(name)}|${unidad}`,
          producto: name.replace(/\s*\(bulto\s*\d+\s*kg\)|\s*\(6m\)|\(lámina[^)]*\)/i, "").trim() || name,
          cantidad: r2(qty), unidad, unitPrice, subtotal: r2(qty * unitPrice),
          pack: purchasePack(name, m.unit, qty),
          para: [partida],
          partidaKeys: [key],
          especificacion: specsOf(name),
        });
      }
    }
  }

  const ymd = `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, "0")}${String(date.getDate()).padStart(2, "0")}`;
  return [...bySupplier.entries()]
    .map(([sid, map]) => {
      const supplier = suppliers.find((s) => s.id === sid)!;
      const lines = [...map.values()].sort((a, b) => b.subtotal - a.subtotal);
      const subtotal = Math.round(lines.reduce((s, l) => s + l.subtotal, 0));
      const iva = Math.round(subtotal * 0.19);
      return {
        number: `OC-${ymd}-${supplier.id.slice(0, 3).toUpperCase()}-${String(suppliers.findIndex((s) => s.id === sid) + 1).padStart(2, "0")}`,
        supplier, lines, subtotal, iva, total: subtotal + iva,
        sinEmpaque: lines.filter((l) => !l.pack).length,
      } as PurchaseOrder;
    })
    .sort((a, b) => b.subtotal - a.subtotal);
}

/** "7,5 m³" · "14 bultos (de 50 kg)" · "1,25 millares" */
export function lineQuantity(l: PurchaseLine): string {
  if (l.pack) return l.pack.etiqueta;
  return `${fmt(l.cantidad)} ${l.unidad}`;
}

/** Mensaje corto y completo para WhatsApp. */
export function buildPoMessage(order: PurchaseOrder, budget: APUBudget, buyer: PoBuyer, d: PoDelivery): string {
  const cop = (n: number) => `COP $${Math.round(n).toLocaleString("es-CO")}`;
  return [
    `*ORDEN DE COMPRA ${order.number}*`,
    `Comprador: ${buyer.company}${buyer.nit ? ` · NIT ${buyer.nit}` : ""}`,
    `Contacto: ${buyer.phone}${buyer.city ? ` · ${buyer.city}` : ""}`,
    `Obra: ${budget.titulo}`,
    ``,
    `Por favor preparar:`,
    ...order.lines.map((l, i) => `${i + 1}. ${l.producto} — *${lineQuantity(l)}* (${fmt(l.cantidad)} ${l.unidad})`),
    ``,
    `Entrega: ${d.address}`,
    `Fecha: ${d.date} · ${d.window}`,
    `Pago: ${d.payment}`,
    `Factura a: ${d.invoiceTo}`,
    `Valor de referencia: ${cop(order.subtotal)} + IVA = ${cop(order.total)}`,
    `Confirmar: precio final, disponibilidad y si despachan a la obra.`,
  ].join("\n");
}
