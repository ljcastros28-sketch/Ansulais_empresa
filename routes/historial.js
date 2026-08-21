const express = require('express');
const db = require('../db/database');
const mensajes = require('../utils/mensajes');
const asyncHandler = require('../utils/asyncHandler');

const router = express.Router();

router.get('/historial', asyncHandler(async (req, res) => {
  const pedidos = await db.query('SELECT * FROM pedidos WHERE archivado = 1 ORDER BY fecha_entregado DESC');

  const pedidosConTotal = [];
  for (const pedido of pedidos) {
    const productos = await db.query('SELECT * FROM productos WHERE pedido_id = ?', [pedido.id]);
    pedidosConTotal.push({ ...pedido, total: mensajes.calcularTotalPedido(productos) });
  }

  res.render('historial/lista', { pedidos: pedidosConTotal });
}));

router.get('/historial/:id', asyncHandler(async (req, res) => {
  const pedido = await db.queryOne('SELECT * FROM pedidos WHERE id = ?', [req.params.id]);
  if (!pedido) return res.status(404).send('Pedido no encontrado');

  const productos = await db.query('SELECT * FROM productos WHERE pedido_id = ? ORDER BY id', [pedido.id]);
  const fotos = await db.query('SELECT * FROM fotos WHERE pedido_id = ? ORDER BY fecha_subida DESC', [pedido.id]);

  res.render('historial/detalle', {
    pedido,
    productos,
    total: mensajes.calcularTotalPedido(productos),
    fotos,
    mostrarFotos: req.query.mostrarFotos === '1',
    mensajes,
  });
}));

module.exports = router;
