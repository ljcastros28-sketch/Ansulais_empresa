const express = require('express');
const bcrypt = require('bcryptjs');
const { limiteLogin } = require('../middleware/seguridad');
const asyncHandler = require('../utils/asyncHandler');

const router = express.Router();

router.get('/login', (req, res) => {
  if (req.session && req.session.autenticado) {
    return res.redirect('/pedidos');
  }
  res.render('login', { error: null });
});

router.post('/login', limiteLogin, asyncHandler(async (req, res, next) => {
  const { clave } = req.body;
  const hash = process.env.APP_PASSWORD_HASH;

  if (!hash) {
    return res.render('login', {
      error: 'El sistema aun no tiene una clave configurada. Ejecuta "npm run set-password".',
    });
  }

  const correcta = typeof clave === 'string' && clave.length <= 200 && (await bcrypt.compare(clave, hash));

  if (!correcta) {
    console.warn(`[seguridad] Intento de login fallido desde ${req.ip}`);
    return res.status(401).render('login', { error: 'Clave incorrecta.' });
  }

  // Se crea una sesion nueva al entrar (evita "session fixation": que alguien deje
  // plantada una cookie de sesion antes del login y la reutilice despues).
  req.session.regenerate((err) => {
    if (err) return next(err);
    req.session.autenticado = true;
    req.session.inicio = Date.now();
    console.log(`[seguridad] Login correcto desde ${req.ip}`);
    req.session.save((err2) => (err2 ? next(err2) : res.redirect('/pedidos')));
  });
}));

router.post('/logout', (req, res) => {
  req.session.destroy(() => {
    res.clearCookie('ansulais.sid');
    res.redirect('/login');
  });
});

module.exports = router;
