const fs = require('fs');
const path = require('path');
const express = require('express');
const multer = require('multer');
const sharp = require('sharp');
const db = require('../db/database');
const mensajes = require('../utils/mensajes');
const { enviarCorreo } = require('../utils/email');
const asyncHandler = require('../utils/asyncHandler');
const paginaError = require('../utils/paginaError');
const almacenFotos = require('../utils/almacenFotos');
const { generarTiquetePedidoPng } = require('../utils/ticketPedido');
const { verificarCsrf } = require('../middleware/seguridad');

const router = express.Router();

// ---------- Fotos (galeria unica por pedido, sin categorias) ----------
// Las fotos se suben directo a Cloudinary (no se guardan en el disco del servidor:
// en hosting como Render el disco no es persistente y se perderian).
const UPLOADS_DIR = path.join(__dirname, '..', 'uploads');

const subirFoto = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024, files: 10 },
  fileFilter: (req, file, cb) => {
    if (!file.mimetype.startsWith('image/')) return cb(new Error('Solo se permiten imagenes'));
    cb(null, true);
  },
});

// El tipo de archivo que declara el navegador se puede falsificar: se abre la imagen de
// verdad y solo se aceptan formatos de foto reales.
const FORMATOS_FOTO = ['jpeg', 'png', 'webp', 'heif', 'avif', 'gif'];

async function esImagenValida(buffer) {
  try {
    const { format } = await sharp(buffer).metadata();
    return FORMATOS_FOTO.includes(format);
  } catch {
    return false;
  }
}

// Solo el nombre del archivo, sin carpetas: nunca se puede salir de la carpeta uploads/.
function rutaUploadLocal(nombreArchivo) {
  return path.join(UPLOADS_DIR, path.basename(String(nombreArchivo)));
}

async function obtenerFotos(pedidoId) {
  return db.query('SELECT * FROM fotos WHERE pedido_id = ? ORDER BY fecha_subida DESC', [pedidoId]);
}

// El pedido y sus productos/fotos no dependen entre si (todos se piden por el mismo id),
// asi que se piden en paralelo: con la base de datos en la nube, cada consulta es un
// viaje de red, y encadenarlas una tras otra suma latencia sin necesidad.
async function obtenerPedidoConProductos(id) {
  const [pedido, productos] = await Promise.all([
    db.queryOne('SELECT * FROM pedidos WHERE id = ?', [id]),
    db.query('SELECT * FROM productos WHERE pedido_id = ? ORDER BY id', [id]),
  ]);
  if (!pedido) return null;
  return { pedido, productos };
}

function todosFinalizados(productos) {
  return productos.length > 0 && productos.every((p) => p.estado === 'finalizado');
}

// Intenta enviar el correo automatico sin nunca romper el flujo del pedido: mientras no
// este configurado el correo de empresa, esto solo queda registrado en consola (ver utils/email.js).
// Devuelve true solo si el correo realmente salio.
async function intentarEnviarCorreo(pedido, msg, attachments) {
  if (!pedido.correo) return false;
  try {
    const resultado = await enviarCorreo({ to: pedido.correo, subject: msg.asunto, body: msg.cuerpo, attachments });
    return Boolean(resultado && resultado.enviado);
  } catch (err) {
    console.error('No se pudo enviar el correo automatico:', err.message);
    return false;
  }
}

// Envio pedido por el usuario con un boton: espera la respuesta de Brevo para poder decir
// en pantalla si salio o no. Devuelve 'enviado' o el motivo por el que no se envio.
async function enviarCorreoManual(pedido, msg) {
  if (!pedido.correo) return 'sin_correo';
  try {
    const resultado = await enviarCorreo({ to: pedido.correo, subject: msg.asunto, body: msg.cuerpo });
    return resultado.enviado ? 'enviado' : 'correo_fallido';
  } catch (err) {
    console.error(`No se pudo enviar el correo del pedido ${pedido.id}:`, err.message);
    return 'correo_fallido';
  }
}

