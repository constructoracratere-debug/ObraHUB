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
  while (kept.length && !kept[0].trim()) kept.shift();
  while (kept.length && !kept[kept.length - 1].trim()) kept.pop();
  return kept.join("\n");
}
