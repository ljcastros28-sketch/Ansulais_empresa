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

// Inserta una transformacion de Cloudinary en la URL para pedir una version mas liviana
// (miniatura cuadrada, formato y calidad automaticos). Fundamental en tablet/celular,
// donde cargar la foto original completa solo para un cuadrito de 90px desperdicia datos.
function urlMiniatura(url, lado = 200) {
  if (!url || !url.includes('/upload/')) return url;
  return url.replace('/upload/', `/upload/w_${lado},h_${lado},c_fill,f_auto,q_auto/`);
}

// Igual, pero para la vista completa: solo optimiza formato/calidad, sin recortar tamaño.
function urlOptimizada(url) {
  if (!url || !url.includes('/upload/')) return url;
  return url.replace('/upload/', '/upload/f_auto,q_auto/');
}

// Para incrustar en el PDF de historial: fuerza JPEG (pdfkit no entiende WebP/AVIF que
// "f_auto" podria devolver) y limita el ancho sin recortar, para no inflar el archivo.
function urlParaPdf(url, ancho = 500) {
  if (!url || !url.includes('/upload/')) return url;
  return url.replace('/upload/', `/upload/w_${ancho},c_limit,f_jpg,q_auto/`);
}

module.exports = { subirFoto, eliminarFoto, urlMiniatura, urlOptimizada, urlParaPdf };