// Mensajes que se muestran arriba en el detalle despues de una accion (?aviso=clave).
const AVISOS = {
  creado: { tipo: 'ok', texto: 'Pedido guardado. No se envió ningún correo al cliente.' },
  creado_con_correo: { tipo: 'ok', texto: 'Pedido guardado. El correo de confirmación se está enviando al cliente.' },
  confirmacion_enviada: { tipo: 'ok', texto: 'Correo de confirmación enviado al cliente.' },
  listo_enviado: { tipo: 'ok', texto: 'Correo de "pedido listo" enviado al cliente.' },
  recordatorio_enviado: { tipo: 'ok', texto: 'Recordatorio de entrega enviado al cliente.' },
  en_ruta_enviado: { tipo: 'ok', texto: 'Pedido marcado en ruta. Se envió el correo al cliente.' },
  en_ruta: { tipo: 'ok', texto: 'Pedido marcado en ruta. No se envió ningún correo.' },
  notas_guardadas: { tipo: 'ok', texto: 'Notas guardadas.' },
  sin_correo: { tipo: 'error', texto: 'Este cliente no tiene correo registrado. Puedes escribirle por WhatsApp.' },
  correo_fallido: { tipo: 'error', texto: 'No se pudo enviar el correo. Intenta de nuevo o escríbele al cliente por WhatsApp.' },
};

function obtenerAviso(clave) {
  return typeof clave === 'string' && Object.hasOwn(AVISOS, clave) ? AVISOS[clave] : null;
}

// Ejecuta una tarea (tipicamente enviar un correo) sin hacer esperar a la pantalla: el
// envio a Brevo tarda de medio segundo a varios, y el usuario no necesita esperarlo.
function enSegundoPlano(tarea) {
  Promise.resolve()
    .then(tarea)
    .catch((err) => console.error('Error en tarea en segundo plano:', err.message));
}

// Fecha de hoy (AAAA-MM-DD) en la hora de la tienda, no la del servidor (Render usa UTC:
// despues de las 7 p. m. en Colombia, para el servidor ya seria "manana").
const ZONA_HORARIA_TIENDA = process.env.ZONA_HORARIA || 'America/Bogota';

function hoyEnTienda() {
  return new Date().toLocaleDateString('en-CA', { timeZone: ZONA_HORARIA_TIENDA });
}

// ---------- Lista de pedidos activos ----------
router.get('/pedidos', asyncHandler(async (req, res) => {
  // Una sola consulta con JOIN en vez de una por pedido (N+1): con la base de datos en
  // la nube, cada consulta de mas se siente como demora real en la pantalla.
  const pedidos = await db.query(`
    SELECT p.*,
      COALESCE(SUM(pr.cantidad * pr.costo_unitario), 0) AS total,
      COALESCE(SUM(CASE WHEN pr.estado = 'finalizado' THEN 1 ELSE 0 END), 0) AS finalizados,
      COUNT(pr.id) AS totalProductos
    FROM pedidos p
    LEFT JOIN productos pr ON pr.pedido_id = p.id
    WHERE p.archivado = 0
    GROUP BY p.id
    ORDER BY p.fecha_creacion DESC
  `);

  res.render('pedidos/lista', { pedidos, mensajes });
}));

// ---------- Formulario nuevo pedido ----------
router.get('/pedidos/nuevo', (req, res) => {
  res.render('pedidos/nuevo', { error: null, valores: null, productosPrevios: [], hoy: hoyEnTienda() });
});

function renderNuevoConError(res, error, valores) {
  // Los productos ya escritos se devuelven al formulario, para no tener que repetirlos.
  const [cantidades, costos] = [valores.cantidad, valores.costo].map((v) => [].concat(v || []));
  const productosPrevios = [].concat(valores.descripcion || []).map((desc, i) => ({
    descripcion: texto(desc, 500),
    cantidad: texto(cantidades[i], 10),
    costo: texto(costos[i], 20),
  }));
  return res.render('pedidos/nuevo', { error, valores, productosPrevios, hoy: hoyEnTienda() });
}

const METODOS_PAGO = ['efectivo', 'tarjeta', 'transferencia', 'addi'];

