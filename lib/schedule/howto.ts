/**
 * 📘 GUÍA PASO A PASO DE CADA ACTIVIDAD (dimensión 4 → la obra misma).
 *
 * Para quien ejecuta el cronograma y NO sabe leer planos: cada actividad lleva
 * su propio tutorial en palabras simples — qué es, qué se necesita, cómo se
 * hace paso a paso, cómo saber que quedó bien, los errores típicos y consejos.
 * Determinístico (sin IA): misma actividad → misma guía, en el Gantt, en el
 * PDF del cronograma y en el enlace del cliente.
 *
 * La guía explica CÓMO hacer el trabajo. DÓNDE hacerlo lo señala siempre el
 * maestro o el ingeniero sobre el plano o en la obra: eso no se adivina.
 */

export type GuideMaterial = { name: string; qty: number; unit: string };

export type ActivityGuide = {
  /** oficio al que pertenece la actividad */
  oficio: string;
  /** en una frase: qué es esta actividad */
  queEs: string;
  /** herramientas, materiales y gente */
  necesitas: string[];
  /** paso a paso, en orden */
  pasos: string[];
  /** cómo saber que quedó bien terminado */
  listo: string[];
  /** errores que más se cometen */
  errores: string[];
  /** recomendaciones de obra */
  consejos: string[];
  /** cuando el trabajo exige personal con matrícula o cuidado especial */
  advertencia?: string;
  /** materiales calculados en el presupuesto para esta actividad */
  materiales?: GuideMaterial[];
};

type Entry = Omit<ActivityGuide, "materiales">;
type Rule = [RegExp, Entry];

const CONCRETO: Pick<Entry, "necesitas" | "errores" | "consejos"> = {
  necesitas: ["Concreto (mezclado o de planta), palas, baldes, varilla para puntear y una tabla o metal para nivelar", "Formaleta (moldes de madera) si el concreto va arriba del piso", "Guantes de caucho y botas: el concreto quema la piel", "Por lo menos dos personas mientras se vacía"],
  errores: ["Agregar agua para que la mezcla esté más suave: el concreto queda más débil", "Dejar pausas largas a media vaciada: queda una junta fría, un punto débil", "Desarmar la formaleta al otro día: el concreto todavía no tiene fuerza"],
  consejos: ["Curar el concreto: dejarlo húmedo (agua encima o plástico) por lo menos 7 días", "Vaciar en capas y puntear con la varilla para que no queden bolsas de aire", "Dejar el dato de cuántos metros cúbicos se vaciaron: sirve para pagar y para la interventoría"],
};

