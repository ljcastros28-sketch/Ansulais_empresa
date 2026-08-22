const fs = require('fs');
const path = require('path');
const express = require('express');
const multer = require('multer');
const db = require('../db/database');
const mensajes = require('../utils/mensajes');
const { enviarCorreo } = require('../utils/email');
const asyncHandler = require('../utils/asyncHandler');
const almacenFotos = require('../utils/almacenFotos');
const { generarTiquetePedidoPng } = require('../utils/ticketPedido');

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
async function intentarEnviarCorreo(pedido, msg, attachments) {
  if (!pedido.correo) return;
  try {
    await enviarCorreo({ to: pedido.correo, subject: msg.asunto, body: msg.cuerpo, attachments });
  } catch (err) {
    console.error('No se pudo enviar el correo automatico:', err.message);
  }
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
  res.render('pedidos/nuevo', { error: null, valores: null });
});

const METODOS_PAGO = ['efectivo', 'tarjeta', 'transferencia', 'addi'];

router.post('/pedidos/nuevo', asyncHandler(async (req, res) => {
  const { cedula, nombre, direccion, correo, telefono, fecha_entrega_aproximada } = req.body;
  let { descripcion, cantidad, costo } = req.body;

  descripcion = [].concat(descripcion || []);
  cantidad = [].concat(cantidad || []);
  costo = [].concat(costo || []);

  const productos = descripcion
    .map((desc, i) => ({
      descripcion: (desc || '').trim(),
      cantidad: parseInt(cantidad[i], 10),
      costo_unitario: parseFloat(costo[i]),
    }))
    .filter((p) => p.descripcion && Number.isFinite(p.cantidad) && Number.isFinite(p.costo_unitario));

  const metodoPago = METODOS_PAGO.includes(req.body.metodo_pago) ? req.body.metodo_pago : 'efectivo';
  const ventaInmediata = req.body.venta_inmediata === '1';

  if (!cedula || !nombre || !telefono) {
    return res.render('pedidos/nuevo', {
      error: 'Cedula, nombre y telefono son obligatorios.',
      valores: req.body,
    });
  }

  if (productos.length === 0) {
    return res.render('pedidos/nuevo', {
      error: 'Agrega al menos un producto valido (descripcion, cantidad y costo).',
      valores: req.body,
    });
  }

  const totalPedido = productos.reduce((suma, p) => suma + p.cantidad * p.costo_unitario, 0);
  const anticipo = ventaInmediata ? totalPedido : parseFloat(req.body.anticipo) || 0;

  const info = await db.run(
    `INSERT INTO pedidos (cedula, nombre, direccion, correo, telefono, estado, anticipo, metodo_pago, fecha_entrega_aproximada, venta_inmediata)
     VALUES (?, ?, ?, ?, ?, 'en_fabricacion', ?, ?, ?, ?)`,
    [
      cedula.trim(),
      nombre.trim(),
      (direccion || '').trim(),
      (correo || '').trim(),
      telefono.trim(),
      anticipo,
      metodoPago,
      ventaInmediata ? null : (fecha_entrega_aproximada || null),
      ventaInmediata ? 1 : 0,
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
    const ahora = new Date().toISOString();
    await Promise.all([
      db.run('UPDATE productos SET estado = ?, fecha_finalizado = ? WHERE pedido_id = ?', ['finalizado', ahora, pedidoId]),
      db.run(
        `UPDATE pedidos SET estado = 'entregado', archivado = 1, fecha_entregado = ?, fecha_fabricacion_finalizada = ? WHERE id = ?`,
        [ahora, ahora, pedidoId]
      ),
    ]);

    const { pedido, productos: productosGuardados } = await obtenerPedidoConProductos(pedidoId);
    const msg = mensajes.mensajeEntregaFinal(pedido, productosGuardados);
    await intentarEnviarCorreo(pedido, msg);

    return res.redirect(`/historial/${pedidoId}`);
  }

  const { pedido, productos: productosGuardados } = await obtenerPedidoConProductos(pedidoId);
  const msg = mensajes.mensajeConfirmacionPedido(pedido, productosGuardados);
  await intentarEnviarCorreo(pedido, msg);
  await db.run('UPDATE pedidos SET correo_confirmacion_enviado = 1 WHERE id = ?', [pedidoId]);

  res.redirect(`/pedidos/${pedidoId}?mostrarConfirmacion=1`);
}));

// ---------- Detalle de un pedido ----------
router.get('/pedidos/:id', asyncHandler(async (req, res) => {
  const [datos, fotos] = await Promise.all([
    obtenerPedidoConProductos(req.params.id),
    obtenerFotos(req.params.id),
  ]);
  if (!datos) return res.status(404).send('Pedido no encontrado');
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
    mostrarConfirmacion: req.query.mostrarConfirmacion === '1',
    mostrarMensajeProducto: req.query.mostrarMensajeProducto ? Number(req.query.mostrarMensajeProducto) : null,
    mostrarTodosFinalizados: req.query.mostrarTodosFinalizados === '1',
    mostrarRecordatorio: req.query.mostrarRecordatorio === '1',
    recordatorioEnviado: req.query.recordatorioEnviado === '1',
    recordatorioError: req.query.recordatorioError || null,
    enRutaEnviado: req.query.enRutaEnviado === '1',
    enRutaError: req.query.enRutaError || null,
  });
}));

