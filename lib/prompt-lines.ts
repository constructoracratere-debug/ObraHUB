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
