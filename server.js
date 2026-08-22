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
const { requireAuth } = require('./middleware/auth');
const authRoutes = require('./routes/auth');
const pedidosRoutes = require('./routes/pedidos');
const historialRoutes = require('./routes/historial');
const ventasRoutes = require('./routes/ventas');
const { buildWhatsAppLink } = require('./utils/whatsapp');

const app = express();

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

app.use(compression());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public'), { maxAge: '1d' }));

app.use(
  session({
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: { maxAge: 1000 * 60 * 60 * 24 * 7 }, // 7 dias
  })
);

app.use((req, res, next) => {
  res.locals.autenticado = Boolean(req.session && req.session.autenticado);
  res.locals.buildWhatsAppLink = buildWhatsAppLink;
  res.locals.rutaActual = req.path;
  next();
});

app.get('/', (req, res) => res.redirect('/pedidos'));

app.use(authRoutes);
app.use(requireAuth, pedidosRoutes);
app.use(requireAuth, historialRoutes);
app.use(requireAuth, ventasRoutes);

// Cualquier error no manejado cae aqui en vez de tumbar el servidor completo.
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).send('Ocurrio un error inesperado. Por favor intenta de nuevo.');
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