// ---------- Tiquete de trabajo para el taller (imagen PNG, sin precios) ----------
router.get('/pedidos/:id/tiquete', asyncHandler(async (req, res) => {
  const datos = await obtenerPedidoConProductos(req.params.id);
  if (!datos) return res.status(404).send('Pedido no encontrado');
  if (datos.pedido.venta_inmediata) {
    return res.status(400).send('Este pedido fue venta inmediata, no tiene tiquete de taller.');
  }

  const png = await generarTiquetePedidoPng(datos);
  res.setHeader('Content-Type', 'image/png');
  res.setHeader('Content-Disposition', `attachment; filename="Ansulais-pedido-${datos.pedido.id}-tiquete.png"`);
  res.send(png);
}));

// ---------- Notas internas (caracteristicas especiales, novedades con el cliente, etc.) ----------
router.post('/pedidos/:id/notas', asyncHandler(async (req, res) => {
  const pedido = await db.queryOne('SELECT id, archivado FROM pedidos WHERE id = ?', [req.params.id]);
  if (!pedido) return res.status(404).send('Pedido no encontrado');

  await db.run('UPDATE pedidos SET notas = ? WHERE id = ?', [req.body.notas || '', req.params.id]);
  res.redirect(pedido.archivado ? `/historial/${req.params.id}` : `/pedidos/${req.params.id}`);
}));

// ---------- Eliminar un pedido definitivamente (no se puede deshacer) ----------
router.post('/pedidos/:id/eliminar', asyncHandler(async (req, res) => {
  const pedido = await db.queryOne('SELECT id FROM pedidos WHERE id = ?', [req.params.id]);
  if (!pedido) return res.status(404).send('Pedido no encontrado');

  const fotos = await db.query('SELECT nombre_archivo, url FROM fotos WHERE pedido_id = ?', [req.params.id]);
  for (const foto of fotos) {
    if (foto.url && foto.nombre_archivo) {
      almacenFotos.eliminarFoto(foto.nombre_archivo).catch((err) => console.error('No se pudo borrar de Cloudinary:', err.message));
    } else if (foto.nombre_archivo) {
      fs.unlink(path.join(UPLOADS_DIR, foto.nombre_archivo), () => {});
    }
  }

  await db.run('DELETE FROM pedidos WHERE id = ?', [req.params.id]);
  res.redirect('/pedidos');
}));

