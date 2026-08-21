const cloudinary = require('cloudinary').v2;

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

// Sube el buffer de una foto a Cloudinary, dentro de una carpeta por pedido.
function subirFoto(buffer, pedidoId) {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { folder: `ansulais/pedido-${pedidoId}` },
      (err, resultado) => (err ? reject(err) : resolve(resultado))
    );
    stream.end(buffer);
  });
}

function eliminarFoto(publicId) {
  return cloudinary.uploader.destroy(publicId);
}

module.exports = { subirFoto, eliminarFoto };
