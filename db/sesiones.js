const session = require('express-session');
const db = require('./database');

// Guarda las sesiones en la base de datos (Turso) en vez de en la memoria del servidor.
// En Render el servidor se reinicia en cada despliegue y se "duerme" tras un rato sin uso:
// con la sesion en memoria, cada reinicio obligaba a todos a volver a iniciar sesion.
class AlmacenSesiones extends session.Store {
  constructor({ duracionPorDefectoMs }) {
    super();
    this.duracionPorDefectoMs = duracionPorDefectoMs;

    // Limpieza de sesiones vencidas cada hora (sin frenar el cierre del proceso).
    setInterval(() => {
      db.run('DELETE FROM sesiones WHERE expira < ?', [Date.now()])
        .catch((err) => console.error('No se pudieron limpiar sesiones vencidas:', err.message));
    }, 60 * 60 * 1000).unref();
  }

  expiraEn(sesion) {
    const vence = sesion && sesion.cookie && sesion.cookie.expires;
    return vence ? new Date(vence).getTime() : Date.now() + this.duracionPorDefectoMs;
  }

  get(sid, callback) {
    db.queryOne('SELECT datos, expira FROM sesiones WHERE sid = ?', [sid])
      .then((fila) => {
        if (!fila || fila.expira < Date.now()) return callback(null, null);
        callback(null, JSON.parse(fila.datos));
      })
      .catch(callback);
  }

  set(sid, sesion, callback = () => {}) {
    db.run(
      `INSERT INTO sesiones (sid, datos, expira) VALUES (?, ?, ?)
       ON CONFLICT(sid) DO UPDATE SET datos = excluded.datos, expira = excluded.expira`,
      [sid, JSON.stringify(sesion), this.expiraEn(sesion)]
    )
      .then(() => callback(null))
      .catch(callback);
  }

  touch(sid, sesion, callback = () => {}) {
    db.run('UPDATE sesiones SET expira = ? WHERE sid = ?', [this.expiraEn(sesion), sid])
      .then(() => callback(null))
      .catch(callback);
  }

  destroy(sid, callback = () => {}) {
    db.run('DELETE FROM sesiones WHERE sid = ?', [sid])
      .then(() => callback(null))
      .catch(callback);
  }
}

module.exports = AlmacenSesiones;
