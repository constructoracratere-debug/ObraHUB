import { NextRequest } from "next/server";

// 300 s en Vercel Pro; en Hobby cae a 60 (el router hace fallback a GPT-4.1
// en <45 s para que NUNCA se mate la función a mitad de razono).
export const runtime = "nodejs";

import { llmJson, type JsonEvent } from "@/lib/ai/json";
import { AGENT_ARCHITECT_DRAFT_SKILL2, AGENT_ARCHITECT_DRAFT_SKILL3, AGENT_CIVIL_SKILL2, AGENT_CIVIL_SKILL3 } from "@/lib/design/agents";
import type { ConstructionDetail } from "@/lib/design/knowledge-base";
import { knowledgeForPrompt } from "@/lib/design/knowledge-base";
import { createClient } from "@/lib/supabase/server";
import {
  AGENT_ARCHITECT_ADAPT,
  AGENT_ARCHITECT_DRAFT,
  AGENT_ARCHITECT_REVISE,
  AGENT_CIVIL,
  AGENT_CONSTRUCTOR,
  AGENT_ELECTRICAL,
  AGENT_FINISHES,
  AGENT_HYDRO,
  AGENT_SITE,
  planContext,
} from "@/lib/design/agents";
import { sanitizeFloorPlan, sanitizerFixes, normalizeSystem, STRUCTURE_LABELS, type SiteFicha, type RevisionLog } from "@/lib/design/schema";
import { allGates, type Gate } from "@/lib/design/validate";

export const maxDuration = 300;

type Stage = "site" | "draft" | "experts" | "structure" | "adapt" | "installations" | "finishes" | "revise";

type ConstructorMemo = {
  materials: Array<{ element: string; suggestion: string; reason: string; source?: string }>;
  methods: Array<{ stage: string; suggestion: string; reason: string; source?: string }>;
  logisticsNotes?: string;
  costSignals?: string[];
};

type CivilMemo = {
  system: string;
  justification: string;
  axes: Array<{ id: string; orientation: string; at: number }>;
  spanWarnings?: string[];
  foundation?: string;
  notesForArchitect?: string[];
  /** Skill 3: cerramiento de la casa en acero. */
  enclosure?: string;
};

type SiteMemo = Omit<SiteFicha, "latitude" | "longitude"> & { designDirectives?: string[] };

/**
 * POST /api/design/generate — respuesta STREAMING NDJSON (una línea = evento).
 * Eventos: {type:"say",agent?,text} narrativa · {type:"json",...} eventos LLM
 * (provider/delta/status/fallback) · {type:"done",...payload final} · {type:"error"}.
 * El cliente los pinta en la consola de agentes en vivo.
 */