const REGLAS: Rule[] = [
  [/localizaci|replanteo/i, {
    oficio: "Inicio de obra",
    queEs: "Marcar en el terreno, con estacas y hilo, exactamente dónde va cada esquina y cada muro de la construcción.",
    necesitas: ["Estacas o varillas, hilo o piola, martillo", "Cinta métrica larga (30 m) y nivel o manguera de agua", "Cal o tiza para pintar las líneas en el piso", "El plano de plantas y alguien que sepa leerlo"],
    pasos: ["Pide que el maestro o ingeniero te enseñe en el plano las medidas del rectángulo del edificio", "Clava una estaca en la primera esquina y desde ahí mide con la cinta el largo", "Mide el ancho desde la esquina y marca el punto con otra estaca", "Revisa que las esquinas formen ángulos rectos: mide las dos diagonales; deben medir exactamente lo mismo", "Ajusta las estacas hasta que las diagonales coincidan", "Estira hilo entre las estacas a la altura del hilo (30 o 50 cm) y revísalo con nivel", "Con el hilo tensado, pinta con cal la línea en el piso", "Repite para marcar también los muros de adentro", "Deja estacas fijas fuera del área de excavación para poder volver a marcar"],
    listo: ["Las dos diagonales miden lo mismo", "Todas las medidas del plano coinciden con lo marcado, con menos de 2 cm de diferencia", "Las estacas de referencia quedaron firmes y lejos de donde se va a excavar"],
    errores: ["Medir desde un punto que después se mueve", "No revisar las diagonales: el edificio sale chueco (en rombo)", "Pintar las líneas y borrarlas al día siguiente con el primer paso"],
    consejos: ["Anota en una libreta las medidas de las esquinas y tálalas en puntos fijos", "Toma fotos de lo marcado con una regla o cinta a la vista", "Antes de excavar, pide que el ingeniero confirme las marcas"],
  }],
  [/excavaci|nivelaci|desbanc/i, {
    oficio: "Tierras y excavación",
    queEs: "Quitar la tierra hasta la profundidad donde van a ir las zapatas o la placa.",
    necesitas: ["Palas, pico y barreta; para volúmenes grandes, retroexcavadora", "Cinta métrica, hilo y nivel", "Palas para sacar la tierra lejos del borde", "Casco y botas"],
    pasos: ["Pide que te señalen hasta qué profundidad hay que llegar (generalmente está escrita en el plano de cimentación)", "Clava una estaca en el fondo de referencia a esa profundidad y úsala de guía", "Excava por capas, dejando las paredes derechas, no en cono", "Ve midiendo la profundidad en varias esquinas", "Cuando llegues al fondo, nivélalo: no debe haber lomos ni huecos", "Si el fondo queda muy removido o llega agua, avisa antes de seguir: hay que revisarlo", "Saca toda la tierra a por lo menos 1 m del borde para que no se devuelva", "Limpia de piedras y raíces el fondo"],
    listo: ["El fondo está a la profundidad indicada, plano y firme", "Las medidas de la excavación corresponden a las marcas del replanteo", "La tierra sacada está lejos del borde"],
    errores: ["Excavar más hondo de la cuenta: se gasta más concreto", "Pararse o dejar tierra en el borde: se puede derrumbar", "Vaciar concreto sobre suelo removido o agua"],
    consejos: ["Nunca entres a una excavación profunda sin talud o entibado", "Pide revisión del fondo antes de vaciar cualquier concreto", "Si sale una tubería o un cable que no conocías, para y avisa"],
  }],
  [/solado|empedrado/i, {
    oficio: "Cimentación",
    queEs: "Una capa delgada de concreto pobre que se vacía en el fondo de la excavación, para trabajar limpio y nivelado encima.",
    necesitas: ["Concreto pobre (más arena y piedra, poca cemento), unos 5 a 10 cm de espesor", "Hilo, nivel, tabla para nivelar y palas"],
    pasos: ["Revisa que el fondo de la excavación esté limpio y a la profundidad correcta", "Estira hilos de nivel a la altura del solado", "Vacía el concreto y repártelo con la pala", "Nivela arrastrando la tabla sobre los hilos", "Déjalo endurecer por lo menos un día antes de trabajar encima"],
    listo: ["La superficie quedó plana, sin charcos ni lomos", "El espesor es el indicado (se mide con una regla en un extremo)"],
    errores: ["Vaciar sobre suelo removido", "Dejar el solado con pendiente: las zapatas o la placa quedan a alturas distintas"],
    consejos: ["Es la base de todo: si el solado queda mal nivelado, todo lo de arriba se compensa con concreto", "Deja pasar un día antes de trabajar encima y limpia las sobras antes de que endurezcan"],
  }],
  [/acero|fleje|estribo|alambre|armadura|malla|varilla/i, {
    oficio: "Estructura — acero",
    queEs: "Las varillas de acero que van adentro de columnas, vigas y zapatas. Se amarran con alambre para que se queden en su sitio cuando llega el concreto.",
    necesitas: ["Varillas cortadas como dice la lista de corte (el despiece)", "Alambre negro o alambre recocido para amarrar y tenaza o pinza", "Cinta métrica y cinta para marcar", "Dados o separadores de concreto para dejar el recubrimiento", "Guantes de vaqueta: las puntas de las varillas cortan"],
    pasos: ["Consigue la lista de corte: cuántas varillas, de qué grosor y de qué largo", "Marca la medida en la varilla y corta con esmeril o con la cortadora", "Arma los estribos (los aros) doblándolos en la máquina, con sus ganchos", "Revisa que las varillas que ya están puestas coincidan con el plano estructural", "Amarra cada cruce de varilla con alambre, apretando con la tenaza", "Pon los estribos a la distancia indicada (en los extremos van más juntos)", "Coloca los separadores para que el acero quede apartado del molde el grosor del recubrimiento", "Antes de vaciar, pide que revisen que todo esté amarrado y en su sitio"],
    listo: ["Ninguna varilla se mueve si la empujas con la mano", "Los estribos quedaron rectos, a la distancia indicada", "Los traslapos (varilla con varilla) tienen el largo indicado y quedaron amarrados", "Ninguna varilla toca el suelo ni la formaleta: hay recubrimiento por todos los lados"],
    errores: ["Amarrar solo algunos cruces para ahorrar alambre", "Dejar los traslapos muy cortos o sin amarrar", "Quitar o mover varillas porque «estorban»", "Dejar el acero descubierto en el borde: se oxida y mancha después"],
    consejos: ["Los gruesos se piden en octavos de pulgada: 3/8\" es delgado, 1/2\" es mediano, 5/8\" es grueso; no los cambies por otro", "Cuenta las varillas antes de que se vaya el fierrero", "El despiece y las medidas manda el plano estructural, no el ojo"],
  }],
  [/zapata|cimentaci|pedestal/i, {
    oficio: "Cimentación",
    queEs: "El concreto en forma de dado que va enterrado debajo de cada columna y recibe todo el peso del edificio.",
    necesitas: CONCRETO.necesitas,
    pasos: ["Revisa que el suelo del fondo esté limpio, firme y nivelado", "Revisa que las varillas (el acero) estén puestas y amarradas como dice el plano estructural y que nadie las haya movido", "Mide con la cinta el largo, el ancho y la altura de la zapata contra las marcas", "Vacía el concreto por capas, sin dejar huecos bajo las varillas", "Puntea con la varilla para sacar las bolsas de aire", "Nivela la cara de arriba con la tabla", "Deja las varillas que suben (esperas) derechas y en su sitio: de ahí sale la columna", "Cura el concreto: mantenlo húmedo por lo menos 7 días"],
    listo: ["Las medidas de la zapata son las del plano", "La cara de arriba quedó plana, a la altura marcada", "Las varillas verticales quedaron derechas en su posición", "No se ve ninguna varilla descubierta: todas tapadas por concreto"],
    errores: CONCRETO.errores.concat(["Pisar o mover las varillas al vaciar", "Tapar con tierra antes de que el ingeniero revise"]),
    consejos: CONCRETO.consejos.concat(["Antes de tapar, toma fotos desde arriba y de los lados: son la prueba de cómo quedó enterrada la cimentación", "Deja pasar por lo menos una semana antes de cargar la zapata"]),
  }],

  [/columna/i, {
    oficio: "Estructura",
    queEs: "La columna: el puntal de concreto armado que sostiene el edificio. Va parado, de la zapata a la viga.",
    necesitas: CONCRETO.necesitas,
    pasos: ["Revisa que las varillas verticales estén derechas y amarradas", "Sube y arma la formaleta (el molde de madera) alrededor, con su puntales para que no se abra", "Revisa con el nivel o plomada que la formaleta quedó derecha, ni cargada a un lado", "Mide entre caras para confirmar el tamaño de la columna", "Unta el molde con desmoldante o aceite para que se despegue fácil", "Vacía el concreto por capas de unos 50 cm, punteando cada capa", "Nivela la parte de arriba y deja limpias las varillas que siguen", "Curado: moja el concreto por 7 días"],
    listo: ["La columna quedó a plomo (derecha) y en el sitio marcado", "No tiene huecos ni piedras descubiertas en la superficie", "Las varillas que siguen hacia arriba quedaron derechas"],
    errores: CONCRETO.errores.concat(["No apuntalar la formaleta: se abre y la columna sale panzona", "Vaciar de una sola vez desde muy arriba: el concreto se separa"]),
    consejos: CONCRETO.consejos.concat(["Deja la formaleta puesta por lo menos 7 días antes de desarmarla", "En mampostería confinada, la columna se funde DESPUÉS de levantar los muros, no antes"]),
  }],
  [/viga|cadena/i, {
    oficio: "Estructura",
    queEs: "La viga (o cadena de amarre): el travesaño de concreto que va arriba de los muros y los amarra todos por arriba, como un cinturón.",
    necesitas: CONCRETO.necesitas,
    pasos: ["Revisa que los muros o columnas de abajo estén terminados y el acero amarrado", "Arma el molde de la viga abajo y a los lados, apuntalado con parales", "Deja el molde a la altura indicada y bien nivelado a lo largo", "Vacía el concreto por tramos, punteando cada tramo", "Allega bien el concreto en las esquinas y en los cruces con columnas", "Nivela la cara de arriba, que es donde se apoya el techo o los muros del siguiente piso", "Curado y formaleta puesta por lo menos 7 días"],
    listo: ["La cara de arriba quedó plana y a la altura marcada", "La viga llega y se funde junto con todas las columnas, sin juntas", "Sin huecos debajo: el molde no se pandeó"],
    errores: CONCRETO.errores.concat(["Quitar los puntales del molde muy pronto: la viga se pandea o se cae", "Dejar la viga separada de la columna: deben ser un solo concreto"]),
    consejos: CONCRETO.consejos.concat(["Pide revisión del acero y del molde antes de vaciar: después no hay vuelta atrás"]),
  }],
  [/drywall|placa de yeso|perf(i|í)l met/i, {
    oficio: "Drywall",
    queEs: "Muros o techos de placa de yeso atornillados a una estructura de perfiles metálicos.",
    necesitas: ["Placas de yeso o fibrocemento y perfiles metálicos", "Tornillos para drywall, cinta, masilla y bandas", "Atornillador, cuchillo, nivel, hilo y escuadra", "Andamio o escalera segura"],
    pasos: ["Marca en piso y techo la línea del muro", "Fija los perfiles al piso y al techo", "Pon los perfiles verticales cada 60 cm", "Atornilla la placa empezando por el centro hacia los bordes, con los tornillos sin romper el papel", "Corta las placas con cuchillo y raspa los bordes", "Aplica la masilla en las juntas con la cinta", "Da dos manos de masilla y lija", "Revisa a contraluz antes de pintar"],
    listo: ["El muro está a plomo y no se pandea al apoyar la mano", "Los tornillos no rompieron el papel", "Las juntas no se ven a contraluz"],
    errores: ["Tornillos muy hundidos o afuera", "Olvidar la cinta en las juntas: se agrietan", "Usar placa común en baños: allí va placa verde o fibrocemento resistente al agua"],
    consejos: ["Pasa las instalaciones antes de cerrar", "Deja registro de revisiones para tuberías"],
  }],
  [/losa|entrepiso|placa|aligerad|contrapiso|piso de concreto/i, {
    oficio: "Estructura",
    queEs: "La placa o losa: el paño de concreto que forma el piso del segundo nivel o la terraza.",
    necesitas: CONCRETO.necesitas,
    pasos: ["Arma los apuntalamientos y las vigas de madera que sostendrán el molde", "Tiende el molde (tablones o lámina) y revisa que quede nivelado, sin huecos entre tablas", "Revisa que toda la malla o el acero esté puesto y con separadores", "Vacía por paños, empezando por el punto más lejano", "Puntea y alisa con la tabla niveladora", "Deja la superficie con el caído indicado si es terraza (para que llueva y no se encharque)", "No quites puntales por lo menos 3 semanas", "Curado: mantén la losa húmeda por 7 días"],
    listo: ["La superficie está plana, sin escalones ni huecos", "Ninguna parte del molde se pandeó", "Los bordes quedaron derechos"],
    errores: CONCRETO.errores.concat(["Quitar los puntales antes de tiempo: la losa se pandea o se cae", "Pisar o cargar la losa en los primeros días"]),
    consejos: CONCRETO.consejos.concat(["Conserva los puntales colocados lo máximo posible: el concreto gana fuerza poco a poco"]),
  }],
  [/estuco|pa[iñ]ete|repello|resane/i, {
    oficio: "Acabados — pañete y estuco",
    queEs: "La capa de mezcla que se pone sobre el muro para dejarlo parejo y liso antes de pintar.",
    necesitas: ["Estuco o mortero preparado (o cemento y arena fina), agua", "Llana, palustre, regla de aluminio, boquillera y lija", "Cinta métrica, nivel y una regla larga", "Plástico para tapar piso y ventanas"],
    pasos: ["Limpia el muro: quita polvo, gotas de mezcla y restos", "Humedece el muro con agua, sin encharcar", "Prepara el estuco siguiendo las instrucciones del empaque; solo la que alcanzas a usar en una hora", "Pega regletas o puntos de referencia verticales para que el pañete quede a plano", "Tiende la primera capa con el palustre, de unos 5 mm", "Cuando empiece a agarrar, niveles arrastrando la regla sobre las regletas", "Deja secar y aplica la segunda capa, más fina", "Alisa con la llana y deja la superficie sin marcas", "Revisa con la regla de frente y de lado: no debe haber ondulaciones", "Lija suave cuando esté seco, antes de la pintura"],
    listo: ["Al poner la regla sobre el muro en cualquier dirección no entran huecos grandes", "Las esquinas quedaron derechas", "El color es parejo: no hay manchas más oscuras ni áreas que suenen huecas", "No hay grietas"],
    errores: ["Poner el estuco sobre muro seco o polvoriento: se desprende después", "Mezclar más de lo que se usa: lo que sobra se pierde", "No proteger pisos y ventanas: las gotas de estuco cuestan más de limpiar que de evitar", "Aplicar capas muy gruesas: se agrieta"],
    consejos: ["Déjalo secar por lo menos 3 días antes de pintar", "En mampostería, el pañete va después de las instalaciones eléctricas e hidráulicas empotradas", "Con luz rasante (linterna de lado) se ven las ondulaciones que a simple vista no"],
  }],
  [/ladrillo|mamposter|bloque|muro/i, {
    oficio: "Mampostería",
    queEs: "Levantar los muros con ladrillo o bloque, pegándolos con mezcla de cemento, arena y agua.",
    necesitas: ["Ladrillos o bloques; revisa que sean de buena calidad", "Cemento, arena limpia y agua para la mezcla", "Palustre (llana), nivel, piqueta o combo, hilo y plomada", "Cinta métrica y regla", "Por lo general trabaja un oficial (mampostero) con un ayudante"],
    pasos: ["Pide que te marquen sobre el piso la línea por donde va cada muro", "Estira el hilo para la primera hilada (primera fila de ladrillos)", "Mezcla el mortero: por cada bolsa de cemento, unas 4 paladas de arena; que quede pegajoso, no aguado", "Tiende la mezcla en el piso y tiende la primera hilada de ladrillo, siguiendo el hilo", "Revisa que la primera hilada esté a nivel y a la altura correcta", "Sigue levantando hilada por hilada: siempre el hilo estirado y el nivel a mano", "Deja los vanos (huecos) de puertas y ventanas del tamaño indicado", "Cada tres o cuatro hiladas, usa la plomada para revisar que el muro no se esté cargando", "Deja el muro con las juntas (uniones) raspadas o repasadas, listas para el pañete", "Al terminar el día, tapa el muro si va a llover"],
    listo: ["El muro está a plomo: la plomada no se separa en ningún punto", "Las juntas tienen el mismo grosor", "Los vanos quedaron del ancho y de la altura indicados", "El muro no tiene ladrillos quebrados ni huecos sin mezcla"],
    errores: ["Hacer la mezcla muy aguada: el muro se carga y la mezcla pierde fuerza", "No usar hilo ni nivel: el muro sale torcido o chueco", "Dejar huecos sin mezcla dentro de la junta", "Levantar más de 1,20 m de muro en un solo día: se carga el muro de abajo"],
    consejos: ["Moja los ladrillos antes de usarlos si están muy secos", "Las columnetas y el acero de los muros (DAL) van amarrados al muro: no los dejes por fuera", "Empieza por las esquinas y desde ahí corre el hilo"],
  }],
  [/mortero de pega|DAL/i, {
    oficio: "Mampostería",
    queEs: "La mezcla que pega los ladrillos y las varillas delgadas que van adentro del muro para amarrarlo.",
    necesitas: ["Cemento, arena y agua", "Varillas delgadas (DAL) si el presupuesto las trae", "Palustre y tenaza"],
    pasos: ["Prepara la mezcla igual que para los muros", "Ve untando la mezcla en cada junta a medida que se levanta el muro", "Coloca las varillas delgadas adentro de la junta, en las hiladas indicadas", "Las varillas deben pasar por dentro de las columnas y amarrarse a su acero", "Cubre toda la varilla con mezcla"],
    listo: ["No se ve ninguna varilla descubierta", "Las varillas quedaron derechas y amarradas"],
    errores: ["Poner las varillas por fuera del muro", "Dejarlas sin amarrar a las columnas"],
    consejos: ["Si el presupuesto trae este renglón por separado, normalmente va incluido en el precio del muro", "Prepara solo la mezcla que alcanzas a usar en una hora: la que sobre se pierde", "Las varillas van cada tres o cuatro hiladas, pasando por dentro de las columnas: la altura exacta la dice el plano estructural"],
  }],

  [/pintura|pint[ae]r|esmalte|vinil|sellador|imprim|masilla|brocha/i, {
    oficio: "Acabados — pintura",
    queEs: "Pintar muros y techos para protegerlos y dejarlos bonitos. Normalmente son una mano de sellador o masilla y dos manos de pintura.",
    necesitas: ["Pintura del color elegido; calcula con lo que rinde el envase (un galón rinde unas 4 paredes pequeñas)", "Sellador o imprimante y masilla si la pared no está lisa", "Rodillo con bandeja, brochas para bordes, lija, plástico y cinta de pintor", "Escalera o andamio seguro"],
    pasos: ["Protege con plástico el piso, ventanas y muebles; pega cinta en bordes y marcos", "Revisa que la pared esté seca, limpia y bien estucada", "Lija suave y quita el polvo con un trapo", "Arregla huecos y grietas con masilla y lija de nuevo", "Aplica el sellador con rodillo y deja secar lo que dice el envase", "Revisa a contraluz: si hay imperfecciones, lija y resana", "Pinta primero con brocha los bordes, esquinas y alrededor de enchufes", "Llena el rodillo y pinta el paño en forma de W o M para repartir la pintura", "Termina pasando el rodillo parejo de arriba abajo", "Espera el tiempo de secado y aplica la segunda mano en el mismo sentido", "Retira la cinta cuando la pintura esté apenas seca, tirando en diagonal"],
    listo: ["El color es parejo: no se ven pasadas más claras ni zonas con brillo distinto", "Los bordes quedaron derechos, sin pintura en marcos ni enchufes", "A contraluz no se ven imperfecciones"],
    errores: ["Pintar sobre pared húmeda: salen manchas y se desprende", "No usar sellador: la pared absorbe la pintura y se gasta el doble", "Dejar secar un paño a medias y seguir al otro día: se ve la unión", "Mezclar pintura de una pared en envases distintos sin revolverlo todo junto"],
    consejos: ["Revuelve bien la pintura antes de usar; si son varios envases del mismo color, mézclalos en un balde grande para que no cambie el tono", "No pintes con lluvia o con frío extremo", "Guarda un poco de pintura tapada para retoques", "El rendimiento real de un pintor es de 25 a 30 m² al día con dos manos"],
  }],
  [/cer[áa]mica|porcelanato|enchape|baldosa|acabado piso|piso/i, {
    oficio: "Acabados — enchape",
    queEs: "Pegar las baldosas o el porcelanato en pisos y muros con adhesivo, dejando juntas parejas.",
    necesitas: ["Cerámica o porcelanato; compra por lo menos 7 % de más por cortes y roturas", "Adhesivo (pegante) para cerámica o para porcelanato según el material", "Llana dentada, nivel pequeño, mazo de caucho, separadores de cruz y boquillero", "Cortadora de cerámica (se alquila)", "Mezcla para boquillar (lechada) del color elegido"],
    pasos: ["Revisa que el piso o muro esté limpio, seco y a nivel", "Marca el punto de partida: normalmente desde la puerta o el centro del espacio", "Haz una prueba en seco con varias baldosas para ver cómo quedan los cortes en los bordes", "Tiende el adhesivo con la llana dentada en paños de un metro", "Pega la primera baldosa y revisa con el nivel", "Sigue pegando, dejando la cruz entre baldosas", "Golpea suave con el mazo de caucho para que pegue parejo", "Corta las baldosas de los bordes con la cortadora", "Limpia el adhesivo que salga en las juntas antes de que seque", "Deja secar 24 horas y luego no camines encima por un día", "Boquilla: arrastra la mezcla con el boquillero y limpia la baldosa con esponja húmeda"],
    listo: ["No suena hueca al golpear con el nudillo en varias baldosas", "Las juntas quedaron del mismo ancho y parejas", "El piso no tiene escalones entre baldosas: pasa la mano y no tropiezas", "Las esquinas y bordes quedaron derechos"],
    errores: ["No comprar suficiente material: los lotes cambian de tono", "Pegar sobre polvo o humedad: se despegan", "Dejar el adhesivo secar en la superficie: no sale después", "Caminar encima al día siguiente"],
    consejos: ["Guarda una caja de baldosas de más para repuestos futuros", "En porcelanato usa pegante para porcelanato; el común no aguanta", "Revisa el tono y el calibre en las cajas: deben ser el mismo lote"],
  }],
  [/impermeabiliz/i, {
    oficio: "Impermeabilización",
    queEs: "La capa que no deja pasar el agua en terrazas, baños y muros en contacto con tierra.",
    necesitas: ["La impermeabilización que diga el presupuesto (membrana, manto o líquido)", "Rodillo, brocha o soplete según el sistema", "Cinta de refuerzo para esquinas", "Guantes y respirador si es con solvente"],
    pasos: ["La superficie debe estar limpia, seca y sin grietas", "Resana las grietas y huecos", "Refuerza primero las esquinas, los desagües y donde el muro se junta con el piso con la cinta de refuerzo", "Aplica la primera capa en un sentido y déjala secar", "Aplica la segunda capa en cruz con la primera", "Sube la impermeabilización por los muros unos 20 cm", "Prueba con agua: represa la terraza 24 horas y revisa que no se filtre abajo"],
    listo: ["No hay burbujas ni partes descubiertas", "La prueba de agua no deja humedad abajo", "Las esquinas y desagües quedaron reforzados"],
    errores: ["Aplicar sobre superficie húmeda o con polvo", "No subir por los muros", "Picar la capa después con otros trabajos y no repararla"],
    consejos: ["No ahorres en esto: una filtración se descubre cuando ya está dañado el techo del vecino", "Toma fotos antes de taparla con la capa de protección o el piso"],
  }],
  [/cercha|cumbrera|cubierta|teja|techo/i, {
    oficio: "Cubierta",
    queEs: "El armazón que soporta el techo y las tejas que lo cubren.",
    necesitas: ["Madera o estructura metálica tratada contra comején y humedad", "Tejas del tipo elegido y sus fijaciones (clavos o ganchos con arandela)", "Latas o listones sobre los que va la teja", "Nivel, hilo, taladro, sierra y arnés de seguridad si se trabaja en alto"],
    pasos: ["Revisa que los muros y la viga de amarre estén terminados y a nivel", "Marca en los apoyos dónde va cada cercha", "Arma y levanta las cerchas una a una, fijándolas y apuntalándolas derechas", "Alinea las cerchas con un hilo y fija las riostras para que no se muevan", "Tiende los listones a la distancia que pide la teja", "Empieza a poner la teja desde abajo hacia arriba, traslapando como dice el fabricante", "Deja el alero (la vuelta del techo) parejo en todo el contorno", "Sella las penetraciones de tuberías y cierra con sus tapas"],
    listo: ["El techo no se mueve si lo empujas", "Todas las tejas están fijadas: ninguna levanta", "La línea del alero quedó derecha", "No entra agua: revisa un día de lluvia"],
    errores: ["Trabajar en el techo sin arnés", "Dejar tejas sin fijar en los bordes: se las lleva el viento", "Fijar la teja justo en la parte baja del canalete, donde filtra"],
    consejos: ["Nunca trabajes solo en el techo", "El trabajo en altura exige equipo de seguridad y una persona que vigile abajo"],
  }],

  [/closet|mueble|melamin|mdf|cocina integral|barandal|baranda/i, {
    oficio: "Carpintería de madera",
    queEs: "Fabricar e instalar muebles a la medida: closets, cocinas, muebles de baño.",
    necesitas: ["Tableros cortados según los despiece (listas de corte)", "Tornillos, bisagras, correderas, pegante y canteadora", "Taladro, atornillador, nivel, cinta métrica y escuadra", "Un carpintero para la instalación"],
    pasos: ["Toma las medidas del sitio tres veces: ancho, alto y fondo, en tres puntos distintos (paredes que no son derechas)", "Confirma la lista de corte: cada pieza con su medida", "Revisa que las piezas llegaron completas y sin golpes", "Arma los cuerpos del mueble en el piso", "Nivela y atornilla el mueble a la pared", "Instala puertas y cajones con sus bisagras y correderas", "Ajusta las bisagras para que las puertas cierren parejas", "Coloca cantos y tapas", "Limpia y aplica el acabado"],
    listo: ["Las puertas y cajones abren y cierran suaves, sin rozar", "El mueble quedó a nivel y firmemente fijado", "No se ven tornillos ni cantos sin cubrir"],
    errores: ["Medir una sola vez y en un solo punto", "No fijar el mueble a la pared: se cae", "Instalar antes de terminar pisos y pintura: se rayan y se manchan"],
    consejos: ["Deja 2 mm de aire en las medidas para que las puertas no raspen", "Revisa el sentido de la veta y del canto antes de cortar", "Entrega las llaves e instrucciones a quien va a usar el mueble"],
  }],
  [/ventana/i, {
    oficio: "Carpintería — ventanas",
    queEs: "Colocar la ventana en su hueco, derecha, fija y sin que entre agua.",
    necesitas: ["La ventana con su marco y herrajes", "Nivel, taco o silicón y espuma de poliuretano", "Taladro, destornillador y cinta métrica", "Silicón o masilla elastomérica"],
    pasos: ["Revisa que el vano (hueco) sea del tamaño de la ventana: mide el vano y la ventana", "Limpia y nivela el borde de abajo", "Coloca la ventana y cuñas para dejarla derecha con el nivel", "Atornilla al muro por los lados y arriba", "Rellena el espacio libre con espuma de poliuretano", "Sella por fuera con silicón en todo el contorno", "Instala manijas, cerraduras y limitadores de apertura si aplican", "Abre y cierra varias veces y revisa que no raspe"],
    listo: ["La ventana abre y cierra suave y queda asegurada", "No hay huecos por donde entre aire o agua", "Quedó derecha con el nivel"],
    errores: ["No dejar espacio para la espuma", "Fijar solo por arriba: la ventana se pandea", "No sellar por fuera: entra agua al muro"],
    consejos: ["Guarda la hoja de garantía y la llave", "Deja puesto el plástico protector hasta el final de la obra"],
  }],
  [/puerta/i, {
    oficio: "Carpintería — puertas",
    queEs: "Colocar la puerta en su marco: que abra y cierre suave, sin raspar el piso.",
    necesitas: ["La puerta con su marco y sus bisagras y cerradura", "Nivel, plomada, cuñas de madera, taladro y destornillador", "Tacos o tornillos para concreto", "Cinta métrica"],
    pasos: ["Revisa que el vano sea unos 2 cm más grande que el marco", "Pon el marco en el vano con cuñas y revísalo con nivel y plomada", "Atornilla el marco al muro por ambos lados", "Cuelga la hoja en las bisagras", "Revisa que no raspe el piso y que el cierre quedará parejo", "Instala la cerradura y la manija", "Abre y cierra varias veces; ajusta bisagras si raspa", "Rellena con masilla o espuma el espacio del marco"],
    listo: ["La puerta cierra sola sin empujar fuerte y no se abre sola", "No raspa el piso ni el marco", "La cerradura funciona con llave", "Quedó a plomo"],
    errores: ["Instalar el marco sin nivel: la puerta se abre o se cierra sola", "Pintar o barnizar antes de ajustar: se daña", "Tapar la holguera de la cerradura"],
    consejos: ["Las puertas se colocan al final, después de pisos y pañete", "Guarda una llave de repuesto y etiqueta las llaves por puerta"],
  }],
  [/sanitario|lavamanos|lavaplatos|lavadero|ducha|grifer|aparato/i, {
    oficio: "Instalaciones hidráulicas",
    queEs: "Colocar los aparatos sanitarios (inodoro, lavamanos, ducha, lavaplatos) y conectarlos a las tuberías.",
    necesitas: ["Los aparatos con sus repuestos (empaques, tornillos)", "Llave de fuerza o de boca, silicona, teflón", "Nivel, taladro y cinta métrica", "Un fontanero (plomero) para las conexiones"],
    pasos: ["Revisa que las tuberías ya estén probadas y los desagües en su sitio", "Instala primero los gabinetes o muebles bajo lavamanos", "Coloca el lavamanos o lavaplatos con sus tornillos y a nivel", "Conecta las llaves de salida y los sifones con teflón en las roscas", "Instala la grifería con sus empaques", "Para el inodoro: sella con anillo de cera o empaquetadura y atornilla al piso", "Instala la ducha o la ducha sanitaria y sus rejillas", "Abre el agua y revisa una por una las uniones con un papel: si se moja, hay fuga"],
    listo: ["No gotea ninguna unión, ni abajo del lavamanos ni detrás del inodoro", "El agua sale y baja bien en todos los aparatos", "Todo quedó firme y a nivel"],
    errores: ["No usar teflón ni empaques: gotean las uniones", "Apretar demasiado: quiebra la loza o el plástico", "Tapar una unión con silicona por fuera en lugar de arreglarla"],
    consejos: ["Deja la llave de paso general accesible", "Deja una llave de paso para cada aparato si el presupuesto la trae", "Deja puesto el plástico de los aparatos hasta la entrega"],
  }],
  [/tuber|tubo|desag|alcantarill|alimentaci|sif|registro|hidr|plomer|fontaner|acueduct|agua/i, {
    oficio: "Instalaciones hidráulicas",
    queEs: "Las tuberías del agua limpia y del agua usada que van escondidas en muros y pisos.",
    necesitas: ["Tubería PVC para presión (agua limpia) y PVC sanitario (desagüe); no son iguales", "Soldadura o pegante para PVC, cinta teflón", "Corta tubo, cinta métrica, nivel y hilo", "Un fontanero (plomero): este trabajo lo hace personal que sepa"],
    pasos: ["Pide que te enseñen en el plano hidráulico por dónde va cada tubo y dónde va cada punto", "Marca en muro o piso las líneas de las tuberías", "Picar (ranurar) la pared para esconder la tubería, si va empotrada", "Corta los tramos de tubería y prueba en seco antes de pegar", "Pega las uniones con el pegante o soldadura del PVC y sostén cada unión unos segundos", "Las tuberías de desagüe llevan caída (inclinación): mínimo 1 % hacia la salida, es decir 1 cm por cada metro", "Deja los tubos limpios por dentro: quita rebabas de los cortes", "Antes de tapar, PRUEBA: llena de agua la red y revisa cada unión por 30 minutos", "Tapa las puntas abiertas con cinta para que no entre escombros", "Toma fotos de la red completa antes de taparla"],
    listo: ["Las uniones no gotean en la prueba de agua", "El desagüe baja rápido, sin devolverse", "Cada punto de agua quedó donde se marcó y sobresale lo necesario del muro", "Las fotos quedaron guardadas antes de tapar"],
    errores: ["Tapar la tubería sin probar: la fuga aparece cuando ya está pañetado", "Hacer el desagüe plano o al revés: el agua se devuelve", "Usar tubería sanitaria para agua a presión", "Mezclar en la misma ranura tubería de agua y cable eléctrico"],
    consejos: ["Deja trampas o registros limpios en los codos", "Nunca se pica una columna o una viga para pasar tubería", "Pide que el ingeniero confirme los recorridos antes de picar"],
  }],
  [/tablero|break|interruptor|tomacorriente|diferencial|salida|enchufe|luminaria|l[áa]mpara/i, {
    oficio: "Instalaciones eléctricas",
    queEs: "Los elementos que se ven y se tocan de la electricidad: tablero, Interruptores, tomacorrientes y luces.",
    necesitas: ["Tablero, breakers, tomacorrientes, interruptores y lámparas según el presupuesto", "Busca y tenaza para pelar, probador o multímetro, destornilladores", "Guantes dieléctricos", "Un electricista matriculado: la instalación eléctrica la firma un profesional"],
    pasos: ["Antes de tocar nada, APAGA la corriente en el tablero y comprueba con el probador que no llega energía", "Instala el tablero en la pared, a la altura indicada", "Conecta los breakers (las palanquitas) en sus rieles, organizados por circuitos", "Pon la etiqueta de cada circuito: qué apaga cada palanquita", "Conecta los cables de cada circuito a su breaker, sin dejar cobre descubierto", "Coloca las placas de los interruptores y tomacorrientes", "Instala las lámparas", "Enciende y prueba circuito por circuito", "Prueba el diferencial con su botón de prueba: debe saltar", "Entrega el diagrama del tablero y el certificado RETIE si la obra lo exige"],
    listo: ["Cada palanquita apaga solo lo que dice su etiqueta", "El botón de prueba del diferencial apaga el circuito", "Ningún tomacorriente tiene la ranura de tierra al revés", "Los tornillos quedaron apretados: ninguno con cobre descubierto"],
    errores: ["Trabajar con la corriente prendida", "Dejar el cable de tierra por fuera", "Cambiar un breaker por uno más grande cuando salta: así empiezan los incendios", "Conectar luces y tomacorrientes de un baño al mismo circuito sin protección"],
    consejos: ["Toma una foto del interior del tablero antes de taparlo", "Usa placas y tomacorrientes con tierra y con protección para niños", "Nunca empalmes cables sin bornera o sin tapa"],
    advertencia: "La instalación eléctrica debe hacerla y firmarla un ingeniero o técnico electricista con matrícula profesional (RETIE).",
  }],
  [/cable|conduct|circuito|el[ée]ctric|canal|punto el|bombillo|prend/i, {
    oficio: "Instalaciones eléctricas",
    queEs: "Los cables y las canales (tubitos) escondidos en muros y techos que llevan la corriente a cada punto.",
    necesitas: ["Cables del calibre que diga el plano (los de tomacorriente son más gruesos que los de luces)", "Canal o conduit de PVC y cajas plásticas para cada punto", "Pegante para PVC, guía (pitón), cinta aislante y tenaza", "Un electricista matriculado"],
    pasos: ["APAGA la corriente antes de empezar y compruébalo con el probador", "Pide que te enseñen en el plano eléctrico dónde va cada tomacorriente, interruptor y luz", "Marca en el muro el sitio de cada caja y el recorrido de la canal", "Pica la pared para la canal y las cajas", "Pega las canales y cajas en la pared", "Pasa la guía por dentro de la canal y lleva los cables con ella", "Deja 20 cm de cable libre en cada caja", "En cada caja deja juntos los cables de fase, neutro y tierra", "No empalmes cables dentro de la canal: los empalmes van solo en las cajas", "Antes de tapar, prueba continuidad con el multímetro", "Toma fotos de todos los recorridos antes de tapar"],
    listo: ["Las canales quedaron derechas y pegadas al muro", "En cada caja sobresalen los tres cables con cables largos", "Los circuitos quedaron separados como dice el plano", "Las fotos quedaron guardadas antes de tapar"],
    errores: ["Usar cable más delgado para ahorrar: se calienta", "Hacer empalmes escondidos dentro de la canal", "Pasar cable eléctrico por la misma ranura de una tubería de agua", "Tapar sin probar y sin fotos"],
    consejos: ["Pinta o etiqueta los circuitos en el tablero", "Los cables de tierra van aislados y a su propia barra", "No piques columnas ni vigas para pasar canales"],
    advertencia: "La instalación eléctrica debe hacerla y firmarla un ingeniero o técnico electricista con matrícula profesional (RETIE).",
  }],


  [/escalera/i, {
    oficio: "Estructura — escalera",
    queEs: "Los escalones que comunican un piso con otro, de concreto armado.",
    necesitas: CONCRETO.necesitas,
    pasos: ["Revisa la altura entre los dos pisos y el número de escalones del plano", "Verifica que todos los escalones midan lo mismo: la misma huella (paso) y la misma contrahuella (altura)", "Arma el molde de la escalera con tabla gruesa, apuntalado", "Revisa el acero y los separadores", "Vacía de abajo hacia arriba y puntea cada escalón", "Alisa las huellas y contrahuellas con la llana", "Curado y molde puesto por lo menos 2 semanas"],
    listo: ["Todos los escalones miden exactamente lo mismo", "Los bordes quedaron derechos", "No hay huecos bajo los escalones"],
    errores: CONCRETO.errores.concat(["Un escalón más alto que los otros: ahí es donde la gente se tropieza"]),
    consejos: CONCRETO.consejos.concat(["Marca la altura de cada escalón en una regla patrón y úsala en todos"]),
  }],
  [/aseo|limpieza|entrega/i, {
    oficio: "Entrega",
    queEs: "Dejar la obra limpia, sin escombros, probada y lista para entregar.",
    necesitas: ["Escoba, palas, trapos, balde y agua", "Bolsas grandes para escombros", "Una lista de revisión (los pendientes)"],
    pasos: ["Recorre toda la obra con la lista de actividades del cronograma y marca lo que falta", "Saca todos los escombros y sobrantes", "Barre y trapea todos los pisos", "Limpia ventanas, espejos, aparatos y muebles", "Quita cintas, plásticos, gotas de pintura y etiquetas", "Prueba todo: llaves, desagües, Interruptores, tomacorrientes, puertas y ventanas", "Anota lo que falle y arréglalo antes de la entrega", "Toma fotos de todos los espacios terminados", "Entrega llaves, garantías y el manual de los aparatos"],
    listo: ["No queda ningún escombro ni material sobrante", "Todo funciona: agua, luz, desagües, puertas", "Las fotos de entrega quedaron guardadas"],
    errores: ["Entregar sin probar agua y luz", "No anotar los pendientes por escrito"],
    consejos: ["Deja un pequeño espacio de tiempo antes de la entrega para los retoques", "La limpieza final siempre toma más de lo que parece"],
  }],
];