// Convierte lo que venga del formulario a texto limpio y con largo maximo (un campo
// enviado varias veces llega como arreglo y no debe tumbar la ruta).
function texto(valor, max = 200) {
  if (Array.isArray(valor)) valor = valor[0];
  return typeof valor === 'string' ? valor.trim().slice(0, max) : '';
}

// El formulario muestra los valores con puntos de miles ("1.200.000"). Tambien se acepta
// el numero simple ("1200000" o "1200000.50"). Cualquier otra cosa es invalida (NaN).
function dinero(valor) {
  const t = texto(valor, 20);
  if (/^\d{1,3}(\.\d{3})+$/.test(t)) return Number(t.replace(/\./g, ''));
  if (/^\d+(\.\d{1,2})?$/.test(t)) return Number(t);
  return NaN;
}

const FECHA_VALIDA = /^\d{4}-\d{2}-\d{2}$/;
const CORREO_VALIDO = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/;

router.post('/pedidos/nuevo', asyncHandler(async (req, res) => {
  const cedula = texto(req.body.cedula, 30);
  const nombre = texto(req.body.nombre, 150);
  const direccion = texto(req.body.direccion, 300);
  const correo = texto(req.body.correo, 254);
  const telefono = texto(req.body.telefono, 30);
  const fechaAproximada = texto(req.body.fecha_entrega_aproximada, 10);
  let { descripcion, cantidad, costo } = req.body;

  descripcion = [].concat(descripcion || []);
  cantidad = [].concat(cantidad || []);
  costo = [].concat(costo || []);

  // Las filas totalmente vacias se ignoran; una fila a medias es un error (si se
  // descartara en silencio, el pedido quedaria guardado sin ese producto).
  const productos = descripcion
    .map((desc, i) => ({
      descripcion: texto(desc, 500),
      cantidad: parseInt(cantidad[i], 10),
      costo_unitario: dinero(costo[i]),
    }))
    .filter((p) => p.descripcion || Number.isFinite(p.costo_unitario));

  const hayProductoInvalido = productos.some(
    (p) =>
      !p.descripcion ||
      !(Number.isInteger(p.cantidad) && p.cantidad > 0 && p.cantidad <= 100000) ||
      !(Number.isFinite(p.costo_unitario) && p.costo_unitario <= 1e10)
  );

  const metodoPago = METODOS_PAGO.includes(req.body.metodo_pago) ? req.body.metodo_pago : 'efectivo';
  const ventaInmediata = req.body.venta_inmediata === '1';
  const enviarCorreoCliente = req.body.enviar_correo === '1';
  const hoy = hoyEnTienda();
  const fechaPedido = texto(req.body.fecha_pedido, 10) || hoy;

  if (!cedula || !nombre || !telefono) {
    return renderNuevoConError(res, 'La cédula, el nombre y el teléfono son obligatorios.', req.body);
  }

  if (correo && !CORREO_VALIDO.test(correo)) {
    return renderNuevoConError(res, 'El correo no está bien escrito. Ejemplo: nombre@gmail.com', req.body);
  }

  if (!FECHA_VALIDA.test(fechaPedido) || fechaPedido > hoy || fechaPedido < '2015-01-01') {
    return renderNuevoConError(res, 'La fecha del pedido no es válida (no puede ser una fecha futura).', req.body);
  }

  if (fechaAproximada && !FECHA_VALIDA.test(fechaAproximada)) {
    return renderNuevoConError(res, 'La fecha de entrega no es válida.', req.body);
  }

  if (productos.length > 200) {
    return renderNuevoConError(res, 'Demasiados productos en un solo pedido.', req.body);
  }

  if (productos.length === 0 || hayProductoInvalido) {
    return renderNuevoConError(res, 'Revisa los productos: cada uno necesita descripción, cantidad y precio.', req.body);
  }

  const anticipoIngresado = texto(req.body.anticipo, 20) ? dinero(req.body.anticipo) : 0;
  if (!ventaInmediata && !Number.isFinite(anticipoIngresado)) {
    return renderNuevoConError(res, 'El anticipo no es un valor válido.', req.body);
  }

  const totalPedido = productos.reduce((suma, p) => suma + p.cantidad * p.costo_unitario, 0);
  const anticipo = ventaInmediata ? totalPedido : Math.min(Math.max(anticipoIngresado, 0), totalPedido);

  // Pedido de hoy: se guarda la hora exacta, como siempre. Pedido de dias atras: se guarda
  // ese dia a mediodia (asi queda en el dia correcto en listas, ventas y PDF).
  const esPedidoAtrasado = fechaPedido !== hoy;
  const fechaCreacion = esPedidoAtrasado ? `${fechaPedido} 12:00:00` : null;

  const info = await db.run(
    `INSERT INTO pedidos (cedula, nombre, direccion, correo, telefono, estado, anticipo, metodo_pago, fecha_entrega_aproximada, venta_inmediata, fecha_creacion)
     VALUES (?, ?, ?, ?, ?, 'en_fabricacion', ?, ?, ?, ?, COALESCE(?, datetime('now')))`,
    [
      cedula,
      nombre,
      direccion,
      correo,
      telefono,
      anticipo,
      metodoPago,
      ventaInmediata ? null : (fechaAproximada || null),
      ventaInmediata ? 1 : 0,
      fechaCreacion,
    ]
  );
  const pedidoId = info.lastInsertRowid;

  await Promise.all(
    productos.map((p) =>
      db.run(
        `INSERT INTO productos (pedido_id, descripcion, cantidad, costo_unitario) VALUES (?, ?, ?, ?)`,
        [pedidoId, p.descripcion, p.cantidad, p.costo_unitario]
      )
    )
  );

  if (ventaInmediata) {
    // El cliente ya se llevo el pedido: se marca todo como listo/entregado de una vez,
    // sin pasar por fabricacion, y se envia un solo correo (agradecimiento + recibo).
    // Si es una venta de dias atras, tambien se entrego ese dia.
    const ahora = esPedidoAtrasado ? `${fechaPedido}T12:00:00.000Z` : new Date().toISOString();
    await Promise.all([
      db.run('UPDATE productos SET estado = ?, fecha_finalizado = ? WHERE pedido_id = ?', ['finalizado', ahora, pedidoId]),
      db.run(
        `UPDATE pedidos SET estado = 'entregado', archivado = 1, fecha_entregado = ?, fecha_fabricacion_finalizada = ? WHERE id = ?`,
        [ahora, ahora, pedidoId]
      ),
    ]);

    if (enviarCorreoCliente && correo) {
      enSegundoPlano(async () => {
        const { pedido, productos: productosGuardados } = await obtenerPedidoConProductos(pedidoId);
        await intentarEnviarCorreo(pedido, mensajes.mensajeEntregaFinal(pedido, productosGuardados));
      });
    }

    return res.redirect(`/historial/${pedidoId}`);
  }

  if (enviarCorreoCliente && correo) {
    // Se marca como enviado de una vez (el envio va en segundo plano); si Brevo falla o no
    // esta configurado, se corrige la marca para que el detalle diga la verdad.
    if (process.env.BREVO_API_KEY) {
      await db.run('UPDATE pedidos SET correo_confirmacion_enviado = 1 WHERE id = ?', [pedidoId]);
    }
    enSegundoPlano(async () => {
      const { pedido, productos: productosGuardados } = await obtenerPedidoConProductos(pedidoId);
      const enviado = await intentarEnviarCorreo(pedido, mensajes.mensajeConfirmacionPedido(pedido, productosGuardados));
      if (!enviado && process.env.BREVO_API_KEY) {
        await db.run('UPDATE pedidos SET correo_confirmacion_enviado = 0 WHERE id = ?', [pedidoId]);
      }
    });
  }

  res.redirect(`/pedidos/${pedidoId}?aviso=${enviarCorreoCliente && correo ? 'creado_con_correo' : 'creado'}`);
}));

