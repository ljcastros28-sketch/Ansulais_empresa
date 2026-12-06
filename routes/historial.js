const express = require('express');
const db = require('../db/database');
const mensajes = require('../utils/mensajes');
const asyncHandler = require('../utils/asyncHandler');
const paginaError = require('../utils/paginaError');
const { obtenerAviso } = require('../utils/avisos');
const almacenFotos = require('../utils/almacenFotos');
const { generarPdfHistorial } = require('../utils/pdfHistorial');

const router = express.Router();

router.get('/historial', asyncHandler(async (req, res) => {
  // Una sola consulta con JOIN en vez de una por pedido (N+1).
  const pedidos = await db.query(`
    SELECT p.*, COALESCE(SUM(pr.cantidad * pr.costo_unitario), 0) AS total
    FROM pedidos p
    LEFT JOIN productos pr ON pr.pedido_id = p.id
    WHERE p.archivado = 1
    GROUP BY p.id
    ORDER BY p.fecha_entregado DESC
  `);

  res.render('historial/lista', { pedidos, mensajes });
}));

// IMPORTANTE: esta ruta va antes de "/historial/:id" para que "pdf" no se interprete como un id.
router.get('/historial/pdf', asyncHandler(async (req, res) => {
  const mes = req.query.mes;
  if (!/^\d{4}-\d{2}$/.test(mes || '')) {
    return paginaError(res, 400, 'Falta indicar el mes (formato AAAA-MM).');
  }

  const pedidosBase = await db.query(
    `SELECT * FROM pedidos WHERE archivado = 1 AND fecha_entregado LIKE ? ORDER BY fecha_entregado ASC`,
    [`${mes}%`]
  );

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="Ansulais-historial-${mes}.pdf"`);

  await generarPdfHistorial({
    mes,
    pedidosBase,
    obtenerDetalle: async (pedidoId) => {
      const [productos, fotos] = await Promise.all([
        db.query('SELECT * FROM productos WHERE pedido_id = ? ORDER BY id', [pedidoId]),
        db.query('SELECT * FROM fotos WHERE pedido_id = ? ORDER BY fecha_subida ASC', [pedidoId]),
      ]);
      return { productos, fotos };
    },
    salida: res,
  });
}));

router.get('/historial/:id', asyncHandler(async (req, res) => {
  // El pedido, sus productos y sus fotos no dependen entre si: se piden en paralelo
  // para no sumar tres viajes de red seguidos a la base de datos en la nube.
  const [pedido, productos, fotos] = await Promise.all([
    db.queryOne('SELECT * FROM pedidos WHERE id = ?', [req.params.id]),
    db.query('SELECT * FROM productos WHERE pedido_id = ? ORDER BY id', [req.params.id]),
    db.query('SELECT * FROM fotos WHERE pedido_id = ? ORDER BY fecha_subida DESC', [req.params.id]),
  ]);
  if (!pedido) return paginaError(res, 404, 'Pedido no encontrado');

  res.render('historial/detalle', {
    pedido,
    productos,
    total: mensajes.calcularTotalPedido(productos),
    fotos,
    almacenFotos,
    aviso: obtenerAviso(req.query.aviso),
    mostrarFotos: req.query.mostrarFotos === '1',
    mensajes,
  });
}));

module.exports = router;