export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return Response.json({ error: "No autenticado" }, { status: 401 });
  }

  let body: {
    stage?: Stage;
    prompt?: string;
    /** 🖼️ Referencias visuales del cliente (data URLs ≤1024px) — solo draft. */
    referenceImages?: string[];
    location?: string;
    previousPlan?: unknown;
    constructorMemo?: ConstructorMemo;
    civilMemo?: CivilMemo;
    siteMemo?: SiteMemo;
    feedback?: string;
    gates?: Gate[];
    revisions?: RevisionLog[];
    /** Skill activa: 1 = Título E casas · 2 = VIS 5-20 pisos C/F. */
    skill?: 1 | 2 | 3;
    /** Biblioteca constructiva (fotos analizadas por visión AI). */
    constructionDetails?: ConstructionDetail[];
  };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Cuerpo inválido" }, { status: 400 });
  }

  const t0 = Date.now();
  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (obj: unknown) => {
        try {
          controller.enqueue(encoder.encode(JSON.stringify(obj) + "\n"));
        } catch {
          /* cliente desconectado */
        }
      };
      const say = (text: string, agent?: string) => send({ type: "say", agent, text });
      const live = (agent?: string) => (e: JsonEvent) => send({ type: "json", agent, e });

      try {
        await runStage(body, { say, live, send });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error(`[design:${body.stage}] ${msg.slice(0, 300)}`);
        send({ type: "error", error: `El estudio falló en la etapa "${body.stage}". ${msg.slice(0, 180)}` });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });

  // ── Motor de etapas (mismo flujo, ahora narrado) ─────────────────────────
  async function runStage(
    b: typeof body,
    h: {
      say: (text: string, agent?: string) => void;
      live: (agent?: string) => (e: JsonEvent) => void;
      send: (obj: unknown) => void;
    },
  ) {
    const { say, live, send } = h;

    switch (b.stage) {
      // ── Etapa 0 · Ficha de sitio ─────────────────────────────────────────
      case "site": {
        const location = (b.location ?? "").trim().slice(0, 200);
        const brief = (b.prompt ?? "").trim().slice(0, 600);
        if (!location && !brief) throw new Error("Indica la ubicación del proyecto");

        say(`📍 Urbanista: investigando ${location || "la zona"}…`, "urbanista");
        say("📚 Revisando marco del POT, clima, vientos dominantes y riesgos…", "urbanista");
        say("🧱 Identificando materiales y métodos constructivos de la zona…", "urbanista");
        const res = await llmJson<SiteMemo>("structure", {
          system: AGENT_SITE,
          user: `Ubicación: ${location || "no indicada — asume Colombia"}.\nEncargo: ${brief || "vivienda unifamiliar"}.`,
          maxTokens: 1800,
          temperature: 0.4,
          timeoutMs: 55000,
          onEvent: live("urbanista"),
        });
        say("✅ Ficha de sitio lista — el arquitecto ya puede arrancar.", "urbanista");
        send({ type: "done", siteMemo: res.data, provider: res.providerLabel, model: res.model, latencyMs: Date.now() - t0 });
        return;
      }

      // ── Etapa 1 · Boceto del arquitecto ──────────────────────────────────
      case "draft": {
        const prompt = (b.prompt ?? "").trim().slice(0, 1500);
        if (!prompt) throw new Error("Describe el proyecto a diseñar");
        say("🏛️ Arquitecto: interpretando el encargo del cliente…", "arquitecto");
        if (b.siteMemo) say("📍 Aplicando directrices de la ficha de sitio (POT/clima/materiales).", "arquitecto");
        // 🖼️ Referencias visuales del cliente (hasta 10): el arquitecto las
        // estudia TODAS y extrae el patrón común (distribución, proporciones,
        // estilo) que el texto no logra describir — "la mente del constructor".
        const refImages = Array.isArray(b.referenceImages)
          ? b.referenceImages.filter((x: unknown) => typeof x === "string" && x.startsWith("data:image/")).slice(0, 10)
          : [];
        if (refImages.length > 0) {
          say(`🖼️ Analizando tus ${refImages.length} referencia${refImages.length > 1 ? "s" : ""} (distribución, proporciones, estilo)…`, "arquitecto");
        }
        say("📐 Dimensionando espacios con la tabla Neufert/Plazola/Panero…", "arquitecto");
        say("🚪 Ubicando puertas (≥0.90 m accesible) y ventilación cruzada…", "arquitecto");
        const ficha = b.siteMemo ? JSON.stringify(b.siteMemo).slice(0, 2200) : "";
        const refNote = refImages.length > 0
          ? `\n\nREFERENCIAS VISUALES DEL CLIENTE (${refImages.length} imágenes adjuntas): estúdialas TODAS antes de diseñar. Sintetiza su PATRÓN COMÚN — distribución, proporciones de espacios, jerarquía, orientación y estilo — y aplícalo como guía de DISEÑO en la medida del programa y la normativa. Si se contradicen entre sí, manda la más recurrente; si contradice un mínimo normativo, gana la norma y lo notas en designReport.notes.`
          : "";
        const res = await llmJson<Record<string, unknown>>("structure", {
          system: (b.skill === 2 ? AGENT_ARCHITECT_DRAFT_SKILL2 : b.skill === 3 ? AGENT_ARCHITECT_DRAFT_SKILL3 : AGENT_ARCHITECT_DRAFT),
          user: `ENCARGO DEL CLIENTE:\n${prompt}\n\nFICHA DE SITIO (si hay): ${ficha || "no disponible"}${refNote}`,
          ...(refImages.length > 0 ? { images: refImages as string[] } : {}),
          maxTokens: 4500,
          temperature: 0.5,
          timeoutMs: 55000,
          onEvent: live("arquitecto"),
        });
        say("🧹 Sanitizando geometría (clamps, redondeo a cm, anclajes)…", "arquitecto");
        const plan = sanitizeFloorPlan({ ...res.data, skill: b.skill === 2 ? 2 : b.skill === 3 ? 3 : 1 });
        // Lo corregido se REPORTA, no se esconde (review de exportaciones):
        // el usuario ve qué movió el sanitizador antes de confiar en el plano.
        const fixes = sanitizerFixes(res.data, plan);
        if (fixes.length > 0) fixes.slice(0, 5).forEach((fx) => say(`🧹 ${fx}`, "arquitecto"));
        const totalFails = allGates(plan).reduce((s, g) => s + g.checks.filter((c) => !c.pass).length, 0);
        say(`🛡️ Verificación: ${totalFails} observación(es) en ${allGates(plan).length} puertas.`, "arquitecto");
        send({ type: "done", plan, gates: allGates(plan), provider: res.providerLabel, model: res.model, latencyMs: Date.now() - t0 });
        return;
      }

      // ── Etapa 2 · Desarrollo CONSTRUCTOR (paquete A puramente
      //    arquitectónico — el civil llega DESPUÉS, con el paquete cerrado) ─
      case "experts": {
        const plan = sanitizeFloorPlan(b.previousPlan);
        if (plan.rooms.length === 0) throw new Error("Genera primero el boceto arquitectónico");
        const ficha = b.siteMemo ? JSON.stringify(b.siteMemo).slice(0, 1800) : "";
        const ctx = planContext(plan);
        say("👷 Constructor desarrollando el proyecto: materiales y métodos locales (Plazola)…");
        const constructor = await llmJson<ConstructorMemo>("structure", {
          system: AGENT_CONSTRUCTOR,
          user: `FICHA DE SITIO: ${ficha || "no disponible"}\nPROGRAMA: ${ctx}`,
          maxTokens: 3200,
          temperature: 0.4,
          timeoutMs: 55000,
          onEvent: live("constructor"),
        });
        say("✅ Memo del constructor listo — el plano sigue siendo PURAMENTE arquitectónico.", "mesa");
        send({
          type: "done",
          constructorMemo: constructor.data,
          providers: { constructor: constructor.providerLabel },
          latencyMs: Date.now() - t0,
        });
        return;
      }

      // ── Etapa 4 · ESTRUCTURA (ing. civil — NSR-10): con el paquete A
      //    completo, el civil fija sistema y retícula. La retícula pasa
      //    DETERMINISTA al plano (plan.structure) — sin redibujo de IA: la
      //    geometría no cambia, sólo se fijan los ejes y nace el paquete S. ──
      //    CANDEDO ANTI-ALUCINACIÓN: el ENCARGO ORIGINAL viaja al civil y,
      //    si nombra un sistema, el MOTOR lo impone por encima de la
      //    respuesta del LLM — "bahareque" ES bahareque, siempre.
      case "structure": {
        const plan = sanitizeFloorPlan(b.previousPlan);
        if (plan.rooms.length === 0) throw new Error("Falta el boceto");
        say("🏗️ Ingeniero civil: sistema estructural, retícula y cimentación según NSR-10…");
        const ficha = b.siteMemo ? JSON.stringify(b.siteMemo).slice(0, 1800) : "";
        const encargo = String(b.prompt ?? "").slice(0, 800);
        const ctx = planContext(plan);
        const civil = await llmJson<CivilMemo>("structure", {
          system: (b.skill === 2 ? AGENT_CIVIL_SKILL2 : b.skill === 3 ? AGENT_CIVIL_SKILL3 : AGENT_CIVIL),
          user:
            `ENCARGO ORIGINAL DEL CLIENTE (VINCULANTE en el sistema si nombra uno): ${encargo || "no disponible"}\n` +
            `FICHA DE SITIO: ${ficha || "no disponible"}\nPLANTA APROBADA (PAQUETE A): ${ctx}`,
          maxTokens: 3000,
          temperature: 0.3,
          timeoutMs: 55000,
          onEvent: live("civil"),
        });
        // FIDELIDAD al encargo: lo que el cliente pidió (si pidió algo) gana
        // al criterio del modelo — determinista, no negociable.
        const requested = normalizeSystem(encargo);
        const chosen = normalizeSystem(civil.data.system) ?? requested ?? "mamposteria_confinada";
        if (requested && chosen !== requested) {
          say(`🛡️ FIDELIDAD AL ENCARGO: pediste ${STRUCTURE_LABELS[requested]} — se impone sobre la propuesta del modelo (${civil.data.system}). El memo registra la discrepancia.`, "mesa");
        }
        // La retícula del ingeniero pasa DIRECTA al plano (los motores
        // derivan columnas/vigas/zapatas de ella — sin redibujar el plano).
        const withStructure = sanitizeFloorPlan({
          ...plan,
          structure: {
            system: chosen,
            ...(chosen === "acero_estructural" ? { enclosure: civil.data.enclosure === "bloquelon" ? "bloquelon" : "drywall" } : {}),
            justification: civil.data.justification
              ? (requested && chosen !== requested
                  ? civil.data.justification + ` — [sistema impuesto por el encargo del cliente: ${STRUCTURE_LABELS[requested]}]`
                  : civil.data.justification)
              : `Criterio NSR-10 Título E — ${STRUCTURE_LABELS[chosen]}`,
            axes: Array.isArray(civil.data.axes) ? civil.data.axes : [],
          },
        });
        say(`🏗️ Sistema fijado: ${STRUCTURE_LABELS[chosen]} — retícula en el plano, láminas S disponibles.`, "civil");
        send({ type: "done", plan: withStructure, civilMemo: civil.data, gates: allGates(withStructure), provider: civil.providerLabel, model: civil.model, latencyMs: Date.now() - t0 });
        return;
      }

      // ── Etapa 5 · RETORNO arquitectónico: adecuar el paquete A a los ejes
      //    del ingeniero — la versión que va a curaduría ──────────────────
      case "adapt": {
        const plan = sanitizeFloorPlan(b.previousPlan);
        if (plan.rooms.length === 0) throw new Error("Falta el boceto");
        if (!b.civilMemo) throw new Error("Falta la estructura del ingeniero (etapa Estructura)");
        say("📐 RETORNO del arquitecto: alineando el paquete A a la retícula del ingeniero…", "arquitecto");
        say("📏 Respetando luces máximas del sistema estructural elegido…", "arquitecto");
        const gatesText = (b.gates ?? [])
          .flatMap((g) => g.checks.filter((c) => !c.pass).map((c) => `· [${g.stage}] ${c.label}: ${c.detail}`))
          .join("\n");
        if (gatesText) say(`🛡️ Corrigiendo observaciones de verificación:\n${gatesText.slice(0, 400)}`, "arquitecto");
        const res = await llmJson<Record<string, unknown>>("structure", {
          system: AGENT_ARCHITECT_ADAPT,
          user:
            `PLANTA ACTUAL (JSON):\n${JSON.stringify(plan).slice(0, 6000)}\n\n` +
            `MEMO DEL CONSTRUCTOR:\n${JSON.stringify(b.constructorMemo).slice(0, 2200)}\n\n` +
            `MEMO DEL INGENIERO CIVIL:\n${JSON.stringify(b.civilMemo).slice(0, 2200)}`,
          maxTokens: 4500,
          temperature: 0.4,
          timeoutMs: 55000,
          onEvent: live("arquitecto"),
        });
        const rawAdapted = (res.data && typeof res.data === "object" && "plan" in res.data && res.data.plan && typeof res.data.plan === "object")
          ? (res.data.plan as Record<string, unknown>)
          : res.data;
        // Si el retorno no trae estructura, se conserva la del civil (sistema, retícula y, en Skill 3, el cerramiento)
        const candidate = sanitizeFloorPlan({ ...rawAdapted, ...(plan.structure && !(rawAdapted as { structure?: unknown }).structure ? { structure: plan.structure } : {}), skill: b.skill === 2 ? 2 : b.skill === 3 ? 3 : 1 });
        // GUARDIÁN ANTI-BORRADO: si el LLM en Retorno Arq. devuelve 0 espacios,
        // JAMÁS sobrescribir el plano válido del usuario con un plano vacío.
        const adapted = candidate.rooms.length > 0
          ? candidate
          : { ...plan, structure: candidate.structure ?? plan.structure };
        if (candidate.rooms.length === 0) {
          say("⚠️ El retorno devolvió planta vacía — se conservó tu planta anterior intacta.", "arquitecto");
        }
        say("🛡️ Puerta de verificación 2 (estructura + retícula + puertas).", "arquitecto");
        send({ type: "done", plan: adapted, gates: allGates(adapted), provider: res.providerLabel, model: res.model, latencyMs: Date.now() - t0 });
        return;
      }

      // ── Etapa 4 · Instalaciones en paralelo ─────────────────────────────
      // RESILIENTE por agente (fix "me quedé pegado en instalaciones"): un
      // experto que falla (timeout/proveedor) JAMÁS tumba la etapa — se
      // reintenta una vez y, si sigue fallando, el otro paquete sí viaja
      // y el aviso queda visible en la mesa. El cliente nunca se cuelga.
      case "installations": {
        const plan = sanitizeFloorPlan(b.previousPlan);
        if (plan.rooms.length === 0) throw new Error("Falta la planta adaptada");
        say("⚡ Experto eléctrico y 💧 hidrosanitario trabajando EN PARALELO…");
        const ctx = planContext(plan);
        say("⚡ Diseñando circuitos, tablero y puntos (RETIE/NTC 2050)…", "electrico");
        say("💧 Ubicando aparatos y puntos húmedos (RAS)…", "hidro");

        type MepResult = { points: unknown[]; notes?: string } | null;
        const runAgent = async (
          who: "electrico" | "hidro",
          system: string,
          maxTokens: number,
        ): Promise<MepResult> => {
          for (let attempt = 1; attempt <= 2; attempt++) {
            try {
              const r = await llmJson<{ points: unknown[]; notes?: string }>("structure", {
                system,
                user: `PLANTA FINAL: ${ctx}`,
                maxTokens,
                temperature: 0.3,
                timeoutMs: 55000,
                onEvent: live(who),
              });
              if (Array.isArray(r.data.points) && r.data.points.length > 0) return r.data;
              say(`⚠️ ${who === "hidro" ? "💧" : "⚡"} devolvió 0 puntos — reintento ${attempt}…`, who);
            } catch (e) {
              say(`⚠️ ${who === "hidro" ? "💧 Hidrosanitario" : "⚡ Eléctrico"} falló (${e instanceof Error ? e.message.slice(0, 90) : "error"}) — ${attempt === 1 ? "reintentando…" : "sin reintento"}`, who);
            }
          }
          return null;
        };

        const [electrical, hydro] = await Promise.all([
          runAgent("electrico", AGENT_ELECTRICAL, 2500),
          runAgent("hidro", AGENT_HYDRO, 2600),
        ]);
        if (!electrical) say("❌ El paquete ELÉCTRICO no pudo generarse — vuelve a lanzar Instalaciones (el resto del plano está intacto).", "mesa");
        if (!hydro) say("❌ El paquete HIDROSANITARIO no pudo generarse — vuelve a lanzar Instalaciones (el resto del plano está intacto).", "mesa");
        if (!electrical && !hydro) throw new Error("Ningún experto de instalaciones respondió — intenta de nuevo");

        const merged = sanitizeFloorPlan({
          ...plan,
          ...(electrical ? { electrical: { points: electrical.points, notes: electrical.notes ?? "" } } : {}),
          ...(hydro ? { hydro: { points: hydro.points, notes: hydro.notes ?? "" } } : {}),
        });
        say(
          `🔌 Capas fusionadas: ⚡ ${merged.electrical?.points.length ?? 0} puntos eléctricos · 💧 ${merged.hydro?.points.length ?? 0} puntos hidrosanitarios.`,
          "mesa",
        );
        send({
          type: "done",
          plan: merged,
          gates: allGates(merged),
          providers: {
            electrical: electrical ? "⚡ OK" : "⚡ falló",
            hydro: hydro ? "💧 OK" : "💧 falló",
          },
          latencyMs: Date.now() - t0,
        });
        return;
      }

      // ── Etapa 5 · Acabados ───────────────────────────────────────────────
      case "finishes": {
        const plan = sanitizeFloorPlan(b.previousPlan);
        if (plan.rooms.length === 0) throw new Error("Falta la planta");
        say("🎨 Interiores: proponiendo acabados coherentes con el sistema y el segmento…", "interiores");
        const res = await llmJson<{ finishes?: unknown[]; equipment?: Array<{ item: string; room?: string; note?: string }> }>("structure", {
          system: AGENT_FINISHES,
          user: `PLANTA FINAL: ${planContext(plan)}\nMEMO CONSTRUCTOR: ${JSON.stringify(b.constructorMemo ?? {}).slice(0, 1600)}`,
          maxTokens: 2200,
          temperature: 0.5,
          timeoutMs: 55000,
          onEvent: live("interiores"),
        });
        const merged = sanitizeFloorPlan({ ...plan, finishes: res.data.finishes ?? [] });
        say("🏁 Expediente completo — entregables listos.", "interiores");
        send({
          type: "done",
          plan: merged,
          equipment: res.data.equipment ?? [],
          gates: allGates(merged),
          provider: res.providerLabel,
          model: res.model,
          latencyMs: Date.now() - t0,
        });
        return;
      }

      // ── Etapa R · Revisión con el profesional (redibujo con su feedback) ──
      case "revise": {
        const plan = sanitizeFloorPlan(b.previousPlan);
        if (plan.rooms.length === 0) throw new Error("Falta la planta");
        const feedback = (b.feedback ?? "").trim().slice(0, 1200);
        if (!feedback) throw new Error("Escribe la sugerencia o corrección para el arquitecto");
        say("📝 El profesional dejó feedback — el arquitecto redibuja…", "arquitecto");
        say(`💬 "${feedback.slice(0, 120)}"`, "arquitecto");
        const gatesText = (b.gates ?? [])
          .flatMap((g) => g.checks.filter((c) => !c.pass).map((c) => `· [${g.stage}] ${c.label}: ${c.detail}`))
          .join("\n");
        if (gatesText) say("🛡️ Aprovecha para corregir observaciones pendientes de las gates.", "arquitecto");
        const res = await llmJson<Record<string, unknown>>("structure", {
          system: AGENT_ARCHITECT_REVISE,
          user:
            `FEEDBACK DEL PROFESIONAL (manda sobre todo lo demás, salvo mínimos normativos — si choca, explícalo en revisionChanges):\n${feedback}\n\n` +
            `PLANTA ACTUAL (JSON):\n${JSON.stringify(plan).slice(0, 7000)}\n\n` +
            `OBSERVACIONES PENDIENTES:\n${gatesText || "ninguna"}`,
          maxTokens: 4500,
          temperature: 0.35,
          timeoutMs: 55000,
          onEvent: live("arquitecto"),
        });
        const changes = Array.isArray((res.data as any)?.revisionChanges) ? (res.data as any).revisionChanges : [];
        const revised = sanitizeFloorPlan(res.data);
        const revision: RevisionLog = {
          feedback,
          changes: changes.slice(0, 10).map((c: any) => ({
            change: String(c?.change ?? "").slice(0, 200),
            why: String(c?.why ?? "").slice(0, 300),
          })),
          at: new Date().toISOString(),
        };
        say(`✏️ ${revision.changes.length} cambio(s) aplicado(s) — planta redibujada.`, "arquitecto");
        send({
          type: "done",
          plan: revised,
          gates: allGates(revised),
          revision,
          provider: res.providerLabel,
          model: res.model,
          latencyMs: Date.now() - t0,
        });
        return;
      }

      default:
        throw new Error("Etapa desconocida");
    }
  }
}
