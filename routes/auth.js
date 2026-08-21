const express = require('express');
const bcrypt = require('bcryptjs');

const router = express.Router();

router.get('/login', (req, res) => {
  if (req.session && req.session.autenticado) {
    return res.redirect('/pedidos');
  }
  res.render('login', { error: null });
});

router.post('/login', (req, res) => {
  const { clave } = req.body;
  const hash = process.env.APP_PASSWORD_HASH;

  if (!hash) {
    return res.render('login', {
      error: 'El sistema aun no tiene una clave configurada. Ejecuta "npm run set-password".',
    });
  }

  if (clave && bcrypt.compareSync(clave, hash)) {
    req.session.autenticado = true;
    return res.redirect('/pedidos');
  }

  res.render('login', { error: 'Clave incorrecta.' });
});

router.post('/logout', (req, res) => {
  req.session.destroy(() => res.redirect('/login'));
});

module.exports = router;