// ---------- Detalle de un pedido ----------
router.get('/pedidos/:id', asyncHandler(async (req, res) => {
  const [datos, fotos] = await Promise.all([
    obtenerPedidoConProductos(req.params.id),
    obtenerFotos(req.params.id),
  ]);
  if (!datos) return paginaError(res, 404, 'Pedido no encontrado');
  if (datos.pedido.archivado) return res.redirect(`/historial/${datos.pedido.id}`);

  const { pedido, productos } = datos;

  res.render('pedidos/detalle', {
    pedido,
    productos,
    total: mensajes.calcularTotalPedido(productos),
    todosFinalizados: Boolean(pedido.fecha_fabricacion_finalizada),
    fotos,
    almacenFotos,
    mostrarFotos: req.query.mostrarFotos === '1',
    mensajes,
    aviso: obtenerAviso(req.query.aviso),
  });
}));

// ---------- Enviar la confirmacion despues de creado el pedido (si no se marco la casilla) ----------
router.post('/pedidos/:id/confirmacion/enviar', asyncHandler(async (req, res) => {
  const datos = await obtenerPedidoConProductos(req.params.id);
  if (!datos) return paginaError(res, 404, 'Pedido no encontrado');
  if (datos.pedido.archivado) return paginaError(res, 400, 'Este pedido ya fue entregado.');

  const resultado = await enviarCorreoManual(datos.pedido, mensajes.mensajeConfirmacionPedido(datos.pedido, datos.productos));
  if (resultado !== 'enviado') return res.redirect(`/pedidos/${req.params.id}?aviso=${resultado}`);

  await db.run('UPDATE pedidos SET correo_confirmacion_enviado = 1 WHERE id = ?', [req.params.id]);
  res.redirect(`/pedidos/${req.params.id}?aviso=confirmacion_enviada`);
}));