// ---------- Cambiar estado de un producto (checklist interno) ----------
router.post('/pedidos/:id/productos/:productoId/estado', asyncHandler(async (req, res) => {
  const { estado } = req.body;
  if (!['en_fabricacion', 'finalizado'].includes(estado)) {
    return res.status(400).send('Estado invalido');
  }

  const datos = await obtenerPedidoConProductos(req.params.id);
  if (!datos) return res.status(404).send('Pedido no encontrado');

  const productoActualizado = await db.queryOne(
    'SELECT * FROM productos WHERE id = ? AND pedido_id = ?',
    [req.params.productoId, req.params.id]
  );
  if (!productoActualizado) return res.status(404).send('Producto no encontrado');

  const fechaFinalizado = estado === 'finalizado' ? new Date().toISOString() : null;
  await db.run(
    `UPDATE productos SET estado = ?, fecha_finalizado = ? WHERE id = ? AND pedido_id = ?`,
    [estado, fechaFinalizado, req.params.productoId, req.params.id]
  );

  let query = '';

  if (estado === 'finalizado') {
    const msgProducto = mensajes.mensajeProductoFinalizado(datos.pedido, productoActualizado);
    await intentarEnviarCorreo(datos.pedido, msgProducto);
    query = `?mostrarMensajeProducto=${req.params.productoId}`;

    const productosActualizados = await db.query('SELECT * FROM productos WHERE pedido_id = ?', [req.params.id]);
    if (todosFinalizados(productosActualizados) && !datos.pedido.fecha_fabricacion_finalizada) {
      await db.run('UPDATE pedidos SET fecha_fabricacion_finalizada = ? WHERE id = ?', [
        new Date().toISOString(),
        req.params.id,
      ]);
      const pedidoActualizado = await db.queryOne('SELECT * FROM pedidos WHERE id = ?', [req.params.id]);
      const msgTodos = mensajes.mensajeTodosFinalizados(pedidoActualizado);
      await intentarEnviarCorreo(pedidoActualizado, msgTodos);
      query = '?mostrarTodosFinalizados=1';
    }
  } else if (datos.pedido.fecha_fabricacion_finalizada) {
    // Se reabrio un producto que ya estaba todo finalizado: ya no aplica hasta que vuelvan a terminarlo.
    await db.run('UPDATE pedidos SET fecha_fabricacion_finalizada = NULL WHERE id = ?', [req.params.id]);
  }

  res.redirect(`/pedidos/${req.params.id}${query}`);
}));

// ---------- Fecha de entrega acordada ----------
router.post('/pedidos/:id/fecha-entrega', asyncHandler(async (req, res) => {
  const datos = await obtenerPedidoConProductos(req.params.id);
  if (!datos) return res.status(404).send('Pedido no encontrado');
  if (!datos.pedido.fecha_fabricacion_finalizada) {
    return res.status(400).send('Todos los productos deben estar finalizados antes de fijar la fecha de entrega.');
  }

  const { fecha_entrega } = req.body;
  if (!fecha_entrega) return res.status(400).send('Fecha invalida');

  await db.run('UPDATE pedidos SET fecha_entrega_acordada = ? WHERE id = ?', [fecha_entrega, req.params.id]);
  res.redirect(`/pedidos/${req.params.id}?mostrarRecordatorio=1`);
}));

// ---------- Enviar el recordatorio (un clic, envio real, sin copiar/pegar) ----------
router.post('/pedidos/:id/recordatorio/enviar', asyncHandler(async (req, res) => {
  const datos = await obtenerPedidoConProductos(req.params.id);
  if (!datos) return res.status(404).send('Pedido no encontrado');
  if (!datos.pedido.fecha_entrega_acordada) {
    return res.status(400).send('Falta fijar la fecha de entrega antes de enviar el recordatorio.');
  }
  if (!datos.pedido.correo) {
    return res.redirect(`/pedidos/${req.params.id}?recordatorioError=sin_correo`);
  }

  const msg = mensajes.mensajeRecordatorioEntrega(datos.pedido);
  let resultado;
  try {
    resultado = await enviarCorreo({ to: datos.pedido.correo, subject: msg.asunto, body: msg.cuerpo });
  } catch (err) {
    console.error('No se pudo enviar el recordatorio:', err.message);
    return res.redirect(`/pedidos/${req.params.id}?recordatorioError=envio_fallido`);
  }

  if (!resultado.enviado) {
    return res.redirect(`/pedidos/${req.params.id}?recordatorioError=no_configurado`);
  }

  await db.run('UPDATE pedidos SET fecha_recordatorio_enviado = ? WHERE id = ?', [new Date().toISOString(), req.params.id]);
  res.redirect(`/pedidos/${req.params.id}?recordatorioEnviado=1`);
}));

