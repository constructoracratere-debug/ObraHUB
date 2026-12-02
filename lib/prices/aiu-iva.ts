/**
 * 🧾 AIU + IVA — ÚNICA fórmula del producto (5D).
 *
 * Regla para contrato de OBRA DE BIEN INMUEBLE (casas, edificaciones — el caso
 * de ObraHub): el IVA del 19 % se liquida SOBRE LA UTILIDAD, no sobre el costo
 * directo ni sobre la administración o los imprevistos (los materiales ya
 * soportaron IVA al comprarlos y generan impuestos descontables).
 *
 * Fuentes: SHF "AIU en proyectos de obra"; Skilio "Calculadora AIU";
 * Gerencie.com "A.I.U."; DIAN Oficio 4761 de 2019 (este último para la
 * EXCEPCIÓN: urbanizaciones y obra material mixta, donde la base puede ser el
 * valor total del contrato — NO es el caso de una casa).
 *
 * Antes había TRES fórmulas distintas en el código y una de ellas (pipeline.ts)
 * cobraba IVA sobre subtotal+AIU: $36M de diferencia en una casa. Hoy todas
 * las rutas pasan por esta función.
 */

export const AIU_PCT = { administracion: 10, imprevistos: 3, utilidad: 10 } as const;
export const IVA_TASA = 0.19;

export type AiuIvaResult = {
  costosDirectos: number;
  valorAdministracion: number;
  valorImprevistos: number;
  valorUtilidad: number;
  valorAIU: number;
  subtotalConAIU: number;
  ivaTasa: number;
  valorIVA: number;
  total: number;
};

const r0 = (n: number) => Math.round(n);

/**
 * Calcula AIU e IVA desde el costo directo. Determinista: mismos pesos → mismo
 * total, en presupuesto, Excel, pasaporte y cronograma.
 */
export function calcularAiuIva(costosDirectos: number, aiu: { administracion: number; imprevistos: number; utilidad: number } = AIU_PCT): AiuIvaResult {
  const cd = r0(costosDirectos);
  const valorAdministracion = r0(cd * aiu.administracion / 100);
  const valorImprevistos = r0(cd * aiu.imprevistos / 100);
  const valorUtilidad = r0(cd * aiu.utilidad / 100);
  const valorAIU = valorAdministracion + valorImprevistos + valorUtilidad;
  const subtotalConAIU = cd + valorAIU;
  const valorIVA = r0(valorUtilidad * IVA_TASA); // IVA SOLO sobre la utilidad
  return {
    costosDirectos: cd,
    valorAdministracion,
    valorImprevistos,
    valorUtilidad,
    valorAIU,
    subtotalConAIU,
    ivaTasa: IVA_TASA,
    valorIVA,
    total: subtotalConAIU + valorIVA,
  };
}
