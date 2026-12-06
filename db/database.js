const { createClient } = require('@libsql/client');

const client = createClient({
  url: process.env.TURSO_DATABASE_URL,
  authToken: process.env.TURSO_AUTH_TOKEN,
});

async function query(sql, params = []) {
  const resultado = await client.execute({ sql, args: params });
  return resultado.rows;
}

async function queryOne(sql, params = []) {
  const filas = await query(sql, params);
  return filas[0];
}

async function run(sql, params = []) {
  const resultado = await client.execute({ sql, args: params });
  return { lastInsertRowid: Number(resultado.lastInsertRowid), changes: resultado.rowsAffected };
}

// Varias consultas en un solo viaje a la base de datos (y en una sola transaccion).
// Devuelve las filas de cada una, en el mismo orden.
async function lote(consultas) {
  const resultados = await client.batch(consultas.map(([sql, args = []]) => ({ sql, args })), 'write');
  return resultados.map((r) => r.rows);
}

async function columnaExiste(tabla, columna) {
  const columnas = await query(`PRAGMA table_info(${tabla})`);
  return columnas.some((c) => c.name === columna);
}

async function crearEsquema() {
  // Sin esto, "ON DELETE CASCADE" no borra productos/fotos al eliminar un pedido:
  // en SQLite/libSQL las llaves foraneas quedan apagadas por defecto en cada conexion.
  await client.execute('PRAGMA foreign_keys = ON');

  await client.executeMultiple(`
    CREATE TABLE IF NOT EXISTS pedidos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      cedula TEXT NOT NULL,
      nombre TEXT NOT NULL,
      direccion TEXT,
      correo TEXT,
      telefono TEXT NOT NULL,
      fecha_creacion TEXT NOT NULL DEFAULT (datetime('now')),
      fecha_entrega_acordada TEXT,
      estado TEXT NOT NULL DEFAULT 'en_fabricacion',
      fecha_entregado TEXT,
      archivado INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS productos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      pedido_id INTEGER NOT NULL REFERENCES pedidos(id) ON DELETE CASCADE,
      descripcion TEXT NOT NULL,
      cantidad INTEGER NOT NULL,
      costo_unitario REAL NOT NULL,
      estado TEXT NOT NULL DEFAULT 'en_fabricacion',
      fecha_finalizado TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_productos_pedido ON productos(pedido_id);

    CREATE TABLE IF NOT EXISTS fotos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      pedido_id INTEGER NOT NULL REFERENCES pedidos(id) ON DELETE CASCADE,
      categoria TEXT NOT NULL,
      nombre_archivo TEXT NOT NULL,
      nombre_original TEXT,
      fecha_subida TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_fotos_pedido ON fotos(pedido_id);

    CREATE TABLE IF NOT EXISTS sesiones (
      sid TEXT PRIMARY KEY,
      datos TEXT NOT NULL,
      expira INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_sesiones_expira ON sesiones(expira);
  `);

  // --- Migraciones ligeras (no destructivas) ---
  if (!(await columnaExiste('pedidos', 'fecha_fabricacion_finalizada'))) {
    await client.execute('ALTER TABLE pedidos ADD COLUMN fecha_fabricacion_finalizada TEXT');
  }
  if (!(await columnaExiste('pedidos', 'correo_confirmacion_enviado'))) {
    await client.execute('ALTER TABLE pedidos ADD COLUMN correo_confirmacion_enviado INTEGER NOT NULL DEFAULT 0');
  }
  if (!(await columnaExiste('pedidos', 'fecha_recordatorio_enviado'))) {
    await client.execute('ALTER TABLE pedidos ADD COLUMN fecha_recordatorio_enviado TEXT');
  }
  if (!(await columnaExiste('pedidos', 'notas'))) {
    await client.execute('ALTER TABLE pedidos ADD COLUMN notas TEXT');
  }
  if (!(await columnaExiste('pedidos', 'anticipo'))) {
    await client.execute('ALTER TABLE pedidos ADD COLUMN anticipo REAL NOT NULL DEFAULT 0');
  }
  if (!(await columnaExiste('pedidos', 'metodo_pago'))) {
    await client.execute("ALTER TABLE pedidos ADD COLUMN metodo_pago TEXT NOT NULL DEFAULT 'efectivo'");
  }
  if (!(await columnaExiste('fotos', 'url'))) {
    await client.execute('ALTER TABLE fotos ADD COLUMN url TEXT');
  }
  if (!(await columnaExiste('pedidos', 'fecha_en_ruta'))) {
    await client.execute('ALTER TABLE pedidos ADD COLUMN fecha_en_ruta TEXT');
  }
  if (!(await columnaExiste('pedidos', 'fecha_entrega_aproximada'))) {
    await client.execute('ALTER TABLE pedidos ADD COLUMN fecha_entrega_aproximada TEXT');
  }
  if (!(await columnaExiste('pedidos', 'venta_inmediata'))) {
    await client.execute('ALTER TABLE pedidos ADD COLUMN venta_inmediata INTEGER NOT NULL DEFAULT 0');
  }

  if (!(await columnaExiste('pedidos', 'fecha_aviso_listo_enviado'))) {
    // Antes este correo salia solo al terminar el pedido: los que ya estaban listos se
    // marcan como avisados, para no ofrecer enviarles el mismo correo por segunda vez.
    await client.batch([
      'ALTER TABLE pedidos ADD COLUMN fecha_aviso_listo_enviado TEXT',
      `UPDATE pedidos SET fecha_aviso_listo_enviado = fecha_fabricacion_finalizada
       WHERE venta_inmediata = 0 AND correo <> ''`,
    ], 'write');
  }

  if (!(await columnaExiste('pedidos', 'fecha_recibo_enviado'))) {
    // Antes el recibo salia solo al entregar: los pedidos ya entregados se marcan como
    // enviados, para no ofrecer enviarles el mismo correo por segunda vez.
    await client.batch([
      'ALTER TABLE pedidos ADD COLUMN fecha_recibo_enviado TEXT',
      `UPDATE pedidos SET fecha_recibo_enviado = fecha_entregado WHERE archivado = 1 AND correo <> ''`,
    ], 'write');
  }

  await client.execute(
    `UPDATE pedidos SET estado = 'en_fabricacion' WHERE estado IN ('activo', 'cerca_finalizacion', 'fabricacion_finalizada')`
  );
}

module.exports = { query, queryOne, run, lote, crearEsquema, client };
