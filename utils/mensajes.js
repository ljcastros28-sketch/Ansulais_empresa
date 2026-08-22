const { buildWhatsAppLink } = require('./whatsapp');

function formatoMoneda(valor) {
  return '$' + Math.round(valor).toLocaleString('es-CO');
}

// Version compacta para etiquetas de grafico: 1.200.000 -> $1.2M, 850.000 -> $850K
function formatoMonedaCompacta(valor) {
  const signo = valor < 0 ? '-' : '';
  const abs = Math.abs(valor);
  if (abs >= 1000000) {
    const millones = abs / 1000000;
    return `${signo}$${(Number.isInteger(millones) ? millones : millones.toFixed(1))}M`;
  }
  if (abs >= 1000) {
    return `${signo}$${Math.round(abs / 1000)}K`;
  }
  return `${signo}$${Math.round(abs)}`;
}

// Acepta tanto 'YYYY-MM-DD' (input de fecha) como 'YYYY-MM-DD HH:MM:SS' (timestamps guardados).
function formatoFecha(fechaISO) {
  if (!fechaISO) return '';
  const [y, m, d] = fechaISO.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

function calcularTotalProducto(producto) {
  return producto.cantidad * producto.costo_unitario;
}

function calcularTotalPedido(productos) {
  return productos.reduce((total, p) => total + calcularTotalProducto(p), 0);
}

function primerNombre(nombreCompleto) {
  return String(nombreCompleto || '').trim().split(/\s+/)[0] || '';
}

function lineasProductos(productos) {
  return productos
    .map((p) => `${p.descripcion} - Cantidad: ${p.cantidad} - ${formatoMoneda(calcularTotalProducto(p))}`)
    .join('\n');
}

// Link "escribenos por WhatsApp" hacia el numero de LA TIENDA (no el del cliente), para
// incluir dentro del texto de los correos. Si no esta configurado STORE_WHATSAPP_NUMBER,
// se omite y el correo queda con el texto sin el link.
function linkContactoTienda(textoPrellenado) {
  const numero = process.env.STORE_WHATSAPP_NUMBER;
  if (!numero) return null;
  return buildWhatsAppLink(numero, textoPrellenado);
}

// Nota de cierre para todos los correos automaticos: este correo no se monitorea para
// respuestas, asi que siempre se redirige el contacto a WhatsApp.
function notaCorreoAutomatico(pedido) {
  const link = linkContactoTienda(`Hola, tengo una pregunta sobre mi pedido N.° ${pedido.id}`);
  return (
    `\n\n---\n` +
    `Este es un mensaje automático, por favor no respondas a este correo. ` +
    `Cualquier duda o si necesitas contactarnos, escríbenos por WhatsApp${link ? `: ${link}` : '.'}`
  );
}

function etiquetaEstadoPedido(pedido) {
  if (pedido.estado === 'entregado') return 'Entregado';
  if (pedido.fecha_en_ruta) return 'En ruta';
  if (pedido.fecha_fabricacion_finalizada) return 'Listo para entrega';
  return 'En fabricacion';
}

function claveEstadoPedido(pedido) {
  if (pedido.estado === 'entregado') return 'entregado';
  if (pedido.fecha_en_ruta) return 'en_ruta';
  if (pedido.fecha_fabricacion_finalizada) return 'listo';
  return 'en_fabricacion';
}

const ETIQUETAS_METODO_PAGO = {
  efectivo: 'Efectivo',
  tarjeta: 'Tarjeta de crédito',
  transferencia: 'Transferencia',
  addi: 'Addi',
};

function etiquetaMetodoPago(metodoPago) {
  return ETIQUETAS_METODO_PAGO[metodoPago] || metodoPago;
}

// 1. Correo automatico al crear el pedido
function mensajeConfirmacionPedido(pedido, productos) {
  const total = calcularTotalPedido(productos);
  const anticipo = pedido.anticipo || 0;
  const saldo = total - anticipo;

  const asunto = 'Confirmación de tu pedido en Ansulais 🪑';
  const cuerpo =
    `Hola ${primerNombre(pedido.nombre)},\n\n` +
    `¡Gracias por tu compra! Confirmamos que hemos recibido tu pedido con los siguientes detalles:\n\n` +
    `Pedido N.°: ${pedido.id}\n` +
    `Fecha: ${formatoFecha(pedido.fecha_creacion)}\n\n` +
    `Producto(s):\n${lineasProductos(productos)}\n\n` +
    `Total: ${formatoMoneda(total)}\n` +
    `Anticipo recibido (${etiquetaMetodoPago(pedido.metodo_pago)}): ${formatoMoneda(anticipo)}\n` +
    `Saldo pendiente (contraentrega): ${formatoMoneda(saldo)}\n\n` +
    `Nuestro tiempo estimado de fabricación es de 20 días calendario. Te iremos contando cómo va avanzando tu pedido.\n\n` +
    `Cualquier duda, escríbenos por WhatsApp.\n\n` +
    `Gracias por confiar en Ansulais 💛\nComodidad para tu hogar` +
    notaCorreoAutomatico(pedido);
  return { asunto, cuerpo };
}

// 2. Correo automatico cuando un producto individual pasa a "Finalizado"
function mensajeProductoFinalizado(pedido, producto) {
  const asunto = '¡Una parte de tu pedido ya está lista! ✨';
  const cuerpo =
    `Hola ${primerNombre(pedido.nombre)},\n\n` +
    `Te contamos que ${producto.descripcion} de tu pedido N.° ${pedido.id} ya está listo 🎉\n\n` +
    `Seguimos trabajando en el resto. Te avisamos apenas todo esté completo para coordinar la entrega.\n\n` +
    `Gracias por tu paciencia y por confiar en Ansulais 💛` +
    notaCorreoAutomatico(pedido);
  return { asunto, cuerpo };
}

// 3. Correo automatico cuando TODOS los productos del pedido quedan finalizados
function mensajeTodosFinalizados(pedido) {
  const link = linkContactoTienda(`Hola, quiero coordinar la entrega de mi pedido N.° ${pedido.id}`);
  const asunto = '¡Tu pedido está completo! Coordinemos la entrega 🚚';
  const cuerpo =
    `Hola ${primerNombre(pedido.nombre)},\n\n` +
    `¡Buenas noticias! Todos los productos de tu pedido N.° ${pedido.id} ya están listos.\n\n` +
    `Para coordinar la fecha y hora de entrega, escríbenos por WhatsApp${link ? `: ${link}` : '.'}\n\n` +
    `Quedamos atentos para agendar contigo lo antes posible.\n\n` +
    `Gracias por confiar en Ansulais 💛` +
    notaCorreoAutomatico(pedido);
  return { asunto, cuerpo };
}

// 4. Recordatorio para un dia antes de la fecha de entrega acordada (envio manual)
function mensajeRecordatorioEntrega(pedido) {
  const link = linkContactoTienda(`Hola, tengo un inconveniente para recibir mi pedido N.° ${pedido.id}`);
  const asunto = 'Recordatorio: mañana llega tu pedido 📦';
  const cuerpo =
    `Hola ${primerNombre(pedido.nombre)},\n\n` +
    `Te recordamos que mañana ${formatoFecha(pedido.fecha_entrega_acordada)} tenemos programada la entrega de tu pedido N.° ${pedido.id} en:\n` +
    `${pedido.direccion || 'la dirección registrada'}\n\n` +
    `Por favor confirma que alguien esté disponible para recibirlo. Si algo se te complica ese día, avísanos con tiempo para reprogramar sin contratiempos.\n\n` +
    `Cualquier cosa, contáctanos por WhatsApp${link ? `: ${link}` : '.'}\n\n` +
    `¡Nos vemos pronto!\nAnsulais · Comodidad para tu hogar` +
    notaCorreoAutomatico(pedido);
  return { asunto, cuerpo };
}

// 4.5 Correo cuando el pedido sale despachado hacia el cliente (envio manual)
function mensajeEnRuta(pedido) {
  const link = linkContactoTienda(`Hola, tengo una pregunta sobre la entrega de mi pedido N.° ${pedido.id}`);
  const asunto = '¡Tu pedido va en camino! 🚛';
  const cuerpo =
    `Hola ${primerNombre(pedido.nombre)},\n\n` +
    `¡Buenas noticias! Tu pedido N.° ${pedido.id} ya fue despachado y va en camino hacia:\n` +
    `${pedido.direccion || 'la dirección registrada'}\n\n` +
    `Por favor confirma que alguien esté disponible para recibirlo.\n\n` +
    `Cualquier cosa, contáctanos por WhatsApp${link ? `: ${link}` : '.'}\n\n` +
    `¡Nos vemos pronto!\nAnsulais · Comodidad para tu hogar` +
    notaCorreoAutomatico(pedido);
  return { asunto, cuerpo };
}

// 5. Correo automatico al marcar el pedido como entregado (recibo + agradecimiento)
function mensajeEntregaFinal(pedido, productos) {
  const total = calcularTotalPedido(productos);
  const anticipo = pedido.anticipo || 0;
  const saldo = total - anticipo;

  const lineasPago =
    saldo > 0
      ? `Total: ${formatoMoneda(total)}\n` +
        `Anticipo (${etiquetaMetodoPago(pedido.metodo_pago)}): ${formatoMoneda(anticipo)}\n` +
        `Pagado contraentrega: ${formatoMoneda(saldo)}\n\n`
      : `Total pagado (${etiquetaMetodoPago(pedido.metodo_pago)}): ${formatoMoneda(total)}\n\n`;

  const asunto = `¡Gracias por tu compra, ${primerNombre(pedido.nombre)}! 💛`;
  const cuerpo =
    `Hola ${primerNombre(pedido.nombre)},\n\n` +
    `Confirmamos la entrega de tu pedido N.° ${pedido.id} el día ${formatoFecha(pedido.fecha_entregado) || formatoFecha(pedido.fecha_entrega_acordada)}.\n\n` +
    `Resumen de tu compra:\n${productos.map((p) => `${p.descripcion} - ${formatoMoneda(calcularTotalProducto(p))}`).join('\n')}\n\n` +
    lineasPago +
    `Recuerda que tu compra cuenta con garantía de 1 año por defectos de fabricación.\n\n` +
    `Esperamos que disfrutes tu nuevo mueble tanto como nosotros disfrutamos fabricarlo. Cualquier cosa que necesites, aquí estamos para ayudarte.\n\n` +
    `Gracias por confiar en Ansulais y ser parte de nuestra historia. Nos encantaría verte en nuestras redes:\n` +
    `Instagram: @ansulais | Facebook: @AnsulaisDecoración | TikTok: @ansulais\n\n` +
    `Con cariño,\nEquipo Ansulais 🪑\nComodidad para tu hogar` +
    notaCorreoAutomatico(pedido);
  return { asunto, cuerpo };
}

module.exports = {
  formatoMoneda,
  formatoMonedaCompacta,
  formatoFecha,
  calcularTotalProducto,
  calcularTotalPedido,
  etiquetaEstadoPedido,
  claveEstadoPedido,
  etiquetaMetodoPago,
  mensajeConfirmacionPedido,
  mensajeProductoFinalizado,
  mensajeTodosFinalizados,
  mensajeRecordatorioEntrega,
  mensajeEnRuta,
  mensajeEntregaFinal,
};
