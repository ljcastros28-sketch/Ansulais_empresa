const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const envPath = path.join(__dirname, '.env');
if (!fs.existsSync(envPath)) {
  fs.copyFileSync(path.join(__dirname, '.env.example'), envPath);
}
require('dotenv').config({ path: envPath });

// Genera un SESSION_SECRET la primera vez y lo persiste, para que no viva en el codigo fuente.
if (!process.env.SESSION_SECRET) {
  const nuevoSecreto = crypto.randomBytes(32).toString('hex');
  let contenido = fs.readFileSync(envPath, 'utf8');
  if (/^SESSION_SECRET=.*$/m.test(contenido)) {
    contenido = contenido.replace(/^SESSION_SECRET=.*$/m, `SESSION_SECRET=${nuevoSecreto}`);
  } else {
    contenido += `\nSESSION_SECRET=${nuevoSecreto}\n`;
  }
  fs.writeFileSync(envPath, contenido, 'utf8');
  process.env.SESSION_SECRET = nuevoSecreto;
}

const express = require('express');
const session = require('express-session');
const compression = require('compression');

const db = require('./db/database');
const AlmacenSesiones = require('./db/sesiones');
const { requireAuth } = require('./middleware/auth');
const seguridad = require('./middleware/seguridad');
const authRoutes = require('./routes/auth');
const pedidosRoutes = require('./routes/pedidos');
const historialRoutes = require('./routes/historial');
const ventasRoutes = require('./routes/ventas');
const paginaError = require('./utils/paginaError');
const { buildWhatsAppLink, normalizarTelefono } = require('./utils/whatsapp');

const app = express();
const enProduccion = process.env.NODE_ENV === 'production';

if (!process.env.APP_PASSWORD_HASH) {
  console.warn('[seguridad] APP_PASSWORD_HASH no esta configurado: nadie podra iniciar sesion.');
}

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.disable('x-powered-by');

// En Render (y la mayoria de hostings) la app corre detras de un proxy que termina el
// HTTPS: sin esto, Express no sabria la IP real del cliente (para limitar intentos de
// login) ni que la conexion es segura (para la cookie "secure").
app.set('trust proxy', Number(process.env.TRUST_PROXY || (enProduccion ? 1 : 0)));

app.use(seguridad.cabecerasSeguridad);
app.use(seguridad.limiteGeneral);
app.use(compression());

// El service worker debe revisarse siempre, para que las actualizaciones de la app
// lleguen a los celulares/tablets apenas se despliegan.
app.get('/sw.js', (req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'public', 'sw.js'));
});

app.use(express.static(path.join(__dirname, 'public'), { maxAge: '1d' }));

// Chequeo de salud: responde al instante, sin sesion ni base de datos. Sirve para que un
// servicio externo (ej. UptimeRobot) mantenga despierto el servidor de Render.
app.get('/salud', (req, res) => res.type('text').send('ok'));

// Huella de los estilos y scripts: va en sus URLs (?v=...) para que tras cada cambio el
// navegador y la app instalada descarguen la version nueva en vez de usar la guardada.
const versionAssets = crypto
  .createHash('sha1')
  .update(['css/style.css', 'js/common.js', 'js/nuevo-pedido.js']
    .map((f) => fs.readFileSync(path.join(__dirname, 'public', f)))
    .join(''))
  .digest('hex')
  .slice(0, 10);
app.locals.versionAssets = versionAssets;
app.use(express.urlencoded({ extended: true, limit: '200kb', parameterLimit: 500 }));

// La sesion expira tras SESSION_HORAS sin actividad (cada visita la renueva).
const horasSesion = Number(process.env.SESSION_HORAS) || 12;
const duracionSesionMs = 1000 * 60 * 60 * horasSesion;

app.use(
  session({
    name: 'ansulais.sid',
    secret: process.env.SESSION_SECRET,
    store: new AlmacenSesiones({ duracionPorDefectoMs: duracionSesionMs }),
    resave: false,
    saveUninitialized: false,
    rolling: true,
    cookie: {
      httpOnly: true, // el JavaScript de la pagina no puede leer la cookie
      sameSite: 'lax', // otros sitios no pueden enviar formularios con esta sesion
      secure: enProduccion, // solo viaja por HTTPS
      maxAge: duracionSesionMs,
    },
  })
);

app.use(seguridad.csrf);

app.use((req, res, next) => {
  res.locals.autenticado = Boolean(req.session && req.session.autenticado);
  res.locals.buildWhatsAppLink = buildWhatsAppLink;
  res.locals.normalizarTelefono = normalizarTelefono;
  res.locals.rutaActual = req.path;
  next();
});

app.get('/', (req, res) => res.redirect('/pedidos'));

app.use(seguridad.sinCache);
app.use(authRoutes);
app.use(requireAuth, pedidosRoutes);
app.use(requireAuth, historialRoutes);
app.use(requireAuth, ventasRoutes);

app.use((req, res) => paginaError(res, 404, 'Página no encontrada.'));

// Cualquier error no manejado cae aqui en vez de tumbar el servidor completo.
// Nunca se muestran detalles internos (stack, SQL) al navegador, solo en el log.
app.use((err, req, res, next) => {
  if (err.code === 'LIMIT_FILE_SIZE' || err.code === 'LIMIT_FILE_COUNT' || err.message === 'Solo se permiten imagenes') {
    return paginaError(res, 400, 'Archivo no permitido: solo imagenes de hasta 8 MB, maximo 10 a la vez.');
  }
  if (err.type === 'entity.too.large' || err.type === 'parameters.too.many') {
    return paginaError(res, 413, 'La informacion enviada es demasiado grande.');
  }
  console.error(err);
  paginaError(res, 500, 'Ocurrió un error inesperado. Por favor intenta de nuevo.');
});

const PORT = process.env.PORT || 3000;

db.crearEsquema()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Ansulais - sistema de pedidos corriendo en http://localhost:${PORT}`);
    });
  })
  .catch((err) => {
    console.error('No se pudo preparar la base de datos:', err);
    process.exit(1);
  });
