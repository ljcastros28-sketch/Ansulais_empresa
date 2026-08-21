// Copia una sola vez los datos del archivo SQLite local (db/ansulais.db) hacia Turso.
// Uso: node scripts/migrar-a-turso.js

require('dotenv').config();
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const db = require('../db/database');

const RUTA_LOCAL = path.join(__dirname, '..', 'db', 'ansulais.db');

async function main() {
  console.log('Preparando esquema en Turso...');
  await db.crearEsquema();

  const local = new DatabaseSync(RUTA_LOCAL);

  const pedidos = local.prepare('SELECT * FROM pedidos ORDER BY id').all();
  const productos = local.prepare('SELECT * FROM productos ORDER BY id').all();
  const fotos = local.prepare('SELECT * FROM fotos ORDER BY id').all();

  console.log(`Encontrados: ${pedidos.length} pedidos, ${productos.length} productos, ${fotos.length} fotos.`);

  for (const p of pedidos) {
    await db.run(
      `INSERT INTO pedidos
        (id, cedula, nombre, direccion, correo, telefono, fecha_creacion, fecha_entrega_acordada,
         estado, fecha_entregado, archivado, fecha_fabricacion_finalizada, correo_confirmacion_enviado,
         fecha_recordatorio_enviado, notas, anticipo, metodo_pago)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        p.id, p.cedula, p.nombre, p.direccion, p.correo, p.telefono, p.fecha_creacion,
        p.fecha_entrega_acordada, p.estado, p.fecha_entregado, p.archivado,
        p.fecha_fabricacion_finalizada, p.correo_confirmacion_enviado, p.fecha_recordatorio_enviado,
        p.notas, p.anticipo, p.metodo_pago,
      ]
    );
  }
  console.log(`${pedidos.length} pedidos migrados.`);

  for (const prod of productos) {
    await db.run(
      `INSERT INTO productos (id, pedido_id, descripcion, cantidad, costo_unitario, estado, fecha_finalizado)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [prod.id, prod.pedido_id, prod.descripcion, prod.cantidad, prod.costo_unitario, prod.estado, prod.fecha_finalizado]
    );
  }
  console.log(`${productos.length} productos migrados.`);

  for (const foto of fotos) {
    await db.run(
      `INSERT INTO fotos (id, pedido_id, categoria, nombre_archivo, nombre_original, fecha_subida)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [foto.id, foto.pedido_id, foto.categoria, foto.nombre_archivo, foto.nombre_original, foto.fecha_subida]
    );
  }
  console.log(`${fotos.length} fotos (metadatos) migradas. Los archivos fisicos se suben aparte a Cloudinary.`);

  local.close();
  console.log('Listo.');
}

main().catch((err) => {
  console.error('Error migrando:', err);
  process.exit(1);
});