// ---------- Tiquete de trabajo para el taller (imagen PNG, sin precios) ----------
router.get('/pedidos/:id/tiquete', asyncHandler(async (req, res) => {
  const datos = await obtenerPedidoConProductos(req.params.id);
  if (!datos) return paginaError(res, 404, 'Pedido no encontrado');
  if (datos.pedido.venta_inmediata) {
    return paginaError(res, 400, 'Este pedido fue venta inmediata, no tiene tiquete de taller.');
  }

  const png = await generarTiquetePedidoPng(datos);
  res.setHeader('Content-Type', 'image/png');
  res.setHeader('Content-Disposition', `attachment; filename="Ansulais-pedido-${datos.pedido.id}-tiquete.png"`);
  res.send(png);
}));

// ---------- Notas internas (caracteristicas especiales, novedades con el cliente, etc.) ----------
router.post('/pedidos/:id/notas', asyncHandler(async (req, res) => {
  const pedido = await db.queryOne('SELECT id, archivado FROM pedidos WHERE id = ?', [req.params.id]);
  if (!pedido) return paginaError(res, 404, 'Pedido no encontrado');

  await db.run('UPDATE pedidos SET notas = ? WHERE id = ?', [texto(req.body.notas, 10000), req.params.id]);
  res.redirect(pedido.archivado ? `/historial/${req.params.id}` : `/pedidos/${req.params.id}?aviso=notas_guardadas`);
}));

// ---------- Eliminar un pedido definitivamente (no se puede deshacer) ----------
router.post('/pedidos/:id/eliminar', asyncHandler(async (req, res) => {
  const pedido = await db.queryOne('SELECT id FROM pedidos WHERE id = ?', [req.params.id]);
  if (!pedido) return paginaError(res, 404, 'Pedido no encontrado');

  const fotos = await db.query('SELECT nombre_archivo, url FROM fotos WHERE pedido_id = ?', [req.params.id]);
  for (const foto of fotos) {
    if (foto.url && foto.nombre_archivo) {
      almacenFotos.eliminarFoto(foto.nombre_archivo).catch((err) => console.error('No se pudo borrar de Cloudinary:', err.message));
    } else if (foto.nombre_archivo) {
      fs.unlink(rutaUploadLocal(foto.nombre_archivo), () => {});
    }
  }

  await db.run('DELETE FROM pedidos WHERE id = ?', [req.params.id]);
  console.warn(`[auditoria] Pedido ${req.params.id} eliminado desde ${req.ip}`);
  res.redirect('/pedidos');
}));