const GENERICA: Omit<Entry, "oficio"> = {
  queEs: "Una actividad propia de este trabajo. La guía general aplica igual: preparar, hacer, revisar y dejar limpio.",
  necesitas: ["Las herramientas y materiales que diga el presupuesto para esta partida", "Alguien que sepa del oficio la primera vez"],
  pasos: ["Pide que el maestro o ingeniero te enseñe en el plano qué es esta actividad y dónde se hace", "Reúne todo lo que necesitas antes de empezar", "Haz primero una prueba en un área pequeña", "Sigue el orden: prepara la superficie, aplica, deja secar", "Al terminar, revisa con el nivel o la regla", "Deja limpio y guarda las herramientas"],
  listo: ["Quedó como la muestra o la prueba que aprobó el maestro", "No se ve ninguna parte a medio hacer"],
  errores: ["Empezar sin saber exactamente qué se espera", "No preguntar cuando hay duda", "No revisar el trabajo hasta el final: el error ya no tiene arreglo"],
  consejos: ["Si algo no está claro, pregunta antes: corregir cuesta más que preguntar", "Deja el área limpia y toma una foto al terminar: sirve para mostrar que la actividad quedó hecha"],
};

/** Materiales calculados por partida en el presupuesto, para la lista de compras. */
export function shoppingList(materiales: GuideMaterial[] | undefined, itemQty: number): GuideMaterial[] | undefined {
  if (!materiales?.length) return undefined;
  return materiales.map((m) => ({ name: m.name, qty: Math.round(m.qty * itemQty * 100) / 100, unit: m.unit }));
}

