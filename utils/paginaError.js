// Muestra un error como pagina completa con botones para volver. Un texto suelto deja
// atrapado al usuario en la app instalada, donde no hay boton "atras" del navegador.
function paginaError(res, estado, mensaje) {
  return res.status(estado).render('error', { mensaje });
}

module.exports = paginaError;