// ---------- Cambiar estado de un producto (checklist interno) ----------
router.post('/pedidos/:id/productos/:productoId/estado', asyncHandler(async (req, res) => {
  const { estado } = req.body;
  if (!['en_fabricacion', 'finalizado'].includes(estado)) {
    return paginaError(res, 400, 'Estado invalido');
  }

  const [datos, producto] = await Promise.all([
    obtenerPedidoConProductos(req.params.id),
    db.queryOne('SELECT id FROM productos WHERE id = ? AND pedido_id = ?', [req.params.productoId, req.params.id]),
  ]);
  if (!datos) return paginaError(res, 404, 'Pedido no encontrado');
  if (!producto) return paginaError(res, 404, 'Producto no encontrado');

  // El cambio y la relectura de los productos van en un solo viaje a la base de datos.
  const fechaFinalizado = estado === 'finalizado' ? new Date().toISOString() : null;
  const [, productosActualizados] = await db.lote([
    [`UPDATE productos SET estado = ?, fecha_finalizado = ? WHERE id = ? AND pedido_id = ?`,
      [estado, fechaFinalizado, req.params.productoId, req.params.id]],
    ['SELECT estado FROM productos WHERE pedido_id = ?', [req.params.id]],
  ]);

  let seccion = 'fabricacion';

  // Marcar productos nunca le escribe al cliente. Cuando TODO el pedido esta listo, en
  // pantalla aparece la opcion de enviarle el correo (ver /aviso-listo/enviar).
  if (estado === 'finalizado') {
    if (todosFinalizados(productosActualizados) && !datos.pedido.fecha_fabricacion_finalizada) {
      await db.run('UPDATE pedidos SET fecha_fabricacion_finalizada = ? WHERE id = ?', [new Date().toISOString(), req.params.id]);
      seccion = 'avisar';
    }
  } else if (datos.pedido.fecha_fabricacion_finalizada) {
    // Se reabrio un producto que ya estaba todo finalizado: ya no aplica hasta que vuelvan a terminarlo.
    await db.run('UPDATE pedidos SET fecha_fabricacion_finalizada = NULL WHERE id = ?', [req.params.id]);
  }

  res.redirect(`/pedidos/${req.params.id}#${seccion}`);
}));

// ---------- Enviar el correo "tu pedido esta listo" (solo con el boton, nunca automatico) ----------
router.post('/pedidos/:id/aviso-listo/enviar', asyncHandler(async (req, res) => {
  const datos = await obtenerPedidoConProductos(req.params.id);
  if (!datos) return paginaError(res, 404, 'Pedido no encontrado');
  if (datos.pedido.archivado) return paginaError(res, 400, 'Este pedido ya fue entregado.');
  if (!datos.pedido.fecha_fabricacion_finalizada || !todosFinalizados(datos.productos)) {
    return paginaError(res, 400, 'Todavía hay productos en fabricación. No se envió ningún correo.');
  }

  const resultado = await enviarCorreoManual(datos.pedido, mensajes.mensajeTodosFinalizados(datos.pedido));
  if (resultado !== 'enviado') return res.redirect(`/pedidos/${req.params.id}?aviso=${resultado}`);

  await db.run('UPDATE pedidos SET fecha_aviso_listo_enviado = ? WHERE id = ?', [new Date().toISOString(), req.params.id]);
  res.redirect(`/pedidos/${req.params.id}?aviso=listo_enviado`);
}));

