/**
 * 🔗 ENLACE CORTO DE APROBACIÓN DE COTIZACIÓN.
 *
 * Antes la cotización viajaba comprimida dentro del propio enlace (más de 1.000
 * caracteres con símbolos codificados) y WhatsApp lo cortaba. Ahora la
 * cotización se guarda en el servidor y el enlace solo lleva un código corto:
 *   https://obrahub.com/approve/k7Qx2mVp9a
 * El cliente abre, escribe su nombre y cédula, firma en la pantalla y la firma
 * queda guardada junto con la cotización.
 *
 * Se usa el bucket de archivos que ya existe (sin tablas nuevas), solo con la
 * llave del servidor: el navegador nunca lo toca directamente.
 */

import { createClient } from "@supabase/supabase-js";

export type QuoteLinkItem = { desc: string; qty: number; unit: string; sub: number };
export type QuoteLinkPayload = {
  number: string;
  title: string;
  brand: string;
  phone?: string;
  total: number;
  items: QuoteLinkItem[];
};
export type QuoteSignature = { name: string; idNumber: string; signedAt: string; signature: string };

const BUCKET = "project-files";
const DIR = "quote-links";
const ID_RE = /^[a-zA-Z0-9_-]{10,16}$/;
const MAX_ITEMS = 80;

export const isValidLinkId = (id: string | null | undefined): id is string => !!id && ID_RE.test(id);

const clip = (s: unknown, n: number) => (typeof s === "string" ? s.slice(0, n) : "");

/** Deja la cotización en tamaño y forma seguros para guardarla. */
export function cleanPayload(p: Partial<QuoteLinkPayload>): QuoteLinkPayload {
  return {
    number: clip(p.number, 40) || "COT",
    title: clip(p.title, 140) || "Cotización",
    brand: clip(p.brand, 80),
    phone: clip(p.phone, 24),
    total: Math.max(0, Number(p.total) || 0),
    items: (Array.isArray(p.items) ? p.items : []).slice(0, MAX_ITEMS).map((it) => ({
      desc: clip(it?.desc, 160),
      qty: Math.max(0, Number(it?.qty) || 0),
      unit: clip(it?.unit, 10),
      sub: Math.max(0, Number(it?.sub) || 0),
    })),
  };
}

const admin = () => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

/** Código corto e imposible de adivinar (60 bits). */
function newId(): string {
  const abc = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(10);
  globalThis.crypto.getRandomValues(bytes);
  let s = "";
  for (const b of bytes) s += abc[b % abc.length];
  return s;
}

export async function saveQuoteLink(payload: QuoteLinkPayload): Promise<string> {
  const id = newId();
  const db = admin();
  const { error } = await db.storage.from(BUCKET).upload(`${DIR}/${id}.json`, JSON.stringify({ payload }), { contentType: "application/json" });
  if (error) throw new Error(`No se pudo guardar el enlace: ${error.message}`);
  return id;
}

export async function getQuoteLink(id: string): Promise<{ payload: QuoteLinkPayload; signed?: QuoteSignature } | null> {
  if (!isValidLinkId(id)) return null;
  const db = admin();
  const { data, error } = await db.storage.from(BUCKET).download(`${DIR}/${id}.json`);
  if (error || !data) return null;
  try {
    const j = JSON.parse(await data.text());
    if (!j?.payload) return null;
    return { payload: cleanPayload(j.payload), signed: j.signed ? (j.signed as QuoteSignature) : undefined };
  } catch {
    return null;
  }
}

/** Guarda la firma del cliente sobre la cotización. */
export async function signQuoteLink(id: string, sig: Omit<QuoteSignature, "signedAt">): Promise<QuoteSignature | null> {
  if (!isValidLinkId(id)) return null;
  const cur = await getQuoteLink(id);
  if (!cur) return null;
  const signed: QuoteSignature = {
    name: clip(sig.name, 120).trim(),
    idNumber: clip(sig.idNumber, 40).trim(),
    signedAt: new Date().toISOString(),
    signature: /^data:image\/png;base64,/.test(sig.signature) ? sig.signature.slice(0, 400_000) : "",
  };
  if (!signed.name || !signed.idNumber || !signed.signature) return null;
  const db = admin();
  const { error } = await db.storage.from(BUCKET).upload(`${DIR}/${id}.json`, JSON.stringify({ payload: cur.payload, signed }), { contentType: "application/json", upsert: true });
  if (error) throw new Error(`No se pudo guardar la firma: ${error.message}`);
  return signed;
}
