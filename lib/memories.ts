import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Data layer for AI project memory — facts/notes the assistant remembers
 * about each project and injects into its system prompt for better answers.
 */

/**
 * El Kit del proyecto (KIT::) y la sesión del Diseño Arquitectónico (DSGN::)
 * se guardan en esta misma tabla. NO son notas: son el plano y sus medidas.
 * Si aparecen en "Memoria del proyecto" alguien los borra creyendo que es
 * ruido, y con ellos se van el presupuesto, el cálculo estructural y el Gantt.
 */
export function isInternalMemory(content: string): boolean {
  return /^(KIT|DSGN)::/.test(content);
}

export type Memory = {
  id: string;
  content: string;
  source: "manual" | "auto";
  createdAt: string;
};

/** Lists memories for a project (newest first). */
export async function listMemories(
  supabase: SupabaseClient,
  projectId: string,
): Promise<Memory[]> {
  const { data, error } = await supabase
    .from("memories")
    .select("id, content, source, created_at")
    .eq("project_id", projectId)
    .order("created_at", { ascending: false });

  if (error) {
    throw error;
  }
  return (data ?? []).filter((m) => !isInternalMemory(m.content)).map((m) => ({
    id: m.id,
    content: m.content,
    source: m.source as "manual" | "auto",
    createdAt: m.created_at,
  }));
}

/** Adds a memory to a project. */
export async function addMemory(
  supabase: SupabaseClient,
  projectId: string,
  content: string,
  source: "manual" | "auto" = "manual",
): Promise<Memory> {
  const { data, error } = await supabase
    .from("memories")
    .insert({ project_id: projectId, content, source })
    .select("id, content, source, created_at")
    .single();

  if (error) {
    throw error;
  }
  return {
    id: data.id,
    content: data.content,
    source: data.source as "manual" | "auto",
    createdAt: data.created_at,
  };
}

/** Deletes a memory. */
export async function deleteMemory(
  supabase: SupabaseClient,
  memoryId: string,
): Promise<void> {
  // Nunca se borra el plano del kit ni la sesión del diseño desde aquí.
  const { data: row } = await supabase.from("memories").select("content").eq("id", memoryId).maybeSingle();
  if (row && isInternalMemory(row.content)) {
    throw new Error("Esta nota guarda el plano del proyecto (kit o diseño) y no se puede borrar desde aquí.");
  }
  const { error } = await supabase.from("memories").delete().eq("id", memoryId);
  if (error) {
    throw error;
  }
}

/** Builds the memory text to inject into the chat system prompt. */
export function buildMemoryPrompt(memories: Memory[]): string {
  if (memories.length === 0) return "";
  const lines = memories.map((m) => `- ${m.content}`).join("\n");
  return `\n\nNOTAS DEL PROYECTO (contexto aportado por el profesional):\n${lines}`;
}

// ----------------------------------------------------------------------
// Folder-aware variants — memories scoped to a folder (by folder id).
// ----------------------------------------------------------------------

/** Lists memories for a folder (newest first). */
export async function listMemoriesByFolderId(
  supabase: SupabaseClient,
  folderId: string,
): Promise<Memory[]> {
  const { data, error } = await supabase
    .from("memories")
    .select("id, content, source, created_at")
    .eq("folder_id", folderId)
    .order("created_at", { ascending: false });

  if (error) {
    throw error;
  }
  return (data ?? []).filter((m) => !isInternalMemory(m.content)).map((m) => ({
    id: m.id,
    content: m.content,
    source: m.source as "manual" | "auto",
    createdAt: m.created_at,
  }));
}

/** Adds a memory to a folder. */
export async function addMemoryToFolder(
  supabase: SupabaseClient,
  folderId: string,
  content: string,
  source: "manual" | "auto" = "manual",
): Promise<Memory> {
  const { data, error } = await supabase
    .from("memories")
    .insert({ folder_id: folderId, content, source })
    .select("id, content, source, created_at")
    .single();

  if (error) {
    throw error;
  }
  return {
    id: data.id,
    content: data.content,
    source: data.source as "manual" | "auto",
    createdAt: data.created_at,
  };
}