// ---------- Fecha de entrega acordada ----------
router.post('/pedidos/:id/fecha-entrega', asyncHandler(async (req, res) => {
  const datos = await obtenerPedidoConProductos(req.params.id);
  if (!datos) return paginaError(res, 404, 'Pedido no encontrado');
  if (!datos.pedido.fecha_fabricacion_finalizada) {
    return paginaError(res, 400, 'Todos los productos deben estar finalizados antes de fijar la fecha de entrega.');
  }

  const fecha_entrega = texto(req.body.fecha_entrega, 10);
  if (!FECHA_VALIDA.test(fecha_entrega)) return paginaError(res, 400, 'Fecha invalida');

  // Si cambia la fecha, el recordatorio enviado antes ya no vale: queda pendiente de nuevo.
  const recordatorio = fecha_entrega === datos.pedido.fecha_entrega_acordada ? datos.pedido.fecha_recordatorio_enviado : null;
  await db.run(
    'UPDATE pedidos SET fecha_entrega_acordada = ?, fecha_recordatorio_enviado = ? WHERE id = ?',
    [fecha_entrega, recordatorio, req.params.id]
  );
  res.redirect(`/pedidos/${req.params.id}#entrega`);
}));

// ---------- Enviar el recordatorio (un clic, envio real, sin copiar/pegar) ----------
router.post('/pedidos/:id/recordatorio/enviar', asyncHandler(async (req, res) => {
  const datos = await obtenerPedidoConProductos(req.params.id);
  if (!datos) return paginaError(res, 404, 'Pedido no encontrado');
  if (!datos.pedido.fecha_entrega_acordada) {
    return paginaError(res, 400, 'Falta fijar la fecha de entrega antes de enviar el recordatorio.');
  }

  const resultado = await enviarCorreoManual(datos.pedido, mensajes.mensajeRecordatorioEntrega(datos.pedido));
  if (resultado !== 'enviado') return res.redirect(`/pedidos/${req.params.id}?aviso=${resultado}`);

  await db.run('UPDATE pedidos SET fecha_recordatorio_enviado = ? WHERE id = ?', [new Date().toISOString(), req.params.id]);
  res.redirect(`/pedidos/${req.params.id}?aviso=recordatorio_enviado`);
}));

// ---------- Marcar "en ruta" y avisar al cliente (un clic, envio real) ----------
router.post('/pedidos/:id/en-ruta/enviar', asyncHandler(async (req, res) => {
  const datos = await obtenerPedidoConProductos(req.params.id);
  if (!datos) return paginaError(res, 404, 'Pedido no encontrado');
  if (!datos.pedido.fecha_entrega_acordada) {
    return paginaError(res, 400, 'Falta fijar la fecha de entrega antes de marcar el pedido en ruta.');
  }

  const resultado = await enviarCorreoManual(datos.pedido, mensajes.mensajeEnRuta(datos.pedido));
  if (resultado !== 'enviado') return res.redirect(`/pedidos/${req.params.id}?aviso=${resultado}`);

  await db.run('UPDATE pedidos SET fecha_en_ruta = ? WHERE id = ?', [new Date().toISOString(), req.params.id]);
  res.redirect(`/pedidos/${req.params.id}?aviso=en_ruta_enviado`);
}));

// ---------- Marcar "en ruta" sin enviar correo (cliente sin correo, o avisado por WhatsApp) ----------
router.post('/pedidos/:id/en-ruta/marcar', asyncHandler(async (req, res) => {
  const pedido = await db.queryOne('SELECT fecha_entrega_acordada FROM pedidos WHERE id = ?', [req.params.id]);
  if (!pedido) return paginaError(res, 404, 'Pedido no encontrado');
  if (!pedido.fecha_entrega_acordada) {
    return paginaError(res, 400, 'Falta fijar la fecha de entrega antes de marcar el pedido en ruta.');
  }

  await db.run('UPDATE pedidos SET fecha_en_ruta = ? WHERE id = ?', [new Date().toISOString(), req.params.id]);
  res.redirect(`/pedidos/${req.params.id}?aviso=en_ruta`);
}));

