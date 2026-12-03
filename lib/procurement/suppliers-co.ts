/**
 * 🇨🇴 DIRECTORIO DE PROVEEDORES OFICIALES DE CONSTRUCCIÓN EN COLOMBIA.
 *
 * Mapeo determinista de ítems APU / IFC → proveedor oficial por especialidad
 * para emisión de Órdenes de Compra (OC) con trazabilidad 1:1 contra el IFC.
 */

export type SupplierCategory =
  | "acero"
  | "concreto_cemento"
  | "mamposteria"
  | "enchape_sanitarios"
  | "pintura_quimicos"
  | "hidrosanitario"
  | "electrico"
  | "carpinteria_madera"
  | "ferreteria_general";

export type ColombianSupplier = {
  id: string;
  name: string;
  category: SupplierCategory;
  categoryLabel: string;
  nit: string;
  coverage: string;
  leadTimeDays: number;
  phone: string;
  email: string;
  website: string;
  specialties: string[];
};

export const COLOMBIAN_SUPPLIERS: ColombianSupplier[] = [
  {
    id: "diaco-gerdau",
    name: "Gerdau Diaco",
    category: "acero",
    categoryLabel: "Acero de Refuerzo & Estructural",
    nit: "860.002.536-4",
    coverage: "Nacional (Bogotá · Cundinamarca · Antioquia · Valle)",
    leadTimeDays: 2,
    phone: "576017422020",
    email: "ventas@gerdaudiaco.com",
    website: "https://www.gerdaudiaco.com",
    specialties: ["Varilla corrugada 60.000 PSI (6m)", "Malla electrosoldada", "Alambre recocido #18", "Perfiles A36"],
  },
  {
    id: "argos-co",
    name: "Cementos Argos",
    category: "concreto_cemento",
    categoryLabel: "Cemento & Concreto Premezclado",
    nit: "890.100.251-0",
    coverage: "Nacional · Plantas Sabana de Bogotá y Cundinamarca",
    leadTimeDays: 1,
    phone: "573104570000",
    email: "servicioalcliente@argos.com.co",
    website: "https://colombia.argos.co",
    specialties: ["Concreto 3000/4000 PSI", "Cemento Uso General 50kg", "Mortero seco", "Grouting"],
  },
  {
    id: "ladrillera-santafe",
    name: "Ladrillera Santafé",
    category: "mamposteria",
    categoryLabel: "Mampostería & Arcilla (NSR-10 E.3)",
    nit: "860.000.762-9",
    coverage: "Bogotá · Cundinamarca · Boyacá · Nacional",
    leadTimeDays: 2,
    phone: "576015800880",
    email: "ventas@santafe.com.co",
    website: "https://www.santafe.com.co",
    specialties: ["Ladrillo H-10 / H-13", "Bloque estructural", "Ladrillo a la vista", "Teja de barro"],
  },
  {
    id: "corona-co",
    name: "Organización Corona",
    category: "enchape_sanitarios",
    categoryLabel: "Porcelanato, Enchapes & Sanitarios",
    nit: "860.002.688-6",
    coverage: "Nacional (Centro Corona)",
    leadTimeDays: 3,
    phone: "573102002020",
    email: "servicioalcliente@corona.com.co",
    website: "https://corona.co",
    specialties: ["Porcelanato 60×60", "Cerámica piso/pared", "Sanitarios & Lavamanos", "Griferías", "Pegacor"],
  },
  {
    id: "pintuco-co",
    name: "Pintuco Colombia",
    category: "pintura_quimicos",
    categoryLabel: "Pinturas, Estucos & Impermeabilizantes",
    nit: "890.900.148-1",
    coverage: "Nacional (Tiendas Pintuco)",
    leadTimeDays: 1,
    phone: "573102122020",
    email: "contacto@pintuco.com",
    website: "https://www.pintuco.com.co",
    specialties: ["Vinilo Tipo 1 / Koraza", "Estuco plástico", "Impermeabilizante terraza", "Anticorrosivo"],
  },
  {
    id: "pavco-wavin",
    name: "Pavco Wavin Colombia",
    category: "hidrosanitario",
    categoryLabel: "Tubería PVC Presión & Sanitaria (RAS)",
    nit: "860.005.050-3",
    coverage: "Nacional",
    leadTimeDays: 2,
    phone: "576017825000",
    email: "servicioalcliente.co@wavin.com",
    website: "https://www.wavin.com/es-co",
    specialties: ["Tubería PVC presión Ø1/2\"-2\"", "PVC Sanitaria Ø2\"-4\"", "Codos, Tees, Sifones", "Soldadura PVC"],
  },
  {
    id: "centelsa-retie",
    name: "Centelsa / Schneider CO",
    category: "electrico",
    categoryLabel: "Cables, Tableros & Aparatos (RETIE)",
    nit: "890.300.546-1",
    coverage: "Nacional",
    leadTimeDays: 2,
    phone: "576026083400",
    email: "ventas@centelsa.com.co",
    website: "https://www.centelsa.com",
    specialties: ["Cable THHN/THWN 12-10-8 AWG", "Tableros y Breakers", "Tomas GFCI", "Luminarias LED"],
  },
  {
    id: "madecentro-co",
    name: "Madecentro Colombia",
    category: "carpinteria_madera",
    categoryLabel: "Carpintería, RH Melamina & Puertas",
    nit: "811.028.650-1",
    coverage: "Nacional (+200 puntos de venta)",
    leadTimeDays: 3,
    phone: "573104004040",
    email: "servicioalcliente@madecentro.com",
    website: "https://www.madecentro.com",
    specialties: ["Tableros RH Melamina", "Puertas entamboradas", "Herrajes y bisagras", "Madera estructural"],
  },
  {
    id: "homecenter-constructor",
    name: "Constructor / Homecenter (Sodimac)",
    category: "ferreteria_general",
    categoryLabel: "Ferretería General & Obra Integral",
    nit: "800.242.106-2",
    coverage: "Nacional · Despacho directo a obra",
    leadTimeDays: 1,
    phone: "573102427373",
    email: "ventacorporativa@homecenter.co",
    website: "https://www.homecenter.com.co",
    specialties: ["Ferretería general", "Ventanería aluminio", "Herramientas", "Insumos de aseo y preliminares"],
  },
];

