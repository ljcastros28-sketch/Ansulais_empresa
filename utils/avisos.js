// Mensajes que se muestran arriba en el detalle despues de una accion (?aviso=clave).
const AVISOS = {
  creado: { tipo: 'ok', texto: 'Pedido guardado. No se envió ningún correo al cliente.' },
  creado_con_correo: { tipo: 'ok', texto: 'Pedido guardado. El correo de confirmación se está enviando al cliente.' },
  confirmacion_enviada: { tipo: 'ok', texto: 'Correo de confirmación enviado al cliente.' },
  listo_enviado: { tipo: 'ok', texto: 'Correo de "pedido listo" enviado al cliente.' },
  recordatorio_enviado: { tipo: 'ok', texto: 'Recordatorio de entrega enviado al cliente.' },
  en_ruta_enviado: { tipo: 'ok', texto: 'Pedido marcado en ruta. Se envió el correo al cliente.' },
  en_ruta: { tipo: 'ok', texto: 'Pedido marcado en ruta. No se envió ningún correo.' },
  entregado: { tipo: 'ok', texto: 'Pedido marcado como entregado. No se envió ningún correo. Si quieres, envía el recibo con el botón de abajo.' },
  recibo_enviado: { tipo: 'ok', texto: 'Recibo enviado al cliente.' },
  venta: { tipo: 'ok', texto: 'Venta registrada. No se envió ningún correo al cliente.' },
  venta_con_correo: { tipo: 'ok', texto: 'Venta registrada. El recibo se está enviando al cliente.' },
  editado: { tipo: 'ok', texto: 'Cambios guardados. No se envió ningún correo al cliente.' },
  editado_correo: { tipo: 'ok', texto: 'Cambios guardados. No se envió nada al correo nuevo: si quieres, envíalo con los botones de abajo.' },
  notas_guardadas: { tipo: 'ok', texto: 'Notas guardadas.' },
  sin_correo: { tipo: 'error', texto: 'Este cliente no tiene correo registrado. Puedes escribirle por WhatsApp.' },
  correo_fallido: { tipo: 'error', texto: 'No se pudo enviar el correo. Intenta de nuevo o escríbele al cliente por WhatsApp.' },
};

function obtenerAviso(clave) {
  return typeof clave === 'string' && Object.hasOwn(AVISOS, clave) ? AVISOS[clave] : null;
}

module.exports = { obtenerAviso };