// ---------- Fotos: subir, ver, eliminar ----------
router.post('/pedidos/:id/fotos', subirFoto.array('fotos', 10), verificarCsrf, asyncHandler(async (req, res) => {
  const pedido = await db.queryOne('SELECT id, archivado FROM pedidos WHERE id = ?', [req.params.id]);
  if (!pedido) return paginaError(res, 404, 'Pedido no encontrado');

  const archivos = req.files || [];
  const validos = await Promise.all(archivos.map((file) => esImagenValida(file.buffer)));
  if (validos.includes(false)) {
    console.warn(`[seguridad] Archivo que no es imagen rechazado en pedido ${req.params.id} desde ${req.ip}`);
    return paginaError(res, 400, 'Uno de los archivos no es una imagen valida. No se subio nada.');
  }

  // Todas las fotos suben a la vez (no una tras otra) y se registran en un solo viaje.
  const subidas = await Promise.all(archivos.map((file) => almacenFotos.subirFoto(file.buffer, req.params.id)));
  if (subidas.length > 0) {
    await db.lote(subidas.map((resultado, i) => [
      `INSERT INTO fotos (pedido_id, categoria, nombre_archivo, nombre_original, url) VALUES (?, 'general', ?, ?, ?)`,
      [req.params.id, resultado.public_id, texto(archivos[i].originalname, 200), resultado.secure_url],
    ]));
  }

  const destino = pedido.archivado ? `/historial/${req.params.id}` : `/pedidos/${req.params.id}`;
  res.redirect(`${destino}?mostrarFotos=1`);
}));

router.get('/pedidos/:id/fotos/:fotoId/archivo', asyncHandler(async (req, res) => {
  const foto = await db.queryOne(
    'SELECT * FROM fotos WHERE id = ? AND pedido_id = ?',
    [req.params.fotoId, req.params.id]
  );
  if (!foto) return paginaError(res, 404, 'Foto no encontrada');
  if (foto.url) return res.redirect(foto.url);
  res.sendFile(rutaUploadLocal(foto.nombre_archivo));
}));

router.post('/pedidos/:id/fotos/:fotoId/eliminar', asyncHandler(async (req, res) => {
  const pedido = await db.queryOne('SELECT id, archivado FROM pedidos WHERE id = ?', [req.params.id]);
  if (!pedido) return paginaError(res, 404, 'Pedido no encontrado');

  const foto = await db.queryOne(
    'SELECT * FROM fotos WHERE id = ? AND pedido_id = ?',
    [req.params.fotoId, req.params.id]
  );
  if (foto) {
    if (foto.url && foto.nombre_archivo) {
      await almacenFotos.eliminarFoto(foto.nombre_archivo).catch((err) => console.error('No se pudo borrar de Cloudinary:', err.message));
    } else if (foto.nombre_archivo) {
      fs.unlink(rutaUploadLocal(foto.nombre_archivo), () => {});
    }
    await db.run('DELETE FROM fotos WHERE id = ?', [foto.id]);
    console.warn(`[auditoria] Foto ${foto.id} del pedido ${req.params.id} eliminada desde ${req.ip}`);
  }

  const destino = pedido.archivado ? `/historial/${req.params.id}` : `/pedidos/${req.params.id}`;
  res.redirect(`${destino}?mostrarFotos=1`);
}));

// ---------- Marcar como entregado (archiva el pedido) ----------
router.post('/pedidos/:id/entregar', asyncHandler(async (req, res) => {
  const datos = await obtenerPedidoConProductos(req.params.id);
  if (!datos) return paginaError(res, 404, 'Pedido no encontrado');
  if (!datos.pedido.fecha_fabricacion_finalizada) {
    return paginaError(res, 400, 'Todos los productos deben estar finalizados antes de marcar como entregado.');
  }

  const fechaEntregado = new Date().toISOString();
  await db.run(
    `UPDATE pedidos SET estado = 'entregado', archivado = 1, fecha_entregado = ? WHERE id = ?`,
    [fechaEntregado, req.params.id]
  );

  const pedidoActualizado = { ...datos.pedido, estado: 'entregado', archivado: 1, fecha_entregado: fechaEntregado };
  enSegundoPlano(() => intentarEnviarCorreo(pedidoActualizado, mensajes.mensajeEntregaFinal(pedidoActualizado, datos.productos)));

  res.redirect(`/historial/${req.params.id}`);
}));

module.exports = router;
