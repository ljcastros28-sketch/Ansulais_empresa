const express = require('express');
const db = require('../db/database');
const mensajes = require('../utils/mensajes');
const { agruparVentas } = require('../utils/ventas');
const asyncHandler = require('../utils/asyncHandler');

const router = express.Router();

router.get('/ventas', asyncHandler(async (req, res) => {
  const periodosValidos = ['semanal', 'mensual', 'anual'];
  const periodo = periodosValidos.includes(req.query.periodo) ? req.query.periodo : 'mensual';

  const pedidos = await db.query(
    `SELECT p.id, p.fecha_creacion, COALESCE(SUM(pr.cantidad * pr.costo_unitario), 0) AS total
     FROM pedidos p
     LEFT JOIN productos pr ON pr.pedido_id = p.id
     GROUP BY p.id`
  );

  const grupos = agruparVentas(pedidos, periodo);
  const totalGeneral = pedidos.reduce((suma, p) => suma + p.total, 0);

  // Grafico: los ultimos 12 periodos, en orden cronologico (mas antiguo primero).
  const grupoGrafico = grupos.slice(0, 12).reverse();

  res.render('ventas', {
    periodo,
    grupos,
    grupoGrafico,
    totalGeneral,
    totalPedidos: pedidos.length,
    mensajes,
  });
}));

module.exports = router;
