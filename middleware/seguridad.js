const crypto = require('crypto');
const helmet = require('helmet');
const { rateLimit } = require('express-rate-limit');
const paginaError = require('../utils/paginaError');

// Cabeceras de seguridad. La CSP solo deja cargar scripts propios (nada inline), las
// fuentes de Google y las fotos de Cloudinary: si alguien lograra inyectar HTML, el
// navegador no ejecutaria su codigo ni mandaria datos a otro sitio.
const cabecerasSeguridad = helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      scriptSrcAttr: ["'none'"],
      // Las vistas usan algunos style="..." sueltos; el riesgo de permitirlos es bajo.
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      fontSrc: ["'self'", 'https://fonts.gstatic.com'],
      imgSrc: ["'self'", 'data:', 'https://res.cloudinary.com'],
      connectSrc: ["'self'"],
      formAction: ["'self'"],
      frameAncestors: ["'none'"],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      upgradeInsecureRequests: process.env.NODE_ENV === 'production' ? [] : null,
    },
  },
  // HSTS solo tiene sentido servido por HTTPS (produccion).
  strictTransportSecurity: process.env.NODE_ENV === 'production'
    ? { maxAge: 60 * 60 * 24 * 365, includeSubDomains: true }
    : false,
  referrerPolicy: { policy: 'same-origin' },
});

// Las paginas internas tienen datos de clientes: que el navegador no las guarde en cache,
// asi en una tablet compartida no se pueden ver con "atras" despues de cerrar sesion.
function sinCache(req, res, next) {
  res.setHeader('Cache-Control', 'no-store');
  next();
}

// ---------- Proteccion CSRF (token por sesion) ----------
// Sin esto, una pagina maliciosa abierta en el mismo navegador podria enviar formularios
// a la app (por ejemplo, eliminar pedidos) usando la sesion ya iniciada.
function tokenCsrf(req) {
  if (!req.session.csrfToken) {
    req.session.csrfToken = crypto.randomBytes(32).toString('hex');
  }
  return req.session.csrfToken;
}

function tokenValido(req) {
  const esperado = req.session && req.session.csrfToken;
  const recibido = (req.body && req.body._csrf) || req.get('x-csrf-token');
  if (!esperado || typeof recibido !== 'string') return false;
  const a = Buffer.from(esperado);
  const b = Buffer.from(recibido);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function rechazarCsrf(req, res) {
  console.warn(`[seguridad] Token CSRF invalido: ${req.method} ${req.originalUrl} desde ${req.ip}`);
  paginaError(res, 403, 'La página estuvo abierta mucho tiempo y expiró. Ábrela de nuevo e intenta otra vez.');
}

// Middleware global: expone el token a las vistas y valida todo POST que no sea multipart.
// Los formularios multipart (subida de fotos) se validan con "verificarCsrf" despues de
// multer, porque antes de eso el cuerpo todavia no esta leido.
function csrf(req, res, next) {
  // Solo se crea el token (y con el una sesion guardada en la base de datos) donde se
  // necesita: en el login o ya dentro de la app. Asi una visita cualquiera (bots, el
  // chequeo de salud de Render) no deja sesiones vacias en la base de datos.
  if (req.path === '/login' || (req.session && req.session.autenticado)) {
    res.locals.csrfToken = tokenCsrf(req);
  }
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.is('multipart/form-data')) return next();
  if (!tokenValido(req)) return rechazarCsrf(req, res);
  next();
}

function verificarCsrf(req, res, next) {
  if (!tokenValido(req)) return rechazarCsrf(req, res);
  next();
}

// ---------- Limite de intentos de login ----------
// Con una sola clave compartida, la fuerza bruta es el mayor riesgo: se permiten pocos
// intentos fallidos por IP y luego se bloquea un rato.
const limiteLogin = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (req, res, next, opciones) => {
    console.warn(`[seguridad] Login bloqueado por demasiados intentos desde ${req.ip}`);
    res.status(opciones.statusCode).render('login', {
      error: 'Demasiados intentos fallidos. Espera 15 minutos antes de volver a intentar.',
    });
  },
});

// Limite general, generoso para el uso normal de la tienda, que frena abusos o scripts.
const limiteGeneral = rateLimit({
  windowMs: 60 * 1000,
  limit: 300,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
});

module.exports = { cabecerasSeguridad, sinCache, csrf, verificarCsrf, limiteLogin, limiteGeneral };
