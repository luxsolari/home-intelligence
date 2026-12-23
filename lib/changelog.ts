export interface ChangelogChange {
  type: "new" | "improved" | "fixed" | "removed";
  title: string;
  description: string;
}

export interface ChangelogVersion {
  version: string;
  date: string;
  title: string;
  description?: string;
  changes: ChangelogChange[];
}

export const APP_VERSION = "0.50.0";

export const APP_NAME = "Home Intelligence";

export const CHANGELOG: ChangelogVersion[] = [
  {
    version: "0.50.0",
    date: "2026-12-23",
    title: "Páginas Claras",
    changes: [
      { type: "improved", title: "Controles de paginación", description: "Las listas de movimientos, cuentas, proyecciones e inversiones ahora tienen controles arriba y abajo: primera, anterior, números de página, siguiente y última. También podés elegir cuántos elementos ver por página y la preferencia queda guardada para tu usuario." },
    ],
  },
  {
    version: "0.49.0",
    date: "2026-12-23",
    title: "Listas Ligeras",
    changes: [
      { type: "improved", title: "Movimientos por página", description: "Las proyecciones y el historial de inversiones muestran 25 movimientos por página, con filtros y búsqueda que se aplican del lado del servidor. Así las listas siguen siendo rápidas aunque haya muchos registros." },
      { type: "improved", title: "Formularios bajo demanda", description: "Los formularios para crear o editar movimientos y proyecciones se cargan solo cuando los abrís, sin demorar la carga de la página." },
    ],
  },
  {
    version: "0.48.0",
    date: "2026-12-23",
    title: "Carga Ligera",
    changes: [
      { type: "improved", title: "Resumen más rápido", description: "El resumen, los balances y los movimientos cargan bastante más rápido. Los gráficos de cotizaciones usan el historial guardado y podés elegir cuántos días conservar desde Configuración." },
      { type: "improved", title: "Detalles más ágiles", description: "Los detalles de movimientos y las correcciones de inversiones se cargan solo cuando los abrís, sin demorar la página." },
    ],
  },
  {
    version: "0.47.1",
    date: "2026-12-04",
    title: "Cambios a la Vista",
    changes: [
      { type: "improved", title: "Auditoría más clara", description: "La lista de cambios distingue mejor la acción, el recurso, la persona y la fecha. En el detalle, las etiquetas y las flechas ayudan a comparar el antes y el después." },
    ],
  },
  {
    version: "0.47.0",
    date: "2026-12-04",
    title: "Cuentas en Claro",
    changes: [
      { type: "new", title: "Estados por cuenta", description: "Podés descargar los movimientos de cada cuenta en CSV o PDF para un período elegido o el mes, trimestre o año anterior. Los saldos que no se pueden verificar figuran como no disponibles." },
      { type: "improved", title: "Limpieza de datos", description: "Desde Administración podés elegir qué datos borrar y consultar el impacto antes de confirmar. Si borrás solo transacciones, se conservan los saldos iniciales de las cuentas." },
    ],
  },
  {
    version: "0.46.2",
    date: "2026-12-04",
    title: "Referencias Claras",
    changes: [
      { type: "improved", title: "Detalle de auditoría", description: "Los identificadores de cuentas, categorías, posiciones, suscripciones y usuarios muestran el nombre actual al lado cuando está disponible. El identificador permanece visible aunque el registro ya no exista." },
    ],
  },
  {
    version: "0.46.1",
    date: "2026-12-03",
    title: "Historial en Orden",
    changes: [
      { type: "improved", title: "Disponibilidad del historial", description: "La auditoría conserva los cambios durante 24 meses y te avisa si el registro estuvo pausado." },
    ],
  },
  {
    version: "0.46.0",
    date: "2026-12-03",
    title: "Rastro de cambios",
    changes: [
      { type: "new", title: "Auditoría del hogar", description: "Una vez activada, podés consultar quién hizo un cambio, cuándo lo hizo y qué registros se modificaron desde Administración → Auditoría." },
    ],
  },
  {
    version: "0.45.0",
    date: "2026-12-03",
    title: "Administración con respaldo",
    changes: [
      { type: "improved", title: "Invitaciones y limpieza", description: "Al regenerar una invitación del hogar, el código anterior se revoca junto con el guardado del nuevo. Si la limpieza de datos no termina, vas a ver en qué etapa quedó." },
      { type: "improved", title: "Operaciones sin confirmar", description: "Si el servicio de acceso no confirma un bloqueo de inicio de sesión o un restablecimiento de contraseña, vas a ver el estado de la operación." },
    ],
  },
  {
    version: "0.44.0",
    date: "2026-12-03",
    title: "Cambios con contexto",
    changes: [
      { type: "improved", title: "Resolución de solicitudes", description: "En el hogar, la aprobación y el cambio se guardan juntos. Si el registro cambió desde que se hizo el pedido, hay que rechazarlo y cargar uno nuevo." },
    ],
  },
  {
    version: "0.43.1",
    date: "2026-12-03",
    title: "Parche a Tiempo",
    changes: [
      { type: "fixed", title: "Actualización de seguridad", description: "Actualizamos componentes internos para corregir problemas de seguridad." },
    ],
  },
  {
    version: "0.43.0",
    date: "2026-12-03",
    title: "Base de Auditoría",
    changes: [
      { type: "new", title: "Preparación de Auditoría", description: "Preparamos el registro de cambios del hogar. La auditoría todavía no está activa ni aparece en Administración." },
    ],
  },
  {
    version: "0.42.4",
    date: "2026-11-13",
    title: "Bautismo de Parches",
    changes: [
      { type: "fixed", title: "Nombres de los parches", description: "Las últimas tres correcciones de diseño ya tienen nombre propio: Columna Firme, Entre Renglones y A la Medida." },
    ],
  },
  {
    version: "0.42.3",
    date: "2026-11-13",
    title: "A la Medida",
    changes: [
      { type: "fixed", title: "Dólar en Vivo", description: "Las cotizaciones se ajustan al ancho de la tarjeta. Si hay espacio, también se muestran las variaciones y el gráfico." },
      { type: "fixed", title: "Tarjetas de suscripciones", description: "Las etiquetas largas pasan al renglón siguiente dentro de la tarjeta." },
    ],
  },
  {
    version: "0.42.2",
    date: "2026-11-13",
    title: "Entre Renglones",
    changes: [
      { type: "fixed", title: "Descripciones y etiquetas", description: "Si falta espacio, el texto y las etiquetas como Auto-generada pasan al renglón siguiente dentro de la descripción, sin tapar la categoría." },
    ],
  },
  {
    version: "0.42.1",
    date: "2026-11-13",
    title: "Columna Firme",
    changes: [
      { type: "fixed", title: "Primera columna de Balances", description: "Cuando te desplazás hacia los costados, los importes ya no se superponen con los títulos ni con las etiquetas de los totales." },
    ],
  },
  {
    version: "0.42.0",
    date: "2026-11-08",
    title: "Entendé por qué un saldo es parcial",
    description: "Ahora podés consultar los motivos de los saldos y períodos parciales y encontrar dónde revisarlos.",
    changes: [
      { type: "new", title: "Motivos para revisar", description: "En el resumen, abrí Ver motivos para consultar la información incompleta del saldo o período y la moneda elegidos: ARS, USD oficial o USD cripto. Cuando están disponibles, los enlaces te llevan a la cuenta o al movimiento exacto." },
      { type: "improved", title: "Movimientos señalados", description: "Las transacciones indican si están relacionadas con un saldo o período parcial, para ayudarte a revisar la información que falta." },
      { type: "improved", title: "Privacidad y contexto", description: "En Mis datos, los motivos respetan tu alcance: no muestran la identidad ni la descripción de movimientos registrados por otra persona. El detalle se consulta por separado y puede haber cambiado; actualizá el resumen para comparar." },
    ],
  },
  {
    version: "0.41.2",
    date: "2026-11-08",
    title: "Saldos y valuaciones con más contexto",
    description: "Mejoramos las conversiones de referencia y señalamos cuándo falta información en los balances.",
    changes: [
      { type: "fixed", title: "Saldos de referencia", description: "Para convertir un saldo de referencia usamos la cotización registrada de esa fecha o la anterior más reciente. Si no hay una cotización necesaria, el saldo sigue figurando como parcial." },
      { type: "fixed", title: "Transferencias de Activos", description: "Las transferencias cuyo origen en Activos está identificado muestran la etiqueta Auto-generada. Sus equivalentes son informativos y no modifican los movimientos de efectivo registrados." },
      { type: "fixed", title: "Valuaciones faltantes", description: "Cuando falta una valuación, la transacción la muestra como no disponible y los importes afectados del resumen y los balances mensuales y anuales pueden quedar parciales." },
    ],
  },
  {
    version: "0.41.1",
    date: "2026-11-07",
    title: "Saldos y operaciones más claros",
    description: "Ajustamos los cálculos y mostramos cuándo falta información para completar un saldo o una valuación.",
    changes: [
      { type: "fixed", title: "Saldos de referencia", description: "El saldo de referencia se aplica desde el comienzo de la fecha elegida. Si falta información, vas a ver un saldo parcial." },
      { type: "fixed", title: "Movimientos sin fecha", description: "Los movimientos sin fecha siguen visibles para que puedas revisarlos y corregirlos." },
      { type: "fixed", title: "Valuaciones incompletas", description: "Cuando faltan cotizaciones para una inversión dual, el valor se muestra como no disponible y los totales pueden quedar parciales." },
      { type: "fixed", title: "Guardados por confirmar", description: "Si no se confirma una operación de inversión, conservamos los datos enviados. Verificar puede volver a registrar la operación; si se confirma la cancelación, se impide el registro si todavía no se guardó." },
    ],
  },
  {
    version: "0.41.0",
    date: "2026-11-06",
    title: "Saldos que respetan tu historia",
    description: "Corregimos los saldos y sumamos páginas para recorrer los movimientos sin perder registros.",
    changes: [
      { type: "fixed", title: "Saldos de días anteriores", description: "Las transferencias nuevas ya no cambian el saldo de los días anteriores por dejar movimientos fuera del cálculo." },
      { type: "improved", title: "Tus cuentas en Mis datos", description: "Los saldos incluyen todos los movimientos de tus cuentas, aunque los haya registrado otra persona. La lista de transacciones sigue mostrando las que registraste vos." },
      { type: "fixed", title: "Pagos de tarjetas", description: "Cuando otra persona paga tu tarjeta, el saldo se actualiza sin contar ese pago como un gasto tuyo." },
      { type: "new", title: "Movimientos por páginas", description: "Recorré los movimientos de transacciones y cuentas por páginas. La selección se limpia al cambiar de página o de vista." },
      { type: "fixed", title: "Cuentas fuera del balance", description: "Los movimientos hacia o desde el exterior de una cuenta excluida ya no alteran el balance general." },
    ],
  },
  {
    version: "0.40.0",
    date: "2026-11-05",
    title: "Tenencias claras, sin inventar costos",
    description: "Simplificamos el registro de activos y las operaciones de las carteras, con valores y costos que muestran lo que realmente se conoce.",
    changes: [
      { type: "new", title: "Activos que ya tenías", description: "Registrá las unidades aunque no sepas cuánto pagaste. Podés dejar el costo como desconocido y completarlo más adelante, sin inventar una ganancia o pérdida." },
      { type: "improved", title: "Compras más fáciles de cargar", description: "Ingresá la cantidad y revisá Cuánto pagaste, calculado con la cotización disponible. Podés ajustarlo al importe real de la compra." },
      { type: "fixed", title: "Precios que faltan", description: "Un activo sin cotización ya no aparece como si valiera cero. Los totales indican cuándo son parciales y el historial distingue los valores que todavía no se conocen." },
      { type: "improved", title: "Operaciones ordenadas", description: "Los pagos, ingresos y movimientos de efectivo se agrupan en un menú. La administración de la cartera queda separada, sin desplazar el resumen al abrir los controles." },
    ],
  },
  {
    version: "0.39.0",
    date: "2026-11-04",
    title: "Activos más simples y operaciones completas",
    description:
      "Mejoramos los cálculos, los saldos y el seguimiento de tus inversiones, con comisiones, cashback y guardados sin duplicados.",
    changes: [
      {
        type: "new",
        title: "Comisiones y cashback",
        description:
          "Sumá las comisiones de cada operación, incluso en retiros y transferencias, y el cashback ya acreditado. Podés indicar cargos bonificados o sin costo.",
      },
      {
        type: "improved",
        title: "Importes y cantidades conectados",
        description:
          "Ingresá el monto o las unidades y revisá el cálculo con la cotización guardada. Para operaciones pasadas podés cargar los valores reales.",
      },
      {
        type: "improved",
        title: "Saldos antes de confirmar",
        description:
          "Revisá cómo cambian el efectivo, las unidades y el costo registrado antes de guardar cada operación.",
      },
      {
        type: "improved",
        title: "Historial con contexto",
        description:
          "Buscá y filtrá movimientos, consultá sus cargos y corregí una operación completa junto con sus movimientos vinculados.",
      },
      {
        type: "fixed",
        title: "Seguimiento de criptomonedas",
        description:
          "Las criptos que agregás desde los formularios quedan guardadas. Una configuración abierta no sobrescribe cambios posteriores.",
      },
      {
        type: "fixed",
        title: "Guardados sin duplicados",
        description:
          "Si se pierde la confirmación, podés verificar o cancelar el guardado pendiente desde la misma pestaña. Reintentar conserva los valores enviados y evita registrar la operación otra vez.",
      },
      {
        type: "fixed",
        title: "Tenencias y costos consistentes",
        description:
          "Los guardados simultáneos respetan los saldos disponibles. Al eliminar compras o gastos con comisiones o cashback, revisás las cantidades y los costos finales de toda la operación.",
      },
    ],
  },
  {
    version: "0.38.2",
    date: "2026-10-24",
    title: "Permisos y Exportaciones Más Seguros",
    description:
      "Reforzamos los permisos de edición, el bloqueo de perfiles desactivados y la seguridad de las exportaciones.",
    changes: [
      {
        type: "fixed",
        title: "Permisos consistentes",
        description:
          "Las ediciones respetan los permisos asignados y los perfiles desactivados dejan de acceder a los datos, incluso con una sesión abierta.",
      },
      {
        type: "fixed",
        title: "Exportaciones de cuentas",
        description:
          "Los saldos iniciales se exportan en su moneda de origen y los textos se protegen contra fórmulas inesperadas al abrir una planilla.",
      },
      {
        type: "improved",
        title: "Sincronización controlada",
        description:
          "Solo los administradores pueden sincronizar cotizaciones; las ejecuciones simultáneas se bloquean para evitar cambios repetidos.",
      },
    ],
  },
  {
    version: "0.38.1",
    date: "2026-10-01",
    title: "Contraseñas Más Largas",
    description:
      "Las contraseñas nuevas necesitan al menos 12 caracteres y las páginas se niegan a mostrarse dentro de otros sitios.",
    changes: [
      {
        type: "improved",
        title: "Contraseñas de 12 caracteres",
        description:
          "El registro por invitación, la configuración inicial y el cambio de contraseña piden un mínimo de 12 caracteres. Las contraseñas actuales siguen funcionando hasta que se cambien.",
      },
      {
        type: "improved",
        title: "Páginas protegidas contra el encuadre",
        description:
          "La aplicación envía cabeceras que impiden que otro sitio la muestre dentro de un marco y restringen formularios y plugins.",
      },
    ],
  },
  {
    version: "0.38.0",
    date: "2026-10-01",
    title: "Accesos Más Firmes",
    description:
      "La aplicación refuerza quién puede crear cuentas, cambiar roles y aprobar ediciones, y se actualiza a una versión más reciente de su plataforma.",
    changes: [
      {
        type: "fixed",
        title: "Roles protegidos",
        description:
          "Ninguna persona puede cambiarse el rol ni su estado desde su propia sesión; solo lo hace el servidor.",
      },
      {
        type: "fixed",
        title: "Cuentas solo por invitación",
        description:
          "La base de datos solo crea perfiles para cuentas que genera la propia aplicación a partir de una invitación o de la configuración inicial.",
      },
      {
        type: "fixed",
        title: "Solicitudes de edición acotadas",
        description:
          "Al aprobar una solicitud solo se aplican los campos que la pantalla de revisión permite editar.",
      },
      {
        type: "improved",
        title: "Plataforma actualizada",
        description:
          "Next.js pasa a la versión 16.3.8, que incluye las correcciones de seguridad publicadas hasta hoy.",
      },
    ],
  },
  {
    version: "0.37.2",
    date: "2026-09-27",
    title: "Desplazamiento Integrado",
    description:
      "Las barras de desplazamiento ahora acompañan el tema claro u oscuro de la aplicación.",
    changes: [
      {
        type: "fixed",
        title: "Barras acordes al tema",
        description:
          "El desplazamiento de la página, el menú lateral y los paneles usa los colores del tema y mantiene una señal visible al pasar el cursor.",
      },
    ],
  },
  {
    version: "0.37.1",
    date: "2026-09-27",
    title: "Base Más Clara",
    description:
      "La aplicación simplifica su estructura y elimina estados duplicados sin cambiar los importes registrados.",
    changes: [
      {
        type: "fixed",
        title: "Sincronización protegida",
        description:
          "La actualización de cotizaciones requiere una sesión válida antes de consultar o guardar precios.",
      },
      {
        type: "improved",
        title: "Permisos de la demo más claros",
        description:
          "La demo indica qué puede hacer la cuenta de integrante y cuál es de sólo lectura.",
      },
      {
        type: "new",
        title: "Suscripciones semanales",
        description:
          "El período semanal aparece entre las opciones de suscripción y usa el cálculo de vencimientos y costos existente.",
      },
      {
        type: "removed",
        title: "Accesos y controles antiguos",
        description:
          "Los balances se abren desde /balances. Se retiró el control de registros huérfanos, que no tenía datos asociados en el hogar ni en la demo.",
      },
    ],
  },
  {
    version: "0.37.0",
    date: "2026-09-26",
    title: "Correcciones en Carteras",
    description:
      "El historial de cada cartera ahora permite corregir o eliminar sus operaciones.",
    changes: [
      {
        type: "new",
        title: "Editar y eliminar operaciones desde el historial",
        description:
          "Podés abrir las acciones de una fila para corregir movimientos de efectivo, compras, ventas, transferencias, swaps, movimientos entre carteras, revaluaciones e inversiones duales. Las transferencias comunes conservan su formulario habitual.",
      },
      {
        type: "improved",
        title: "Revisar las posiciones vinculadas antes de corregir",
        description:
          "Cuando una operación cambia una posición, el formulario pide confirmar su cantidad, costo y valor actuales corregidos. Si hay operaciones posteriores vinculadas, también se revisan y corrigen en el mismo guardado. Para eliminar un ciclo dual ya liquidado, se elimina primero el ciclo posterior. Las solicitudes de integrantes pasan por aprobación.",
      },
    ],
  },
  {
    version: "0.36.1",
    date: "2026-09-26",
    title: "Cifras Confiables",
    description:
      "El resumen evita mostrar importes engañosos si una cotización o un saldo no se pudo cargar.",
    changes: [
      {
        type: "fixed",
        title: "El patrimonio espera una cotización válida",
        description:
          "La sesión se actualiza antes de cargar los datos. Si una lectura necesaria falla, el resumen muestra un aviso para reintentar en lugar de calcular el patrimonio con una cotización de $1 o con saldos incompletos.",
      },
    ],
  },
  {
    version: "0.36.0",
    date: "2026-09-26",
    title: "Saldo a la Vista",
    description:
      "Al elegir una cuenta para registrar dinero, ahora ves cuánto tiene sin salir del formulario.",
    changes: [
      {
        type: "improved",
        title: "El saldo acompaña a la cuenta elegida",
        description:
          "Transacciones, proyecciones y operaciones de cartera muestran el saldo registrado de la cuenta o el efectivo de la cartera en la moneda correspondiente. La cifra cambia con la selección y se oculta con el modo privacidad.",
      },
      {
        type: "fixed",
        title: "Editar una cartera conserva el efectivo inicial",
        description:
          "El formulario de edición cargaba el efectivo actual en los campos de efectivo inicial. Ahora muestra ambos por separado y carga en los campos el importe con el que empezó la cartera, para no sumar otra vez movimientos posteriores al guardar.",
      },
      {
        type: "fixed",
        title: "El formulario de transacciones cabe en el teléfono",
        description:
          "Tipo y categoría se acomodan uno debajo del otro en pantallas angostas, sin desplazar el formulario hacia los costados.",
      },
    ],
  },
  {
    version: "0.35.1",
    date: "2026-09-24",
    title: "Permiso Propio",
    description:
      "Los permisos individuales para eliminar carteras y activos ahora se respetan también en el módulo Activos.",
    changes: [
      {
        type: "fixed",
        title: "Las excepciones para eliminar registros propios se respetan en Activos",
        description:
          "Cuando el administrador permite a un integrante eliminar sus propias posiciones, carteras o inversiones duales cerradas, puede hacerlo directamente. Si la regla exige aprobación o bloquea la eliminación, esa decisión se mantiene.",
      },
    ],
  },
  {
    version: "0.35.0",
    date: "2026-09-24",
    title: "Señal de Vida",
    description:
      "La aplicación ahora muestra cuándo está trabajando para que una espera no se confunda con una pantalla trabada.",
    changes: [
      {
        type: "improved",
        title: "Los botones muestran que la aplicación sigue trabajando",
        description:
          "Después de pulsar un botón aparece un indicador giratorio y se bloquean las pulsaciones repetidas. En las operaciones que tardan, el indicador permanece hasta que terminan.",
      },
    ],
  },
  {
    version: "0.34.0",
    date: "2026-09-23",
    title: "Quién y Cuándo",
    description:
      "Dos cosas que la aplicación venía registrando mal sin avisar: la fecha de lo que pasa cerca de la medianoche, y a quién pertenecen los registros de alguien que se fue del hogar.",
    changes: [
      {
        type: "fixed",
        title: "Las fechas se calculan en la zona horaria del hogar, no en la del servidor",
        description:
          "Entre las 21:00 y la medianoche en Argentina, el servidor ya consideraba que era mañana. Cualquier cotización, precio o cierre diario registrado en esa franja quedaba con la fecha del día siguiente. Lo mismo pasaba, con menos frecuencia y más ruido, con el año y el mes: en las últimas tres horas de cada mes el servidor ya estaba en el siguiente. Ahora todo eso se resuelve con la zona horaria configurada del hogar.",
      },
      {
        type: "fixed",
        title: "Los días que faltan para un vencimiento podían estar corridos por uno",
        description:
          "El cálculo restaba dos medianoches locales, y de una medianoche a otra no siempre hay 24 horas: cuando hay cambio de horario de verano en el medio, hay 23 o 25. En una zona que lo usa, un vencimiento a tres días podía informarse como dos.",
      },
      {
        type: "new",
        title: "La zona horaria se puede cambiar después de la configuración inicial",
        description:
          "Está en Administración → Sistema → General, al lado del nombre del hogar. Antes sólo se elegía en el primer arranque y no había forma de corregirla, que es peor de lo que suena: esa configuración decide la fecha de cada cotización, precio y cierre diario. Cambiarla no vuelve a fechar lo ya registrado, y el cartel de confirmación lo aclara.",
      },
      {
        type: "improved",
        title: "Dar de baja a un integrante ya no borra de quién eran sus registros",
        description:
          "Antes, al eliminar a alguien, todas sus transacciones, suscripciones y activos pasaban a un perfil único llamado \"Usuario Eliminado\" — todos los que se habían ido terminaban siendo la misma persona, y la atribución original se perdía para siempre. Ahora se le revoca el acceso y se borran sus datos personales, pero sus registros siguen siendo suyos, bajo un identificador anónimo. Los totales y el historial quedan correctos.",
      },
      {
        type: "improved",
        title: "El aviso de baja dice qué es lo que no se puede deshacer",
        description:
          "Dar de baja a un integrante es permanente en dos sentidos, y el cartel ahora dice los dos: no se puede reactivar la cuenta, y su dirección de email queda ocupada para siempre. Si esa persona vuelve, hay que invitarla con otra dirección y entra como un integrante nuevo.",
      },
      {
        type: "improved",
        title: "Borrar una transacción ya no usa una llave que saltea los permisos",
        description:
          "Editar o borrar un registro propio ahora pasa por los permisos de la base de datos como corresponde, en lugar de saltearlos con una credencial de administrador. Borrar una transacción los salteaba siempre, incluso siendo administrador. El comportamiento visible es el mismo; lo que cambia es que ya no hay una llave con acceso total en el camino.",
      },
      {
        type: "improved",
        title: "La demo pública ahora se puede probar, no sólo mirar",
        description:
          "Publica dos cuentas en lugar de una sola de lectura: una de integrante, que puede crear, editar y borrar sus propios registros y ver el flujo de aprobación, y una de espectador. Todo lo que hace una visita se restaura solo cada hora, así que la demo vuelve siempre al mismo punto de partida.",
      },
    ],
  },
  {
    version: "0.33.0",
    date: "2026-09-21",
    title: "Una Sola Cara",
    description:
      "La aplicación tenía dos logos distintos: el monograma HI adentro, y un dibujo de una casa en la pestaña del navegador. Ahora es el mismo en todas partes.",
    changes: [
      {
        type: "fixed",
        title: "El ícono de la pestaña es el logo de la aplicación",
        description:
          "Hasta ahora, la pestaña del navegador, el favorito y el ícono en la pantalla del teléfono mostraban un dibujo de una casa que no aparecía en ningún otro lado, en un rojo que tampoco es el de la aplicación. Ahora muestran el mismo monograma HI que ves en el panel lateral. Si lo tenías guardado como favorito, el ícono viejo puede tardar en actualizarse hasta que el navegador lo vuelva a pedir.",
      },
    ],
  },
  {
    version: "0.32.0",
    date: "2026-09-21",
    title: "Limpieza de Primavera",
    description:
      "Una limpieza a fondo del proyecto, el primer día de la primavera. Para el hogar no cambia prácticamente nada: se sacó una sección de administración que sólo servía para desarrollar, y todo lo demás pasó por debajo.",
    changes: [
      {
        type: "removed",
        title: "La sección Diseño salió de Administración",
        description:
          "Era una muestra de colores, tipografías y componentes que servía mientras se hacía el rediseño. Se quedó en la aplicación después de terminarlo, donde no le servía a nadie que use la casa. Ahora vive en la documentación del proyecto, que es donde se consulta.",
      },
      {
        type: "improved",
        title: "El proyecto pesa bastante menos",
        description:
          "Se sacaron archivos que ya no usaba nadie, veintidós librerías que nadie importaba y documentación que explicaba cómo hacer las cosas de una manera que el proyecto ya no usa. Nada de esto se ve desde adentro de la aplicación, pero hace que arreglarla y ampliarla sea más rápido.",
      },
    ],
  },
  {
    version: "0.31.1",
    date: "2026-09-21",
    title: "Dónde Estás Parado",
    description:
      "La aplicación dice con más claridad en qué instancia estás: la de casa, una de prueba o la demo pública. Los datos y las funciones son los mismos.",
    changes: [
      {
        type: "improved",
        title: "El pie de la barra lateral dice qué versión y qué instancia",
        description:
          "El nombre del hogar tiene ahora su propia línea, y debajo van la versión y el entorno como dos etiquetas. Antes el entorno estaba arriba, apretado contra el logo, donde no entraba ninguna palabra larga. El color avisa: rojo en Preview y en Demo, oscuro en Live, y gris apagado en Local, que es el único donde no hay nada en juego.",
      },
    ],
  },
  {
    version: "0.31.0",
    date: "2026-09-21",
    title: "Puertas Afuera",
    description:
      "El código del proyecto pasa a ser público y gana una demo que cualquiera puede recorrer. Dentro de casa no cambia nada: es la misma aplicación, con los mismos datos.",
    changes: [
      {
        type: "new",
        title: "Una demo pública, con un hogar que no existe",
        description:
          "Hay una demo abierta con trece meses de un hogar inventado: sueldos, aguinaldos, gastos fijos, una cartera de inversión y sus proyecciones. Entra cualquiera con una cuenta de sólo lectura, así que se puede recorrer todo y no se puede tocar nada. Se reinicia sola cada hora y vive en su propio proyecto, separada de esta instancia.",
      },
      {
        type: "improved",
        title: "La demo se anuncia desde la primera pantalla",
        description:
          "Antes el cartel de demo aparecía recién después de entrar, así que la pantalla de login no decía nada y tampoco daba la cuenta con la que se entra. Ahora hay una banda roja en todas las pantallas de acceso, el login muestra la cuenta y la clave, y el sidebar dice DEMO donde una instancia normal dice en qué entorno corre.",
      },
      {
        type: "improved",
        title: "La documentación dice lo que la aplicación hace",
        description:
          "El alta por invitación y la configuración inicial habían llegado en la versión anterior sin que la documentación se enterara: describía un registro abierto, confirmación por email y una recuperación de contraseña que no existen. Ahora coincide con el comportamiento real.",
      },
    ],
  },
  {
    version: "0.30.0",
    date: "2026-09-20",
    title: "Puertas Adentro",
    description:
      "Las cuentas nuevas pasan a ser por invitación, y el primer arranque tiene su propia configuración guiada.",
    changes: [
      {
        type: "new",
        title: "Configuración inicial guiada",
        description:
          "La primera vez que se abre la aplicación, en vez de un formulario de registro suelto hay un recorrido: se crea la cuenta administradora, se le pone nombre al hogar, se elige la zona horaria y se cargan las primeras cuentas. Si se interrumpe a la mitad, se retoma donde quedó.",
      },
      {
        type: "improved",
        title: "Las invitaciones separan lo pendiente de lo ya resuelto",
        description:
          "La lista pasa a tener dos solapas: «Pendientes», que es lo único sobre lo que hay que decidir algo, e «Historial», donde quedan las usadas, las revocadas y las vencidas. Las invitaciones ya no se borran: el historial es justamente el registro de quién invitó a quién.",
      },
      {
        type: "new",
        title: "El nombre del hogar se puede cambiar",
        description:
          "Administración → Sistema suma el nombre del hogar, que hasta ahora sólo se podía elegir durante la configuración inicial y después quedaba fijo para siempre.",
      },
      {
        type: "new",
        title: "Un administrador puede restablecer contraseñas",
        description:
          "Como la aplicación no manda mails, no hay link de «olvidé mi contraseña». En su lugar, desde Administración → Usuarios un administrador genera una contraseña nueva para cualquier integrante y se la pasa en mano. Se muestra una sola vez, y conviene cambiarla por una propia desde Perfil apenas se entra.",
      },
      {
        type: "improved",
        title: "Las pantallas de acceso hablan el mismo idioma",
        description:
          "Crear cuenta, la configuración inicial y la pantalla de error pasan al mismo lenguaje visual que el resto de la aplicación: la marca en lugar de íconos genéricos dentro de círculos, tipografía monoespaciada en versales para los rótulos, y bordes rectos como en todo el sistema.",
      },
      {
        type: "improved",
        title: "Registrarse ya no pasa por el mail",
        description:
          "Al canjear una invitación la cuenta queda creada y con la sesión iniciada en el momento: no hay mail de confirmación ni link que clickear. La invitación ya es la prueba, y ahora va siempre atada a una dirección que elige quien invita.",
      },
      {
        type: "improved",
        title: "El hogar dice su nombre",
        description:
          "El pie de la barra lateral pasa a mostrar el nombre del hogar en lugar de repetir «Home Intelligence», que ya está arriba en el logo. Si todavía no hay nombre cargado, sigue mostrando el de la aplicación.",
      },
      {
        type: "new",
        title: "Las invitaciones se ven y se pueden regenerar",
        description:
          "Administración → Usuarios lista las invitaciones con su estado —pendiente, vencida, usada o revocada—, a quién están atadas y cuándo vencen. Una pendiente se puede revocar, y una pendiente o vencida se puede regenerar: como del código sólo guardamos un hash, regenerar revoca la vieja y emite una nueva con el mismo rol, el mismo email y la misma duración.",
      },
      {
        type: "new",
        title: "Registro por invitación",
        description:
          "Para crear una cuenta ahora hace falta un código de un solo uso que genera un administrador. El código se puede atar a una dirección de email, vence a los días que se elija y se puede revocar. El rol viaja en la invitación: quien se registra ya no lo elige.",
      },
      {
        type: "fixed",
        title: "Las invitaciones ahora invitan de verdad",
        description:
          "El «link de invitación» anterior no daba ningún acceso: era la dirección del formulario de registro con el rol preseleccionado, y cualquiera podía entrar sin él y elegirse el rol, que por defecto era el de miembro.",
      },
      {
        type: "fixed",
        title: "Los espectadores ya no pueden subir imágenes",
        description:
          "Las fotos de perfil se validaban contra el rol de la sesión y no contra el del integrante, así que una cuenta de sólo lectura podía subir archivos a un depósito de acceso público.",
      },
    ],
  },
  {
    version: "0.29.0",
    date: "2026-09-15",
    title: "Una Sola Voz Visual",
    description:
      "Home Intelligence adopta Tri-Swiss como sistema visual integral en toda la experiencia.",
    changes: [
      {
        type: "new",
        title: "Próximos hitos en el resumen",
        description:
          "El resumen deja de mostrar sólo el recordatorio de Veraz y suma una lista de lo que se viene, ordenada por fecha: renovaciones de suscripciones, movimientos programados, liquidaciones de inversiones duales y el chequeo de Veraz, cada uno con su importe.",
      },
      {
        type: "new",
        title: "Proyección ajustable por persona",
        description:
          "Las fichas de «Proyección de cierre» pasan a ser controles: tocarlas cambia el modelo o incluye y excluye transferencias y gastos programados, y la proyección se recalcula. La preferencia es de cada integrante; la configuración del hogar sigue fijando el valor de partida.",
      },
      {
        type: "improved",
        title: "Tarjetas del resumen más legibles",
        description:
          "«Saldo actual» pone en primer plano el cierre del mes anterior y los saldos en dólares, que antes eran renglones diminutos, y deja de repetir el resultado del mes que la tarjeta de al lado ya muestra. «Neto del mes» —antes «Balance del mes», que sugería un saldo acumulado en lugar del resultado del período— dice cuánto más o menos es respecto del mes anterior.",
      },
      {
        type: "improved",
        title: "El color deja de cargar significados solo",
        description:
          "Las etiquetas de tipo de cuenta y de activo pierden sus colores, porque su texto ya dice qué son, y los estados pasan a una escala única donde sólo lo destructivo va en rojo y una advertencia se distingue por su trazo. Los gráficos se dibujan en tinta, con el turquesa reservado a una segunda serie real.",
      },
      {
        type: "fixed",
        title: "Acciones con ícono accesibles",
        description:
          "Los botones que sólo muestran un ícono ahora se anuncian con nombre en los lectores de pantalla. El caso más grave era el de eliminar a un integrante, que se anunciaba como un botón sin nombre.",
      },
      {
        type: "new",
        title: "Saldo del día en el listado",
        description:
          "El listado de transacciones se agrupa por día y cada día encabeza con su saldo de cierre. El saldo corresponde a las cuentas que estén filtradas en la vista, con cada moneda por separado, y es el saldo real de la cuenta: no cambia aunque se filtre por categoría o tipo.",
      },
      {
        type: "new",
        title: "Búsqueda de transacciones",
        description:
          "La pantalla de transacciones suma una búsqueda libre que encuentra registros por descripción, notas, categoría, cuenta o persona, y combina varios términos a la vez. Los filtros de detalle pasan a un panel desplegable y el recorte activo queda resumido con etiquetas que se pueden quitar de a una.",
      },
      {
        type: "improved",
        title: "Una base visual coherente",
        description:
          "La paleta, la tipografía y la jerarquía visual comienzan su migración a una misma gramática Tri-Swiss, con tinta, crema, rojo suizo, un turquesa decorativo gobernado, bordes oscuros más descansados y cifras financieras en Space Mono.",
      },
    ],
  },
  {
    version: "0.28.0",
    date: "2026-09-15",
    title: "Una Entrada Propia",
    description:
      "La pantalla de ingreso presenta la identidad de Home Intelligence con más claridad.",
    changes: [
      {
        type: "improved",
        title: "La ilustración de fondo se distingue mejor",
        description:
          "Ajustamos la intensidad de la imagen y sus velos para revelar un poco más de detalle en los modos claro y oscuro, manteniendo la lectura de tarjetas y formularios.",
      },
      {
        type: "new",
        title: "Una portada para iniciar sesión",
        description:
          "El acceso ahora reúne una marca propia inspirada en una grilla contable, un título editorial, la versión actual, un selector compacto L/D/S para el tema claro, oscuro o del sistema y el formulario en una composición adaptable. En pantallas grandes se ordenan lado a lado; en pantallas pequeñas, uno sobre otro.",
      },
    ],
  },
  {
    version: "0.27.0",
    date: "2026-09-15",
    title: "Buenos Aires de Fondo",
    description:
      "El sitio suma una presencia editorial propia sin competir con los datos financieros.",
    changes: [
      {
        type: "new",
        title: "Un fondo editorial acompaña toda la experiencia",
        description:
          "La pantalla de ingreso y el resto del sitio incorporan una ilustración de Buenos Aires inspirada en el sistema visual de Lux Solari. La composición se adapta al modo claro u oscuro y permanece atenuada detrás de las superficies para mantener la información como protagonista.",
      },
    ],
  },
  {
    version: "0.26.3",
    date: "2026-09-07",
    title: "Cimientos",
    changes: [
      {
        type: "fixed",
        title: "El usuario de sistema ya no rompe la administración de usuarios",
        description:
          "El perfil interno \"Usuario Eliminado\" — el que queda como autor de los registros de alguien dado de baja — se creaba con varios campos internos vacíos que el servicio de autenticación no sabía interpretar, y cualquier pantalla que listara usuarios podía fallar por eso. Queda corregido en todos los entornos.",
      },
    ],
  },
  {
    version: "0.26.2",
    date: "2026-09-07",
    title: "Cuentas Claras",
    changes: [
      {
        type: "fixed",
        title: "Las inversiones duales Buy Low mostraban valores disparatados",
        description:
          "Un contrato Buy Low bloquea la moneda estable (por ejemplo USDT) y su strike es el precio de la contraparte que comprarías, no el del activo bloqueado. La valuación los mezclaba y terminaba valuando cada USDT al precio del strike: 10.689 USDT contra un strike de 78.500 figuraban como US$839.086.500, con una P&L de varios millones por ciento. Ahora el principal bloqueado vale lo suyo y se ajusta por cuánto falta para que el contrato se ejecute. Los contratos Sell High nunca estuvieron afectados.",
      },
    ],
  },
  {
    version: "0.26.1",
    date: "2026-09-07",
    title: "El Portero",
    changes: [
      {
        type: "fixed",
        title: "La administración de usuarios sale al login sin dejar errores",
        description:
          "Al abrir la administración de usuarios sin sesión iniciada, la pantalla ya redirigía al login, pero por dentro dejaba un error registrado en cada intento. Ahora la redirección es la única salida posible y no queda ruido en los registros del servidor.",
      },
    ],
  },
  {
    version: "0.26.0",
    date: "2026-08-15",
    title: "Dos Niveles",
    changes: [
      {
        type: "improved",
        title: "El panel principal ordena sus métricas en dos niveles",
        description:
          "Las seis tarjetas del encabezado competían por el mismo ancho y quedaban con huecos vacíos al forzarlas a la misma altura. Ahora hay dos niveles: saldo actual, balance del mes y proyección de cierre arriba, y una franja compacta debajo con los ingresos y gastos del mes, que son justamente los que forman ese balance.",
      },
      {
        type: "improved",
        title: "Ahorro y gasto estimados se unificaron en una sola tarjeta",
        description:
          "Las dos tarjetas mostraban siempre el mismo reparto visto de dos maneras: sus porcentajes suman 100 por definición. Ahora hay una única tarjeta de proyección de cierre con una barra dividida entre ahorro y gasto, y una segunda barra más fina con el reparto real a la fecha para comparar de un vistazo cuánto se está desviando la proyección.",
      },
      {
        type: "improved",
        title: "La configuración de la proyección ocupa una sola línea",
        description:
          "El modelo, la inclusión de transferencias y la de gastos programados se mostraban como seis filas de etiquetas repetidas en las dos tarjetas. Ahora son una línea compacta de etiquetas, y la explicación completa de qué significa cada una está en el ícono de ayuda.",
      },
      {
        type: "fixed",
        title: "Las tarjetas del panel ya no quedan con huecos en el medio",
        description:
          "Al forzar la misma altura sobre tarjetas con muy distinta cantidad de contenido, las más cortas quedaban con un espacio vacío grande y el dato de variación pegado al piso. Además, todos los montos comparten ahora el mismo tamaño y la misma línea de base, con números de ancho fijo para que no bailen entre tarjetas.",
      },
    ],
  },
  {
    version: "0.25.0",
    date: "2026-08-15",
    title: "Cantidad Justa",
    changes: [
      {
        type: "new",
        title: "Gastos e ingresos sobre una posición se cargan solo con la cantidad",
        description:
          "Al registrar un gasto o un ingreso sobre una posición (por ejemplo, pagar con la tarjeta de una cripto o recibir cashback), ya no hace falta calcular a mano el equivalente en pesos o dólares: alcanza con la cantidad, y el valor se deriva de la cotización vigente del activo. Si la operación se liquidó a un precio distinto al de mercado, “Especificar el valor real” permite cargarlo igual que antes. Los activos que todavía no tienen cotización sincronizada siguen pidiendo el monto a mano.",
      },
      {
        type: "improved",
        title: "Un precio en cero ya no borra una posición del total",
        description:
          "Si una sincronización fallaba y guardaba un precio de 0, la posición pasaba a valer 0 y desaparecía del total de la cartera. Ahora un precio en cero se trata como “sin cotización”: la posición se valúa con el precio cargado a mano o con su costo, y las operaciones que calculan el valor automáticamente piden el monto en vez de registrar un movimiento en cero.",
      },
      {
        type: "fixed",
        title: "El valor manual de un gasto se arrastraba al siguiente",
        description:
          "Después de registrar un gasto o un ingreso usando “Especificar el valor real”, el diálogo quedaba en ese modo con el monto anterior cargado, así que la operación siguiente podía guardarse con el valor de la anterior. Los diálogos ahora se abren siempre en limpio, y el aviso de confirmación muestra el monto que realmente quedó registrado.",
      },
      {
        type: "fixed",
        title: "La barra espaciadora cerraba los diálogos de una posición",
        description:
          "En Activos, escribir un espacio dentro de cualquier diálogo de una posición (Gasto, Ingreso, Vender, Comprar más, Swap, Mover, Revaluar) se comía la tecla y abría el detalle del activo por encima. Enter tampoco enviaba el formulario. Los diálogos ahora ignoran las teclas de la fila que los contiene.",
      },
    ],
  },
  {
    version: "0.24.0",
    date: "2026-08-07",
    title: "Proyecciones Bajo Control",
    changes: [
      {
        type: "fixed",
        title: "Porcentajes de Ahorro/Gasto estimado fuera de rango",
        description:
          "Gasto estimado reutilizaba por error el ingreso proyectado de Ahorro estimado como denominador propio, y ningún cálculo protegía contra un ingreso proyectado cercano a cero, lo que podía mostrar porcentajes de miles de por ciento. Ahora ambas tarjetas comparten un único cálculo y, si el ingreso proyectado es demasiado chico para que un porcentaje tenga sentido, se muestra el monto en pesos en su lugar.",
      },
      {
        type: "fixed",
        title: "Configuración de proyecciones no persistía a nivel hogar",
        description:
          "Los cambios en Proyecciones (Admin > Sistema) se guardaban como preferencia personal de quien los editaba en vez de aplicarse a todo el hogar. Ahora usan la configuración global del sistema, igual que Transacciones.",
      },
      {
        type: "improved",
        title: "Modelo de proyección unificado",
        description:
          "Ahorro estimado y Gasto estimado ahora comparten un único modelo, sensibilidad y toggle de transferencias en vez de configurarse por separado.",
      },
      {
        type: "new",
        title: "Gastos programados en la proyección",
        description:
          "Gasto estimado puede incorporar los movimientos programados de Bola de Cristal como piso del gasto proyectado del resto del mes, sin sumarlos por separado al cálculo estadístico.",
      },
      {
        type: "fixed",
        title: "Cálculo de mes y días transcurridos ignoraba la zona horaria",
        description:
          "El mes y los días transcurridos usados en las proyecciones se calculaban con el reloj del servidor en vez de la zona horaria configurada, lo que cerca de la medianoche podía consultar el mes incorrecto.",
      },
    ],
  },
  {
    version: "0.23.1",
    date: "2026-08-01",
    title: "El Doble Filo (parche)",
    changes: [
      {
        type: "fixed",
        title: "Límite de solicitudes de autenticación",
        description:
          "Cada carga de página podía disparar decenas de verificaciones de sesión independientes contra Supabase Auth, agotando el límite de solicitudes y devolviendo la pantalla de inicio de sesión incluso con la sesión activa. Ahora se verifica una sola vez por carga.",
      },
      {
        type: "fixed",
        title: "Zona horaria por defecto en el servidor",
        description:
          "Si la configuración de zona horaria no estaba disponible, el servidor podía fallar al calcular fechas en vez de usar el valor por defecto (Argentina).",
      },
    ],
  },
  {
    version: "0.23.0",
    date: "2026-07-31",
    title: "El Doble Filo",
    description:
      "Activos suma las inversiones duales al estilo Binance: bloqueá una posición cripto en un contrato a plazo fijo y liquidalo manualmente cuando venza, con la opción de renovarlo automáticamente en un nuevo ciclo.",
    changes: [
      {
        type: "new",
        title: "Inversiones duales (Dual Investments)",
        description:
          "Bloqueá una porción de una posición cripto en un contrato Sell High o Buy Low con precio strike, APY y fecha de liquidación. Al vencer, se liquida manualmente indicando si se ejecutó (convirtió a la contraparte al precio strike) o no (se mantuvo en la moneda original) — no existe una fuente de precios de liquidación automática, así que la carga manual es siempre la fuente de verdad. Con la opción de auto-compound, la liquidación se reinvierte directamente en un nuevo ciclo del mismo par. El valor bloqueado se muestra por separado (\"Bloqueado en inversiones duales\") en cada cartera y en el total de Activos, sin duplicarse en el total general.",
      },
    ],
  },
  {
    version: "0.22.0",
    date: "2026-07-30",
    title: "Cuentas Claras",
    description:
      "El efectivo disponible de una cartera de inversión ahora se calcula igual en todos lados, y los diálogos de compra, venta y transferencia muestran saldos y cotizaciones antes de confirmar.",
    changes: [
      {
        type: "fixed",
        title: "\"Efectivo insuficiente\" al comprar cripto con saldo real disponible",
        description:
          "El chequeo de fondos de compras/retiros/transferencias/conversiones sumaba los gastos e ingresos pagados directamente desde una posición (ej. tarjeta virtual de Binance) como si hubieran salido del efectivo de la cartera, aunque esa plata nunca pasó por ahí. El monto validado terminaba siendo menor al que se mostraba como \"Efectivo ARS/USD\" en pantalla, rechazando compras que sí tenían fondos suficientes. Ahora la validación usa el mismo cálculo que la cifra mostrada en la cartera.",
      },
      {
        type: "improved",
        title: "Diálogos de compra, venta, depósito, retiro, transferencia y conversión más informativos",
        description:
          "El diálogo de compra muestra el efectivo disponible en la moneda elegida y avisa antes de enviar si el monto lo supera. El de venta suma un atajo \"Vender todo\". Depósito, retiro y transferencia entre carteras muestran el saldo actual de origen y destino. Conversión de efectivo suma botones de cotización (oficial/cripto/MEP) para completar el monto convertido sin calcularlo a mano.",
      },
    ],
  },
  {
    version: "0.21.2",
    date: "2026-07-28",
    title: "El Peso Justo",
    changes: [
      {
        type: "fixed",
        title: "Suscripciones en pesos se contaban al doble de su costo real",
        description:
          "El costo en USD de las suscripciones facturadas en ARS se calculaba dividiendo por un tipo de cambio fijo de 1000, en vez de usar la cotización tarjeta vigente (~1976 al cierre del 27/07). Esto inflaba al doble el promedio mensual, el compromiso mensual y la proyección de costos en /suscripciones. Ahora los tres cálculos usan la cotización tarjeta real, con las suscripciones en pesos contando como $0 (en vez de un valor inventado) si todavía no hay cotización sincronizada.",
      },
    ],
  },
  {
    version: "0.21.1",
    date: "2026-07-14",
    title: "La Señal Renovada",
    changes: [
      {
        type: "fixed",
        title: "Actualización confiable del favicon",
        description:
          "Las URLs de los íconos ahora incluyen la versión de la app. Cada actualización publica recursos con una dirección nueva, evitando que el navegador mantenga un favicon anterior en caché.",
      },
    ],
  },
  {
    version: "0.21.0",
    date: "2026-07-14",
    title: "La Casa en Orden",
    description:
      "Home Intelligence estrena un favicon que identifica las finanzas del hogar de un vistazo, con una casa geométrica y barras de balance ascendentes.",
    changes: [
      {
        type: "improved",
        title: "Favicon de finanzas del hogar",
        description:
          "El monograma abstracto fue reemplazado por una casa de trazo limpio con tres barras ascendentes. El ícono adapta su base tinta/crema al tema del sistema y reserva el bordó para el indicador financiero, con variantes optimizadas para navegador e iOS.",
      },
    ],
  },
  {
    version: "0.20.1",
    date: "2026-07-06",
    title: "El Saldo Fantasma",
    changes: [
      {
        type: "fixed",
        title: "Saldo Actual no incluía transacciones de la cuenta legado",
        description:
          "La cuenta \"Historial sin cuenta\" (backfill de transacciones previas al sistema de cuentas) nunca tuvo su impacts_balance corregido a false en la base de datos. El Saldo Actual del Dashboard confiaba únicamente en esa columna, a diferencia de Total ARS en Cuentas y el resto de los totales globales, que ya excluían las cuentas legado explícitamente. Se centralizó la exclusión en un helper compartido usado por todos los cálculos de saldo y reportes.",
      },
    ],
  },
  {
    version: "0.20.0",
    date: "2026-07-04",
    title: "La Pseudotransferencia",
    description: "Las categorías de gasto ahora también pueden marcarse como \"entre dos cuentas propias\", para modelar gastos que en realidad mueven dinero (como pagar una tarjeta de crédito) sin dejar de contar como gasto en los reportes y presupuestos.",
    changes: [
      {
        type: "new",
        title: "Gastos \"pseudotransferencia\" (ej. pago de tarjeta de crédito)",
        description:
          "Una categoría de gasto puede marcarse como \"entre dos cuentas propias\" (la misma opción ya disponible para transferencias), lo que habilita el selector de cuenta destino en el formulario. El caso típico: pagar la tarjeta de crédito desde la cuenta bancaria es, en su naturaleza, una transferencia — el efectivo se convierte en menos deuda — pero se quiere que siga contando como gasto en los reportes y presupuestos. Ahora se puede: la cuenta origen se debita, la cuenta destino se acredita (reduciendo su deuda si es una tarjeta), el gasto se contabiliza completo en los totales, y a nivel de saldo global el movimiento es neutro cuando ambas cuentas integran el balance — igual que una transferencia — en vez de restar dos veces.",
      },
    ],
  },
  {
    version: "0.19.0",
    date: "2026-07-04",
    title: "La Vinculación",
    description: "Las categorías de gasto y transferencia ahora pueden restringirse a un tipo de cuenta específico desde Configuración, y las transferencias pueden marcarse como \"entre dos cuentas propias\" para habilitar el selector de cuenta destino.",
    changes: [
      {
        type: "new",
        title: "Restricción de tipo de cuenta por categoría",
        description:
          "Cada categoría de gasto o transferencia admite ahora restringirse a un tipo de cuenta específico (Efectivo, Banco, Billetera Digital, Tarjeta de Crédito, Reserva o Inversión) desde Configuración → Categorías → 'Valores por defecto'. El formulario de transacciones solo ofrece cuentas de ese tipo para esa categoría — el mismo mecanismo que ya usaba internamente la categoría 'Tarjeta de Crédito', ahora configurable a mano en lugar de detectarse por el nombre.",
      },
      {
        type: "new",
        title: "Transferencias 'entre dos cuentas propias' definidas por el usuario",
        description:
          "Una categoría de transferencia puede marcarse como entre dos cuentas propias, lo que habilita el selector de cuenta destino en el formulario de transacciones (antes solo las categorías internas del sistema tenían esta opción). Cada lado (origen y destino) puede además restringirse a su propio tipo de cuenta.",
      },
    ],
  },
  {
    version: "0.18.0",
    date: "2026-07-04",
    title: "El Efectivo",
    description: "Gasto e Ingreso de tarjeta virtual ahora también cubren el efectivo sin desplegar de una cartera (ej. saldo ARS/USD de Binance que no está convertido a cripto), no solo posiciones puntuales.",
    changes: [
      {
        type: "new",
        title: "Gasto e Ingreso en efectivo de la cartera",
        description:
          "Además de gastar/acreditar una posición puntual, ahora se puede registrar un Gasto o Ingreso (cashback) con tarjeta virtual contra el efectivo sin desplegar de la cartera — por ejemplo, pagar algo con el saldo ARS de Binance que todavía no convertiste a cripto. A diferencia del efectivo movido por Depositar/Retirar, este sí descuenta o acredita directamente el efectivo derivado de la cartera, con una categoría de gasto/ingreso habitual.",
      },
    ],
  },
  {
    version: "0.17.0",
    date: "2026-07-04",
    title: "La Tarjeta",
    description: "Los activos ahora admiten gastos e ingresos directos, para reflejar tarjetas virtuales de brokers cripto (Nexo, Binance) que gastan o acreditan saldo directamente en una posición. También se suma un atajo para comprar más de una posición ya existente, y las comisiones de red al mover cripto entre carteras.",
    changes: [
      {
        type: "new",
        title: "Gasto e Ingreso en posiciones (tarjetas virtuales)",
        description:
          "Cada posición ahora admite un 'Gasto' (ej. una compra pagada con la tarjeta virtual de Nexo/Binance) o un 'Ingreso' (ej. cashback, incluso pagado en cripto), que descuenta o acredita cantidad directamente en el activo con una categoría de gasto/ingreso habitual. Estos movimientos quedan en el historial de la cartera pero no afectan el efectivo de la cartera ni las transacciones del hogar — el valor sale hacia o llega desde una red externa, no desde la caja propia.",
      },
      {
        type: "new",
        title: "Comprar más en una posición existente",
        description:
          "Se agrega la acción 'Comprar más' junto a 'Vender' en cada posición, para sumar cantidad a una cripto/acción/CEDEAR/bono/FCI que ya tenías, sin tener que volver a buscar el ticker desde 'Nuevo Activo'.",
      },
      {
        type: "new",
        title: "Comisión de red al mover activos entre carteras",
        description:
          "Al mover una posición cripto entre carteras ahora se puede cargar la comisión de red pagada (ej. USDT vía BSC), y la cartera de destino recibe la cantidad neta en vez de la cantidad retirada completa.",
      },
    ],
  },
  {
    version: "0.16.0",
    date: "2026-07-01",
    title: "El Pulso",
    description: "Los activos de Bolsa (acciones, CEDEARs, bonos y FCI) ahora se valorizan solos, con precios en vivo de BYMA y CAFCI. También se suma un gráfico de valuación en el tiempo por cartera y a nivel general de Activos.",
    changes: [
      {
        type: "new",
        title: "Sincronización de precios en vivo para acciones, CEDEARs, bonos y FCI",
        description:
          "Se agrega una fuente de datos en vivo (BYMA vía data912 para acciones/CEDEARs/bonos, CAFCI vía argentinadatos para FCI) que actualiza automáticamente el valor de estas posiciones, del mismo modo que ya ocurría con cripto. Solo se sincronizan los tickers/fondos efectivamente en cartera. Si un instrumento no tiene aún un precio sincronizado, se usa el precio manual cargado como respaldo — nunca se rompe ni queda en $0.",
      },
      {
        type: "new",
        title: "Gráfico de valuación en el tiempo",
        description:
          "Cada cartera de inversión y la vista general de Activos ahora muestran un gráfico de la valuación acumulada a lo largo del tiempo, con selector de rango (30D/90D/1A/Todo) y una línea de referencia del costo desplegado. El historial se arma día a día a partir de ahora — no incluye valuaciones retroactivas a fechas anteriores a esta versión.",
      },
    ],
  },
  {
    version: "0.15.4",
    date: "2026-06-29",
    title: "La Navaja",
    description: "Limpieza profunda de la interfaz: campos sin uso eliminados en transacciones y categorías, toggle de tema rediseñado, configuraciones reubicadas donde corresponden, y corrección de alertas que no se disparaban.",
    changes: [
      {
        type: "removed",
        title: "Campos sin uso eliminados del formulario de transacciones",
        description:
          "Recurrente, Deducible de impuestos, Medio de Pago, Deuda/Préstamo y Monto bruto quitados del formulario de alta y edición. Reducen el ruido visual sin perder información relevante.",
      },
      {
        type: "removed",
        title: "Campos adicionales eliminados del formulario de categorías",
        description:
          "La sección de opciones adicionales (Recurrente, Medio de pago, Deducible, Presupuesto mensual) fue removida del formulario de alta de categorías y del diálogo de valores por defecto.",
      },
      {
        type: "removed",
        title: "Pestaña 'Tema' eliminada de Configuración",
        description:
          "El ajuste de tema se movió al header principal como un toggle de tres estados (Claro / Oscuro / Sistema) visible en todas las pantallas.",
      },
      {
        type: "removed",
        title: "Sistema de presupuesto mensual por categoría eliminado",
        description:
          "El badge 'Supera presupuesto' y toda la lógica de seguimiento fueron removidos. La funcionalidad nunca fue completada y generaba deuda de mantenimiento.",
      },
      {
        type: "new",
        title: "Toggle de tema en el header",
        description:
          "Control de tres estados (Claro / Oscuro / Sistema) junto al toggle de privacidad. Se sincroniza con la preferencia del sistema operativo en modo automático.",
      },
      {
        type: "improved",
        title: "Umbral de 'Monto Grande' calculado automáticamente",
        description:
          "El umbral ya no es un valor estático en ARS. Se calcula como promedio de gastos en una ventana histórica (3, 6 o 12 meses) multiplicado por un factor configurable. La configuración es global y se gestiona desde Admin > Sistema > Transacciones.",
      },
      {
        type: "improved",
        title: "Seguimiento de Veraz ahora es por usuario",
        description:
          "El registro de último chequeo de Veraz dejó de ser un ajuste global compartido. Cada usuario tiene su propio contador independiente.",
      },
      {
        type: "fixed",
        title: "Alineación entre sidebar y header corregida",
        description:
          "El header usaba altura mínima con padding variable, produciendo un desajuste visual respecto al logo del sidebar. Ahora ambos usan altura fija de 64 px.",
      },
      {
        type: "fixed",
        title: "Alerta de balance mensual negativo no se disparaba",
        description:
          "Dos bugs: el guard 'income > 0' bloqueaba la alerta en meses sin ingresos registrados, y el umbral configurado en Notificaciones nunca se leía. Corregido: compara el déficit ARS directamente contra el umbral.",
      },
    ],
  },
  {
    version: "0.15.3",
    date: "2026-06-28",
    title: "Transferencias Restauradas",
    changes: [
      {
        type: "fixed",
        title: "Categorías manuales de transferencias restauradas",
        description:
          "El formulario de transacciones vuelve a mostrar las transferencias entre cuentas propias y las transferencias a/desde reservas. Solo las categorías internas de inversión quedan reservadas para los controles de Activos.",
      },
    ],
  },
  {
    version: "0.15.2",
    date: "2026-06-28",
    title: "Los Controles Correctos",
    changes: [
      {
        type: "fixed",
        title: "Depósitos y retiros de carteras con detalle",
        description:
          "Las transferencias creadas desde Activos ahora guardan una descripción clara y notas con origen, destino, moneda y monto. Depósitos, retiros y transferencias entre carteras dejan de aparecer como movimientos sin detalle en Transacciones.",
      },
      {
        type: "improved",
        title: "Categorías internas de inversión fuera del formulario manual",
        description:
          "Las categorías internas de inversión se ocultan del formulario normal de transacciones y las mutaciones manuales las rechazan. Para mover efectivo de carteras se deben usar los controles dedicados de Activos, evitando romper los saldos derivados.",
      },
      {
        type: "fixed",
        title: "Eliminación de carteras sin activos huérfanos",
        description:
          "Eliminar una cartera ahora borra también sus posiciones, movimientos y depósitos/retiros asociados para no dejar activos o transferencias invisibles sin cuenta. El aviso de borrado refleja que es una acción destructiva.",
      },
      {
        type: "improved",
        title: "Cerrar carteras sin borrar historial",
        description:
          "Las carteras de inversión ahora pueden cerrarse y reactivarse. Una cartera cerrada conserva saldos, posiciones e historial, pero queda fuera de los controles de depósitos, retiros, conversiones, compras y movimientos hasta reactivarse.",
      },
    ],
  },
  {
    version: "0.15.1",
    date: "2026-06-28",
    title: "La Posición Completa",
    changes: [
      {
        type: "fixed",
        title: "Patrimonio neto sin doble conteo de dólares",
        description:
          "La tarjeta de Dashboard ahora calcula el patrimonio neto desde saldos nativos de cuentas: bancos, billeteras, reservas, tarjetas como pasivos e inversiones/carteras por su valorización de Activos. Los equivalentes USD de transacciones ya no se suman como si fueran dólares reales, evitando duplicar ARS convertidos.",
      },
      {
        type: "improved",
        title: "Explicación clara de componentes del patrimonio",
        description:
          "La tarjeta de patrimonio se mudó al Dashboard y su tooltip detalla cómo se compone: cuentas ARS convertidas una vez, cuentas USD reales, carteras/activos ARS y carteras/activos USD.",
      },
    ],
  },
  {
    version: "0.15.0",
    date: "2026-06-28",
    title: "El Patrimonio",
    description:
      "El módulo de Activos vuelve, reconstruido desde cero sobre una base sólida: todos los saldos se calculan, nada se guarda con triggers frágiles.",
    changes: [
      {
        type: "new",
        title: "Carteras de inversión multi-moneda",
        description:
          "Cada cartera (Binance, Nexo, IOL, etc.) mantiene efectivo en ARS y USD a la vez. Podés crearlas con su efectivo inicial, editarlas y eliminarlas. Quedan fuera del balance global, como las reservas.",
      },
      {
        type: "new",
        title: "Activos de todo tipo, con o sin plataforma",
        description:
          "Cripto (con precio en vivo y alta automática al seguimiento), acciones, CEDEARs, bonos y FCIs dentro de una cartera; e inmuebles, oro y objetos de valor sin plataforma, que van a una cartera 'Patrimonio'.",
      },
      {
        type: "new",
        title: "Flujos de efectivo e inversión",
        description:
          "Depósitos y retiros entre cuentas y carteras, conversiones ARS↔USD dentro de la plataforma, transferencias entre carteras, compra y venta de activos, swaps cripto y movimientos de un activo entre carteras.",
      },
      {
        type: "new",
        title: "Ganancia/pérdida y patrimonio neto",
        description:
          "P&L no realizada (valor actual vs. costo) y realizada (ventas), con cotización configurable (cripto/oficial/MEP). Tarjeta de Patrimonio neto que suma el saldo líquido y el valor de las inversiones.",
      },
      {
        type: "new",
        title: "Historial y propiedad",
        description:
          "Cada cartera muestra su línea de tiempo unificada (depósitos, compras, ventas, conversiones, revaluaciones). Carteras y activos muestran quién los creó, y los miembros sólo pueden operar sobre lo propio.",
      },
    ],
  },
  {
    version: "0.14.0",
    date: "2026-06-28",
    title: "La Pizarra en Blanco",
    changes: [
      {
        type: "removed",
        title: "Módulo Activos eliminado para reconstrucción",
        description: "El módulo de inversiones (carteras, activos, pools de efectivo, despliegues) fue removido completamente de la aplicación. Las cuentas de tipo inversión fueron convertidas a tipo reserva. El módulo será re-implementado desde cero con una arquitectura más sólida.",
      },
    ],
  },
  {
    version: "0.13.5",
    date: "2026-06-27",
    title: "La Reversa del Borrado",
    changes: [
      {
        type: "fixed",
        title: "Eliminar transferencias revierte efectivo de carteras",
        description: "La reversa del pool de efectivo ahora corre antes de borrar la transacción, cuando el registro de sincronización todavía existe. Al eliminar una transferencia hacia o desde una cartera de inversión, el saldo disponible vuelve a descontarse correctamente en cash_ars o initial_balance.",
      },
    ],
  },
  {
    version: "0.13.4",
    date: "2026-06-27",
    title: "El Dólar Duplicado",
    changes: [
      {
        type: "fixed",
        title: "Transferencias USD a cartera no duplican efectivo disponible",
        description: "Los saldos calculados para carteras de inversión ya no vuelven a sumar las transferencias internas USD que la base de datos ya aplicó al pool de efectivo. Esto evita que el formulario de activos y otras vistas basadas en saldos muestren el doble de efectivo disponible después de mover dólares a una cartera.",
      },
      {
        type: "fixed",
        title: "Tarjetas de cartera aclaran efectivo y valorización total",
        description: "Las tarjetas de Activos ahora etiquetan el número principal como Total valorizado y separan Total efectivo, Efectivo USD y Efectivo ARS. En carteras USD, el total de efectivo deja explícito que incluye el pool ARS convertido a dólares.",
      },
    ],
  },
  {
    version: "0.13.3",
    date: "2026-06-27",
    title: "La Tarjeta Enterada",
    changes: [
      {
        type: "fixed",
        title: "Tarjetas de cartera muestran efectivo ARS no desplegado",
        description: "La vista general de Activos ahora incluye el pool de Efectivo ARS de las carteras USD al calcular el total, el efectivo disponible y el porcentaje no desplegado. El detalle de cartera ya mostraba el saldo correcto; ahora la tarjeta resumen queda sincronizada con ese valor.",
      },
    ],
  },
  {
    version: "0.13.2",
    date: "2026-06-27",
    title: "El Guardián del Saldo",
    changes: [
      {
        type: "fixed",
        title: "Pools de cartera sincronizados desde la base de datos",
        description: "Las transferencias hacia o desde carteras de inversión ahora actualizan los pools de efectivo con un trigger transaccional en Supabase. Así el Efectivo ARS/USD queda ligado al alta, edición o eliminación real de la transacción y ya no depende de un segundo UPDATE desde la aplicación que podía saltearse sin avisar.",
      },
    ],
  },
  {
    version: "0.13.1",
    date: "2026-06-27",
    title: "El Saldo Perdido",
    changes: [
      {
        type: "fixed",
        title: "Transferencia ARS→cartera USD ya acredita el pool correcto",
        description: "Al transferir pesos desde una cuenta bancaria a una cartera de inversión en dólares (ej. Nexo), el sistema ahora acredita el pool de pesos (Efectivo ARS) en lugar del pool de dólares. El usuario convierte manualmente usando el botón 'Convertir Efectivo'. Antes, el pool de pesos quedaba en $0 y la cartera no reflejaba el depósito.",
      },
      {
        type: "fixed",
        title: "Panel 'Convertir Efectivo' sin márgenes internos",
        description: "El panel lateral de conversión de efectivo mostraba los campos pegados al borde izquierdo sin relleno horizontal. Ahora tiene el espaciado correcto.",
      },
    ],
  },
  {
    version: "0.13.0",
    date: "2026-06-27",
    title: "El Desdoblamiento",
    changes: [
      {
        type: "new",
        title: "Dos cotizaciones simultáneas en transferencias ARS→USD",
        description: "El formulario de transferencia cruzada ARS→USD ahora muestra dos filas de conversión independientes: una para USD Oficial (guarda en amount_usd_oficial) y otra para USD Crypto (guarda en amount_usd_crypto). Ambos montos se calculan automáticamente desde el monto origen y se pueden sobreescribir por separado. La tabla de transacciones ahora muestra ambas columnas completas.",
      },
    ],
  },
  {
    version: "0.12.0",
    date: "2026-06-27",
    title: "La Firma del Dueño",
    changes: [
      {
        type: "new",
        title: "Badge de propietario en tarjetas de cuenta y cartera",
        description: "En vista General (datos de todos), cada tarjeta de cuenta bancaria, reserva, billetera digital y tarjeta de crédito ahora muestra el nombre del titular con un badge de color. Las carteras de inversión muestran el mismo badge debajo del nombre de la cartera. Evita confusión al ver múltiples cuentas con el mismo nombre pertenecientes a distintos usuarios.",
      },
    ],
  },
  {
    version: "0.11.1",
    date: "2026-06-27",
    title: "La Memoria de las Tasas",
    changes: [
      {
        type: "fixed",
        title: "Monto destino ya no queda en cero al editar transferencias cruzadas",
        description: "Al abrir una transferencia ARS→USD para editarla, el monto destino aparecía en cero si el registro original usaba amount_usd_crypto en lugar de amount_usd_oficial. Ahora el formulario lee ambos campos y muestra el importe correcto.",
      },
      {
        type: "improved",
        title: "Persistencia de montos por cotización en transferencias cruzadas",
        description: "Al cambiar entre Oficial, Crypto, MEP o Tarjeta, cada tasa recuerda el monto que se calculó o que se ingresó manualmente. Volver a una tasa ya visitada restaura el importe anterior en lugar de recalcularlo desde cero. Modificar el monto origen reinicia todos los valores.",
      },
    ],
  },
  {
    version: "0.11.0",
    date: "2026-06-28",
    title: "La Doble Divisa",
    changes: [
      {
        type: "new",
        title: "Cartera de inversión con doble pool de efectivo (ARS y USD)",
        description: "Las carteras de inversión ahora rastrean el efectivo en pesos y en dólares por separado. Al registrar una 'Transf. a Cta. Inversión', el saldo del pool correspondiente se actualiza automáticamente según la moneda de origen. Al retirar con 'Transf. desde Cta. Inversión', el pool se descuenta de igual manera.",
      },
      {
        type: "new",
        title: "Conversión de efectivo dentro de la cartera",
        description: "Nuevo panel 'Convertir' en la cartera de inversión para mover fondos entre el pool ARS y el pool USD al tipo de cambio cripto del momento (editable). Permite hacer ARS → USD o USD → ARS sin salir de la cartera.",
      },
      {
        type: "improved",
        title: "Tarjeta de salud del portafolio rediseñada",
        description: "La tarjeta ahora muestra tres columnas: Efectivo USD, Efectivo ARS y Distribuido en activos. El total del portafolio combina ambas monedas usando el tipo de cambio vigente.",
      },
    ],
  },
  {
    version: "0.10.5",
    date: "2026-06-27",
    title: "La Ronda de Precios",
    changes: [
      {
        type: "improved",
        title: "Formulario de activos cripto completamente rediseñado",
        description: "Al cargar un activo cripto se muestran ahora el precio por unidad (USD) y la tasa USD/ARS en campos editables. Los totales se calculan automáticamente al escribir. Si el ticker no está en seguimiento, el sistema lo busca en CoinGecko y ofrece agregarlo con un clic.",
      },
      {
        type: "new",
        title: "Agregar cripto desconocida directamente desde el formulario de activos",
        description: "Al tipear un ticker que no está en la lista de seguimiento, el formulario lo busca en CoinGecko y muestra un botón para agregarlo a Cotizaciones y sincronizarlo de inmediato, sin salir del panel.",
      },
    ],
  },
  {
    version: "0.10.4",
    date: "2026-06-27",
    title: "El Margen Sin Datos",
    changes: [
      {
        type: "fixed",
        title: "Pantalla de Cotizaciones dejó de bloquear con error de JavaScript",
        description: "Criptomonedas recién agregadas podían tener variación 24h o capitalización de mercado nulas en la base de datos. El panel las procesaba sin validar, provocando un TypeError que tumbaba la página entera. Ahora muestra '−' en lugar de intentar formatear un valor ausente.",
      },
    ],
  },
  {
    version: "0.10.3",
    date: "2026-06-27",
    title: "La Pizarra",
    changes: [
      {
        type: "improved",
        title: "Cotización por unidad visible al cargar activos cripto",
        description: "Al ingresar cantidad y ticker, el formulario muestra la cotización de mercado por unidad (USD y ARS) junto con los totales pre-calculados. Editando el total en USD se recalcula ARS automáticamente usando la tasa almacenada.",
      },
      {
        type: "fixed",
        title: "Activos sin precio en la base de datos ya no muestran cero",
        description: "Tickers registrados pero sin sincronizar (como USDT antes de una sincronización) ya no rellenan los campos con $0.00. El formulario cae al modo de entrada manual en su lugar.",
      },
    ],
  },
  {
    version: "0.10.2",
    date: "2026-06-27",
    title: "Billetera Cuadrada",
    changes: [
      {
        type: "fixed",
        title: "Totales USD/ARS siempre en cero en /activos",
        description: "Los resúmenes 'Total USD' y 'Total ARS' filtraban los activos ligados a carteras de inversión (que tienen impacts_balance=false) dejando los totales en $0. Ahora suman todos los activos del portafolio sin excepción.",
      },
      {
        type: "fixed",
        title: "Efectivo disponible calculado correctamente en carteras",
        description: "El efectivo disponible en la tira de carteras y en la lista de activos ahora muestra el capital no desplegado (saldo inicial − activos), en lugar del balance contable de la cuenta. Elimina discrepancias entre la vista de detalle de cartera y la vista general de /activos.",
      },
      {
        type: "improved",
        title: "Precio auto-calculado al agregar activos cripto",
        description: "Al tipear 'cantidad ticker' (ej. 100 BTC), el formulario de activos busca el precio en la base de datos y pre-llena automáticamente los campos USD y ARS. El campo USD ahora es un input de texto en lugar de un slider.",
      },
    ],
  },
  {
    version: "0.10.1",
    date: "2026-06-27",
    title: "El Rédito",
    changes: [
      {
        type: "fixed",
        title: "Ingresos y gastos directos en cuentas Reserva",
        description: "Las cuentas de tipo Reserva (Mercadopago, caja de ahorro, etc.) ya permiten registrar Ingresos y Gastos directamente, sin necesidad de crear transferencias ficticias. Útil para intereses, rendimientos o cargos que se acreditan/debitan directamente en la reserva.",
      },
    ],
  },
  {
    version: "0.10.0",
    date: "2026-06-27",
    title: "La Cartera Perfecta",
    changes: [
      {
        type: "new",
        title: "Página de detalle de cartera",
        description: "Las carteras ahora tienen su propia página de detalle con visualización de salud de la cartera (disponible vs. desplegado), listado de activos, y controles de gestión (rebalancear, cerrar, eliminar).",
      },
      {
        type: "new",
        title: "Edición de saldo inicial de cartera",
        description: "Establecé el efectivo disponible para desplegar en una cartera después de su creación. El saldo se usa para calcular cuánto efectivo te queda disponible vs. cuánto está invertido en activos.",
      },
      {
        type: "new",
        title: "Rebalanceo con sliders",
        description: "Rebalanceá rápidamente una cartera usando sliders para ajustar la asignación porcentual de cada activo. Todos los montos se actualizan atómicamente al guardar.",
      },
      {
        type: "new",
        title: "Valor personalizado para cryptos",
        description: "Si un ticker de cripto no se encuentra en la lista de precios, o si compraste a un precio diferente al de mercado, podés establecer un valor USD/ARS personalizado en la forma de activos.",
      },
      {
        type: "improved",
        title: "Flujo de creación de cartera simplificado",
        description: "Creación rápida en diálogo modal → página de detalle para completar la distribución inicial. Menos pasos, menos confusión.",
      },
      {
        type: "improved",
        title: "Formulario de activos consolidado",
        description: "Entrada única 'Cantidad y Ticker' para cryptos (ej: '100 BTC') en lugar de múltiples campos. Los montos se resuelven automáticamente desde la base de datos de precios.",
      },
    ],
  },
  {
    version: "0.9.5",
    date: "2026-06-24",
    title: "El Colchón",
    changes: [
      {
        type: "improved",
        title: "Cuentas de Ahorro renombradas a Reservas",
        description: "El tipo de cuenta 'Ahorro' ahora se muestra como 'Reserva' en toda la app. Las categorías de transferencia 'Transf. a Ahorros' y 'Transf. desde Ahorros' pasan a llamarse 'Transf. a Reservas' y 'Transf. desde Reservas' para reflejar mejor la función de estas cuentas como contenedores de fondos reservados.",
      },
    ],
  },
  {
    version: "0.9.4",
    date: "2026-06-23",
    title: "Deuda Visible",
    changes: [
      {
        type: "fixed",
        title: "Totales de deuda de tarjetas no se mostraban",
        description: "Los resúmenes 'Deuda tarjetas' y 'Deuda tarjetas USD' en /cuentas mostraban $0 aunque las tarjetas tuvieran deuda. El filtro tomaba las tarjetas del perímetro de balance (que las excluye intencionalmente), por lo que el resultado siempre era vacío. Ahora la deuda se calcula sobre todas las cuentas de tipo tarjeta de crédito, independientemente del flag impacts_balance.",
      },
    ],
  },
  {
    version: "0.9.3",
    date: "2026-06-19",
    title: "Decimales Fluidos",
    changes: [
      {
        type: "fixed",
        title: "Carga directa de montos decimales",
        description: "Los campos ARS, USD Oficial y USD Crypto conservan el separador decimal mientras escribís, por lo que ahora podés ingresar valores como 256.12 o 256,12 de corrido.",
      },
    ],
  },
  {
    version: "0.9.2",
    date: "2026-06-19",
    title: "Cursor Fijo",
    changes: [
      {
        type: "fixed",
        title: "Cursor en campos de monto",
        description: "Al ingresar un decimal en el medio de un número (ej. convertir '25625' en '256.25' posicionando el cursor y tipeando '.'), el cursor ya no salta al final del campo.",
      },
    ],
  },
  {
    version: "0.9.1",
    date: "2026-06-19",
    title: "Las Carteras",
    description: "Las cuentas de inversión salen de /cuentas y pasan a vivir en /activos como carteras de inversión. /cuentas muestra solo el balance líquido; /activos centraliza la gestión completa de carteras y activos con valorización automática en cripto.",
    changes: [
      {
        type: "new",
        title: "Ahorro líquido separado de inversión",
        description: "Las cuentas de Ahorro viven en /cuentas y conservan efectivo líquido, mientras las carteras de Inversión viven en /activos y permiten desplegar capital en posiciones.",
      },
      {
        type: "new",
        title: "Despliegue con slider y límite de efectivo",
        description: "Al vincular un activo, el monto se elige con slider o carga manual hasta el efectivo disponible. La pantalla muestra disponible, a desplegar y restante, y la base de datos impide sobreasignaciones concurrentes.",
      },
      {
        type: "new",
        title: "Conversión multi-moneda bidireccional",
        description: "ARS, USD Oficial y USD Crypto se completan en ambas direcciones. Los valores pueden fijarse manualmente y el sistema muestra la cotización efectiva resultante.",
      },
      {
        type: "improved",
        title: "Transferencias específicas para ahorro e inversión",
        description: "Las transferencias a/desde Ahorros solo usan cuentas de ahorro; las nuevas transferencias a/desde Cuenta de Inversión solo usan carteras de inversión.",
      },
      {
        type: "improved",
        title: "Cierre reversible de carteras",
        description: "Cerrar una cartera bloquea nuevos movimientos pero conserva el historial. Puede reabrirse usando el mismo flujo de permisos y aprobaciones.",
      },
      {
        type: "new",
        title: "Tira de carteras con resumen de portafolio",
        description: "Nueva tira horizontal en /activos que muestra cada cartera de inversión como una tarjeta compacta con: total del portafolio, desglose efectivo vs. desplegado, barra de progreso proporcional y cantidad de activos. El balance de efectivo se calcula desde el saldo real de la cuenta.",
      },
      {
        type: "new",
        title: "Gestión de carteras desde /activos",
        description: "Cada cartera ahora tiene un menú '...' con cuatro acciones: Editar cartera, Ver movimientos, Cerrar cartera (desactiva sin eliminar) y Eliminar cartera (con confirmación). El mismo menú aparece en la tira de tarjetas y en el encabezado de cada sección de la lista.",
      },
      {
        type: "new",
        title: "Precios automáticos para activos cripto",
        description: "Los activos de tipo Crypto pueden configurarse con un ticker (BTC, ETH, USDT, etc.) y una cantidad. El valor en USD y ARS se calcula automáticamente desde las cotizaciones en tiempo real de Criptomonedas en Vivo, sin necesidad de ingresar montos manualmente.",
      },
      {
        type: "new",
        title: "Carteras de inversión en /activos",
        description: "Las cuentas de inversión ya no aparecen en /cuentas. Ahora viven en /activos con botón 'Nueva Cartera' en el encabezado. Los activos se agrupan por cartera con subtotales ARS y USD por sección.",
      },
      {
        type: "new",
        title: "Cantidad nativa en tarjetas de activos",
        description: "Las tarjetas de activos cripto ahora muestran ticker y cantidad nativa de forma prominente (ej. '362.47 USDT') junto al valor en USD/ARS. Visible en la vista de tarjetas, la tabla compacta y el modal de detalle.",
      },
      {
        type: "improved",
        title: "Selector de ticker incluye monedas personalizadas",
        description: "El dropdown de ticker en el formulario de activos ahora lee directamente de las criptomonedas seguidas por el usuario (configuradas en /cotizaciones), incluyendo monedas personalizadas agregadas manualmente como USDT o DOGE, sin requerir que hayan pasado por una sincronización previa.",
      },
      {
        type: "fixed",
        title: "Transacciones de despliegue como gasto e inmutables",
        description: "Al vincular un activo a una cartera, la transacción de despliegue ahora se registra como gasto (no ingreso), reflejando correctamente el costo de capital desplegado. El monto es histórico e inmutable: solo se recrea si el activo cambia de cartera.",
      },
      {
        type: "improved",
        title: "/cuentas muestra solo balance líquido",
        description: "Las cuentas de inversión ya no aparecen en /cuentas ni en el widget del dashboard. Los totales ARS/USD en /cuentas reflejan únicamente efectivo, bancos, billeteras digitales y el saldo neto de tarjetas.",
      },
      {
        type: "improved",
        title: "Transferencias hacia carteras de inversión",
        description: "Las carteras de inversión siguen siendo destinos válidos en el formulario de transferencias, permitiendo trazar el flujo de capital desde cuentas líquidas hacia la cartera.",
      },
    ],
  },
  {
    version: "0.9.0",
    date: "2026-06-17",
    title: "El Contable",
    description: "El libro mayor ya sabe dónde vive cada peso. Cada transacción, activo y proyección pertenece a una cuenta concreta — efectivo, banco, billetera digital, tarjeta de crédito o inversión. Los saldos se calculan solos, las transferencias mueven fondos entre cuentas, y el perímetro del balance lo configurás vos.",
    changes: [
      {
        type: "new",
        title: "Cuentas financieras (nueva sección /cuentas)",
        description: "Gestioná todas tus cuentas en un solo lugar: efectivo, banco, billetera digital, tarjeta de crédito e inversión. Cada cuenta tiene nombre, tipo, moneda (ARS o USD), saldo inicial, color, notas e información de auditoría. El saldo actual se calcula en tiempo real sumando todos los movimientos vinculados.",
      },
      {
        type: "new",
        title: "Saldo inicial con conciliación automática",
        description: "Al definir un saldo inicial no nulo en una cuenta, el sistema genera automáticamente una transacción de conciliación visible en el libro mayor global. Esa transacción se actualiza si cambiás el monto, la fecha o el nombre de la cuenta, y se elimina si volvés a cero.",
      },
      {
        type: "new",
        title: "Perímetro de balance configurable",
        description: "Cada cuenta tiene un selector 'Impacta en el balance'. Las cuentas excluidas conservan su saldo propio, movimientos e historial, pero no entran en los resúmenes globales. Las transferencias que cruzan el perímetro sí se reflejan como entrada o salida neta.",
      },
      {
        type: "new",
        title: "Cuenta en cada transacción",
        description: "Cada transacción registra la cuenta de origen. La categoría 'Transferencia entre cuentas propias' exige además cuenta de destino y la habilita el sistema automáticamente; no puede estar repetida. Las categorías de tarjeta (AMEX, Visa, Master) filtran el selector a cuentas de tipo tarjeta.",
      },
      {
        type: "new",
        title: "Saldos firmados en tarjetas de crédito",
        description: "Las tarjetas muestran saldo matemático firmado: negativo es deuda pendiente, cero es tarjeta saldada, positivo es crédito a favor. Los gastos restan, los pagos suman. La deuda se calcula como max(0, -saldo) y se muestra en color destructivo.",
      },
      {
        type: "new",
        title: "Página de detalle por cuenta (/cuentas/[id])",
        description: "Cada cuenta tiene su propia página con el saldo actual y el historial completo de movimientos. Las tarjetas de crédito muestran cargos y pagos entrantes integrados y ordenados por fecha.",
      },
      {
        type: "new",
        title: "Activos vinculados a cuentas de inversión",
        description: "El formulario de activos permite asociar cada activo a una cuenta de tipo inversión. La lista de activos se puede agrupar por cuenta (botón de agrupación en la barra de herramientas) con subtotales por cuenta en USD y ARS.",
      },
      {
        type: "new",
        title: "Transacciones de despliegue al vincular activos",
        description: "Al vincular un activo a una cuenta de inversión se genera automáticamente una transacción de sistema de tipo ingreso (igual al patrón de conciliación inicial). Si el activo se actualiza, la transacción se ajusta; si se desvincula, se elimina. Estas transacciones están protegidas: no se pueden editar ni borrar directamente desde el libro mayor.",
      },
      {
        type: "new",
        title: "Cuentas de inversión con doble moneda",
        description: "Las cuentas de inversión muestran el valor de sus activos en ARS y USD por separado, ya que los activos pueden tener montos en ambas monedas de forma independiente. La página de cuentas incluye estas dos cifras en el resumen total global.",
      },
      {
        type: "improved",
        title: "Cuentas Legado fuera de los totales",
        description: "Las cuentas de tipo 'Legado' (preexistentes a la apertura de cuentas) no suman al balance ni al Movimiento neto por cuenta de los balances mensuales y anuales. No tienen menú de acciones ni muestran saldo para evitar confusión.",
      },
      {
        type: "new",
        title: "Resumen de cuentas en el Dashboard",
        description: "Nuevo widget que muestra hasta 5 cuentas dentro del perímetro, incluyendo cuentas inactivas con historial. Tarjetas con saldo negativo aparecen en rojo. Se muestran totales globales en ARS y USD.",
      },
      {
        type: "new",
        title: "Proyecciones con cuenta",
        description: "Las proyecciones heredan la cuenta de la transacción fuente. El formulario de creación y el modal de confirmación incluyen el selector de cuenta; podés cambiarla al confirmar si el pago salió de una cuenta distinta.",
      },
      {
        type: "improved",
        title: "Libro mayor filtrable por cuenta",
        description: "La vista de transacciones incluye filtro por cuenta origen o destino. La tabla de proyecciones también muestra la cuenta asociada.",
      },
      {
        type: "improved",
        title: "Columna Cuenta en la tabla de transacciones",
        description: "Nueva columna (visible en pantallas xl+) con badge de tipo y color. El modal de detalle muestra cuenta origen y destino en todas las vistas.",
      },
      {
        type: "improved",
        title: "Permisos para cuentas",
        description: "Las cuentas se integran al sistema de permisos existente: admins tienen acceso total, miembros gestionan sus propias cuentas y solicitan eliminación al admin, espectadores tienen solo lectura. Los modos 'permitir', 'solicitar aprobación' y 'bloquear' aplican igual que en transacciones.",
      },
      {
        type: "improved",
        title: "Exportación e importación con cuentas",
        description: "El CSV exportado preserva cuenta origen, cuenta destino, dirección de la transferencia e indicadores generados por el sistema. La importación recrea cuentas faltantes y nunca duplica transacciones de conciliación.",
      },
      {
        type: "improved",
        title: "Balances mensuales y anuales unificados",
        description: "Las entradas 'Balance Mensual' y 'Balance Anual' se consolidaron en un único ítem 'Balances' en la barra lateral con pestañas. Dashboard, balances y proyecciones comparten la misma semántica de perímetro. Las URLs anteriores redirigen automáticamente.",
      },
      {
        type: "improved",
        title: "Integridad y protecciones de base de datos",
        description: "Trigger de validación que rechaza categorías incompatibles, cuentas inactivas en movimientos nuevos y transferencias sin cuenta destino. Categorías internas del sistema protegidas contra edición y eliminación. Política RLS endurecida para que la matriz de permisos no pueda sortearse desde el cliente.",
      },
      {
        type: "fixed",
        title: "Corrección de codificación de texto",
        description: "Caracteres especiales en español (tildes, ñ) aparecían como '??' en descripciones de transacciones de conciliación y en nombres de categorías internas. Causado por diferencia de encoding entre el cliente psql de Windows y la base de datos. Reparado con una migración correctiva.",
      },
    ],
  },
  {
    version: "0.8.8",
    date: "2026-06-15",
    title: "Con Todo Claro",
    description: "Visibilidad completa sobre tus suscripciones: nuevas tarjetas de resumen, proyección de costos para los próximos 12 meses, y flujo de cambio de contraseña en el Perfil.",
    changes: [
      {
        type: "new",
        title: "Proyección de costos en Suscripciones",
        description: "Gráfico de barras apiladas con la proyección mes a mes para los próximos 12 meses. Muestra el costo mensual base (indigo) y los picos de renovación de suscripciones no-mensuales (ámbar). Las suscripciones sin fecha de renovación quedan excluidas con un aviso.",
      },
      {
        type: "new",
        title: "Resumen de suscripciones reestructurado",
        description: "Tres tarjetas de resumen en /suscripciones: 'Este mes' (costo real del mes actual, incluyendo renovaciones no-mensuales que vencen este mes), 'Promedio mensual' (costo prorrateado de todas las activas), y 'En Prueba' (cantidad de servicios en período de prueba).",
      },
      {
        type: "new",
        title: "Cambio de contraseña en Perfil",
        description: "Nueva sección en /perfil para cambiar la contraseña. Requiere ingresar la contraseña actual para confirmar la identidad antes de actualizarla.",
      },
    ],
  },
  {
    version: "0.8.7",
    date: "2026-06-14",
    title: "Orden en la Casa",
    description: "Los ajustes del sistema dejaron de vivir donde cualquiera los podía ver. Proyecciones, Cotizaciones y Datos migraron al panel de administración, dentro de Sistema. La página de Configuración quedó para los usuarios.",
    changes: [
      {
        type: "improved",
        title: "Proyecciones, Cotizaciones y Datos en /admin/sistema",
        description: "Las tres pestañas de configuración que solo tienen sentido para administradores fueron movidas a /admin/sistema, con layout de pestañas propio. La pestaña de Configuración del usuario quedó limpia.",
      },
      {
        type: "removed",
        title: "Tabs de admin en /configuracion",
        description: "Proyecciones, Cotizaciones y Datos ya no aparecen en la página de configuración del usuario. Eran ajustes globales que no deberían estar expuestos a miembros.",
      },
      {
        type: "removed",
        title: "Tab General eliminado de /configuracion",
        description: "La pestaña General no tenía nada funcionando: formato de fecha no se respetaba en ningún lado y los demás controles eran decorativos. Se eliminó por completo.",
      },
    ],
  },
  {
    version: "0.8.6",
    date: "2026-06-14",
    title: "Firma y Sello",
    description: "Las categorías ahora saben quién las creó y quién las tocó por última vez. Los miembros pueden eliminar las suyas propias, los permisos son configurables, y el diálogo de eliminación finalmente muestra los errores donde corresponde.",
    changes: [
      {
        type: "fixed",
        title: "Eliminación de categorías propias",
        description: "Los miembros ya pueden eliminar categorías que crearon (sin transacciones asociadas). Antes, el intento fallaba silenciosamente por RLS y el error aparecía fuera del diálogo, invisible para el usuario.",
      },
      {
        type: "fixed",
        title: "Error de eliminación dentro del diálogo",
        description: "Los mensajes de error al eliminar una categoría ahora se muestran dentro del diálogo de confirmación, no debajo de toda la página.",
      },
      {
        type: "improved",
        title: "Permisos de categorías en /admin/permisos",
        description: "Nueva fila 'Categorías' en la grilla de permisos. El admin puede configurar si los miembros pueden eliminar sus categorías directamente, solicitar aprobación, o no pueden hacerlo.",
      },
      {
        type: "improved",
        title: "Autoría en el listado de categorías",
        description: "Cada categoría muestra quién la creó y, si fue modificada por otra persona, quién la editó por última vez.",
      },
    ],
  },
  {
    version: "0.8.5",
    date: "2026-06-14",
    title: "Dashboard Compacto",
    description: "Los cards del dashboard ya no se estiran verticalmente con espacios vacíos. Se ajustan al contenido, excepto en grillas de KPI donde mantienen alturas iguales.",
    changes: [
      {
        type: "fixed",
        title: "Altura de cards del dashboard",
        description: "Removido h-full de balance-summary, assets-summary, exchange-rates-panel, recent-transactions y saldo-actual. Los cards ahora se adaptan al contenido en lugar de estirarse al alto máximo del contenedor.",
      },
      {
        type: "fixed",
        title: "Badges de categoría en transacciones recientes",
        description: "Aumentado el ancho máximo de 120px a 180px para mostrar nombres de categoría completos.",
      },
    ],
  },
  {
    version: "0.8.4",
    date: "2026-06-14",
    title: "Tabla Legible",
    description: "Los badges de categoría y tipo en la tabla de transacciones ahora muestran el texto completo sin truncación.",
    changes: [
      {
        type: "fixed",
        title: "Badges de categoría y tipo en tabla de transacciones",
        description: "Aumentado el ancho máximo de los badges para que muestren el nombre completo de la categoría (ej. 'Supermercado', 'Transferencias a Ahorros') y el tipo de transacción sin truncación.",
      },
    ],
  },
  {
    version: "0.8.3",
    date: "2026-06-14",
    title: "Correcciones Rápidas",
    description: "Dos arreglos menores: labels claros en Saldo Actual y badges de proyecciones legibles.",
    changes: [
      {
        type: "fixed",
        title: "Texto de Saldo Actual: Mes Previo",
        description: "El toggle y el pie de página ahora usan la nomenclatura correcta 'Mes Previo' en lugar de 'Mes anterior' y 'arrastrado desde...'",
      },
      {
        type: "fixed",
        title: "Badges de modelo de proyección legibles",
        description: "Los badges que muestran el modelo de proyección (Extrapolación Mensual, etc.) en las tarjetas KPI ya no están truncados y se pueden leer completamente.",
      },
    ],
  },
  {
    version: "0.8.2",
    date: "2026-06-14",
    title: "Pulida e Responsiva",
    description: "Pase completo de pulido visual: espaciado de texto responsivo en pantallas pequeñas, truncación de contenido largo, alineación de iconos en tarjetas y uniformidad de alturas en grillas.",
    changes: [
      {
        type: "fixed",
        title: "Truncación y envolvimiento de texto en componentes",
        description: "Soporte para badges truncados, descripciones de transacciones, nombres de activos y categorías. Implementado patrón global de `truncate max-w-[XXXpx]` en 20+ componentes.",
      },
      {
        type: "fixed",
        title: "Alturas iguales en tarjetas de grillas",
        description: "Aplicado patrón `h-full flex flex-col` en Card + `flex flex-col flex-1` en CardContent para tarjetas de KPI, balance, activos e historial. Uso de `auto-rows-fr` en grillas.",
      },
      {
        type: "fixed",
        title: "Alineación de iconos en encabezados de tarjetas",
        description: "Iconos fijos con `shrink-0 h-10 w-10` para evitar compresión cuando el texto es largo o está truncado.",
      },
      {
        type: "fixed",
        title: "Envolvimiento de texto en formularios y modales",
        description: "Labels con `block mb-1`, inputs con `max-w-full`, descripciones modales con `break-words`. Textos sensibles a privacidad y contenido blurred correctamente cuando está activado el modo privacidad.",
      },
      {
        type: "fixed",
        title: "Responsividad en alertas y banners",
        description: "Alertas de Veraz y renovación de suscripciones ahora usan `break-words` para envolvimiento en móvil, con layouts que adaptan entre móvil (`flex-col`) y desktop (`flex-row`).",
      },
    ],
  },
  {
    version: "0.8.1",
    date: "2026-06-14",
    title: "El Retrovisor",
    description: "El KPI de Saldo Actual ahora tiene un selector de perspectiva: podés ver el saldo desde el primer registro o al cierre del mes anterior.",
    changes: [
      {
        type: "improved",
        title: "Selector de modo en Saldo Actual",
        description: "Dos botones en el KPI permiten alternar entre 'Desde inicio' (saldo acumulado total) y el nombre del mes anterior (saldo al cierre del último mes cerrado).",
      },
    ],
  },
  {
    version: "0.8.0",
    date: "2026-06-13",
    title: "El Saldo de la Cuestión",
    description: "El dashboard ahora sabe cuánto tenés en total, no solo cómo te fue este mes. El nuevo KPI 'Saldo Actual' acumula toda la historia registrada; la tabla de balance mensual muestra el saldo arrastrado mes a mes.",
    changes: [
      {
        type: "new",
        title: "Saldo Actual en el dashboard",
        description: "KPI que muestra el saldo acumulado desde el primer registro hasta hoy, desglosado en ARS, USD Oficial y USD Crypto. Responde '¿cuánto tengo?' en lugar de '¿cómo me fue este mes?'.",
      },
      {
        type: "new",
        title: "Saldo arrastrado en balance mensual",
        description: "Nueva fila en la tabla de balance mensual que muestra el saldo acumulado al final de cada mes, considerando el arrastre de todos los períodos anteriores.",
      },
    ],
  },
  {
    version: "0.7.1",
    date: "2026-06-13",
    title: "El Catastro",
    description: "Los activos ahora saben quién los posee: se registra su dueño al crearse y aparece en la nueva vista con tabla compacta, grilla de tarjetas, modal de detalle y menú de acciones.",
    changes: [
      {
        type: "fixed",
        title: "Activos vinculados a su dueño",
        description: "Al crear un activo se registra el usuario responsable en created_by. Ahora aparecen correctamente en la vista 'mis datos'.",
      },
      {
        type: "improved",
        title: "Vista de activos renovada",
        description: "Toggle compacto/tarjetas (persistido en localStorage), secciones agrupadas por tipo (Crypto, Acciones, Ahorros, Otro), modal de detalle al hacer clic, menú de acciones con editar y eliminar, y badges de creador/actualizador.",
      },
    ],
  },
  {
    version: "0.7.0-HOTFIX-1",
    date: "2026-06-13",
    title: "Cristal Pulido",
    description: "Parche urgente: las proyecciones ya no afectan el balance, los totales del dashboard ni las notificaciones hasta ser confirmadas.",
    changes: [
      {
        type: "fixed",
        title: "Proyecciones no afectan el balance",
        description: "Las transacciones proyectadas no confirmadas ya no se contabilizan en el balance mensual, anual, totales del dashboard ni en la alerta de balance negativo. Solo impactan al confirmarlas.",
      },
    ],
  },
  {
    version: "0.7.0",
    date: "2026-06-13",
    title: "Bola de Cristal",
    description: "Nuevo módulo de proyecciones: planificá transacciones para meses futuros, confirmá con montos reales y visualizá proyecciones en la lista de transacciones.",
    changes: [
      {
        type: "new",
        title: "Módulo de Proyecciones (/proyecciones)",
        description: "Planificá transacciones para meses futuros con KPIs de gastos, ingresos, balance y contador de pendientes. Selector de mes para navegar entre meses proyectados.",
      },
      {
        type: "new",
        title: "Confirmación de proyecciones",
        description: "Modal pre-cargado con valores proyectados: ajustá montos y confirmá la transacción real cuando llegue el momento.",
      },
      {
        type: "new",
        title: "Proyecciones en Transacciones",
        description: "Las proyecciones son visibles en la lista de transacciones con indicador visual (borde violeta + badge 'Proyectado') y filtro 'Mostrar proyecciones' en la barra de filtros.",
      },
    ],
  },
  {
    version: "0.6.0",
    date: "2026-04-25",
    title: "Duotone Swiss Style",
    description: "Rediseño visual completo basado en la paleta duotono ink/cream con acento rojo sangre. Tipografía monoespacio uniforme, bordes estructurales visibles y jerarquía por peso tipográfico en lugar de colores múltiples.",
    changes: [
      {
        type: "improved",
        title: "Paleta de colores duotono",
        description: "Fondo crema cálido (#f5efe0) con texto tinta (#0a0a0a) y acento rojo sangre (#8b2e2e) en modo claro; negro puro con crema y rojo elevado en modo oscuro. Se eliminó el sistema de sombras — la profundidad se logra por diferencia de color de fondo y bordes visibles.",
      },
      {
        type: "improved",
        title: "Botones y badges monoespacio",
        description: "Todos los botones y badges ahora usan Space Mono en mayúsculas con tracking amplio (0.2em). El estado activo de navegación usa peso tipográfico bold en lugar de fondo coloreado.",
      },
      {
        type: "improved",
        title: "Alertas y estados unificados",
        description: "Las alertas de warning (renovaciones, Veraz, cotizaciones) ahora usan el acento primario rojo en lugar de ámbar. Los estados de información usan muted neutral. Se eliminaron los colores azul, violeta y verde de los badges de metadata.",
      },
      {
        type: "improved",
        title: "Tabla de balance anual",
        description: "Las secciones de Ingresos, Transferencias y Balance reemplazaron sus fondos verde/azul/ámbar por tonos neutros de muted. Los valores de balance positivo usan text-foreground (tinta) y los negativos usan el acento rojo.",
      },
    ],
  },
  {
    version: "0.5.14",
    date: new Date().toISOString().split("T")[0],
    title: "Conciliación Mensual",
    description: "Visualización del saldo final dinámico del mes en la vista de balance.",
    changes: [
      {
        type: "new",
        title: "Fila de Balance del Mes",
        description: "En la tabla principal de balance mensual se sumó una línea dedicada que refleja automáticamente (Ingresos - Gastos - Transferencias que impactan balance) con colores dinámicos según haya superávit o déficit.",
      },
    ],
  },
  {
    version: "0.5.13",
    date: "2026-03-26",
    title: "Formatos y Preferencias Personales",
    description: "Soporte para perfiles aislados según usuario y mejoras de UI en números y horas.",
    changes: [
      {
        type: "new",
        title: "Perfiles de Configuración aislados",
        description: "Nueva tabla `user_settings` con RLS para que ajustes globales (como Huso Horario o modelo de proyecciones) funcionen independientemente por usuario.",
      },
      {
        type: "improved",
        title: "Limpieza de Entradas Decimales",
        description: "Nuevos componentes AmountInput interceptan tanto comas como puntos transparentemente.",
      },
      {
        type: "fixed",
        title: "Formatos de Hora Relativos",
        description: "Se fuerza el sincronismo en toda la UI según la preferencia de hora (12h/24h) y huso horario de la app, sin importar de dónde se visualice.",
      },
    ],
  },
  {
    version: "0.5.12",
    date: "2026-03-26",
    title: "Limpieza Profunda",
    description: "Eliminación masiva de transacciones con un par de clics.",
    changes: [
      {
        type: "new",
        title: "Botón de acción masiva",
        description:
          "Ahora podés seleccionar múltiples transacciones desde las casillas de verificación en la tabla y eliminarlas todas juntas. El sistema recicla inteligentemente los permisos existentes, por lo que aquellas transacciones que requieran aprobación del administrador se encolarán de la misma forma que si las hubieras borrado individualmente.",
      },
    ],
  },
  {
    version: "0.5.11",
    date: "2026-03-26",
    title: "Siempre al Día",
    description: "Notificación en tiempo real cuando hay una nueva versión de la aplicación disponible.",
    changes: [
      {
        type: "new",
        title: "Aviso de actualización automática",
        description:
          "La aplicación ahora revisa silenciosamente cada 5 minutos si se ha publicado una nueva versión. Cuando detecta un cambio, muestra un aviso pidiendo refrescar la página, asegurando que siempre interactúes con el código más reciente.",
      },
    ],
  },
  {
    version: "0.5.10",
    date: "2026-03-26",
    title: "Sidebar Responsivo",
    description:
      "Corrección visual en pantallas compactas para el menú lateral.",
    changes: [
      {
        type: "fixed",
        title: "Menú lateral sin scroll",
        description:
          "En pantallas con altura inferior a 900px, el menú lateral desbordaba el espacio visible y no permitía desplazarse, bloqueando el acceso a las últimas opciones. Se integró un contenedor con scroll vertical y se redujeron los espaciados internos.",
      },
    ],
  },
  {
    version: "0.5.9",
    date: "2026-03-12",
    title: "Ventanas Sin Fronteras",
    description:
      "Los diálogos modales ahora se adaptan al tamaño del viewport y son scrolleables en pantallas compactas.",
    changes: [
      {
        type: "fixed",
        title: "Diálogos desbordaban el viewport en pantallas pequeñas",
        description:
          "En resoluciones de 1440×900 o menores, algunos diálogos eran más altos que el viewport y no tenían scroll, haciendo imposible interactuar con el contenido inferior. Se agregó altura máxima dinámica (100dvh) y scroll vertical automático a la base de DialogContent y AlertDialogContent.",
      },
    ],
  },
  {
    version: "0.5.8",
    date: "2026-03-12",
    title: "Parche Silencioso",
    description:
      "Tres correcciones de bugs detectados durante pruebas locales: cambio de rol, filtro de top transacciones y flujo de confirmación de email.",
    changes: [
      {
        type: "fixed",
        title: "Cambio de rol no se aplicaba",
        description:
          "Al cambiar el rol de un usuario desde Admin → Usuarios, la acción reportaba éxito pero el cambio no tenía efecto. La consulta de actualización era bloqueada silenciosamente por las políticas de RLS. Corregido usando el cliente de administración, que bypass RLS igual que lo hace la eliminación de usuarios.",
      },
      {
        type: "fixed",
        title: "Top 5 Transacciones ignoraba el filtro 'Mis datos'",
        description:
          "Con la vista 'Mis datos' activada, el widget mostraba transacciones de otros usuarios. El bug era un conflicto en el query builder de PostgREST: dos llamadas `.or()` a nivel raíz se unen con OR en vez de AND, devolviendo todos los registros que cumplen cualquiera de las condiciones. Corregido reemplazando el segundo `.or()` por `.in()` en la rama admin+huérfanos.",
      },
      {
        type: "fixed",
        title: "Email de confirmación no llegaba en entorno local",
        description:
          "Con `enable_confirmations = false` en la configuración local, GoTrue confirmaba las cuentas automáticamente sin enviar email, dejando el flujo de confirmación inaccesible. Se habilitaron las confirmaciones para que los emails lleguen correctamente a Mailpit.",
      },
    ],
  },
  {
    version: "0.5.7",
    date: "2026-03-12",
    title: "Sin Fantasmas",
    description:
      "El presupuesto personal del administrador ya no se ve afectado por los registros de usuarios eliminados. Un nuevo toggle en la barra lateral permite controlar si esos registros aparecen o no en la vista 'Mis datos'.",
    changes: [
      {
        type: "new",
        title: "Toggle para registros de usuarios eliminados",
        description:
          "En modo 'Mis datos', los administradores ven un nuevo control 'Excl. / Incl. usuarios eliminados' justo debajo del selector de alcance. Por defecto está desactivado, manteniendo el presupuesto personal limpio. Al activarlo, los registros del perfil 'Usuario Eliminado' vuelven a incluirse para su gestión.",
      },
      {
        type: "improved",
        title: "Presupuesto personal de administrador más preciso",
        description:
          "Las transacciones, suscripciones y activos del perfil 'Usuario Eliminado' ya no se suman automáticamente al presupuesto personal del administrador en vista 'Mis datos'. Los datos huérfanos siguen accesibles en modo 'General' y mediante el toggle.",
      },
    ],
  },
  {
    version: "0.5.6",
    date: "2026-03-12",
    title: "Sin Rastro",
    description:
      "Los registros de usuarios eliminados ya no desaparecen del presupuesto. Un perfil especial absorbe su historial y los administradores pueden seguir viéndolos y gestionándolos.",
    changes: [
      {
        type: "new",
        title: "Perfil 'Usuario Eliminado' como comodín",
        description:
          "Al eliminar un usuario, sus transacciones, suscripciones y activos se reasignan automáticamente a un perfil especial del sistema. Los registros permanecen en el historial con el creador indicado como 'Usuario Eliminado', sin afectar los totales del presupuesto.",
      },
      {
        type: "improved",
        title: "Administradores ven registros huérfanos en modo 'Solo míos'",
        description:
          "En el modo de alcance 'Solo míos', los administradores ahora también ven los registros sin dueño, pudiendo identificarlos por el badge 'Usuario Eliminado' y editarlos si es necesario.",
      },
    ],
  },
  {
    version: "0.5.5",
    date: "2026-03-12",
    title: "La Poda",
    description:
      "La eliminación de usuarios desde el panel de administración ahora funciona correctamente y siempre muestra el resultado de la operación.",
    changes: [
      {
        type: "fixed",
        title: "Eliminación de usuarios fallaba sin mostrar error",
        description:
          "Al intentar eliminar un usuario desde Admin → Usuarios, la acción fallaba silenciosamente sin mostrar ningún mensaje de error ni confirmación. El problema era la falta de manejo de excepciones en la acción del servidor y en el handler del cliente.",
      },
    ],
  },
  {
    version: "0.5.4",
    date: "2026-03-11",
    title: "Indicador de Entorno",
    description:
      "La barra lateral ahora muestra en qué entorno se está ejecutando la aplicación.",
    changes: [
      {
        type: "new",
        title: "Badge de entorno en el sidebar",
        description:
          "Un pequeño indicador en el área del logo muestra si estás en desarrollo local (Dev), una preview de Vercel (Preview) o producción (Live). Útil para administradores y desarrolladores que acceden a múltiples entornos.",
      },
    ],
  },
  {
    version: "0.5.3",
    date: "2026-03-11",
    title: "El Mensajero",
    description:
      "Los miembros ahora reciben notificaciones cuando sus solicitudes son aprobadas o rechazadas, y pueden consultar su historial completo.",
    changes: [
      {
        type: "new",
        title: "Notificaciones de solicitudes resueltas",
        description:
          "El campanita muestra una notificación persistente cuando un administrador aprueba o rechaza una solicitud de edición o eliminación. Al hacer clic se navega al recurso y la notificación se descarta definitivamente.",
      },
      {
        type: "new",
        title: "Historial de solicitudes",
        description:
          "Nueva sección 'Mis Solicitudes' en la barra lateral. Muestra el historial completo de solicitudes del usuario con estado (pendiente, aprobado, rechazado) y quién las resolvió.",
      },
    ],
  },
  {
    version: "0.5.2",
    date: "2026-03-11",
    title: "Auto-Refresco y Hub de Administración",
    description:
      "Las páginas del dashboard se actualizan automáticamente en segundo plano. La sección de administración se reorganiza como un hub con navegación por pestañas.",
    changes: [
      {
        type: "new",
        title: "Auto-refresco configurable",
        description:
          "Las páginas de transacciones, suscripciones y el dashboard principal se refrescan automáticamente en un intervalo configurable (por defecto 30 segundos). El refresco se pausa cuando la pestaña está en segundo plano para no generar solicitudes innecesarias.",
      },
      {
        type: "new",
        title: "Hub de administración con pestañas",
        description:
          "Las tres secciones de administración (Solicitudes, Usuarios, Permisos) se reorganizan bajo un único acceso 'Administración' en la barra lateral, con navegación por pestañas. Se agrega una cuarta pestaña 'Sistema' para configurar el intervalo de refresco.",
      },
      {
        type: "improved",
        title: "Barra lateral simplificada",
        description:
          "Los tres enlaces separados de administración se consolidan en un único enlace 'Administración' que permanece activo en cualquier ruta /admin/*.",
      },
    ],
  },
  {
    version: "0.5.1",
    date: "2026-03-11",
    title: "Pulido Visual",
    description:
      "Rediseño del indicador de carga, colores de insignias de usuario más distinguibles, extracción de color inteligente en avatares y mejoras en los paneles de usuarios.",
    changes: [
      {
        type: "improved",
        title: "Indicador de carga a pantalla completa",
        description:
          "El overlay de carga ahora cubre toda la pantalla (incluyendo barra lateral y encabezado) con un fondo de vidrio esmerilado y una píldora central con spinner y etiqueta contextual ('Creando…' o 'Guardando…').",
      },
      {
        type: "improved",
        title: "Insignias de usuario con colores distintos por tema",
        description:
          "Las insignias de Creador/Editor ahora usan el tono del avatar como señal de identidad única, con saturación forzada al 70\u0025 para que sean vivamente coloreadas en modo claro y oscuro, independientemente de qué tan desaturada sea la foto de origen.",
      },
      {
        type: "improved",
        title: "Extracción de color de avatar con filtro de tono de piel",
        description:
          "Al subir una foto de perfil, el sistema ahora detecta el color más dominante que no sea tono de piel. Si un usuario lleva ropa roja y otro azul, obtendrán insignias de colores distintos aunque ambas fotos tengan tonos de piel similares.",
      },
      {
        type: "improved",
        title: "Panel de Usuarios: fotos y búsqueda",
        description:
          "Las fotos de perfil ahora se muestran correctamente en Configuración → Usuarios (estaban faltando por un prop no pasado). Ambos paneles — de configuración y de administración — incorporan un buscador y filtro por rol.",
      },
      {
        type: "removed",
        title: "Columna 'Editor' eliminada de la tabla de transacciones",
        description:
          "La columna Editor fue quitada de la lista de transacciones para reducir el ancho de la tabla y mejorar la legibilidad. El filtro por editor sigue disponible en la barra de filtros.",
      },
    ],
  },
  {
    version: "0.5.0",
    date: "2026-03-11",
    title: "Permisos de Alcance Cruzado",
    description:
      "Los administradores ahora pueden configurar qué pueden hacer los miembros con registros de otros usuarios — separando permisos para registros de miembros y de administradores.",
    changes: [
      {
        type: "new",
        title:
          "Permisos por alcance: propios, de miembros y de administradores",
        description:
          "El sistema de permisos ahora tiene tres columnas configurables por tipo de registro: qué puede hacer un miembro con sus propios registros, con registros de otros miembros, y con registros de administradores. Los registros de administradores están limitados a 'Bloquear' o 'Solicitar aprobación' como máximo.",
      },
      {
        type: "improved",
        title: "Miembros con rol de auditor",
        description:
          "Configurando 'Permitir' en las columnas de alcance cruzado, un miembro puede editar o eliminar registros de otros usuarios directamente, sin requerir aprobación del admin. Esto permite delegar control a usuarios de confianza.",
      },
    ],
  },
  {
    version: "0.4.3",
    date: "2026-03-11",
    title: "Parche de Permisos de Eliminación",
    changes: [
      {
        type: "fixed",
        title: "Permisos ignorados al eliminar transacciones y suscripciones",
        description:
          "El flujo de eliminación siempre enviaba una solicitud de aprobación para miembros, sin consultar los permisos configurados. Ahora se respeta el modo configurado: 'Permitir' elimina directamente, 'Solicitar aprobación' envía la solicitud al admin, y 'Bloquear' rechaza la acción.",
      },
    ],
  },
  {
    version: "0.4.2",
    date: "2026-03-11",
    title: "Permisos, Categorías y Correcciones",
    description:
      "Corrección crítica del sistema de permisos globales, dirección de transferencia configurable por categoría y mejoras de UX en el formulario de categorías.",
    changes: [
      {
        type: "fixed",
        title: "Permisos globales nunca se actualizaban",
        description:
          "Un bug de PostgreSQL hacía que cada cambio al permiso global insertara una fila nueva en vez de actualizar la existente, dejando siempre activo el valor más antiguo. Corregido con índices únicos parciales y lógica de upsert manual.",
      },
      {
        type: "fixed",
        title:
          "Valores por defecto de categoría ignorados al crear transacciones",
        description:
          "Al seleccionar una categoría en el formulario de transacción, los valores por defecto configurados (Recurrente, Medio de pago, Deducible) no se aplicaban al formulario.",
      },
      {
        type: "new",
        title: "Dirección de transferencia configurable por categoría",
        description:
          "Los administradores pueden definir si una categoría de transferencia (que impacta balance) pre-selecciona 'Entrada' o 'Salida' al crear una transacción. Se configura desde el ícono ⚙️ en Ajustes → Categorías.",
      },
      {
        type: "improved",
        title:
          "Valor global de permisos por defecto cambiado a 'Solicitar aprobación'",
        description:
          "El modo por defecto para miembros sin excepción configurada ahora es 'Solicitar aprobación' en lugar de 'Permitir', alineándose con la intención de control de la feature.",
      },
      {
        type: "improved",
        title: "Formulario de nueva categoría responsive",
        description:
          "Los campos de opciones de transferencia ya no desbordan el contenedor: se reorganizaron en dos filas con flex-wrap.",
      },
    ],
  },
  {
    version: "0.4.1",
    date: "2026-03-10",
    title: "Parche de Modales",
    changes: [
      {
        type: "fixed",
        title: "Posicionamiento de modales roto",
        description:
          "tailwind-merge eliminaba la clase `fixed` al combinarla con `relative`, dejando los modales sin posicionamiento de viewport. Se removió `relative` innecesario de los formularios de transacciones y suscripciones.",
      },
      {
        type: "improved",
        title: "Efecto blur en el fondo de modales",
        description:
          "Se agregó backdrop-blur-sm al overlay de todos los diálogos para difuminar el contenido detrás del modal.",
      },
    ],
  },
  {
    version: "0.4.0",
    date: "2026-03-10",
    title: "El Gran Permiso",
    description:
      "Sistema de permisos de edición para miembros, reorganización del panel de administración y mejoras de UX en toda la app.",
    changes: [
      {
        type: "new",
        title: "Sistema de permisos de edición",
        description:
          "Los administradores ahora pueden configurar si los miembros pueden editar directamente, solicitar aprobación o tener bloqueadas sus ediciones — tanto de forma global como por usuario individual.",
      },
      {
        type: "new",
        title: "Solicitudes de edición pendientes",
        description:
          "Cuando el modo es 'Solicitar aprobación', las ediciones de transacciones y suscripciones se envían al administrador para revisión. El panel de Solicitudes ahora muestra ediciones y eliminaciones pendientes por separado.",
      },
      {
        type: "new",
        title: "Panel de Permisos en Administración",
        description:
          "Nueva sección '/admin/permisos' con configuración de valores globales y excepciones por usuario para transacciones y suscripciones.",
      },
      {
        type: "new",
        title: "Indicador de carga en formularios y configuraciones",
        description:
          "Todos los formularios y paneles de configuración ahora muestran una capa translúcida con spinner mientras se guarda, bloqueando la interacción accidental.",
      },
      {
        type: "improved",
        title: "Reorganización del panel de Configuración",
        description:
          "La pestaña 'Usuarios' es ahora solo un directorio de consulta (sin edición). 'Exportar datos' y 'Zona peligrosa' solo son visibles para administradores. Los permisos se gestionan desde Administración.",
      },
      {
        type: "improved",
        title: "Confirmación de eliminaciones con AlertDialog",
        description:
          "Reemplazado el browser confirm() en la tabla de transacciones por un AlertDialog del sistema de diseño, consistente con el resto de la app.",
      },
      {
        type: "improved",
        title: "Feedback en acciones de miembro",
        description:
          "Cuando un miembro solicita una eliminación o edición que requiere aprobación, recibe un toast informativo indicando que la solicitud fue enviada.",
      },
    ],
  },
  {
    version: "0.3.0",
    date: "2026-03-05",
    title: "Suscripciones Mejoradas",
    description:
      "Modelo de datos de suscripciones completamente rediseñado con 6 estados, vista compacta, costo mensual normalizado, alertas de renovación y flujo de decisión.",
    changes: [
      {
        type: "new",
        title: "Modelo de estados ampliado",
        description:
          "Las suscripciones ahora tienen 6 estados: Activo, Cancelado (pagado), Inactivo, En prueba, Gratis y Exploración — reemplazando los dos flags booleanos anteriores.",
      },
      {
        type: "new",
        title: "Períodos de facturación adicionales",
        description:
          "Nuevos períodos disponibles: Bimestral, Bi-Anual y Gratis, además de los ya existentes.",
      },
      {
        type: "new",
        title: "Vista compacta (tabla) con toggle",
        description:
          "Nueva vista en tabla densa para suscripciones, con toggle entre tabla y tarjetas. La preferencia se guarda en el navegador.",
      },
      {
        type: "new",
        title: "Costo mensual normalizado",
        description:
          "Cada suscripción muestra su equivalente mensual (~$/mo) calculado según su período. Visible en tarjetas, tabla y modal de detalle.",
      },
      {
        type: "new",
        title: "Banner de alertas de renovación",
        description:
          "Banner contextual al tope de la página de suscripciones que agrupa las próximas a vencer (ámbar) y las vencidas (rojo), con descarte por sesión.",
      },
      {
        type: "new",
        title: "Sección 'Renovaciones pendientes'",
        description:
          "Las suscripciones activas con fecha de renovación vencida se muestran en una sección dedicada con acciones directas: 'Renovar' (avanza al siguiente período) o 'Desactivar'.",
      },
      {
        type: "improved",
        title: "Formulario de suscripción rediseñado",
        description:
          "El formulario ahora usa un selector de estado único en lugar de dos switches, e incluye los nuevos períodos. El campo 'Fin de prueba' aparece solo cuando el estado es 'En prueba'.",
      },
      {
        type: "improved",
        title: "Costos totales más precisos",
        description:
          "Los totales de costo mensual en las tarjetas resumen solo incluyen suscripciones Activas y En prueba, excluyendo las gratuitas, exploración y canceladas.",
      },
    ],
  },
  {
    version: "0.2.0",
    date: "2026-02-15",
    title: "Transacciones Avanzadas",
    description:
      "Filtros avanzados en la tabla de transacciones, ordenamiento por timestamp y mejoras en la experiencia de carga de datos.",
    changes: [
      {
        type: "new",
        title: "Filtros avanzados de transacciones",
        description:
          "La tabla de transacciones incluye filtros por rango de fechas, tipo, categoría, creador/editor y montos mínimos/máximos.",
      },
      {
        type: "new",
        title: "Ordenamiento por timestamp",
        description:
          "Las transacciones con la misma fecha ahora se ordenan por hora exacta de ocurrencia, garantizando un orden consistente y preciso.",
      },
      {
        type: "improved",
        title: "Manejo de zona horaria en fechas",
        description:
          "Mejoras en el contrato de fechas para evitar desfases por zona horaria al crear y editar transacciones.",
      },
      {
        type: "fixed",
        title: "Doble carga en formulario de transacción",
        description:
          "Corregido un problema donde el formulario podía enviarse dos veces si el usuario hacía clic rápido en el botón de guardar.",
      },
    ],
  },
  {
    version: "0.1.0",
    date: "2025-10-15",
    title: "Lanzamiento Inicial",
    description:
      "Primera versión funcional de Home Intelligence. Registro de gastos, ingresos y transferencias con soporte multi-moneda para el mercado argentino.",
    changes: [
      {
        type: "new",
        title: "Registro de transacciones",
        description:
          "Sistema completo de transacciones con soporte para gastos, ingresos y transferencias en ARS, USD Oficial y USD Crypto.",
      },
      {
        type: "new",
        title: "Balance mensual y anual",
        description:
          "Vistas de balance con comparativas de ingresos vs. gastos, proyecciones y gráficos por categoría.",
      },
      {
        type: "new",
        title: "Cotizaciones en tiempo real",
        description:
          "Seguimiento de tipos de cambio ARS/USD (oficial, tarjeta, MEP y crypto) con historial y sincronización automática.",
      },
      {
        type: "new",
        title: "Suscripciones",
        description:
          "Gestión de suscripciones recurrentes con costos en USD/ARS, fechas de renovación y alertas.",
      },
      {
        type: "new",
        title: "Activos e inversiones",
        description:
          "Seguimiento de activos financieros y de inversión con valorización en múltiples monedas.",
      },
      {
        type: "new",
        title: "Roles y multiusuario",
        description:
          "Sistema de roles (Admin, Miembro, Espectador) para gestión familiar compartida con permisos diferenciados.",
      },
      {
        type: "new",
        title: "Privacidad y modo oscuro",
        description:
          "Toggle de privacidad que oculta montos sensibles y soporte completo de tema claro/oscuro.",
      },
    ],
  },
];
