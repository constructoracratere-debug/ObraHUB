/**
 * El prompt de Costos como lista de renglones: cada oficio elegido aporta su
 * texto, uno debajo del otro, sin repetirse y se puede quitar.
 */

const lines = (prompt: string) => prompt.split("\n").map((p) => p.trim());

export const hasLine = (prompt: string, line: string): boolean => lines(prompt).includes(line.trim());

/** Agrega el texto de un oficio debajo de lo que ya hay. Devuelve el mismo texto si ya estaba. */
export function appendLine(prompt: string, line: string): string {
  const l = line.trim();
  if (!l || hasLine(prompt, l)) return prompt;
  return prompt.trim() ? `${prompt.trim()}\n\n${l}` : l;
}

/** Quita el renglón de un oficio y conserva lo demás que el usuario haya escrito (con su separación). */
export function removeLine(prompt: string, line: string): string {
  const l = line.trim();
  const kept = prompt.split("\n").filter((p) => p.trim() !== l);
  // sin renglones vacíos seguidos ni al principio ni al final
  return kept.filter((p, i) => p.trim() || (i > 0 && kept[i - 1].trim() && i < kept.length - 1)).join("\n");
}

/**
 * Cada paso de la captura (video en sitio, plano, medidas) aporta un BLOQUE
 * con su nombre. Los pasos se suman: ninguno borra lo que dejaron los demás,
 * y repetir una captura cambia solo su propio bloque.
 */
export const SECTION_TITLES = {
  video: "Captura en sitio (video / fotos)",
  plano: "Plano leído por la IA",
  measures: "Medidas tomadas en sitio",
  kit: "Medidas del plano del kit",
} as const;
export type SectionKey = keyof typeof SECTION_TITLES;

const head = (key: SectionKey) => `■ ${SECTION_TITLES[key]}`;
const END = "■ fin";

const sectionRange = (prompt: string, key: SectionKey): [number, number] | null => {
  const ls = lines(prompt);
  const a = ls.indexOf(head(key));
  if (a < 0) return null;
  const b = ls.indexOf(END, a + 1);
  return [a, b < 0 ? ls.length - 1 : b];
};

export const hasSection = (prompt: string, key: SectionKey): boolean => sectionRange(prompt, key) !== null;

/** Sin líneas vacías seguidas, ni al principio, ni al final. */
const tidy = (ls: string[]) => ls.filter((p, i) => p || (i > 0 && i < ls.length - 1 && ls[i - 1] && ls[i + 1])).join("\n");

/** Quita el bloque de un paso y conserva todo lo demás. */
export function removeSection(prompt: string, key: SectionKey): string {
  const r = sectionRange(prompt, key);
  if (!r) return prompt;
  return tidy(lines(prompt).filter((_, i) => i < r[0] || i > r[1]));
}

/** Pone el bloque de un paso al final (o cambia el que ya tenía ese paso). */
export function appendSection(prompt: string, key: SectionKey, body: string): string {
  const b = body.trim();
  if (!b) return prompt;
  const block = [head(key), ...b.split("\n"), END];
  const r = sectionRange(prompt, key);
  if (!r) return tidy([...(prompt.trim() ? lines(prompt) : []), "", ...block]);
  const ls = lines(prompt);
  return tidy([...ls.slice(0, r[0]), ...block, ...ls.slice(r[1] + 1)]);
}