// ---------- Marcar "en ruta" y avisar al cliente (un clic, envio real) ----------
router.post('/pedidos/:id/en-ruta/enviar', asyncHandler(async (req, res) => {
  const datos = await obtenerPedidoConProductos(req.params.id);
  if (!datos) return res.status(404).send('Pedido no encontrado');
  if (!datos.pedido.fecha_entrega_acordada) {
    return res.status(400).send('Falta fijar la fecha de entrega antes de marcar el pedido en ruta.');
  }
  if (!datos.pedido.correo) {
    return res.redirect(`/pedidos/${req.params.id}?enRutaError=sin_correo`);
  }

  const msg = mensajes.mensajeEnRuta(datos.pedido);
  let resultado;
  try {
    resultado = await enviarCorreo({ to: datos.pedido.correo, subject: msg.asunto, body: msg.cuerpo });
  } catch (err) {
    console.error('No se pudo enviar el aviso de en ruta:', err.message);
    return res.redirect(`/pedidos/${req.params.id}?enRutaError=envio_fallido`);
  }

  if (!resultado.enviado) {
    return res.redirect(`/pedidos/${req.params.id}?enRutaError=no_configurado`);
  }

  await db.run('UPDATE pedidos SET fecha_en_ruta = ? WHERE id = ?', [new Date().toISOString(), req.params.id]);
  res.redirect(`/pedidos/${req.params.id}?enRutaEnviado=1`);
}));

// ---------- Fotos: subir, ver, eliminar ----------
router.post('/pedidos/:id/fotos', subirFoto.array('fotos', 10), asyncHandler(async (req, res) => {
  const pedido = await db.queryOne('SELECT id, archivado FROM pedidos WHERE id = ?', [req.params.id]);
  if (!pedido) return res.status(404).send('Pedido no encontrado');

  for (const file of req.files || []) {
    const resultado = await almacenFotos.subirFoto(file.buffer, req.params.id);
    await db.run(
      `INSERT INTO fotos (pedido_id, categoria, nombre_archivo, nombre_original, url) VALUES (?, 'general', ?, ?, ?)`,
      [req.params.id, resultado.public_id, file.originalname, resultado.secure_url]
    );
  }

  const destino = pedido.archivado ? `/historial/${req.params.id}` : `/pedidos/${req.params.id}`;
  res.redirect(`${destino}?mostrarFotos=1`);
}));

router.get('/pedidos/:id/fotos/:fotoId/archivo', asyncHandler(async (req, res) => {
  const foto = await db.queryOne(
    'SELECT * FROM fotos WHERE id = ? AND pedido_id = ?',
    [req.params.fotoId, req.params.id]
  );
  if (!foto) return res.status(404).send('Foto no encontrada');
  if (foto.url) return res.redirect(foto.url);
  res.sendFile(path.join(UPLOADS_DIR, foto.nombre_archivo));
}));

router.post('/pedidos/:id/fotos/:fotoId/eliminar', asyncHandler(async (req, res) => {
  const pedido = await db.queryOne('SELECT id, archivado FROM pedidos WHERE id = ?', [req.params.id]);
  if (!pedido) return res.status(404).send('Pedido no encontrado');

  const foto = await db.queryOne(
    'SELECT * FROM fotos WHERE id = ? AND pedido_id = ?',
    [req.params.fotoId, req.params.id]
  );
  if (foto) {
    if (foto.url && foto.nombre_archivo) {
      await almacenFotos.eliminarFoto(foto.nombre_archivo).catch((err) => console.error('No se pudo borrar de Cloudinary:', err.message));
    } else if (foto.nombre_archivo) {
      fs.unlink(path.join(UPLOADS_DIR, foto.nombre_archivo), () => {});
    }
    await db.run('DELETE FROM fotos WHERE id = ?', [foto.id]);
  }

  const destino = pedido.archivado ? `/historial/${req.params.id}` : `/pedidos/${req.params.id}`;
  res.redirect(`${destino}?mostrarFotos=1`);
}));

// ---------- Marcar como entregado (archiva el pedido) ----------
router.post('/pedidos/:id/entregar', asyncHandler(async (req, res) => {
  const datos = await obtenerPedidoConProductos(req.params.id);
  if (!datos) return res.status(404).send('Pedido no encontrado');
  if (!datos.pedido.fecha_fabricacion_finalizada) {
    return res.status(400).send('Todos los productos deben estar finalizados antes de marcar como entregado.');
  }

  await db.run(
    `UPDATE pedidos SET estado = 'entregado', archivado = 1, fecha_entregado = ? WHERE id = ?`,
    [new Date().toISOString(), req.params.id]
  );

  const pedidoActualizado = await db.queryOne('SELECT * FROM pedidos WHERE id = ?', [req.params.id]);
  const msg = mensajes.mensajeEntregaFinal(pedidoActualizado, datos.productos);
  await intentarEnviarCorreo(pedidoActualizado, msg);

  res.redirect(`/historial/${req.params.id}`);
}));

module.exports = router;