/** Texto corto de la meta: "50 m²", "12 m³", "1 unidad". */
export function goalText(qty?: number, unit?: string): string | null {
  if (!qty || !Number.isFinite(qty) || !unit) return null;
  const u = unit === "und" || unit === "unidad" ? (Math.abs(qty - 1) < 0.01 ? "unidad" : "unidades") : unit;
  return `${qty.toLocaleString("es-CO", { maximumFractionDigits: 2 })} ${u}`;
}

/**
 * Guía de una actividad. Se guía por el NOMBRE de la partida (el mismo texto
 * del presupuesto y del cronograma), la cantidad y, si llegan, los materiales
 * del APU. Siempre devuelve una guía: para un oficio que no conoce, la genérica.
 */
export function activityGuide(input: { name: string; qty?: number; unit?: string; materiales?: GuideMaterial[] }): ActivityGuide | null {
  const name = (input.name ?? "").replace(/^[^·]+·\s*/, "").trim();
  if (!name) return null;
  const hit = REGLAS.find(([re]) => re.test(name))?.[1] ?? { oficio: "Obra", ...GENERICA };
  const meta = goalText(input.qty, input.unit);
  return {
    ...hit,
    queEs: meta ? `${hit.queEs} Tu meta en esta actividad: ${meta}.` : hit.queEs,
    materiales: shoppingList(input.materiales, input.qty ?? 0),
  };
}