export function matchSupplierForItem(descripcion: string, capitulo = ""): ColombianSupplier {
  const txt = `${descripcion} ${capitulo}`.toLowerCase();
  if (/acero|varilla|fleje|estribo|malla|alambre|perfil|cercha\s*met|pletina|perno/.test(txt)) {
    return COLOMBIAN_SUPPLIERS[0]; // Gerdau Diaco
  }
  if (/concreto|cemento|mortero|zapata|viga|columna|losa|placa|solado|contrapiso|grout|pañete|repello/.test(txt)) {
    return COLOMBIAN_SUPPLIERS[1]; // Cementos Argos
  }
  if (/ladrillo|bloque|mamposter|teja\s*de\s*barro|t[ií]mpano|arcilla/.test(txt)) {
    return COLOMBIAN_SUPPLIERS[2]; // Ladrillera Santafé
  }
  if (/porcelanato|cer[aá]mica|enchape|sanitario|inodoro|lavamanos|ducha|grifer|pegacor|baldosa/.test(txt)) {
    return COLOMBIAN_SUPPLIERS[3]; // Corona
  }
  if (/pintura|vinilo|estuco|koraza|impermeabiliz|sika|sellador|acabado\s*muro|masilla|yeso|boquilla|lechada/.test(txt)) {
    return COLOMBIAN_SUPPLIERS[4]; // Pintuco
  }
  // material eléctrico que también es PVC (conduit, cajas): va con el eléctrico, no con la tubería
  if (/conduit|retie|awg|breaker|tablero|luminaria|tomacorriente|interruptor|polo\s*a\s*tierra|caja de (conexi|paso)/.test(txt)) {
    return COLOMBIAN_SUPPLIERS[6]; // Centelsa / Schneider
  }
  if (/pvc|tuber[ií]a|desag[uü]e|hidr[aá]ulic|hidrosanit|sif[oó]n|acople|bajante|canaleta|lavaplatos|lavadero/.test(txt)) {
    return COLOMBIAN_SUPPLIERS[5]; // Pavco Wavin
  }
  if (/el[eé]ctric|cable|awg|tablero|breaker|toma|interruptor|luminaria|led|bombill|conduit|retie|polo\s*a\s*tierra/.test(txt)) {
    return COLOMBIAN_SUPPLIERS[6]; // Centelsa / Schneider
  }
  if (/puerta|madera|melamina|rh\b|mueble|cocina|closet|carpinter|mes[oó]n|guadua/.test(txt)) {
    return COLOMBIAN_SUPPLIERS[7]; // Madecentro
  }
  return COLOMBIAN_SUPPLIERS[8]; // Constructor / Homecenter
}

/**
 * Proveedor de un MATERIAL concreto. Manda el nombre del producto (el cemento de un muro
 * lo vende la cementera, no la ladrillera); si el producto no identifica un proveedor,
 * se usa la partida a la que pertenece.
 */
export function matchSupplierForMaterial(materialName: string, itemDescripcion = "", capitulo = ""): ColombianSupplier {
  const generic = COLOMBIAN_SUPPLIERS[COLOMBIAN_SUPPLIERS.length - 1];
  const byMaterial = matchSupplierForItem(materialName, "");
  return byMaterial.id === generic.id ? matchSupplierForItem(itemDescripcion, capitulo) : byMaterial;
}
