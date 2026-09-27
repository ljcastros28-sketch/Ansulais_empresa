const session = require('express-session');
const db = require('./database');

// Guarda las sesiones en la base de datos (Turso) en vez de solo en la memoria del servidor.
// En Render el servidor se reinicia en cada despliegue y se "duerme" tras un rato sin uso:
// con la sesion solo en memoria, cada reinicio obligaba a todos a volver a iniciar sesion.
//
// Para no sumar viajes a la base de datos en cada clic (cada uno ~100 ms), las sesiones se
// leen de una copia en memoria y solo se escriben cuando cambian. La renovacion por
// actividad se guarda como maximo cada 10 minutos.
const INTERVALO_RENOVACION_MS = 10 * 60 * 1000;

class AlmacenSesiones extends session.Store {
  constructor({ duracionPorDefectoMs }) {
    super();
    this.duracionPorDefectoMs = duracionPorDefectoMs;
    this.memoria = new Map(); // sid -> { datos (JSON), expira, guardadoEn }

    // Limpieza de sesiones vencidas cada hora (sin frenar el cierre del proceso).
    setInterval(() => {
      const ahora = Date.now();
      for (const [sid, s] of this.memoria) if (s.expira < ahora) this.memoria.delete(sid);
      db.run('DELETE FROM sesiones WHERE expira < ?', [ahora])
        .catch((err) => console.error('No se pudieron limpiar sesiones vencidas:', err.message));
    }, 60 * 60 * 1000).unref();
  }

  expiraEn(sesion) {
    const vence = sesion && sesion.cookie && sesion.cookie.expires;
    return vence ? new Date(vence).getTime() : Date.now() + this.duracionPorDefectoMs;
  }

  get(sid, callback) {
    const enMemoria = this.memoria.get(sid);
    if (enMemoria) {
      if (enMemoria.expira < Date.now()) {
        this.memoria.delete(sid);
        return callback(null, null);
      }
      return callback(null, JSON.parse(enMemoria.datos));
    }

    // Solo tras un reinicio del servidor: se busca en la base de datos una vez.
    db.queryOne('SELECT datos, expira FROM sesiones WHERE sid = ?', [sid])
      .then((fila) => {
        if (!fila || fila.expira < Date.now()) return callback(null, null);
        this.memoria.set(sid, { datos: fila.datos, expira: Number(fila.expira), guardadoEn: Date.now() });
        callback(null, JSON.parse(fila.datos));
      })
      .catch(callback);
  }

  set(sid, sesion, callback = () => {}) {
    const datos = JSON.stringify(sesion);
    const expira = this.expiraEn(sesion);
    this.memoria.set(sid, { datos, expira, guardadoEn: Date.now() });
    db.run(
      `INSERT INTO sesiones (sid, datos, expira) VALUES (?, ?, ?)
       ON CONFLICT(sid) DO UPDATE SET datos = excluded.datos, expira = excluded.expira`,
      [sid, datos, expira]
    )
      .then(() => callback(null))
      .catch(callback);
  }

  touch(sid, sesion, callback = () => {}) {
    const enMemoria = this.memoria.get(sid);
    const expira = this.expiraEn(sesion);
    if (enMemoria) {
      enMemoria.expira = expira;
      // La base de datos solo se actualiza de vez en cuando: basta para que la sesion
      // sobreviva un reinicio, y evita una escritura en cada clic.
      if (Date.now() - enMemoria.guardadoEn < INTERVALO_RENOVACION_MS) return callback(null);
      enMemoria.guardadoEn = Date.now();
    }
    db.run('UPDATE sesiones SET expira = ? WHERE sid = ?', [expira, sid])
      .then(() => callback(null))
      .catch(callback);
  }

  destroy(sid, callback = () => {}) {
    this.memoria.delete(sid);
    db.run('DELETE FROM sesiones WHERE sid = ?', [sid])
      .then(() => callback(null))
      .catch(callback);
  }
}

module.exports = AlmacenSesiones;
