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
  /** cronograma que se adjuntó con la cotización (si se adjuntó) */
  schedule?: ScheduleLink;
};
export type ScheduleLink = {
  start: string;
  end: string;
  days: number;
  /** 📍 plano con sus espacios numerados: dice DÓNDE se hace cada actividad */
  plano?: { imagen: string; espacios: Array<{ id: number; nombre: string; x: number; y: number; w: number; h: number }> };
  tasks: Array<{
    name: string; start: string; end: string; chapter: string;
    espacios?: number[];
    donde?: string;
    /** 📘 guía corta de la actividad (para quien la ejecuta sin saber leer planos) */
    guide?: { queEs: string; pasos: string[]; listo: string[]; advertencia?: string };
  }>;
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
    ...(p.schedule && Array.isArray(p.schedule.tasks) && p.schedule.tasks.length > 0
      ? {
          schedule: {
            start: clip(p.schedule.start, 10),
            end: clip(p.schedule.end, 10),
            days: Math.max(0, Number(p.schedule.days) || 0),
            ...(p.schedule.plano && typeof p.schedule.plano.imagen === "string" && p.schedule.plano.imagen.startsWith("data:image/jpeg") && p.schedule.plano.imagen.length < 900_000 && Array.isArray(p.schedule.plano.espacios)
              ? { plano: { imagen: p.schedule.plano.imagen, espacios: p.schedule.plano.espacios.slice(0, 40).map((e) => ({ id: Number(e?.id) || 0, nombre: clip(e?.nombre, 28), x: Number(e?.x) || 0, y: Number(e?.y) || 0, w: Number(e?.w) || 0, h: Number(e?.h) || 0 })) } }
              : {}),
            tasks: p.schedule.tasks.slice(0, 80).map((t) => ({
              name: clip(t?.name, 120), start: clip(t?.start, 10), end: clip(t?.end, 10), chapter: clip(t?.chapter, 60),
              ...(Array.isArray(t?.espacios) && t.espacios.length ? { espacios: t.espacios.slice(0, 40).map(Number) } : {}),
              ...(t?.donde ? { donde: clip(t.donde, 160) } : {}),
              ...(t?.guide && Array.isArray(t.guide.pasos) && t.guide.pasos.length
                ? { guide: { queEs: clip(t.guide.queEs, 300), pasos: t.guide.pasos.slice(0, 14).map((x: string) => clip(x, 240)), listo: (t.guide.listo ?? []).slice(0, 6).map((x: string) => clip(x, 200)), ...(t.guide.advertencia ? { advertencia: clip(t.guide.advertencia, 240) } : {}) } }
                : {}),
            })),
          },
        }
      : {}),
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

type Row = {
  id: string; owner_id?: string; number: string; title: string; brand: string; phone?: string | null; total: number;
  items: unknown; signed_name?: string | null; signed_id_number?: string | null; signed_at?: string | null; signature?: string | null; created_at?: string;
};

/** ¿Ya existe la tabla quote_approvals? (si no, se usa el respaldo en archivos). */
let tableState: Promise<boolean> | null = null;
async function hasTable(): Promise<boolean> {
  if (!tableState) {
    tableState = Promise.resolve(admin().from("quote_approvals").select("id").limit(1)).then((r) => !r.error || r.error.code !== "42P01", () => false);
    // se vuelve a intentar en la siguiente llamada si falló por red
    setTimeout(() => { tableState = null; }, 60_000);
  }
  return (await tableState) ?? false;
}

export async function saveQuoteLink(payload: QuoteLinkPayload, ownerId?: string): Promise<string> {
  const id = newId();
  const db = admin();
  if (await hasTable()) {
    const { error } = await db.from("quote_approvals").insert({ id, owner_id: ownerId ?? null, ...payload, items: JSON.parse(JSON.stringify(payload.items)) } as never);
    if (!error) return id;
    if (ownerId) throw new Error(`No se pudo guardar el enlace: ${error.message}`);
  }
  const { error } = await db.storage.from(BUCKET).upload(`${DIR}/${id}.json`, JSON.stringify({ payload }), { contentType: "application/json" });
  if (error) throw new Error(`No se pudo guardar el enlace: ${error.message}`);
  return id;
}

const fromRow = (r: Row): { payload: QuoteLinkPayload; signed?: QuoteSignature } => ({
  payload: cleanPayload({ number: r.number, title: r.title, brand: r.brand, phone: r.phone ?? undefined, total: r.total, items: Array.isArray(r.items) ? r.items : [] }),
  signed: r.signed_at && r.signed_name ? { name: r.signed_name, idNumber: r.signed_id_number ?? "", signedAt: r.signed_at, signature: r.signature ?? "" } : undefined,
});

export async function getQuoteLink(id: string): Promise<{ payload: QuoteLinkPayload; signed?: QuoteSignature } | null> {
  if (!isValidLinkId(id)) return null;
  const db = admin();
  if (await hasTable()) {
    const { data } = await db.from("quote_approvals").select("*").eq("id", id).maybeSingle<Row>();
    if (data) return fromRow(data);
  }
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

/** Guarda la firma del cliente sobre la cotización (en la tabla si existe; si no, en el archivo). */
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
  if (await hasTable()) {
    const { data, error } = await db.from("quote_approvals").update({ signed_name: signed.name, signed_id_number: signed.idNumber, signed_at: signed.signedAt, signature: signed.signature }).eq("id", id).select("id");
    if (error) throw new Error(`No se pudo guardar la firma: ${error.message}`);
    if (data && data.length > 0) return signed;
  }
  const { error } = await db.storage.from(BUCKET).upload(`${DIR}/${id}.json`, JSON.stringify({ payload: cur.payload, signed }), { contentType: "application/json", upsert: true });
  if (error) throw new Error(`No se pudo guardar la firma: ${error.message}`);
  return signed;
}

export type ApprovalSummary = { id: string; number: string; title: string; total: number; createdAt: string; signed?: QuoteSignature };

/** Cotizaciones de un contratista, las firmadas primero. Solo funciona con la tabla. */
export async function listApprovals(ownerId: string): Promise<ApprovalSummary[] | null> {
  if (!(await hasTable())) return null;
  const { data, error } = await admin().from("quote_approvals").select("id, number, title, total, created_at, signed_name, signed_id_number, signed_at, signature").eq("owner_id", ownerId).order("created_at", { ascending: false }).limit(200);
  if (error) return null;
  return ((data ?? []) as Row[]).map((r) => ({
    id: r.id, number: r.number, title: r.title, total: Number(r.total) || 0, createdAt: r.created_at ?? "",
    signed: r.signed_at && r.signed_name ? { name: r.signed_name, idNumber: r.signed_id_number ?? "", signedAt: r.signed_at, signature: r.signature ?? "" } : undefined,
  }));
}
