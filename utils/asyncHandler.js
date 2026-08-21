// Express 4 no atrapa errores lanzados dentro de rutas async: sin esto, un error
// tumba todo el servidor (afecta a los dos usuarios) en vez de mostrar solo un error.
function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

module.exports = asyncHandler;
